from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone


class Payment(models.Model):
    """One M-Pesa STK Push attempt for an order."""

    class Status(models.TextChoices):
        INITIATED = "initiated", "Initiated"  # row written, Safaricom not yet confirmed the push
        PENDING = "pending", "Waiting for the customer"
        SUCCESS = "success", "Paid"
        FAILED = "failed", "Failed"
        CANCELLED = "cancelled", "Cancelled by customer"
        TIMEOUT = "timeout", "Timed out"

    order = models.ForeignKey("orders.Order", on_delete=models.PROTECT, related_name="payments")
    phone = models.CharField(max_length=12)
    amount = models.PositiveIntegerField(help_text="Whole Kenya shillings, as M-Pesa requires.")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.INITIATED)
    merchant_request_id = models.CharField(max_length=64, blank=True)
    checkout_request_id = models.CharField(max_length=64, null=True, blank=True, unique=True)
    mpesa_receipt = models.CharField(max_length=20, blank=True)
    result_code = models.IntegerField(null=True, blank=True)
    result_desc = models.CharField(max_length=255, blank=True)
    # Money arrived but the order could not be marked paid (cancelled meanwhile, or amount differs).
    needs_review = models.BooleanField(default=False)
    raw_callback = models.JSONField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="payments"
    )
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["order", "-created_at"]),
            models.Index(fields=["status", "created_at"]),
            models.Index(fields=["created_at"]),
            models.Index(fields=["needs_review"]),
        ]
        constraints = [
            # An order can be paid for successfully only once.
            models.UniqueConstraint(
                fields=["order"], condition=Q(status="success", needs_review=False), name="one_good_payment_per_order"
            ),
        ]

    def __str__(self):
        return f"Payment {self.pk} for order {self.order_id} ({self.status})"

    @property
    def is_final(self):
        return self.status in (self.Status.SUCCESS, self.Status.FAILED, self.Status.CANCELLED, self.Status.TIMEOUT)
