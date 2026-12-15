"""Read-only analytics over paid orders and the stock ledger.

Everything is aggregated in the database (a fixed number of queries however many orders exist). Revenue counts
orders that are paid or fulfilled. Margin is an estimate: it uses each product's *current* cost price, because
order lines freeze the selling price but not the cost.
"""
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from django.db.models import Count, DecimalField, ExpressionWrapper, F, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone

from catalog.models import Product
from orders.models import Order, OrderItem

PAID = [Order.Status.PAID, Order.Status.FULFILLED]
MONEY = DecimalField(max_digits=16, decimal_places=2)
LINE_REVENUE = ExpressionWrapper(F("quantity") * F("unit_price"), output_field=MONEY)
LINE_COST = ExpressionWrapper(F("quantity") * F("product__cost_price"), output_field=MONEY)
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
ZERO = Decimal("0.00")
FORECAST_DAYS = 14


def _bounds(start: date, end: date):
    """[start 00:00, end+1 00:00) in the shop's time zone, so a 'day' means a Nairobi day."""
    tz = timezone.get_current_timezone()
    return (
        timezone.make_aware(datetime.combine(start, time.min), tz),
        timezone.make_aware(datetime.combine(end + timedelta(days=1), time.min), tz),
    )


def _items(start: date, end: date):
    lo, hi = _bounds(start, end)
    return OrderItem.objects.filter(order__status__in=PAID, order__created_at__gte=lo, order__created_at__lt=hi)


def _orders(start: date, end: date):
    lo, hi = _bounds(start, end)
    return Order.objects.filter(status__in=PAID, created_at__gte=lo, created_at__lt=hi)


def _pct_change(now, before):
    if not before:
        return None
    return round(float((Decimal(now) - Decimal(before)) / Decimal(before) * 100), 1)


def _period_totals(start: date, end: date):
    orders = _orders(start, end).aggregate(revenue=Sum("total"), orders=Count("id"))
    lines = _items(start, end).aggregate(units=Sum("quantity"), cost=Sum(LINE_COST), sales=Sum(LINE_REVENUE))
    revenue = orders["revenue"] or ZERO
    count = orders["orders"] or 0
    sales, cost = lines["sales"] or ZERO, lines["cost"] or ZERO
    return {
        "revenue": revenue,
        "orders": count,
        "units": lines["units"] or 0,
        "average_order_value": (revenue / count).quantize(Decimal("0.01")) if count else ZERO,
        "estimated_margin_pct": round(float((sales - cost) / sales * 100), 1) if sales else None,
    }


def _daily(start: date, end: date):
    revenue = {r["day"]: r for r in _orders(start, end).annotate(day=TruncDate("created_at")).values("day").annotate(revenue=Sum("total"), orders=Count("id"))}
    units = {r["day"]: r["units"] for r in _items(start, end).annotate(day=TruncDate("order__created_at")).values("day").annotate(units=Sum("quantity"))}
    series = []
    for offset in range((end - start).days + 1):
        day = start + timedelta(days=offset)
        row = revenue.get(day)
        series.append({
            "date": day,
            "revenue": (row["revenue"] if row else ZERO) or ZERO,
            "orders": row["orders"] if row else 0,
            "units": units.get(day, 0) or 0,
        })
    # Smooth out the week's rhythm with a trailing 7-day average.
    for i, point in enumerate(series):
        window = series[max(0, i - 6): i + 1]
        point["revenue_avg7"] = (sum((p["revenue"] for p in window), ZERO) / len(window)).quantize(Decimal("0.01"))
    return series


def _baseline_forecast(series, end: date):
    """Seasonal-naive baseline: each day is the average of the same weekday over the last four weeks.

    It is the bar the machine-learning model has to beat, not a replacement for it.
    """
    by_weekday = defaultdict(list)
    for point in series[-28:]:
        by_weekday[point["date"].weekday()].append(point["revenue"])
    out = []
    for offset in range(1, FORECAST_DAYS + 1):
        day = end + timedelta(days=offset)
        values = by_weekday.get(day.weekday()) or [ZERO]
        out.append({"date": day, "revenue": (sum(values, ZERO) / len(values)).quantize(Decimal("0.01"))})
    return out


def _weekday_profile(series):
    totals, days = defaultdict(lambda: ZERO), defaultdict(int)
    for point in series:
        w = point["date"].weekday()
        totals[w] += point["revenue"]
        days[w] += 1
    return [
        {"weekday": w, "label": WEEKDAYS[w], "average_revenue": (totals[w] / days[w]).quantize(Decimal("0.01")) if days[w] else ZERO}
        for w in range(7)
    ]


def _products(start: date, end: date):
    rows = (
        _items(start, end)
        .values("product_id", "product__sku", "product__name", "product__category__name")
        .annotate(revenue=Sum(LINE_REVENUE), units=Sum("quantity"), cost=Sum(LINE_COST))
        .order_by("-revenue")
    )
    return [
        {
            "product_id": r["product_id"], "sku": r["product__sku"], "name": r["product__name"], "category": r["product__category__name"],
            "revenue": r["revenue"] or ZERO, "units": r["units"] or 0, "estimated_margin": (r["revenue"] or ZERO) - (r["cost"] or ZERO),
        }
        for r in rows
    ]


def _categories(products):
    total = sum((p["revenue"] for p in products), ZERO)
    grouped = defaultdict(lambda: {"revenue": ZERO, "units": 0})
    for p in products:
        grouped[p["category"]]["revenue"] += p["revenue"]
        grouped[p["category"]]["units"] += p["units"]
    rows = [
        {"name": name, "revenue": g["revenue"], "units": g["units"], "share_pct": round(float(g["revenue"] / total * 100), 1) if total else 0.0}
        for name, g in grouped.items()
    ]
    return sorted(rows, key=lambda r: r["revenue"], reverse=True)


def _abc(products):
    """Pareto classes: A makes the first 80% of revenue, B the next 15%, C the last 5%."""
    total = sum((p["revenue"] for p in products), ZERO)
    classes = {"A": {"products": 0, "revenue": ZERO}, "B": {"products": 0, "revenue": ZERO}, "C": {"products": 0, "revenue": ZERO}}
    running = ZERO
    for p in products:  # already sorted by revenue, high to low
        before = running / total if total else Decimal(1)
        label = "A" if before < Decimal("0.80") else "B" if before < Decimal("0.95") else "C"
        classes[label]["products"] += 1
        classes[label]["revenue"] += p["revenue"]
        running += p["revenue"]
    return [
        {"class": k, "products": v["products"], "revenue": v["revenue"], "share_pct": round(float(v["revenue"] / total * 100), 1) if total else 0.0}
        for k, v in classes.items()
    ]


def _inventory_health(today: date):
    """How many days each product's stock will last at its recent selling pace, against its supplier lead time."""
    since = today - timedelta(days=29)
    sold = {r["product_id"]: r["units"] for r in _items(since, today).values("product_id").annotate(units=Sum("quantity"))}
    recent = today - timedelta(days=59)
    sold_60 = {r["product_id"] for r in _items(recent, today).values("product_id").distinct()}
    rows, counts = [], {"stockout_risk": 0, "healthy": 0, "overstock": 0, "no_recent_sales": 0}
    for p in Product.objects.filter(is_active=True).only("id", "sku", "name", "stock_on_hand", "lead_time_days", "cost_price"):
        daily = Decimal(sold.get(p.id, 0)) / Decimal(30)
        cover = (Decimal(p.stock_on_hand) / daily) if daily else None
        if p.stock_on_hand > 0 and p.id not in sold_60:
            status = "no_recent_sales"
        elif cover is not None and cover < p.lead_time_days:
            status = "stockout_risk"
        elif cover is not None and cover > 90:
            status = "overstock"
        else:
            status = "healthy"
        counts[status] += 1
        rows.append({
            "product_id": p.id, "sku": p.sku, "name": p.name, "stock_on_hand": p.stock_on_hand, "lead_time_days": p.lead_time_days,
            "units_per_day": round(float(daily), 2), "days_of_cover": round(float(cover), 1) if cover is not None else None,
            "stock_value_at_cost": p.stock_on_hand * p.cost_price, "status": status,
        })
    risk = sorted((r for r in rows if r["status"] == "stockout_risk"), key=lambda r: r["days_of_cover"])[:10]
    tied_up = sorted((r for r in rows if r["status"] in ("overstock", "no_recent_sales")), key=lambda r: r["stock_value_at_cost"], reverse=True)[:10]
    return {"counts": counts, "at_risk": risk, "tied_up_cash": tied_up}


def build_overview(days: int):
    today = timezone.localdate()
    start = today - timedelta(days=days - 1)
    prev_end, prev_start = start - timedelta(days=1), start - timedelta(days=days)
    now, before = _period_totals(start, today), _period_totals(prev_start, prev_end)
    series = _daily(start, today)
    products = _products(start, today)
    kpis = {name: {"value": now[name], "previous": before[name], "change_pct": _pct_change(now[name], before[name]) if name != "estimated_margin_pct" else None}
            for name in ("revenue", "orders", "units", "average_order_value")}
    kpis["estimated_margin_pct"] = {"value": now["estimated_margin_pct"], "previous": before["estimated_margin_pct"], "change_pct": None}
    return {
        "days": days,
        "start": start,
        "end": today,
        "kpis": kpis,
        "daily": series,
        "forecast": _baseline_forecast(series, today),
        "weekday": _weekday_profile(series),
        "categories": _categories(products),
        "top_products": products[:10],
        "abc": _abc(products),
        "inventory": _inventory_health(today),
    }


def export_rows(dataset: str, days: int):
    today = timezone.localdate()
    start = today - timedelta(days=days - 1)
    if dataset == "daily":
        header = ["date", "revenue_ksh", "orders", "units"]
        rows = [[p["date"].isoformat(), p["revenue"], p["orders"], p["units"]] for p in _daily(start, today)]
    else:
        header = ["sku", "name", "category", "units", "revenue_ksh", "estimated_margin_ksh"]
        rows = [[p["sku"], p["name"], p["category"], p["units"], p["revenue"], p["estimated_margin"]] for p in _products(start, today)]
    return header, rows
