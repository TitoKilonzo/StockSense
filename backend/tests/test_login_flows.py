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


class RegisterTests(BaseAPITestCase):
    def test_username_is_optional_and_derived_from_the_email(self):
        body = {"email": "Jane.Doe@example.com", "password": "Zz9-" + PASSWORD, "first_name": "Jane", "last_name": "Doe"}
        res = self.client.post(f"{API}/auth/register/", body, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(User.objects.get(email="jane.doe@example.com").username, "jane.doe")
        again = self.client.post(f"{API}/auth/register/", {**body, "email": "jane.doe@other.com"}, format="json")
        self.assertEqual(again.status_code, 201)
        self.assertEqual(User.objects.get(email="jane.doe@other.com").username, "jane.doe2")


@override_settings(DEBUG=True)
class PasswordResetTests(BaseAPITestCase):
    NEW = "Nn7-" + PASSWORD[::-1]

    def request_code(self, email):
        from django.core import mail as outbox

        with mock.patch("accounts.login.secrets.randbelow", return_value=424242):
            res = self.client.post(f"{API}/auth/password-reset/request/", {"email": email}, format="json")
        return res, outbox

    def verify(self, email, code="424242"):
        return self.client.post(f"{API}/auth/password-reset/verify/", {"email": email, "code": code}, format="json")

    def confirm(self, token, pw=None):
        return self.client.post(f"{API}/auth/password-reset/confirm/", {"reset_token": token, "new_password": pw or self.NEW}, format="json")

    def test_full_flow_changes_the_password_and_the_old_one_stops_working(self):
        res, outbox = self.request_code(self.customer.email)
        self.assertEqual(res.status_code, 202)
        self.assertEqual(len(outbox.outbox), 1)
        self.assertIn("424242", outbox.outbox[0].body)
        token = self.verify(self.customer.email).data["reset_token"]
        self.assertEqual(self.confirm(token).status_code, 200)
        login = lambda pw: self.client.post(f"{API}/auth/token/", {"username": self.customer.email, "password": pw}, format="json").status_code
        self.assertEqual(login(self.NEW), 200)
        self.assertEqual(login(PASSWORD), 401)

    def test_unknown_email_gets_the_same_answer_and_no_email(self):
        res, outbox = self.request_code("nobody@example.com")
        self.assertEqual(res.status_code, 202)
        self.assertEqual(len(outbox.outbox), 0)

    def test_wrong_code_and_locking(self):
        self.request_code(self.customer.email)
        for _ in range(5):
            self.assertEqual(self.verify(self.customer.email, "000000").status_code, 401)
        self.assertEqual(self.verify(self.customer.email).status_code, 401)  # even the right code is now locked

    def test_token_works_once_and_weak_password_is_refused(self):
        self.request_code(self.customer.email)
        token = self.verify(self.customer.email).data["reset_token"]
        self.assertEqual(self.confirm(token, "short").status_code, 400)
        self.assertEqual(self.confirm(token).status_code, 200)
        self.assertEqual(self.confirm(token, self.NEW + "x").status_code, 401)

    def test_garbage_token_and_deactivated_user(self):
        self.assertEqual(self.confirm("not-a-token").status_code, 401)
        self.request_code(self.customer.email)
        token = self.verify(self.customer.email).data["reset_token"]
        User.objects.filter(pk=self.customer.pk).update(is_active=False)
        self.assertEqual(self.confirm(token).status_code, 401)

    def test_phone_only_placeholder_email_never_gets_mail(self):
        user, _ = flows.user_for_phone("254712345678")
        res, outbox = self.request_code(user.email)
        self.assertEqual(len(outbox.outbox), 0)

    def test_google_user_can_set_a_password_by_reset(self):
        user, _ = flows.user_for_google({"sub": "g-9", "email": "g@example.com"})
        self.request_code("g@example.com")
        token = self.verify("g@example.com").data["reset_token"]
        self.assertEqual(self.confirm(token).status_code, 200)
        user.refresh_from_db()
        self.assertTrue(user.has_usable_password())

    @override_settings(DEBUG=False, EMAIL_HOST="")
    def test_no_mail_server_in_production_returns_503(self):
        res = self.client.post(f"{API}/auth/password-reset/request/", {"email": self.customer.email}, format="json")
        self.assertEqual(res.status_code, 503)
