"""One signed-in person's own purchase analytics: what they spent, on what, and what is happening to their orders.

Every query is scoped to ``customer=user`` and runs a fixed number of times however many orders exist.
Spending counts orders that are paid or fulfilled, the same rule the shop-wide analytics use.
"""
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from django.db.models import Count, Sum
from django.utils import timezone

from orders.models import Order, OrderItem
from payments.models import Payment

from .services import LINE_REVENUE, PAID, ZERO, _bounds, _pct_change

MONTHS = 6
ACTIVITY_LIMIT = 12
MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def _month_start(day: date, back: int) -> date:
    index = day.year * 12 + (day.month - 1) - back
    return date(index // 12, index % 12 + 1, 1)


def _spent_between(user, start: date, end: date):
    lo, hi = _bounds(start, end)
    return Order.objects.filter(customer=user, status__in=PAID, created_at__gte=lo, created_at__lt=hi)


def _monthly(user, today: date):
    first = _month_start(today, MONTHS - 1)
    lo, _ = _bounds(first, first)
    totals = defaultdict(lambda: ZERO)
    orders = defaultdict(int)
    local = timezone.get_current_timezone()
    for created, total in Order.objects.filter(customer=user, status__in=PAID, created_at__gte=lo).values_list("created_at", "total"):
        when = timezone.localtime(created, local)
        totals[(when.year, when.month)] += total
        orders[(when.year, when.month)] += 1
    out = []
    for back in range(MONTHS - 1, -1, -1):
        month = _month_start(today, back)
        key = (month.year, month.month)
        out.append({"month": f"{month.year}-{month.month:02d}", "label": MONTH_LABELS[month.month - 1], "spent": totals[key], "orders": orders[key]})
    return out


def _activity(user):
    """Newest-first events from the person's orders and M-Pesa payments, built from two small queries."""
    events = []
    for o in Order.objects.filter(customer=user).order_by("-created_at", "-id")[:ACTIVITY_LIMIT]:
        events.append({"kind": "order_placed", "at": o.created_at, "order_id": o.id, "reference": o.reference, "amount": o.total})
        if o.status != Order.Status.PENDING and o.updated_at > o.created_at:
            events.append({"kind": f"order_{o.status}", "at": o.updated_at, "order_id": o.id, "reference": o.reference, "amount": o.total})
    for p in Payment.objects.filter(order__customer=user).exclude(status=Payment.Status.INITIATED).select_related("order").order_by("-created_at", "-id")[:ACTIVITY_LIMIT]:
        kind = {"success": "payment_success", "pending": "payment_pending"}.get(p.status, "payment_failed")
        events.append({"kind": kind, "at": p.updated_at, "order_id": p.order_id, "reference": p.order.reference, "amount": Decimal(p.amount)})
    events.sort(key=lambda e: e["at"], reverse=True)
    return events[:ACTIVITY_LIMIT]


def build_personal(user, days: int):
    today = timezone.localdate()
    start = today - timedelta(days=days - 1)
    prev_end = start - timedelta(days=1)
    prev_start = prev_end - timedelta(days=days - 1)

    now = _spent_between(user, start, today).aggregate(spent=Sum("total"), orders=Count("id"))
    before = _spent_between(user, prev_start, prev_end).aggregate(spent=Sum("total"))
    spent, count = now["spent"] or ZERO, now["orders"] or 0

    lo, hi = _bounds(start, today)
    window = Order.objects.filter(customer=user, created_at__gte=lo, created_at__lt=hi)
    by_status = {r["status"]: r for r in window.values("status").annotate(n=Count("id"), total=Sum("total"))}
    open_orders = by_status.get(Order.Status.PENDING, {"n": 0, "total": ZERO})

    lines = OrderItem.objects.filter(order__customer=user, order__status__in=PAID, order__created_at__gte=lo, order__created_at__lt=hi)
    units = lines.aggregate(units=Sum("quantity"))["units"] or 0
    products = list(
        lines.values("product_id", "product__name", "product__category__name")
        .annotate(spent=Sum(LINE_REVENUE), units=Sum("quantity"))
        .order_by("-spent")
    )
    categories = defaultdict(lambda: {"spent": ZERO, "units": 0})
    for p in products:
        categories[p["product__category__name"]]["spent"] += p["spent"] or ZERO
        categories[p["product__category__name"]]["units"] += p["units"] or 0
    total_lines = sum((c["spent"] for c in categories.values()), ZERO)

    return {
        "days": days,
        "start": start,
        "end": today,
        "kpis": {
            "spent": spent,
            "previous_spent": before["spent"] or ZERO,
            "change_pct": _pct_change(spent, before["spent"] or ZERO),
            "orders": count,
            "units": units,
            "average_order": (spent / count).quantize(Decimal("0.01")) if count else ZERO,
            "open_orders": open_orders["n"],
            "open_total": open_orders["total"] or ZERO,
            "cancelled_orders": by_status.get(Order.Status.CANCELLED, {"n": 0})["n"],
        },
        "monthly": _monthly(user, today),
        "status": [{"status": s, "label": label, "count": by_status.get(s, {"n": 0})["n"]} for s, label in Order.Status.choices],
        "top_products": [
            {"product_id": p["product_id"], "name": p["product__name"], "units": p["units"] or 0, "spent": p["spent"] or ZERO}
            for p in products[:5]
        ],
        "categories": sorted(
            (
                {"name": n, "spent": c["spent"], "units": c["units"], "share_pct": round(float(c["spent"] / total_lines * 100), 1) if total_lines else 0.0}
                for n, c in categories.items()
            ),
            key=lambda r: r["spent"],
            reverse=True,
        ),
        "activity": _activity(user),
    }
