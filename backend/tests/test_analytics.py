import csv
import io
from datetime import timedelta
from decimal import Decimal

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from analytics import services
from catalog.models import StockMovement
from catalog.services import apply_stock_change
from orders.models import Order, OrderItem

from .base import API, BaseAPITestCase

OVERVIEW = f"{API}/analytics/overview/"
EXPORT = f"{API}/analytics/export/"


class AnalyticsTests(BaseAPITestCase):
    def sell(self, product, qty, status=Order.Status.PAID, days_ago=0, price=None):
        price = Decimal(price or product.price)
        when = timezone.now() - timedelta(days=days_ago, hours=1)
        order = Order.objects.create(customer=self.customer, status=status, total=price * qty, created_at=when)
        OrderItem.objects.create(order=order, product=product, quantity=qty, unit_price=price)
        return order

    def overview(self, days=30, user=None):
        return self.act_as(user or self.manager).get(OVERVIEW, {"days": days})

    # ---- access ----
    def test_only_managers_and_admins_can_open_analytics(self):
        self.assertEqual(self.client.get(OVERVIEW).status_code, 401)
        for user in (self.customer, self.staff):
            self.assertEqual(self.act_as(user).get(OVERVIEW).status_code, 403)
            self.assertEqual(self.act_as(user).get(EXPORT).status_code, 403)
        for user in (self.manager, self.admin):
            self.assertEqual(self.act_as(user).get(OVERVIEW).status_code, 200)

    def test_days_must_be_a_sensible_number(self):
        self.act_as(self.manager)
        for bad in ("abc", "3", "9999", "-5"):
            self.assertEqual(self.client.get(OVERVIEW, {"days": bad}).status_code, 400, bad)

    # ---- numbers ----
    def test_only_paid_and_fulfilled_orders_count(self):
        p = self.make_product(stock=100)
        self.sell(p, 2)                                   # 200
        self.sell(p, 1, status=Order.Status.FULFILLED)    # 100
        self.sell(p, 5, status=Order.Status.PENDING)
        self.sell(p, 7, status=Order.Status.CANCELLED)
        kpis = self.overview().data["kpis"]
        self.assertEqual(kpis["revenue"]["value"], 300.0)
        self.assertEqual(kpis["orders"]["value"], 2)
        self.assertEqual(kpis["units"]["value"], 3)
        self.assertEqual(kpis["average_order_value"]["value"], 150.0)
        self.assertEqual(kpis["estimated_margin_pct"]["value"], 40.0)

    def test_change_is_measured_against_the_previous_period_of_equal_length(self):
        p = self.make_product(stock=100)
        self.sell(p, 2, days_ago=3)    # this period: 200
        self.sell(p, 1, days_ago=10)   # previous 7 days window: 100
        kpis = self.overview(days=7).data["kpis"]
        self.assertEqual(kpis["revenue"]["previous"], 100.0)
        self.assertEqual(kpis["revenue"]["change_pct"], 100.0)

    def test_daily_series_has_one_row_per_day_with_zeros_filled_in(self):
        p = self.make_product(stock=100)
        self.sell(p, 1, days_ago=2)
        daily = self.overview(days=14).data["daily"]
        self.assertEqual(len(daily), 14)
        self.assertEqual(sum(Decimal(d["revenue"]) for d in daily), Decimal("100.00"))
        self.assertEqual(sum(1 for d in daily if Decimal(d["revenue"]) == 0), 13)

    def test_forecast_is_a_two_week_baseline_after_today(self):
        data = self.overview().data
        self.assertEqual(len(data["forecast"]), 14)
        self.assertGreater(data["forecast"][0]["date"], data["end"])

    def test_categories_and_pareto_classes(self):
        big = self.make_product(sku="BIG", stock=100, price="1000.00")
        small = self.make_product(sku="SML", stock=100, price="10.00")
        self.sell(big, 10)
        self.sell(small, 1)
        data = self.overview().data
        self.assertEqual(data["categories"][0]["name"], "Staples")
        self.assertEqual(data["categories"][0]["share_pct"], 100.0)
        self.assertEqual([r["sku"] for r in data["top_products"]], ["BIG", "SML"])
        abc = {r["class"]: r for r in data["abc"]}
        self.assertEqual((abc["A"]["products"], abc["C"]["products"]), (1, 1))

    # ---- inventory health ----
    def test_inventory_health_flags_stockout_risk_overstock_and_dead_stock(self):
        risky = self.make_product(sku="RISK", stock=10, lead_time_days=7)
        self.sell(risky, 6, days_ago=5)      # 0.2/day -> 4 + ... leaves 10 in stock? sold via order only: stock unchanged
        apply_stock_change(product=risky, delta=-4, reason=StockMovement.Reason.ADJUSTMENT)  # stock now 6, cover 30 days
        fast = self.make_product(sku="FAST", stock=5, lead_time_days=7)
        self.sell(fast, 30, days_ago=2)      # 1/day, stock 5 -> 5 days of cover < 7 lead time
        slow = self.make_product(sku="SLOW", stock=1000, lead_time_days=3)
        self.sell(slow, 3, days_ago=2)       # 0.1/day -> 10,000 days of cover
        dead = self.make_product(sku="DEAD", stock=50)
        inv = self.overview().data["inventory"]
        status = {r["sku"]: r["status"] for r in inv["at_risk"] + inv["tied_up_cash"]}
        self.assertEqual(status["FAST"], "stockout_risk")
        self.assertEqual(status["SLOW"], "overstock")
        self.assertEqual(status["DEAD"], "no_recent_sales")
        self.assertEqual(inv["counts"]["stockout_risk"], 1)

    # ---- performance ----
    def test_query_count_does_not_grow_with_the_number_of_orders(self):
        p = self.make_product(stock=1000)
        self.sell(p, 1)
        with CaptureQueriesContext(connection) as small:
            services.build_overview(30)
        for i in range(40):
            self.sell(p, 1, days_ago=i % 20)
        with CaptureQueriesContext(connection) as large:
            services.build_overview(30)
        self.assertEqual(len(small), len(large))

    def test_repeat_requests_are_served_from_cache(self):
        self.overview()
        with CaptureQueriesContext(connection) as ctx:
            self.overview()
        self.assertEqual(len(ctx), 0)

    # ---- export ----
    def test_csv_export_and_formula_injection_guard(self):
        evil = self.make_product(sku="EVIL", stock=10, name="=HYPERLINK(\"http://x\")")
        self.sell(evil, 1)
        response = self.act_as(self.manager).get(EXPORT, {"dataset": "products", "days": 30})
        self.assertEqual(response.status_code, 200)
        self.assertIn("text/csv", response["Content-Type"])
        rows = list(csv.reader(io.StringIO(response.content.decode())))
        self.assertEqual(rows[0][0], "sku")
        self.assertTrue(rows[1][1].startswith("'="))
        daily = self.client.get(EXPORT, {"days": 7})
        self.assertEqual(len(list(csv.reader(io.StringIO(daily.content.decode())))), 8)  # header + 7 days

    def test_export_rejects_unknown_datasets_and_is_audited(self):
        self.act_as(self.manager)
        self.assertEqual(self.client.get(EXPORT, {"dataset": "users"}).status_code, 400)
        self.client.get(EXPORT, {"dataset": "daily"})
        from audit.models import AuditLog
        self.assertTrue(AuditLog.objects.filter(action="analytics.export", actor=self.manager).exists())
