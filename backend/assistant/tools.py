"""Read-only tools the assistant can call.

Authorization lives HERE, keyed on the requesting user. The model only picks a
tool and arguments; it can never widen what the user is allowed to see.
Customers and anonymous visitors get public data only (no cost price, no exact stock).
"""
from datetime import timedelta

from django.db.models import Q, Sum
from django.utils import timezone

from analytics import services as analytics
from catalog.models import Product
from orders.models import Order
from payments.models import Payment

MAX_RESULTS = 8


def _is_team(user) -> bool:
    return bool(user and user.is_authenticated and user.role in ("staff", "manager", "admin"))


def _is_manager(user) -> bool:
    return bool(user and user.is_authenticated and user.role in ("manager", "admin"))


def _availability(p) -> str:
    if p.stock_on_hand <= 0:
        return "out of stock"
    return "low stock" if p.stock_on_hand <= p.reorder_level else "in stock"


def _public_product(p):
    return {"sku": p.sku, "name": p.name, "category": p.category.name, "price_kes": str(p.price), "availability": _availability(p)}


def search_products(user, query: str = "", category: str = ""):
    qs = Product.objects.filter(is_active=True).select_related("category")
    for word in (query or "").split()[:5]:
        qs = qs.filter(Q(name__icontains=word) | Q(sku__icontains=word) | Q(category__name__icontains=word))
    if category:
        qs = qs.filter(category__name__icontains=category)
    qs = qs.order_by("name")[:MAX_RESULTS]
    return {"products": [_public_product(p) for p in qs]}


def get_product(user, sku: str):
    p = Product.objects.filter(is_active=True, sku__iexact=(sku or "").strip()).select_related("category").first()
    if not p:
        return {"error": "No product with that SKU."}
    return _public_product(p)


def my_orders(user, limit: int = 5):
    if not (user and user.is_authenticated):
        return {"error": "login_required"}
    limit = max(1, min(int(limit or 5), MAX_RESULTS))
    orders = Order.objects.filter(customer=user).order_by("-created_at")[:limit]
    return {"orders": [{"reference": o.reference, "status": o.status, "total_kes": str(o.total), "placed": o.created_at.date().isoformat()} for o in orders]}


def order_status(user, reference: str):
    if not (user and user.is_authenticated):
        return {"error": "login_required"}
    digits = "".join(ch for ch in str(reference) if ch.isdigit())
    if not digits:
        return {"error": "Give an order reference such as ORD-12."}
    qs = Order.objects.filter(pk=int(digits[:12]))
    if not _is_team(user):
        qs = qs.filter(customer=user)  # customers only ever see their own orders
    o = qs.prefetch_related("items__product").first()
    if not o:
        return {"error": "No order with that reference on your account."}
    return {
        "reference": o.reference, "status": o.status, "total_kes": str(o.total),
        "items": [{"name": i.product.name, "quantity": i.quantity} for i in o.items.all()],
    }


def low_stock(user, limit: int = 8):
    limit = max(1, min(int(limit or 8), 20))
    rows = [p for p in Product.objects.filter(is_active=True).order_by("stock_on_hand") if p.is_low_stock][:limit]
    return {"products": [{"sku": p.sku, "name": p.name, "on_hand": p.stock_on_hand, "reorder_level": p.reorder_level} for p in rows]}


def sales_summary(user, days: int = 30):
    days = max(7, min(int(days or 30), 365))
    k = analytics.build_overview(days)["kpis"]
    return {"days": days, **{name: {"value": v["value"], "change_pct": v["change_pct"]} for name, v in k.items()}}


def top_sellers(user, days: int = 30):
    days = max(7, min(int(days or 30), 365))
    top = analytics.build_overview(days)["top_products"][:5]
    return {"days": days, "products": [{k: p[k] for k in ("sku", "name", "units", "revenue") if k in p} for p in top]}


def payments_needing_review(user):
    qs = Payment.objects.filter(needs_review=True).select_related("order").order_by("-id")[:MAX_RESULTS]
    return {"payments": [{"order": p.order.reference, "status": p.status} for p in qs]}


def _schema(name, description, props=None, required=()):
    return {"name": name, "description": description, "input_schema": {"type": "object", "properties": props or {}, "required": list(required)}}


# name -> (callable, minimum audience, schema)
REGISTRY = {
    "search_products": (search_products, "public", _schema("search_products", "Search the shop catalogue by words in the name, SKU or category.", {"query": {"type": "string"}, "category": {"type": "string"}})),
    "get_product": (get_product, "public", _schema("get_product", "Price and availability for one product by SKU.", {"sku": {"type": "string"}}, ["sku"])),
    "my_orders": (my_orders, "customer", _schema("my_orders", "The signed-in person's recent orders.", {"limit": {"type": "integer"}})),
    "order_status": (order_status, "customer", _schema("order_status", "Status and items of one order, by reference like ORD-12.", {"reference": {"type": "string"}}, ["reference"])),
    "low_stock": (low_stock, "team", _schema("low_stock", "Products at or below their reorder level.", {"limit": {"type": "integer"}})),
    "payments_needing_review": (payments_needing_review, "team", _schema("payments_needing_review", "M-Pesa payments flagged for manual review.")),
    "sales_summary": (sales_summary, "manager", _schema("sales_summary", "Revenue, orders, units, average order value and estimated margin, with change vs the previous period.", {"days": {"type": "integer"}})),
    "top_sellers": (top_sellers, "manager", _schema("top_sellers", "Best-selling products by revenue.", {"days": {"type": "integer"}})),
}


def allowed(user) -> set:
    names = {n for n, (_, level, _s) in REGISTRY.items() if level == "public"}
    if user and user.is_authenticated:
        names |= {n for n, (_, level, _s) in REGISTRY.items() if level == "customer"}
    if _is_team(user):
        names |= {n for n, (_, level, _s) in REGISTRY.items() if level == "team"}
    if _is_manager(user):
        names |= {n for n, (_, level, _s) in REGISTRY.items() if level == "manager"}
    return names


def schemas_for(user):
    ok = allowed(user)
    return [REGISTRY[n][2] for n in REGISTRY if n in ok]


def run_tool(user, name: str, args) -> dict:
    """Execute a tool the model asked for, re-checking permission and swallowing bad arguments."""
    if name not in allowed(user):
        return {"error": "That information isn't available to this account."}
    if not isinstance(args, dict):
        args = {}
    fn = REGISTRY[name][0]
    allowed_keys = set(REGISTRY[name][2]["input_schema"]["properties"])
    try:
        return fn(user, **{k: v for k, v in args.items() if k in allowed_keys})
    except (TypeError, ValueError):
        return {"error": "Those arguments were not valid."}
