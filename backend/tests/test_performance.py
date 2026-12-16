"""Query counts must not grow with the number of rows (no N+1), and rarely-changing data must be cached."""
from django.db import connection
from django.test.utils import CaptureQueriesContext

from catalog.models import Category, Product
from orders.models import Order, OrderItem
from payments.models import Payment

from .base import API, BaseAPITestCase


class NoNPlusOneTests(BaseAPITestCase):
    def grow(self, start, count):
        for i in range(start, start + count):
            cat = Category.objects.create(name=f"Cat {i}")
            p = self.make_product(f"SKU-{i}", stock=50, name=f"Item {i}")
            Product.objects.filter(pk=p.pk).update(category=cat)
            order = Order.objects.create(customer=self.make_user("customer", f"x{i}"), total="100.00", phone="254712345678")
            OrderItem.objects.create(order=order, product=p, quantity=1, unit_price="100.00")
            Payment.objects.create(order=order, phone="254712345678", amount=100)

    def queries(self, path):
        from django.core.cache import cache

        cache.clear()
        with CaptureQueriesContext(connection) as ctx:
            res = self.client.get(f"{API}/{path}")
        self.assertEqual(res.status_code, 200, path)
        return len(ctx), len(res.data["results"])

    def test_list_endpoints_use_a_constant_number_of_queries(self):
        self.act_as(self.admin)
        paths = [
            "products/", "products/low-stock/", "shop/products/", "categories/", "shop/categories/",
            "stock-movements/", "orders/", "payments/", "audit-logs/", "users/",
        ]
        self.grow(0, 2)
        small = {p: self.queries(p) for p in paths}
        self.grow(2, 8)
        for p in paths:
            few, n_few = small[p]
            many, n_many = self.queries(p)
            self.assertGreater(n_many, n_few - 1, p)
            self.assertEqual(many, few, f"{p}: {few} queries for {n_few} rows but {many} for {n_many}")

    def test_order_detail_and_product_movements_are_constant(self):
        self.act_as(self.admin)
        self.grow(0, 1)
        o = Order.objects.first()
        p = Product.objects.first()
        for path in (f"orders/{o.pk}/", f"products/{p.pk}/movements/"):
            with CaptureQueriesContext(connection) as ctx:
                self.assertEqual(self.client.get(f"{API}/{path}").status_code, 200)
            self.assertLess(len(ctx), 12, path)


class CategoryCacheTests(BaseAPITestCase):
    def count(self, path):
        with CaptureQueriesContext(connection) as ctx:
            res = self.client.get(f"{API}/{path}")
        return len(ctx), res

    def test_shop_categories_are_cached_and_invalidated_on_change(self):
        self.make_product("A-1")
        first, _ = self.count("shop/categories/")
        self.assertGreater(first, 0)
        again, res = self.count("shop/categories/")
        self.assertEqual(again, 0)
        self.assertEqual(res.data["results"][0]["product_count"], 1)
        self.make_product("A-2")  # a new product changes the count
        _, res = self.count("shop/categories/")
        self.assertEqual(res.data["results"][0]["product_count"], 2)
        Category.objects.create(name="Fresh")
        Product.objects.filter(sku="A-2").update(is_active=False)  # bulk update bypasses signals
        self.act_as(self.manager).patch(f"{API}/products/{Product.objects.get(sku='A-1').pk}/", {"is_active": False}, format="json")
        _, res = self.count("shop/categories/")
        self.assertEqual(res.data["results"], [])

    def test_stock_movements_do_not_clear_the_cache(self):
        p = self.make_product("A-1")
        self.count("shop/categories/")
        from catalog.models import StockMovement
        from catalog.services import apply_stock_change

        apply_stock_change(product=p, delta=5, reason=StockMovement.Reason.PURCHASE)
        again, _ = self.count("shop/categories/")
        self.assertEqual(again, 0)

    def test_query_strings_are_cached_separately(self):
        self.make_product("A-1")
        self.count("shop/categories/?search=zzz")
        _, res = self.count("shop/categories/")
        self.assertEqual(len(res.data["results"]), 1)
