from decimal import Decimal

from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext

from audit.models import AuditLog
from catalog.models import StockMovement
from orders.models import Order

from .base import API, BaseAPITestCase


class PlaceOrderTests(BaseAPITestCase):
    def setUp(self):
        super().setUp()
        self.rice = self.make_product("RICE", stock=10, price="180.00")
        self.oil = self.make_product("OIL", stock=5, price="330.00")

    def order(self, items, user=None, **extra):
        client = self.act_as(user or self.customer)
        return client.post(f"{API}/orders/", {"items": items, **extra}, format="json")

    def test_order_takes_stock_records_ledger_and_totals(self):
        response = self.order(
            [{"product": self.rice.pk, "quantity": 3}, {"product": self.oil.pk, "quantity": 1}], phone="0712345678"
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(Decimal(response.data["total"]), Decimal("870.00"))
        self.assertEqual(response.data["status"], "pending")
        self.assertEqual(response.data["phone"], "254712345678")
        self.assertEqual(len(response.data["items"]), 2)

        self.rice.refresh_from_db()
        self.oil.refresh_from_db()
        self.assertEqual((self.rice.stock_on_hand, self.oil.stock_on_hand), (7, 4))
        sale = StockMovement.objects.get(product=self.rice, reason="sale")
        self.assertEqual(sale.quantity, -3)
        self.assertEqual(sale.reference, response.data["reference"])
        self.assertTrue(AuditLog.objects.filter(action="order.create", entity_id=str(response.data["id"])).exists())

    def test_repeated_products_are_merged(self):
        response = self.order([{"product": self.rice.pk, "quantity": 2}, {"product": self.rice.pk, "quantity": 3}])
        self.assertEqual(response.status_code, 201)
        self.assertEqual(len(response.data["items"]), 1)
        self.assertEqual(response.data["items"][0]["quantity"], 5)

    def test_short_stock_rejects_the_whole_order_and_changes_nothing(self):
        response = self.order([{"product": self.rice.pk, "quantity": 2}, {"product": self.oil.pk, "quantity": 99}])
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["sku"], "OIL")
        self.assertEqual(Order.objects.count(), 0)
        self.rice.refresh_from_db()
        self.assertEqual(self.rice.stock_on_hand, 10, "rice must be restored when the oil line fails")
        self.assertEqual(StockMovement.objects.filter(reason="sale").count(), 0)

    def test_validation(self):
        self.assertEqual(self.order([]).status_code, 400)
        self.assertEqual(self.order([{"product": self.rice.pk, "quantity": 0}]).status_code, 400)
        self.assertEqual(self.order([{"product": 9999, "quantity": 1}]).status_code, 400)
        self.assertEqual(self.order([{"product": self.rice.pk, "quantity": 1}], phone="123").status_code, 400)
        self.rice.is_active = False
        self.rice.save()
        self.assertEqual(self.order([{"product": self.rice.pk, "quantity": 1}]).status_code, 400)

    def test_unit_price_is_frozen_at_the_time_of_sale(self):
        placed = self.order([{"product": self.rice.pk, "quantity": 1}])
        self.rice.price = Decimal("999.00")
        self.rice.save()
        order = Order.objects.get(pk=placed.data["id"])
        self.assertEqual(order.items.get().unit_price, Decimal("180.00"))

    def test_anonymous_cannot_order(self):
        self.client.force_authenticate(None)
        response = self.client.post(f"{API}/orders/", {"items": [{"product": self.rice.pk, "quantity": 1}]}, format="json")
        self.assertEqual(response.status_code, 401)


class OrderVisibilityAndLifecycleTests(BaseAPITestCase):
    def setUp(self):
        super().setUp()
        self.product = self.make_product("RICE", stock=20, price="100.00")
        self.other = self.make_user("customer", suffix="2")

    def place(self, user, quantity=2):
        response = self.act_as(user).post(
            f"{API}/orders/", {"items": [{"product": self.product.pk, "quantity": quantity}]}, format="json"
        )
        self.assertEqual(response.status_code, 201)
        return response.data["id"]

    def test_customers_only_see_their_own_orders(self):
        mine = self.place(self.customer)
        theirs = self.place(self.other)
        client = self.act_as(self.customer)
        self.assertEqual([o["id"] for o in client.get(f"{API}/orders/").data["results"]], [mine])
        self.assertEqual(client.get(f"{API}/orders/{theirs}/").status_code, 404)
        self.assertEqual(client.post(f"{API}/orders/{theirs}/cancel/").status_code, 404)
        self.assertEqual(self.act_as(self.staff).get(f"{API}/orders/").data["count"], 2)

    def test_cancelling_returns_stock_once(self):
        order_id = self.place(self.customer, quantity=4)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock_on_hand, 16)

        client = self.act_as(self.customer)
        response = client.post(f"{API}/orders/{order_id}/cancel/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], "cancelled")
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock_on_hand, 20)
        self.assertTrue(StockMovement.objects.filter(reason="return", reference=f"ORD-{order_id}-CANCEL").exists())

        self.assertEqual(client.post(f"{API}/orders/{order_id}/cancel/").status_code, 400)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock_on_hand, 20, "a second cancel must not restock again")

    def test_customer_cannot_cancel_a_paid_order_but_staff_can(self):
        order_id = self.place(self.customer)
        self.assertEqual(self.act_as(self.staff).post(f"{API}/orders/{order_id}/set-status/", {"status": "paid"}).status_code, 200)
        self.assertEqual(self.act_as(self.customer).post(f"{API}/orders/{order_id}/cancel/").status_code, 400)
        self.assertEqual(self.act_as(self.staff).post(f"{API}/orders/{order_id}/cancel/").status_code, 200)

    def test_status_transitions_are_enforced(self):
        order_id = self.place(self.customer)
        staff = self.act_as(self.staff)
        self.assertEqual(staff.post(f"{API}/orders/{order_id}/set-status/", {"status": "fulfilled"}).status_code, 400)
        self.assertEqual(staff.post(f"{API}/orders/{order_id}/set-status/", {"status": "paid"}).status_code, 200)
        self.assertEqual(staff.post(f"{API}/orders/{order_id}/set-status/", {"status": "fulfilled"}).status_code, 200)
        self.assertEqual(staff.post(f"{API}/orders/{order_id}/set-status/", {"status": "cancelled"}).status_code, 400)
        self.assertEqual(staff.post(f"{API}/orders/{order_id}/set-status/", {"status": "bogus"}).status_code, 400)

    def test_customers_cannot_set_status(self):
        order_id = self.place(self.customer)
        response = self.act_as(self.customer).post(f"{API}/orders/{order_id}/set-status/", {"status": "paid"})
        self.assertEqual(response.status_code, 403)

    def test_order_list_has_no_n_plus_one(self):
        for _ in range(2):
            self.place(self.customer, quantity=1)
        client = self.act_as(self.staff)
        with CaptureQueriesContext(connection) as few:
            client.get(f"{API}/orders/")
        for _ in range(6):
            self.place(self.customer, quantity=1)
        client = self.act_as(self.staff)
        with CaptureQueriesContext(connection) as many:
            client.get(f"{API}/orders/")
        self.assertEqual(len(few), len(many))


class DashboardAndAuditTests(BaseAPITestCase):
    def test_dashboard_numbers(self):
        rice = self.make_product("RICE", stock=10, price="100.00", cost_price="60.00", reorder_level=5)
        self.make_product("OIL", stock=0, price="300.00", cost_price="200.00", reorder_level=5)
        self.act_as(self.customer).post(
            f"{API}/orders/", {"items": [{"product": rice.pk, "quantity": 6}]}, format="json"
        )
        cache.clear()  # the order above changed the numbers; drop any cached dashboard

        response = self.act_as(self.staff).get(f"{API}/dashboard/")
        self.assertEqual(response.status_code, 200)
        data = response.data
        self.assertEqual(data["products_active"], 2)
        self.assertEqual(data["products_low_stock"], 2)
        self.assertEqual(data["products_out_of_stock"], 1)
        self.assertEqual(Decimal(data["stock_value_at_cost"]), Decimal("240.00"))
        self.assertEqual(data["orders_today"], 1)
        self.assertEqual(data["orders_pending"], 1)
        self.assertEqual(Decimal(data["revenue_last_30_days"]), Decimal("600.00"))
        self.assertEqual(data["top_products_last_30_days"], [{"sku": "RICE", "name": "Product RICE", "units": 6}])

    def test_dashboard_is_team_only_and_cached(self):
        self.assertEqual(self.act_as(self.customer).get(f"{API}/dashboard/").status_code, 403)
        client = self.act_as(self.manager)
        client.get(f"{API}/dashboard/")
        with CaptureQueriesContext(connection) as second:
            client.get(f"{API}/dashboard/")
        self.assertLessEqual(len(second), 2, "a repeat request should be served from the cache")

    def test_audit_log_is_admin_only_and_filterable(self):
        product = self.make_product()
        self.act_as(self.manager).patch(f"{API}/products/{product.pk}/", {"name": "Renamed"})
        for user in (self.manager, self.staff, self.customer):
            self.assertEqual(self.act_as(user).get(f"{API}/audit-logs/").status_code, 403, user.role)
        response = self.act_as(self.admin).get(f"{API}/audit-logs/?action=product.update")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["actor_username"], "manager")

    def test_audit_log_cannot_be_written_through_the_api(self):
        client = self.act_as(self.admin)
        self.assertEqual(client.post(f"{API}/audit-logs/", {"action": "x"}).status_code, 405)


class PlatformTests(BaseAPITestCase):
    def test_health_is_public(self):
        response = self.client.get(f"{API}/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {"status": "ok", "database": "ok"})

    def test_openapi_schema_and_docs_render(self):
        schema = self.client.get("/api/schema/")
        self.assertEqual(schema.status_code, 200)
        self.assertEqual(self.client.get("/api/docs/").status_code, 200)


class DashboardOverviewTests(BaseAPITestCase):
    def test_overview_fields_for_the_console(self):
        from django.core.cache import cache
        from datetime import timedelta
        from django.utils import timezone
        from orders.models import Order, OrderItem

        cache.clear()
        rice = self.make_product("R-1", price="100.00", stock=3, name="Rice")
        self.make_product("S-1", price="50.00", stock=0, name="Salt")
        recent = Order.objects.create(customer=self.customer, status=Order.Status.PAID, total=Decimal("300.00"))
        OrderItem.objects.create(order=recent, product=rice, quantity=3, unit_price=rice.price)
        older = Order.objects.create(customer=self.customer, status=Order.Status.PAID, total=Decimal("100.00"), created_at=timezone.now() - timedelta(days=40))
        OrderItem.objects.create(order=older, product=rice, quantity=1, unit_price=rice.price)
        data = self.act_as(self.staff).get(f"{API}/dashboard/").json()
        self.assertEqual(Decimal(data["revenue_last_30_days"]), Decimal("300.00"))
        self.assertEqual(Decimal(data["previous_revenue_30_days"]), Decimal("100.00"))
        self.assertEqual((data["orders_last_30_days"], data["orders_previous_30_days"]), (1, 1))
        self.assertGreaterEqual(data["customers_total"], 1)
        self.assertEqual(len(data["monthly"]), 12)
        self.assertEqual(sum(Decimal(m["revenue"]) for m in data["monthly"]), Decimal("400.00"))
        self.assertEqual(data["monthly"][-1]["orders"], 1)
        health = data["stock_health"]
        self.assertEqual(health["out"], 1)
        self.assertEqual(sum(health.values()), data["products_active"])
        self.assertEqual(data["sales_by_category"][0]["share_pct"], 100.0)
