from decimal import Decimal

from django.db import transaction
from rest_framework.exceptions import ValidationError

from audit.services import record
from catalog.models import Product, StockMovement
from catalog.services import apply_stock_change

from .models import Order, OrderItem

ALLOWED_TRANSITIONS = {
    Order.Status.PENDING: {Order.Status.PAID, Order.Status.CANCELLED},
    Order.Status.PAID: {Order.Status.FULFILLED, Order.Status.CANCELLED},
    Order.Status.FULFILLED: set(),
    Order.Status.CANCELLED: set(),
}


def place_order(*, customer, items, phone="", note="", request=None):
    """Create an order and take its stock in one transaction.

    `items` is a list of {"product": Product, "quantity": int}. Repeated products are merged.
    If any line is short of stock, InsufficientStock (HTTP 409) is raised and nothing is saved.
    """
    wanted = {}
    for item in items:
        pk = item["product"].pk
        wanted[pk] = wanted.get(pk, 0) + item["quantity"]

    with transaction.atomic():
        products = {p.pk: p for p in Product.objects.filter(pk__in=wanted, is_active=True)}
        if len(products) != len(wanted):
            raise ValidationError({"items": ["One or more products are no longer available."]})

        order = Order.objects.create(customer=customer, phone=phone, note=note)
        total = Decimal("0")
        lines = []
        # Lock products in a fixed order so two orders touching the same items cannot deadlock.
        for pk in sorted(wanted):
            quantity = wanted[pk]
            movement = apply_stock_change(
                product=products[pk],
                delta=-quantity,
                reason=StockMovement.Reason.SALE,
                user=customer,
                reference=order.reference,
            )
            price = movement.product.price
            lines.append(OrderItem(order=order, product=products[pk], quantity=quantity, unit_price=price))
            total += price * quantity
        OrderItem.objects.bulk_create(lines)
        order.total = total
        order.save(update_fields=["total", "updated_at"])
        record(customer, "order.create", "order", order.pk, request=request, total=total, lines=len(lines))
    return order


def change_status(*, order, new_status, actor, request=None):
    """Move an order along its lifecycle. Cancelling puts the stock back."""
    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=order.pk)
        if new_status not in ALLOWED_TRANSITIONS[order.status]:
            raise ValidationError({"status": [f"An order that is {order.status} cannot become {new_status}."]})
        if new_status == Order.Status.CANCELLED:
            for item in order.items.select_related("product").order_by("product_id"):
                apply_stock_change(
                    product=item.product,
                    delta=item.quantity,
                    reason=StockMovement.Reason.RETURN,
                    user=actor,
                    note="Order cancelled",
                    reference=f"{order.reference}-CANCEL",
                )
        previous = order.status
        order.status = new_status
        order.save(update_fields=["status", "updated_at"])
        record(
            actor, f"order.{new_status}", "order", order.pk, request=request,
            previous_status=previous,
        )
    return order
