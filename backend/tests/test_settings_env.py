from django.test import SimpleTestCase

from config.settings import clean_host, clean_origin


class PastedUrlTests(SimpleTestCase):
    def test_origin_loses_trailing_slash(self):
        self.assertEqual(clean_origin("https://stock-sense-black.vercel.app/"), "https://stock-sense-black.vercel.app")
        self.assertEqual(clean_origin("https://shop.example.com"), "https://shop.example.com")

    def test_host_loses_scheme_and_path(self):
        self.assertEqual(clean_host("https://api.onrender.com/"), "api.onrender.com")
        self.assertEqual(clean_host("api.onrender.com"), "api.onrender.com")
        self.assertEqual(clean_host("localhost"), "localhost")
