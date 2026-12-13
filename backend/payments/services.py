from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import APIException, ValidationError

from audit.services import record
from orders.models import Order
from orders.services import change_status

from .daraja import DarajaClient, DarajaError
from .models import Payment

# A second prompt within this window would double-charge a customer who is still typing their PIN.
DUPLICATE_PUSH_WINDOW = timedelta(seconds=90)

RESULT_CANCELLED = 1032  # customer dismissed the prompt
RESULT_TIMEOUT = 1037  # prompt expired on the phone


class PaymentsNotConfigured(APIException):
    status_code = 503
    default_detail = "M-Pesa payments are not available right now."
    default_code = "payments_not_configured"


class PaymentGatewayError(APIException):
    status_code = 502
    default_detail = "M-Pesa could not start the payment. Please try again."
    default_code = "payment_gateway_error"


class PaymentInProgress(APIException):
    status_code = 409
    default_detail = "A payment prompt was just sent for this order. Complete it on your phone or wait a minute."
    default_code = "payment_in_progress"


class InvalidCallback(Exception):
    pass


def _whole_shillings(total):
    if total != total.to_integral_value():
        raise ValidationError({"order": ["M-Pesa accepts whole shillings only; this order total has cents."]})
    amount = int(total)
    if amount < 1:
        raise ValidationError({"order": ["Order total must be at least KES 1."]})
    return amount


def initiate_payment(*, order, phone, user, request=None, client=None):
    """Send an STK Push for a pending order and record the attempt."""
    client = client or DarajaClient()
    if not client.configured:
        raise PaymentsNotConfigured()

    phone = phone or order.phone
    if not phone:
        raise ValidationError({"phone": ["An M-Pesa phone number is required."]})

    # Step 1: write the attempt under a lock so two simultaneous taps cannot both send a prompt.
    with transaction.atomic():
        locked = Order.objects.select_for_update().get(pk=order.pk)
        if locked.status != Order.Status.PENDING:
            raise ValidationError({"order": [f"Only pending orders can be paid; this one is {locked.status}."]})
        amount = _whole_shillings(locked.total)
        recent = Payment.objects.filter(
            order=locked,
            status__in=[Payment.Status.INITIATED, Payment.Status.PENDING],
            created_at__gte=timezone.now() - DUPLICATE_PUSH_WINDOW,
        )
        if recent.exists():
            raise PaymentInProgress()
        payment = Payment.objects.create(order=locked, phone=phone, amount=amount, created_by=user)

    # Step 2: call Safaricom outside the transaction, so a slow network does not hold database locks.
    try:
        data = client.stk_push(amount=amount, phone=phone, reference=locked.reference, description="Order payment")
    except DarajaError as exc:
        payment.status = Payment.Status.FAILED
        payment.result_desc = str(exc)[:255]
        payment.save(update_fields=["status", "result_desc", "updated_at"])
        record(user, "payment.initiate_failed", "payment", payment.pk, request=request, order=locked.pk, reason=str(exc))
        raise PaymentGatewayError() from exc

    payment.status = Payment.Status.PENDING
    payment.merchant_request_id = data.get("MerchantRequestID", "")
    payment.checkout_request_id = data.get("CheckoutRequestID")
    payment.save(update_fields=["status", "merchant_request_id", "checkout_request_id", "updated_at"])
    record(user, "payment.initiate", "payment", payment.pk, request=request, order=locked.pk, amount=amount)
    return payment


def _finalise(payment, *, status, result_code, result_desc, receipt="", callback=None, paid_amount=None):
    """Apply a final result to a payment and, on success, to its order. Caller holds the payment lock."""
    payment.status = status
    payment.result_code = result_code
    payment.result_desc = (result_desc or "")[:255]
    payment.mpesa_receipt = receipt or payment.mpesa_receipt
    if callback is not None:
        payment.raw_callback = callback

    if status == Payment.Status.SUCCESS:
        order = Order.objects.select_for_update().get(pk=payment.order_id)
        amount_ok = paid_amount is None or paid_amount == Decimal(payment.amount)
        if order.status == Order.Status.PENDING and amount_ok:
            change_status(order=order, new_status=Order.Status.PAID, actor=None)
            record(None, "payment.success", "payment", payment.pk, order=order.pk, receipt=payment.mpesa_receipt)
        else:
            # Real money arrived that the order cannot absorb: keep the evidence and flag it for a person.
            payment.needs_review = True
            reason = "amount_mismatch" if not amount_ok else f"order_{order.status}"
            record(
                None, "payment.needs_review", "payment", payment.pk,
                order=order.pk, reason=reason, receipt=payment.mpesa_receipt, paid=paid_amount,
            )
    else:
        record(None, f"payment.{status}", "payment", payment.pk, order=payment.order_id, result_code=result_code)
    payment.save()


def _status_for_code(code):
    if code == 0:
        return Payment.Status.SUCCESS
    if code == RESULT_CANCELLED:
        return Payment.Status.CANCELLED
    if code == RESULT_TIMEOUT:
        return Payment.Status.TIMEOUT
    return Payment.Status.FAILED


def handle_callback(body):
    """Process Safaricom's result for an STK Push. Safe to call twice with the same payload."""
    try:
        callback = body["Body"]["stkCallback"]
        checkout_id = callback["CheckoutRequestID"]
        code = int(callback["ResultCode"])
    except (KeyError, TypeError, ValueError) as exc:
        raise InvalidCallback("Unexpected callback shape.") from exc

    receipt, paid_amount = "", None
    items = (callback.get("CallbackMetadata") or {}).get("Item") or []
    for item in items:
        if item.get("Name") == "MpesaReceiptNumber":
            receipt = str(item.get("Value", ""))[:20]
        elif item.get("Name") == "Amount":
            try:
                paid_amount = Decimal(str(item.get("Value")))
            except (InvalidOperation, TypeError):
                paid_amount = Decimal("-1")

    with transaction.atomic():
        payment = Payment.objects.select_for_update().filter(checkout_request_id=checkout_id).first()
        if payment is None or payment.is_final:
            return payment  # unknown id or a repeat delivery: acknowledge and do nothing
        _finalise(
            payment, status=_status_for_code(code), result_code=code, result_desc=callback.get("ResultDesc", ""),
            receipt=receipt, callback=body, paid_amount=paid_amount if code == 0 else None,
        )
    return payment


def refresh_payment(payment, client=None):
    """Ask Safaricom for the outcome when the callback never arrived."""
    if payment.is_final or not payment.checkout_request_id:
        return payment
    client = client or DarajaClient()
    if not client.configured:
        raise PaymentsNotConfigured()
    try:
        result = client.stk_query(payment.checkout_request_id)
    except DarajaError as exc:
        raise PaymentGatewayError() from exc
    if result["ResultCode"] is None:
        return payment
    with transaction.atomic():
        locked = Payment.objects.select_for_update().get(pk=payment.pk)
        if not locked.is_final:
            _finalise(
                locked, status=_status_for_code(result["ResultCode"]),
                result_code=result["ResultCode"], result_desc=result["ResultDesc"],
            )
    payment.refresh_from_db()
    return payment


def expire_stale(*, payment_minutes=10, order_minutes=30, client=None, now=None):
    """Close payments that never completed, then cancel unpaid orders so their stock is freed.

    Returns (payments_closed, orders_cancelled). Run it every few minutes from a scheduler.
    """
    now = now or timezone.now()
    client = client or DarajaClient()
    closed = 0
    stale = Payment.objects.filter(
        status__in=[Payment.Status.INITIATED, Payment.Status.PENDING],
        created_at__lte=now - timedelta(minutes=payment_minutes),
    )
    for payment in stale:
        try:
            refresh_payment(payment, client=client)  # Safaricom may know the answer even if the callback was lost
        except (PaymentsNotConfigured, PaymentGatewayError):
            pass
        payment.refresh_from_db()
        if not payment.is_final:
            with transaction.atomic():
                locked = Payment.objects.select_for_update().get(pk=payment.pk)
                if not locked.is_final:
                    _finalise(locked, status=Payment.Status.TIMEOUT, result_code=None, result_desc="No response from M-Pesa.")
        closed += 1

    cancelled = 0
    unpaid = (
        Order.objects.filter(status=Order.Status.PENDING, created_at__lte=now - timedelta(minutes=order_minutes))
        .exclude(pk__in=Payment.objects.filter(status__in=[Payment.Status.INITIATED, Payment.Status.PENDING]).values("order"))
        .exclude(pk__in=Payment.objects.filter(status=Payment.Status.SUCCESS).values("order"))
    )
    for order in unpaid:
        change_status(order=order, new_status=Order.Status.CANCELLED, actor=None)
        record(None, "order.expired", "order", order.pk, minutes=order_minutes)
        cancelled += 1
    return closed, cancelled
