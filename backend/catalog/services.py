from django.db import transaction
from rest_framework.exceptions import APIException

from .models import Product, StockMovement


class InsufficientStock(APIException):
    status_code = 409
    default_code = "insufficient_stock"

    def __init__(self, product, requested, available):
        super().__init__(
            detail={
                "detail": f"Insufficient stock for {product.sku}: requested {requested}, available {available}.",
                "sku": product.sku,
                "requested": requested,
                "available": available,
            }
        )


def apply_stock_change(*, product, delta, reason, user=None, note="", reference=""):
    """Change a product's stock and write the matching ledger row in one transaction.

    The product row is locked first, so two simultaneous orders cannot both take the last unit.
    Raises InsufficientStock (HTTP 409) if the result would be negative.
    """
    if delta == 0:
        raise ValueError("A stock change must be non-zero.")
    with transaction.atomic():
        locked = Product.objects.select_for_update().get(pk=product.pk)
        new_balance = locked.stock_on_hand + delta
        if new_balance < 0:
            raise InsufficientStock(locked, requested=-delta, available=locked.stock_on_hand)
        locked.stock_on_hand = new_balance
        locked.save(update_fields=["stock_on_hand", "updated_at"])
        return StockMovement.objects.create(
            product=locked,
            quantity=delta,
            balance_after=new_balance,
            reason=reason,
            reference=reference,
            note=note,
            created_by=user if getattr(user, "pk", None) else None,
        )
