import secrets
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

from catalog.models import Product, StockMovement
from orders.models import Order


class SeedDemoTests(TestCase):
    def seed(self, **kwargs):
        call_command("seed_demo", days=60, password=secrets.token_urlsafe(12), verbosity=0, **kwargs)

    def test_seed_builds_a_consistent_ledger(self):
        self.seed()
        self.assertGreater(Product.objects.count(), 15)
        self.assertGreater(Order.objects.count(), 40)
        for product in Product.objects.all():
            movements = list(product.movements.order_by("created_at", "id"))
            self.assertEqual(sum(m.quantity for m in movements), product.stock_on_hand, product.sku)
            self.assertGreaterEqual(product.stock_on_hand, 0, product.sku)
            self.assertEqual(movements[-1].balance_after, product.stock_on_hand, product.sku)
        for order in Order.objects.prefetch_related("items"):
            self.assertEqual(sum(i.unit_price * i.quantity for i in order.items.all()), order.total)

    def test_seed_is_repeatable_and_protects_existing_data(self):
        self.seed()
        first = StockMovement.objects.count()
        with self.assertRaises(CommandError):
            self.seed()
        self.seed(reset=True)
        self.assertEqual(StockMovement.objects.count(), first)

    def test_seed_requires_a_password_outside_debug(self):
        with self.assertRaises(CommandError):
            call_command("seed_demo", days=30, verbosity=0)
