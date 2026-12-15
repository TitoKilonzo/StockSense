import secrets

from django.core.cache import cache
from rest_framework.test import APITestCase

from accounts.models import User
from catalog.models import Category, Product

API = "/api/v1"
PASSWORD = "Aa1-" + secrets.token_urlsafe(12)  # random per run, never a literal


class BaseAPITestCase(APITestCase):
    def setUp(self):
        cache.clear()
        self.admin = self.make_user("admin")
        self.manager = self.make_user("manager")
        self.staff = self.make_user("staff")
        self.customer = self.make_user("customer")
        self.category = Category.objects.create(name="Staples")

    def make_user(self, role, suffix=""):
        name = f"{role}{suffix}"
        return User.objects.create_user(
            username=name, email=f"{name}@example.com", password=PASSWORD, role=role
        )

    def make_product(self, sku="TST-1", stock=10, price="100.00", **extra):
        product = Product.objects.create(
            sku=sku, name=extra.pop("name", f"Product {sku}"), category=self.category,
            price=price, cost_price=extra.pop("cost_price", "60.00"), **extra,
        )
        if stock:
            from catalog.models import StockMovement
            from catalog.services import apply_stock_change

            apply_stock_change(product=product, delta=stock, reason=StockMovement.Reason.PURCHASE)
            product.refresh_from_db()
        return product

    def act_as(self, user):
        self.client.force_authenticate(user)
        return self.client
