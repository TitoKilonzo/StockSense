import tempfile
from io import StringIO

from django.core.management import call_command
from django.core.management.base import CommandError

from .base import BaseAPITestCase


class SetProductImagesTests(BaseAPITestCase):
    def run_csv(self, text):
        with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, encoding="utf-8") as f:
            f.write(text)
        err = StringIO()
        call_command("set_product_images", f.name, stdout=StringIO(), stderr=err)
        return err.getvalue()

    def test_updates_good_rows_and_reports_bad_ones(self):
        p = self.make_product("RICE-1")
        err = self.run_csv("sku,image_url\nrice-1,https://cdn.example.com/r.jpg\nNOPE-1,https://cdn.example.com/x.jpg\nRICE-1,http://insecure.example.com/a.jpg\n")
        p.refresh_from_db()
        self.assertEqual(p.image_url, "https://cdn.example.com/r.jpg")
        self.assertIn("no product with SKU NOPE-1", err)
        self.assertIn("must start with https://", err)

    def test_needs_the_right_header(self):
        with self.assertRaises(CommandError):
            self.run_csv("a,b\n1,2\n")
