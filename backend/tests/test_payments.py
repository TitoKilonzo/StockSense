import secrets
import base64
from datetime import timedelta
from unittest.mock import MagicMock, patch

import requests
from django.core.cache import cache
from django.core.management import call_command
from django.test import override_settings
from django.utils import timezone

from audit.models import AuditLog
from catalog.models import StockMovement
from orders.models import Order
from payments.daraja import DarajaClient, DarajaError
from payments.models import Payment
from payments.services import expire_stale

from .base import API, BaseAPITestCase

SECRET = "cb-" + secrets.token_urlsafe(24)
MPESA_TEST = {
    "ENV": "sandbox", "CONSUMER_KEY": "key", "CONSUMER_SECRET": "secret", "SHORTCODE": "174379",
    "PASSKEY": "PASSKEY", "CALLBACK_BASE_URL": "https://api.example.co.ke/", "CALLBACK_SECRET": SECRET,
}
CALLBACK_URL = f"{API}/payments/callback/{SECRET}/"


class FakeDaraja:
    """Stands in for Safaricom so no test touches the network."""

    def __init__(self, configured=True):
        self.configured = configured
        self.pushes = []
        self.error = None
        self.query_result = {"ResultCode": None, "ResultDesc": "Still being processed."}
        self.counter = 0

    def stk_push(self, **kwargs):
        if self.error:
            raise self.error
        self.pushes.append(kwargs)
        self.counter += 1
        return {"MerchantRequestID": f"m-{self.counter}", "CheckoutRequestID": f"ws_CO_{self.counter}", "ResponseCode": "0"}

    def stk_query(self, checkout_request_id):
        if isinstance(self.query_result, Exception):
            raise self.query_result
        return self.query_result


def callback_body(checkout_id, code=0, amount=380, receipt="NLJ7RT61SV"):
    body = {
        "MerchantRequestID": "m-1", "CheckoutRequestID": checkout_id, "ResultCode": code,
        "ResultDesc": "The service request is processed successfully." if code == 0 else "Request cancelled by user",
    }
    if code == 0:
        body["CallbackMetadata"] = {"Item": [
            {"Name": "Amount", "Value": amount},
            {"Name": "MpesaReceiptNumber", "Value": receipt},
            {"Name": "TransactionDate", "Value": 20261210120000},
            {"Name": "PhoneNumber", "Value": 254712345678},
        ]}
    return {"Body": {"stkCallback": body}}


@override_settings(MPESA=MPESA_TEST)
class PaymentTestCase(BaseAPITestCase):
    def setUp(self):
        super().setUp()
        self.product = self.make_product("RICE", stock=20, price="190.00")
        self.fake = FakeDaraja()
        patcher = patch("payments.services.DarajaClient", return_value=self.fake)
        patcher.start()
        self.addCleanup(patcher.stop)

    def place_order(self, user=None, quantity=2, **extra):
        response = self.act_as(user or self.customer).post(
            f"{API}/orders/", {"items": [{"product": self.product.pk, "quantity": quantity}], **extra}, format="json"
        )
        self.assertEqual(response.status_code, 201, response.data)
        return response.data["id"]

    def pay(self, order_id, user=None, **extra):
        return self.act_as(user or self.customer).post(f"{API}/payments/", {"order": order_id, **extra}, format="json")

    def start_payment(self, **order_extra):
        order_id = self.place_order(**order_extra)
        response = self.pay(order_id, phone="0712345678")
        self.assertEqual(response.status_code, 201, response.data)
        return order_id, Payment.objects.get(pk=response.data["id"])

    def send_callback(self, body, secret=SECRET):
        self.client.force_authenticate(None)
        return self.client.post(f"{API}/payments/callback/{secret}/", body, format="json")


class InitiatePaymentTests(PaymentTestCase):
    def test_customer_pays_own_order(self):
        order_id = self.place_order()
        response = self.pay(order_id, phone="0712 345 678")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["status"], "pending")
        self.assertEqual(response.data["amount"], 380)
        self.assertEqual(response.data["phone"], "254712***678", "phone is masked in responses")
        push = self.fake.pushes[0]
        self.assertEqual((push["amount"], push["phone"], push["reference"]), (380, "254712345678", f"ORD-{order_id}"))
        payment = Payment.objects.get()
        self.assertEqual(payment.checkout_request_id, "ws_CO_1")
        self.assertEqual(payment.created_by, self.customer)
        self.assertTrue(AuditLog.objects.filter(action="payment.initiate", entity_id=str(payment.pk)).exists())

    def test_uses_the_phone_saved_on_the_order(self):
        order_id = self.place_order(phone="0722000111")
        self.assertEqual(self.pay(order_id).status_code, 201)
        self.assertEqual(self.fake.pushes[0]["phone"], "254722000111")

    def test_phone_is_required_and_validated(self):
        order_id = self.place_order()
        self.assertEqual(self.pay(order_id).status_code, 400)
        self.assertEqual(self.pay(order_id, phone="12345").status_code, 400)
        self.assertEqual(Payment.objects.count(), 0)

    def test_customer_cannot_pay_someone_elses_order(self):
        other = self.make_user("customer", suffix="2")
        order_id = self.place_order(user=other)
        self.assertEqual(self.pay(order_id, phone="0712345678").status_code, 400)
        self.assertEqual(self.fake.pushes, [])

    def test_only_pending_orders_can_be_paid(self):
        order_id = self.place_order()
        self.act_as(self.staff).post(f"{API}/orders/{order_id}/set-status/", {"status": "paid"})
        self.assertEqual(self.pay(order_id, phone="0712345678").status_code, 400)

    def test_amount_must_be_whole_shillings(self):
        self.product.price = "100.50"
        self.product.save()
        order_id = self.place_order(quantity=1)
        response = self.pay(order_id, phone="0712345678")
        self.assertEqual(response.status_code, 400)
        self.assertIn("whole shillings", str(response.data))

    def test_double_tap_does_not_send_two_prompts(self):
        order_id = self.place_order()
        self.assertEqual(self.pay(order_id, phone="0712345678").status_code, 201)
        self.assertEqual(self.pay(order_id, phone="0712345678").status_code, 409)
        self.assertEqual(len(self.fake.pushes), 1)
        Payment.objects.update(created_at=timezone.now() - timedelta(minutes=3))
        self.assertEqual(self.pay(order_id, phone="0712345678").status_code, 201, "retry allowed once the window passes")

    def test_gateway_failure_is_recorded_and_order_stays_payable(self):
        self.fake.error = DarajaError("Bad Request - Invalid PhoneNumber")
        order_id = self.place_order()
        response = self.pay(order_id, phone="0712345678")
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("Invalid PhoneNumber", str(response.data), "gateway details are not leaked to customers")
        payment = Payment.objects.get()
        self.assertEqual(payment.status, "failed")
        self.assertEqual(Order.objects.get(pk=order_id).status, "pending")
        self.fake.error = None
        Payment.objects.update(created_at=timezone.now() - timedelta(minutes=3))
        self.assertEqual(self.pay(order_id, phone="0712345678").status_code, 201)

    @override_settings(MPESA={**MPESA_TEST, "CONSUMER_KEY": ""})
    def test_unconfigured_payments_return_503(self):
        self.fake.configured = False
        order_id = self.place_order()
        self.assertEqual(self.pay(order_id, phone="0712345678").status_code, 503)

    def test_anonymous_cannot_pay(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.post(f"{API}/payments/", {"order": 1}).status_code, 401)


class CallbackTests(PaymentTestCase):
    def test_successful_callback_marks_order_paid(self):
        order_id, payment = self.start_payment()
        response = self.send_callback(callback_body(payment.checkout_request_id))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {"ResultCode": 0, "ResultDesc": "Accepted"})
        payment.refresh_from_db()
        self.assertEqual((payment.status, payment.mpesa_receipt, payment.result_code), ("success", "NLJ7RT61SV", 0))
        self.assertFalse(payment.needs_review)
        self.assertEqual(Order.objects.get(pk=order_id).status, "paid")
        self.assertTrue(AuditLog.objects.filter(action="payment.success", entity_id=str(payment.pk)).exists())
        self.assertTrue(AuditLog.objects.filter(action="order.paid", entity_id=str(order_id)).exists())

    def test_repeated_callback_changes_nothing(self):
        order_id, payment = self.start_payment()
        body = callback_body(payment.checkout_request_id)
        self.send_callback(body)
        self.assertEqual(self.send_callback(body).status_code, 200)
        self.assertEqual(AuditLog.objects.filter(action="payment.success").count(), 1)
        self.assertEqual(Order.objects.get(pk=order_id).status, "paid")

    def test_wrong_secret_is_a_404_and_changes_nothing(self):
        order_id, payment = self.start_payment()
        for secret in ("wrong", SECRET[:-1], "x" * 80, "é"):
            self.assertEqual(self.send_callback(callback_body(payment.checkout_request_id), secret).status_code, 404, secret)
        payment.refresh_from_db()
        self.assertEqual(payment.status, "pending")
        self.assertEqual(Order.objects.get(pk=order_id).status, "pending")

    @override_settings(MPESA={**MPESA_TEST, "CALLBACK_SECRET": ""})
    def test_callbacks_are_refused_when_no_secret_is_configured(self):
        self.assertEqual(self.send_callback(callback_body("ws_CO_1"), secret="anything").status_code, 404)

    def test_unknown_checkout_id_is_acknowledged_and_ignored(self):
        response = self.send_callback(callback_body("ws_CO_does_not_exist"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Payment.objects.count(), 0)

    def test_malformed_body_is_rejected(self):
        for body in ({}, {"Body": {}}, {"Body": {"stkCallback": {"ResultCode": 0}}}, {"Body": {"stkCallback": {"CheckoutRequestID": "x", "ResultCode": "abc"}}}):
            self.assertEqual(self.send_callback(body).status_code, 400, body)

    def test_customer_cancelling_the_prompt_keeps_the_order_pending(self):
        order_id, payment = self.start_payment()
        self.send_callback(callback_body(payment.checkout_request_id, code=1032))
        payment.refresh_from_db()
        self.assertEqual(payment.status, "cancelled")
        self.assertEqual(Order.objects.get(pk=order_id).status, "pending")
        # and they can try again
        Payment.objects.update(created_at=timezone.now() - timedelta(minutes=3))
        self.assertEqual(self.pay(order_id, phone="0712345678").status_code, 201)

    def test_other_failure_codes(self):
        for code, expected in ((1, "failed"), (2001, "failed"), (1037, "timeout")):
            Payment.objects.all().delete()
            Order.objects.all().delete()
            _, payment = self.start_payment()
            self.send_callback(callback_body(payment.checkout_request_id, code=code))
            payment.refresh_from_db()
            self.assertEqual(payment.status, expected, code)

    def test_amount_mismatch_is_flagged_not_trusted(self):
        order_id, payment = self.start_payment()
        self.send_callback(callback_body(payment.checkout_request_id, amount=1))
        payment.refresh_from_db()
        self.assertEqual((payment.status, payment.needs_review), ("success", True))
        self.assertEqual(Order.objects.get(pk=order_id).status, "pending", "an underpaid order must not be released")
        self.assertTrue(AuditLog.objects.filter(action="payment.needs_review", metadata__reason="amount_mismatch").exists())

    def test_payment_for_an_already_cancelled_order_is_flagged_for_refund(self):
        order_id, payment = self.start_payment()
        self.act_as(self.customer).post(f"{API}/orders/{order_id}/cancel/")
        self.send_callback(callback_body(payment.checkout_request_id))
        payment.refresh_from_db()
        self.assertEqual((payment.status, payment.needs_review, payment.mpesa_receipt), ("success", True, "NLJ7RT61SV"))
        self.assertEqual(Order.objects.get(pk=order_id).status, "cancelled")
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock_on_hand, 20, "stock was already returned by the cancellation")

        dashboard = self.act_as(self.staff).get(f"{API}/dashboard/")
        self.assertEqual(dashboard.data["payments_needing_review"], 1)
        flagged = self.act_as(self.staff).get(f"{API}/payments/?needs_review=true")
        self.assertEqual(flagged.data["count"], 1)

    def test_second_payment_for_a_paid_order_is_flagged(self):
        order_id, first = self.start_payment()
        self.send_callback(callback_body(first.checkout_request_id))
        second = Payment.objects.create(order_id=order_id, phone="254712345678", amount=380, status="pending", checkout_request_id="ws_CO_dup")
        self.send_callback(callback_body("ws_CO_dup", receipt="DUPLICATE01"))
        second.refresh_from_db()
        self.assertTrue(second.needs_review)
        self.assertEqual(Payment.objects.filter(order_id=order_id, status="success", needs_review=False).count(), 1)


class RefreshAndVisibilityTests(PaymentTestCase):
    def test_refresh_confirms_a_payment_whose_callback_never_came(self):
        order_id, payment = self.start_payment()
        self.fake.query_result = {"ResultCode": 0, "ResultDesc": "The service request is processed successfully."}
        response = self.act_as(self.customer).post(f"{API}/payments/{payment.pk}/refresh/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], "success")
        self.assertEqual(Order.objects.get(pk=order_id).status, "paid")

    def test_refresh_leaves_a_still_processing_payment_alone(self):
        _, payment = self.start_payment()
        response = self.act_as(self.customer).post(f"{API}/payments/{payment.pk}/refresh/")
        self.assertEqual(response.data["status"], "pending")

    def test_refresh_reports_gateway_trouble_as_502(self):
        _, payment = self.start_payment()
        self.fake.query_result = DarajaError("down")
        self.assertEqual(self.act_as(self.customer).post(f"{API}/payments/{payment.pk}/refresh/").status_code, 502)

    def test_customers_see_only_their_own_payments(self):
        _, mine = self.start_payment()
        other = self.make_user("customer", suffix="2")
        other_order = self.place_order(user=other)
        self.pay(other_order, user=other, phone="0733000111")

        listing = self.act_as(self.customer).get(f"{API}/payments/")
        self.assertEqual([p["id"] for p in listing.data["results"]], [mine.pk])
        theirs = Payment.objects.exclude(pk=mine.pk).get()
        self.assertEqual(self.act_as(self.customer).get(f"{API}/payments/{theirs.pk}/").status_code, 404)
        self.assertEqual(self.act_as(self.customer).post(f"{API}/payments/{theirs.pk}/refresh/").status_code, 404)
        self.assertEqual(self.act_as(self.staff).get(f"{API}/payments/").data["count"], 2)

    def test_raw_callback_data_is_never_exposed(self):
        _, payment = self.start_payment()
        self.send_callback(callback_body(payment.checkout_request_id))
        data = self.act_as(self.customer).get(f"{API}/payments/{payment.pk}/").data
        self.assertNotIn("raw_callback", data)
        self.assertNotIn("checkout_request_id", data)
        self.assertNotIn("254712345678", str(data))

    def test_callback_route_is_hidden_from_the_public_schema(self):
        schema = self.client.get("/api/schema/").content.decode()
        self.assertIn("/api/v1/payments/", schema)
        self.assertNotIn("callback", schema)
        self.assertNotIn(SECRET, schema)


class ExpiryTests(PaymentTestCase):
    def age(self, order_id=None, payment=None, minutes=60):
        then = timezone.now() - timedelta(minutes=minutes)
        if order_id:
            Order.objects.filter(pk=order_id).update(created_at=then)
        if payment:
            Payment.objects.filter(pk=payment.pk).update(created_at=then)

    def test_stale_payment_times_out_and_the_unpaid_order_releases_its_stock(self):
        order_id, payment = self.start_payment()
        self.age(order_id, payment)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock_on_hand, 18)

        closed, cancelled = expire_stale(client=FakeDaraja(configured=False))
        self.assertEqual((closed, cancelled), (1, 1))
        payment.refresh_from_db()
        self.assertEqual(payment.status, "timeout")
        self.assertEqual(Order.objects.get(pk=order_id).status, "cancelled")
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock_on_hand, 20)
        self.assertTrue(StockMovement.objects.filter(reference=f"ORD-{order_id}-CANCEL").exists())
        self.assertTrue(AuditLog.objects.filter(action="order.expired", entity_id=str(order_id)).exists())

    def test_expiry_asks_safaricom_first_so_a_lost_callback_still_gets_paid(self):
        order_id, payment = self.start_payment()
        self.age(order_id, payment)
        fake = FakeDaraja()
        fake.query_result = {"ResultCode": 0, "ResultDesc": "ok"}
        expire_stale(client=fake)
        self.assertEqual(Order.objects.get(pk=order_id).status, "paid")

    def test_in_flight_payments_and_fresh_orders_are_left_alone(self):
        fresh_order, fresh_payment = self.start_payment()
        old_order_in_flight, in_flight = self.start_payment()
        self.age(order_id=old_order_in_flight, minutes=60)
        self.age(payment=in_flight, minutes=2)
        expire_stale(client=FakeDaraja(configured=False))
        self.assertEqual(Order.objects.get(pk=fresh_order).status, "pending")
        self.assertEqual(Order.objects.get(pk=old_order_in_flight).status, "pending")
        self.assertEqual(Payment.objects.get(pk=in_flight.pk).status, "pending")

    def test_paid_orders_are_never_expired(self):
        order_id, payment = self.start_payment()
        self.send_callback(callback_body(payment.checkout_request_id))
        self.age(order_id, payment)
        self.assertEqual(expire_stale(client=FakeDaraja(configured=False)), (0, 0))
        self.assertEqual(Order.objects.get(pk=order_id).status, "paid")

    def test_management_command_runs(self):
        order_id, payment = self.start_payment()
        self.age(order_id, payment)
        with patch("payments.services.DarajaClient", return_value=FakeDaraja(configured=False)):
            call_command("expire_unpaid", verbosity=0)
        self.assertEqual(Order.objects.get(pk=order_id).status, "cancelled")


class DarajaClientTests(BaseAPITestCase):
    def client_with_responses(self, push_response):
        token = MagicMock(status_code=200)
        token.json.return_value = {"access_token": "tok-123", "expires_in": "3599"}
        token.raise_for_status.return_value = None
        return DarajaClient(MPESA_TEST), token, push_response

    def response(self, status, body):
        resp = MagicMock(status_code=status)
        resp.json.return_value = body
        return resp

    def test_stk_push_builds_the_request_safaricom_expects(self):
        client, token, _ = self.client_with_responses(None)
        ok = self.response(200, {"ResponseCode": "0", "MerchantRequestID": "m", "CheckoutRequestID": "c"})
        with patch("payments.daraja.requests.get", return_value=token) as get, patch("payments.daraja.requests.post", return_value=ok) as post:
            result = client.stk_push(amount=380, phone="254712345678", reference="ORD-123456789012345", description="Order payment and more")
        self.assertEqual(result["CheckoutRequestID"], "c")
        self.assertEqual(get.call_args.kwargs["auth"], ("key", "secret"))
        self.assertEqual(post.call_args.args[0], "https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest")
        self.assertEqual(post.call_args.kwargs["headers"], {"Authorization": "Bearer tok-123"})
        payload = post.call_args.kwargs["json"]
        self.assertEqual(base64.b64decode(payload["Password"]).decode(), f"174379PASSKEY{payload['Timestamp']}")
        self.assertEqual(len(payload["Timestamp"]), 14)
        self.assertEqual(payload["Amount"], 380)
        self.assertIsInstance(payload["Amount"], int)
        self.assertEqual((payload["PartyA"], payload["PhoneNumber"], payload["PartyB"]), ("254712345678",) * 2 + ("174379",))
        self.assertEqual(payload["CallBackURL"], f"https://api.example.co.ke/api/v1/payments/callback/{SECRET}/")
        self.assertLessEqual(len(payload["AccountReference"]), 12)
        self.assertLessEqual(len(payload["TransactionDesc"]), 13)
        self.assertEqual(payload["TransactionType"], "CustomerPayBillOnline")

    def test_access_token_is_cached(self):
        client, token, _ = self.client_with_responses(None)
        ok = self.response(200, {"ResponseCode": "0", "CheckoutRequestID": "c"})
        with patch("payments.daraja.requests.get", return_value=token) as get, patch("payments.daraja.requests.post", return_value=ok):
            client.stk_push(amount=1, phone="254712345678", reference="R", description="D")
            client.stk_push(amount=1, phone="254712345678", reference="R", description="D")
        self.assertEqual(get.call_count, 1)

    def test_safaricom_rejection_becomes_darajaerror(self):
        client, token, _ = self.client_with_responses(None)
        bad = self.response(400, {"errorCode": "400.002.02", "errorMessage": "Bad Request - Invalid PhoneNumber"})
        with patch("payments.daraja.requests.get", return_value=token), patch("payments.daraja.requests.post", return_value=bad):
            with self.assertRaisesMessage(DarajaError, "Invalid PhoneNumber"):
                client.stk_push(amount=1, phone="254712345678", reference="R", description="D")

    def test_network_problems_become_darajaerror(self):
        client, token, _ = self.client_with_responses(None)
        with patch("payments.daraja.requests.get", return_value=token), patch(
            "payments.daraja.requests.post", side_effect=requests.ConnectionError("boom")
        ):
            with self.assertRaises(DarajaError):
                client.stk_push(amount=1, phone="254712345678", reference="R", description="D")
        with patch("payments.daraja.requests.get", side_effect=requests.Timeout("slow")):
            cache.clear()
            with self.assertRaises(DarajaError):
                client.stk_push(amount=1, phone="254712345678", reference="R", description="D")

    def test_query_distinguishes_done_from_still_processing(self):
        client, token, _ = self.client_with_responses(None)
        done = self.response(200, {"ResultCode": "0", "ResultDesc": "ok"})
        busy = self.response(500, {"errorCode": "500.001.1001", "errorMessage": "The transaction is being processed"})
        with patch("payments.daraja.requests.get", return_value=token):
            with patch("payments.daraja.requests.post", return_value=done):
                self.assertEqual(client.stk_query("c")["ResultCode"], 0)
            with patch("payments.daraja.requests.post", return_value=busy):
                self.assertIsNone(client.stk_query("c")["ResultCode"])

    def test_configured_requires_every_setting(self):
        self.assertTrue(DarajaClient(MPESA_TEST).configured)
        for key in MPESA_TEST:
            if key == "ENV":
                continue
            self.assertFalse(DarajaClient({**MPESA_TEST, key: ""}).configured, key)
