import secrets
from unittest.mock import patch

from rest_framework import status
from rest_framework.throttling import ScopedRateThrottle

from accounts.models import User
from accounts.validators import normalize_msisdn
from audit.models import AuditLog

from .base import API, PASSWORD, BaseAPITestCase

NEW_PW_1, NEW_PW_2, NEW_PW_3 = ("Bb2-" + secrets.token_urlsafe(10) for _ in range(3))  # generated per run



class MsisdnTests(BaseAPITestCase):
    def test_accepts_common_kenyan_formats(self):
        for raw in ["0712345678", "+254712345678", "254712345678", "0112 345 678", "0712-345-678"]:
            self.assertTrue(normalize_msisdn(raw).startswith("254"), raw)
        self.assertEqual(normalize_msisdn("0712345678"), "254712345678")
        self.assertEqual(normalize_msisdn(""), "")

    def test_rejects_invalid_numbers(self):
        from rest_framework.exceptions import ValidationError

        for raw in ["12345", "0912345678", "+255712345678", "07123456789", "abc"]:
            with self.assertRaises(ValidationError, msg=raw):
                normalize_msisdn(raw)


class AuthTests(BaseAPITestCase):
    def register(self, **overrides):
        payload = {
            "username": "newbie", "email": "Newbie@Example.com", "password": NEW_PW_1,
            "phone": "0712345678",
        }
        payload.update(overrides)
        return self.client.post(f"{API}/auth/register/", payload, format="json")

    def test_register_always_creates_a_customer(self):
        response = self.register(role="admin", is_staff=True)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        user = User.objects.get(username="newbie")
        self.assertEqual(user.role, "customer")
        self.assertFalse(user.is_staff)
        self.assertEqual(user.email, "newbie@example.com")
        self.assertEqual(user.phone, "254712345678")
        self.assertNotIn("password", response.data)
        self.assertTrue(AuditLog.objects.filter(action="user.register", entity_id=str(user.pk)).exists())

    def test_register_rejects_weak_password_and_duplicate_email(self):
        self.assertEqual(self.register(password="12345678").status_code, 400)
        self.assertEqual(self.register(email="customer@example.com").status_code, 400)

    def test_login_me_and_refresh_flow(self):
        response = self.client.post(f"{API}/auth/token/", {"username": "customer", "password": PASSWORD})
        self.assertEqual(response.status_code, 200)
        access, refresh = response.data["access"], response.data["refresh"]

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        me = self.client.get(f"{API}/auth/me/")
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.data["username"], "customer")
        self.assertEqual(me.data["role"], "customer")

        self.client.credentials()
        refreshed = self.client.post(f"{API}/auth/token/refresh/", {"refresh": refresh})
        self.assertEqual(refreshed.status_code, 200)
        self.assertIn("access", refreshed.data)

    def test_wrong_password_is_rejected(self):
        response = self.client.post(f"{API}/auth/token/", {"username": "customer", "password": "nope"})
        self.assertEqual(response.status_code, 401)

    def test_protected_endpoints_need_a_token(self):
        self.assertEqual(self.client.get(f"{API}/products/").status_code, 401)
        self.assertEqual(self.client.get(f"{API}/auth/me/").status_code, 401)

    def test_me_update_cannot_change_role(self):
        client = self.act_as(self.customer)
        response = client.patch(f"{API}/auth/me/", {"first_name": "Amina", "role": "admin", "phone": "0722000111"})
        self.assertEqual(response.status_code, 200)
        self.customer.refresh_from_db()
        self.assertEqual(self.customer.first_name, "Amina")
        self.assertEqual(self.customer.role, "customer")
        self.assertEqual(self.customer.phone, "254722000111")

    def test_change_password(self):
        client = self.act_as(self.customer)
        bad = client.post(f"{API}/auth/change-password/", {"old_password": "wrong", "new_password": NEW_PW_2})
        self.assertEqual(bad.status_code, 400)
        ok = client.post(f"{API}/auth/change-password/", {"old_password": PASSWORD, "new_password": NEW_PW_2})
        self.assertEqual(ok.status_code, 204)
        self.customer.refresh_from_db()
        self.assertTrue(self.customer.check_password(NEW_PW_2))

    def test_login_is_rate_limited(self):
        with patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"auth": "3/min"}):
            codes = [
                self.client.post(f"{API}/auth/token/", {"username": "customer", "password": "bad"}).status_code
                for _ in range(5)
            ]
        self.assertEqual(codes[:3], [401, 401, 401])
        self.assertEqual(codes[3], 429)


class UserManagementTests(BaseAPITestCase):
    def test_only_admin_can_manage_users(self):
        for user in (self.customer, self.staff, self.manager):
            self.assertEqual(self.act_as(user).get(f"{API}/users/").status_code, 403, user.role)
        response = self.act_as(self.admin).get(f"{API}/users/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("results", response.data)

    def test_admin_creates_staff_and_changes_role(self):
        client = self.act_as(self.admin)
        created = client.post(f"{API}/users/", {
            "username": "till1", "email": "till1@example.com", "password": NEW_PW_3, "role": "staff",
        })
        self.assertEqual(created.status_code, 201)
        user = User.objects.get(username="till1")
        self.assertEqual(user.role, "staff")
        self.assertTrue(user.check_password(NEW_PW_3))

        updated = client.patch(f"{API}/users/{user.pk}/", {"role": "manager"})
        self.assertEqual(updated.status_code, 200)
        self.assertTrue(AuditLog.objects.filter(action="user.update", metadata__new_role="manager").exists())

    def test_admin_cannot_lock_themselves_out(self):
        client = self.act_as(self.admin)
        self.assertEqual(client.patch(f"{API}/users/{self.admin.pk}/", {"role": "staff"}).status_code, 400)
        self.assertEqual(client.patch(f"{API}/users/{self.admin.pk}/", {"is_active": False}).status_code, 400)
        self.assertEqual(client.delete(f"{API}/users/{self.admin.pk}/").status_code, 400)

    def test_delete_deactivates(self):
        client = self.act_as(self.admin)
        self.assertEqual(client.delete(f"{API}/users/{self.staff.pk}/").status_code, 204)
        self.staff.refresh_from_db()
        self.assertFalse(self.staff.is_active)
