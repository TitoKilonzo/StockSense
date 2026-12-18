from datetime import timedelta
from decimal import Decimal

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from orders.models import Order, OrderItem
from payments.models import Payment

from .base import API, BaseAPITestCase

ME = f"{API}/analytics/me/"


class MyAnalyticsTests(BaseAPITestCase):
    def order(self, user, product, qty, status=Order.Status.PAID, days_ago=1):
        when = timezone.now() - timedelta(days=days_ago)
        o = Order.objects.create(customer=user, status=status, total=product.price * qty, created_at=when)
        OrderItem.objects.create(order=o, product=product, quantity=qty, unit_price=product.price)
        return o

    def get(self, user=None, **params):
        return self.act_as(user or self.customer).get(ME, params)

    def test_requires_sign_in_and_validates_days(self):
        self.assertEqual(self.client.get(ME).status_code, 401)
        self.assertEqual(self.get(days=3).status_code, 400)
        self.assertEqual(self.get(days="x").status_code, 400)

    def test_empty_history_is_all_zero_not_an_error(self):
        data = self.get().json()
        self.assertEqual(Decimal(data["kpis"]["spent"]), 0)
        self.assertEqual(data["kpis"]["orders"], 0)
        self.assertEqual(len(data["monthly"]), 6)
        self.assertEqual(data["activity"], [])

    def test_totals_count_only_paid_and_fulfilled_orders_of_this_person(self):
        rice, soap = self.make_product("R-1", price="200.00"), self.make_product("S-1", price="50.00")
        self.order(self.customer, rice, 2)
        self.order(self.customer, soap, 4, status=Order.Status.FULFILLED)
        self.order(self.customer, rice, 1, status=Order.Status.PENDING)
        self.order(self.customer, rice, 1, status=Order.Status.CANCELLED)
        self.order(self.make_user("customer", "2"), rice, 9)  # someone else's money must never appear
        k = self.get().json()["kpis"]
        self.assertEqual(Decimal(k["spent"]), Decimal("600.00"))
        self.assertEqual((k["orders"], k["units"], k["open_orders"], k["cancelled_orders"]), (2, 6, 1, 1))
        self.assertEqual(Decimal(k["average_order"]), Decimal("300.00"))

    def test_top_products_and_categories(self):
        rice, soap = self.make_product("R-1", price="200.00"), self.make_product("S-1", price="50.00")
        self.order(self.customer, rice, 2)
        self.order(self.customer, soap, 1)
        data = self.get().json()
        self.assertEqual(data["top_products"][0]["name"], rice.name)
        self.assertEqual(data["categories"][0]["name"], "Staples")
        self.assertAlmostEqual(data["categories"][0]["share_pct"], 100.0)

    def test_window_excludes_older_orders_and_reports_change(self):
        rice = self.make_product("R-1", price="100.00")
        self.order(self.customer, rice, 1, days_ago=2)
        self.order(self.customer, rice, 1, days_ago=40)
        data = self.get(days=30).json()
        self.assertEqual(data["kpis"]["orders"], 1)
        self.assertEqual(Decimal(data["kpis"]["previous_spent"]), Decimal("100.00"))
        self.assertEqual(data["kpis"]["change_pct"], 0.0)

    def test_activity_lists_orders_and_payments_newest_first(self):
        rice = self.make_product("R-1")
        order = self.order(self.customer, rice, 1, status=Order.Status.PAID, days_ago=1)
        Payment.objects.create(order=order, phone="254700000000", amount=100, status=Payment.Status.SUCCESS)
        kinds = [e["kind"] for e in self.get().json()["activity"]]
        self.assertIn("order_placed", kinds)
        self.assertIn("payment_success", kinds)
        self.assertEqual(kinds[0], "payment_success")

    def test_query_count_does_not_grow_with_orders(self):
        rice = self.make_product("R-1", stock=0)
        self.order(self.customer, rice, 1)
        self.get()
        with CaptureQueriesContext(connection) as few:
            self.get()
        for i in range(15):
            o = self.order(self.customer, rice, 1, days_ago=i + 1)
            Payment.objects.create(order=o, phone="254700000000", amount=100, status=Payment.Status.SUCCESS)
        with CaptureQueriesContext(connection) as many:
            self.get()
        self.assertEqual(len(few), len(many))


class SeedPurchasesTests(BaseAPITestCase):
    def test_demo_customer_gets_purchase_history(self):
        from django.core.management import call_command

        Order.objects.all().delete()
        from catalog.models import Product

        Product.objects.all().delete()
        call_command("seed_demo", "--password", "A-Strong-Demo-Pass-1", verbosity=0)
        from accounts.models import User

        amina = User.objects.get(email="customer@stocksense.com")
        self.assertEqual(Order.objects.filter(customer=amina).count(), 9)
        data = self.act_as(amina).get(ME, {"days": 365}).json()
        self.assertGreater(data["kpis"]["orders"], 0)
        self.assertEqual(data["kpis"]["open_orders"], 1)
        self.assertEqual(data["kpis"]["cancelled_orders"], 1)
