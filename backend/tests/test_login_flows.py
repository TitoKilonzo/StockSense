from datetime import timedelta
from unittest import mock

from django.test import override_settings
from django.utils import timezone

from accounts import login as flows, social
from accounts.models import PhoneOTP, User

from .base import API, PASSWORD, BaseAPITestCase


class EmailLoginTests(BaseAPITestCase):
    def test_email_login_is_case_insensitive_and_username_still_works(self):
        for ident in (self.manager.email.upper(), self.manager.username):
            res = self.client.post(f"{API}/auth/token/", {"username": ident, "password": PASSWORD}, format="json")
            self.assertEqual(res.status_code, 200, ident)


@override_settings(DEBUG=True)
class PhoneOtpTests(BaseAPITestCase):
    def request_code(self, phone="0712345678"):
        with mock.patch("accounts.login.secrets.randbelow", return_value=123456), mock.patch("accounts.sms.send_sms") as send:
            res = self.client.post(f"{API}/auth/phone/request/", {"phone": phone}, format="json")
        return res, send

    def test_new_number_signs_up_as_customer(self):
        res, send = self.request_code()
        self.assertEqual(res.status_code, 202)
        self.assertIn("123456", send.call_args.args[1])
        out = self.client.post(f"{API}/auth/phone/verify/", {"phone": "0712345678", "code": "123456"}, format="json")
        self.assertEqual(out.status_code, 200)
        user = User.objects.get(phone="254712345678")
        self.assertEqual(user.role, "customer")
        self.assertFalse(user.has_usable_password())
        self.assertIn("access", out.data)

    def test_existing_number_signs_in_to_the_same_user(self):
        self.customer.phone = "254712345678"
        self.customer.save()
        self.request_code()
        self.client.post(f"{API}/auth/phone/verify/", {"phone": "254712345678", "code": "123456"}, format="json")
        self.assertEqual(User.objects.filter(phone="254712345678").count(), 1)

    def test_code_is_stored_hashed_and_single_use(self):
        self.request_code()
        self.assertNotIn("123456", PhoneOTP.objects.get().code_hash)
        ok = {"phone": "0712345678", "code": "123456"}
        self.assertEqual(self.client.post(f"{API}/auth/phone/verify/", ok, format="json").status_code, 200)
        self.assertEqual(self.client.post(f"{API}/auth/phone/verify/", ok, format="json").status_code, 401)

    def test_wrong_codes_lock_the_code_after_five_tries(self):
        self.request_code()
        for _ in range(5):
            self.assertEqual(self.client.post(f"{API}/auth/phone/verify/", {"phone": "0712345678", "code": "000000"}, format="json").status_code, 401)
        self.assertEqual(self.client.post(f"{API}/auth/phone/verify/", {"phone": "0712345678", "code": "123456"}, format="json").status_code, 401)

    def test_expired_code_is_rejected(self):
        self.request_code()
        PhoneOTP.objects.update(created_at=timezone.now() - timedelta(minutes=6))
        self.assertEqual(self.client.post(f"{API}/auth/phone/verify/", {"phone": "0712345678", "code": "123456"}, format="json").status_code, 401)

    def test_resend_is_limited_to_once_a_minute(self):
        self.request_code()
        res, _ = self.request_code()
        self.assertEqual(res.status_code, 429)

    def test_invalid_number_and_bad_code_format(self):
        self.assertEqual(self.client.post(f"{API}/auth/phone/request/", {"phone": "12345"}, format="json").status_code, 400)
        self.assertEqual(self.client.post(f"{API}/auth/phone/verify/", {"phone": "0712345678", "code": "abc"}, format="json").status_code, 400)

    def test_deactivated_user_cannot_sign_in_by_phone(self):
        User.objects.filter(pk=self.customer.pk).update(phone="254712345678", is_active=False)
        self.request_code()
        # a deactivated owner of the number is skipped, so a fresh account is made rather than the old one reused
        out = self.client.post(f"{API}/auth/phone/verify/", {"phone": "0712345678", "code": "123456"}, format="json")
        self.assertEqual(out.status_code, 200)
        self.assertEqual(User.objects.filter(phone="254712345678").count(), 2)

    @override_settings(DEBUG=False, AT_USERNAME="", AT_API_KEY="")
    def test_no_sms_provider_in_production_returns_503(self):
        res = self.client.post(f"{API}/auth/phone/request/", {"phone": "0712345678"}, format="json")
        self.assertEqual(res.status_code, 503)


class GoogleLoginTests(BaseAPITestCase):
    claims = {"sub": "g-123", "email": "Wanjiku@Example.com", "email_verified": True, "given_name": "Wanjiku", "family_name": "Mwangi"}

    def post(self, claims=None, error=None):
        target = mock.patch("accounts.social.verify_google_credential", side_effect=error) if error else mock.patch("accounts.social.verify_google_credential", return_value=claims or self.claims)
        with target:
            return self.client.post(f"{API}/auth/google/", {"credential": "x"}, format="json")

    def test_creates_a_customer_then_reuses_it(self):
        self.assertEqual(self.post().status_code, 200)
        self.assertEqual(self.post().status_code, 200)
        user = User.objects.get(google_sub="g-123")
        self.assertEqual((user.role, user.email, user.first_name), ("customer", "wanjiku@example.com", "Wanjiku"))
        self.assertEqual(User.objects.filter(google_sub="g-123").count(), 1)

    def test_links_to_existing_account_with_same_verified_email(self):
        res = self.post({**self.claims, "email": self.manager.email})
        self.assertEqual(res.status_code, 200)
        self.manager.refresh_from_db()
        self.assertEqual(self.manager.google_sub, "g-123")
        self.assertEqual(self.manager.role, "manager")  # never changes the role

    def test_unverified_email_is_refused(self):
        self.assertEqual(self.post({**self.claims, "email_verified": False}).status_code, 401)

    def test_bad_token_and_missing_config(self):
        self.assertEqual(self.post(error=social.GoogleTokenInvalid()).status_code, 401)
        self.assertEqual(self.post(error=social.GoogleNotConfigured()).status_code, 503)

    def test_real_verifier_refuses_without_client_id(self):
        with override_settings(GOOGLE_CLIENT_ID=""), self.assertRaises(social.GoogleNotConfigured):
            social.verify_google_credential("x")

    def test_me_reports_sign_in_methods(self):
        self.post()
        user = User.objects.get(google_sub="g-123")
        data = self.act_as(user).get(f"{API}/auth/me/").data
        self.assertEqual((data["has_password"], data["google_linked"]), (False, True))
