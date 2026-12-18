from .base import API, BaseAPITestCase


class ProductImageTests(BaseAPITestCase):
    def payload(self, **extra):
        return {"sku": "IMG-1", "name": "Rice", "category": self.category.id, "price": "100.00", **extra}

    def test_team_can_set_an_https_image_and_shoppers_see_it(self):
        res = self.act_as(self.manager).post(f"{API}/products/", self.payload(image_url="https://cdn.example.com/rice.jpg"), format="json")
        self.assertEqual(res.status_code, 201)
        shop = self.client.get(f"{API}/shop/products/")
        self.assertEqual(shop.json()["results"][0]["image_url"], "https://cdn.example.com/rice.jpg")

    def test_insecure_or_scripted_links_are_refused(self):
        for bad in ("http://cdn.example.com/a.jpg", "javascript:alert(1)", "not a url"):
            res = self.act_as(self.manager).post(f"{API}/products/", self.payload(image_url=bad), format="json")
            self.assertEqual(res.status_code, 400, bad)
            self.assertIn("image_url", res.json())

    def test_image_is_optional(self):
        res = self.act_as(self.manager).post(f"{API}/products/", self.payload(), format="json")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.json()["image_url"], "")
