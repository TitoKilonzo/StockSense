from django.db import IntegrityError, transaction
from django.test.utils import CaptureQueriesContext
from django.db import connection

from audit.models import AuditLog
from catalog.models import Product, StockMovement
from catalog.services import InsufficientStock, apply_stock_change

from .base import API, BaseAPITestCase


class ProductPermissionTests(BaseAPITestCase):
    payload = {"sku": " new-1 ", "name": "New thing", "price": "150.00", "cost_price": "100.00"}

    def create_payload(self):
        return {**self.payload, "category": self.category.pk}

    def test_customer_cannot_create_but_manager_and_admin_can(self):
        self.assertEqual(self.act_as(self.customer).post(f"{API}/products/", self.create_payload()).status_code, 403)
        self.assertEqual(self.act_as(self.staff).post(f"{API}/products/", self.create_payload()).status_code, 403)
        response = self.act_as(self.manager).post(f"{API}/products/", self.create_payload())
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["sku"], "NEW-1")
        self.assertEqual(response.data["stock_on_hand"], 0)
        self.assertTrue(AuditLog.objects.filter(action="product.create", entity_id=str(response.data["id"])).exists())

    def test_stock_cannot_be_set_through_the_product_endpoint(self):
        product = self.make_product(stock=5)
        response = self.act_as(self.manager).patch(f"{API}/products/{product.pk}/", {"stock_on_hand": 999})
        self.assertEqual(response.status_code, 200)
        product.refresh_from_db()
        self.assertEqual(product.stock_on_hand, 5)

    def test_customers_do_not_see_cost_price_or_inactive_products(self):
        visible = self.make_product("VIS-1")
        hidden = self.make_product("HID-1", is_active=False)
        response = self.act_as(self.customer).get(f"{API}/products/")
        skus = [p["sku"] for p in response.data["results"]]
        self.assertIn(visible.sku, skus)
        self.assertNotIn(hidden.sku, skus)
        self.assertNotIn("cost_price", response.data["results"][0])
        self.assertEqual(self.act_as(self.customer).get(f"{API}/products/{hidden.pk}/").status_code, 404)

        team = self.act_as(self.staff).get(f"{API}/products/{visible.pk}/")
        self.assertIn("cost_price", team.data)

    def test_delete_is_a_soft_delete(self):
        product = self.make_product()
        self.assertEqual(self.act_as(self.manager).delete(f"{API}/products/{product.pk}/").status_code, 204)
        product.refresh_from_db()
        self.assertFalse(product.is_active)
        self.assertTrue(StockMovement.objects.filter(product=product).exists())

    def test_lists_are_paginated_filterable_and_free_of_n_plus_one(self):
        for n in range(25):
            self.make_product(f"P-{n:02d}", stock=n)
        client = self.act_as(self.staff)
        page = client.get(f"{API}/products/")
        self.assertEqual(page.data["count"], 25)
        self.assertEqual(len(page.data["results"]), 20)
        self.assertEqual(len(client.get(f"{API}/products/?page_size=5").data["results"]), 5)
        self.assertEqual(client.get(f"{API}/products/?search=P-07").data["count"], 1)
        self.assertEqual(client.get(f"{API}/products/?min_price=200").data["count"], 0)

        with CaptureQueriesContext(connection) as small:
            client.get(f"{API}/products/?page_size=5")
        with CaptureQueriesContext(connection) as large:
            client.get(f"{API}/products/?page_size=25")
        self.assertEqual(len(small), len(large), "query count must not grow with page size")


class StockTests(BaseAPITestCase):
    def test_purchase_adds_stock_and_writes_the_ledger(self):
        product = self.make_product(stock=0)
        response = self.act_as(self.staff).post(
            f"{API}/products/{product.pk}/adjust-stock/", {"quantity": 12, "reason": "purchase", "note": "Delivery"}
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["balance_after"], 12)
        self.assertEqual(response.data["created_by_username"], "staff")
        product.refresh_from_db()
        self.assertEqual(product.stock_on_hand, 12)
        self.assertTrue(AuditLog.objects.filter(action="stock.adjust", entity_id=str(product.pk)).exists())

    def test_only_adjustments_may_remove_stock_and_never_below_zero(self):
        product = self.make_product(stock=5)
        client = self.act_as(self.staff)
        self.assertEqual(
            client.post(f"{API}/products/{product.pk}/adjust-stock/", {"quantity": -1, "reason": "purchase"}).status_code, 400
        )
        self.assertEqual(
            client.post(f"{API}/products/{product.pk}/adjust-stock/", {"quantity": 0, "reason": "adjustment"}).status_code, 400
        )
        ok = client.post(f"{API}/products/{product.pk}/adjust-stock/", {"quantity": -3, "reason": "adjustment"})
        self.assertEqual(ok.status_code, 201)
        too_much = client.post(f"{API}/products/{product.pk}/adjust-stock/", {"quantity": -50, "reason": "adjustment"})
        self.assertEqual(too_much.status_code, 409)
        product.refresh_from_db()
        self.assertEqual(product.stock_on_hand, 2)

    def test_customers_cannot_adjust_stock_or_read_the_ledger(self):
        product = self.make_product()
        client = self.act_as(self.customer)
        self.assertEqual(client.post(f"{API}/products/{product.pk}/adjust-stock/", {"quantity": 5, "reason": "purchase"}).status_code, 403)
        self.assertEqual(client.get(f"{API}/stock-movements/").status_code, 403)
        self.assertEqual(client.get(f"{API}/products/{product.pk}/movements/").status_code, 403)
        self.assertEqual(client.get(f"{API}/products/low-stock/").status_code, 403)

    def test_low_stock_lists_most_urgent_first(self):
        self.make_product("OK-1", stock=50, reorder_level=10)
        self.make_product("LOW-1", stock=4, reorder_level=10)
        self.make_product("OUT-1", stock=0, reorder_level=10)
        self.make_product("OFF-1", stock=0, reorder_level=10, is_active=False)
        response = self.act_as(self.staff).get(f"{API}/products/low-stock/")
        self.assertEqual([p["sku"] for p in response.data["results"]], ["OUT-1", "LOW-1"])

    def test_ledger_always_sums_to_stock_on_hand(self):
        product = self.make_product(stock=20)
        apply_stock_change(product=product, delta=-7, reason="sale")
        apply_stock_change(product=product, delta=3, reason="return")
        product.refresh_from_db()
        total = sum(m.quantity for m in product.movements.all())
        self.assertEqual(total, product.stock_on_hand)
        self.assertEqual(product.movements.first().balance_after, product.stock_on_hand)

    def test_service_refuses_to_oversell(self):
        product = self.make_product(stock=2)
        with self.assertRaises(InsufficientStock):
            apply_stock_change(product=product, delta=-3, reason="sale")
        product.refresh_from_db()
        self.assertEqual(product.stock_on_hand, 2)

    def test_database_rejects_negative_stock_even_if_the_service_is_bypassed(self):
        product = self.make_product(stock=1)
        with self.assertRaises(IntegrityError), transaction.atomic():
            Product.objects.filter(pk=product.pk).update(stock_on_hand=-1)


class CategoryTests(BaseAPITestCase):
    def test_category_with_products_cannot_be_deleted(self):
        self.make_product()
        client = self.act_as(self.manager)
        self.assertEqual(client.delete(f"{API}/categories/{self.category.pk}/").status_code, 409)

    def test_empty_category_can_be_deleted_by_manager_only(self):
        empty = self.category.__class__.objects.create(name="Empty")
        self.assertEqual(self.act_as(self.staff).delete(f"{API}/categories/{empty.pk}/").status_code, 403)
        self.assertEqual(self.act_as(self.manager).delete(f"{API}/categories/{empty.pk}/").status_code, 204)

    def test_product_count_ignores_inactive(self):
        self.make_product("A-1")
        self.make_product("A-2", is_active=False)
        response = self.act_as(self.customer).get(f"{API}/categories/")
        self.assertEqual(response.data["results"][0]["product_count"], 1)
