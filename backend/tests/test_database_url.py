import secrets
from urllib.parse import quote

from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase

from config.settings import database_from_url

PW = secrets.token_hex(6)  # generated per run so no credential-looking literal sits in the repository


def url(password=PW, query="", scheme="postgresql", user="app", host="db.example.com:6543"):
    return f"{scheme}://{user}:{quote(password, safe='')}@{host}/shop{query}"


class DatabaseUrlTests(SimpleTestCase):
    def test_parses_a_standard_url(self):
        cfg = database_from_url(url(query="?sslmode=require"))
        self.assertEqual((cfg["NAME"], cfg["USER"], cfg["PASSWORD"], cfg["HOST"], cfg["PORT"]), ("shop", "app", PW, "db.example.com", "6543"))
        self.assertEqual(cfg["OPTIONS"]["sslmode"], "require")
        self.assertIn("pool", cfg["OPTIONS"])

    def test_decodes_special_characters_and_defaults_the_port(self):
        odd = PW + "@/:"
        cfg = database_from_url(url(password=odd, scheme="postgres", host="localhost"))
        self.assertEqual((cfg["PASSWORD"], cfg["PORT"]), (odd, "5432"))

    def test_ignores_prisma_only_parameters(self):
        cfg = database_from_url(url(query="?schema=public&connection_limit=5"))
        self.assertEqual(cfg["OPTIONS"].keys(), {"pool"})

    def test_pgbouncer_flag_turns_off_our_own_pool(self):
        cfg = database_from_url(url(query="?pgbouncer=true"))
        self.assertNotIn("pool", cfg["OPTIONS"])
        self.assertTrue(cfg["DISABLE_SERVER_SIDE_CURSORS"])

    def test_rejects_other_schemes(self):
        with self.assertRaises(ImproperlyConfigured):
            database_from_url(url(scheme="mysql"))
