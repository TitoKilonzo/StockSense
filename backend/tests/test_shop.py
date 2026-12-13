from unittest.mock import patch

from rest_framework.throttling import ScopedRateThrottle

from catalog.models import Category
from payments.daraja import DarajaClient

from .base import API, BaseAPITestCase


class PublicCatalogueTests(BaseAPITestCase):
    def setUp(self):
        super().setUp()
        self.client.force_authenticate(None)
        self.rice = self.make_product("RICE", stock=100, price="180.00", reorder_level=10, name="Pishori Rice 1kg")
        self.low = self.make_product("OIL", stock=4, price="330.00", reorder_level=10, name="Cooking Oil 1L")
        self.out = self.make_product("SALT", stock=0, price="40.00", reorder_level=10, name="Salt 500g")
        self.hidden = self.make_product("OLD", stock=9, is_active=False)

    def test_anyone_can_browse_without_logging_in(self):
        response = self.client.get(f"{API}/shop/products/")
        self.assertEqual(response.status_code, 200)
        skus = {p["sku"] for p in response.data["results"]}
        self.assertEqual(skus, {"RICE", "OIL", "SALT"})

    def test_shoppers_never_see_internal_fields(self):
        item = self.client.get(f"{API}/shop/products/{self.rice.pk}/").data
        for private in ("cost_price", "stock_on_hand", "reorder_level", "lead_time_days", "is_active"):
            self.assertNotIn(private, item)
        self.assertEqual(self.client.get(f"{API}/shop/products/{self.hidden.pk}/").status_code, 404)

    def test_availability_and_orderable_quantity(self):
        by_sku = {p["sku"]: p for p in self.client.get(f"{API}/shop/products/").data["results"]}
        self.assertEqual((by_sku["RICE"]["availability"], by_sku["RICE"]["max_quantity"]), ("in_stock", 50))
        self.assertEqual((by_sku["OIL"]["availability"], by_sku["OIL"]["max_quantity"]), ("low", 4))
        self.assertEqual((by_sku["SALT"]["availability"], by_sku["SALT"]["max_quantity"]), ("out", 0))

    def test_filters_search_and_ordering(self):
        get = lambda q: self.client.get(f"{API}/shop/products/?{q}").data
        self.assertEqual(get("in_stock=true")["count"], 2)
        self.assertEqual(get("in_stock=false")["count"], 1)
        self.assertEqual(get("search=oil")["count"], 1)
        self.assertEqual(get("min_price=200")["count"], 1)
        self.assertEqual([p["sku"] for p in get("ordering=-price")["results"]], ["OIL", "RICE", "SALT"])

    def test_responses_are_cacheable_and_survive_a_bad_token(self):
        response = self.client.get(f"{API}/shop/products/", HTTP_AUTHORIZATION="Bearer expired.or.garbage")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Cache-Control"], "public, max-age=30")

    def test_catalogue_is_read_only(self):
        self.assertEqual(self.client.post(f"{API}/shop/products/", {"name": "x"}).status_code, 405)
        self.assertEqual(self.client.delete(f"{API}/shop/products/{self.rice.pk}/").status_code, 405)

    def test_categories_list_only_those_with_active_products(self):
        Category.objects.create(name="Empty")
        response = self.client.get(f"{API}/shop/categories/")
        self.assertEqual([(c["name"], c["product_count"]) for c in response.data["results"]], [("Staples", 3)])

    def test_public_catalogue_has_its_own_rate_limit(self):
        with patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"shop": "2/min"}):
            codes = [self.client.get(f"{API}/shop/products/").status_code for _ in range(3)]
        self.assertEqual(codes, [200, 200, 429])


class ProxyAndGatewayConfigTests(BaseAPITestCase):
    def test_forged_forwarded_for_header_cannot_dodge_rate_limits(self):
        with patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"auth": "2/min"}):
            codes = [
                self.client.post(
                    f"{API}/auth/token/", {"username": "x", "password": "y"}, HTTP_X_FORWARDED_FOR=f"10.0.0.{n}"
                ).status_code
                for n in range(4)
            ]
        self.assertEqual(codes, [401, 401, 429, 429])

    def test_gateway_base_url_override_works_outside_production_only(self):
        config = {"ENV": "sandbox", "BASE_URL": "http://127.0.0.1:9999/"}
        self.assertEqual(DarajaClient(config).base_url, "http://127.0.0.1:9999")
        self.assertEqual(DarajaClient({**config, "ENV": "production"}).base_url, "https://api.safaricom.co.ke")
        self.assertEqual(DarajaClient({"ENV": "sandbox"}).base_url, "https://sandbox.safaricom.co.ke")
