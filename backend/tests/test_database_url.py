from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase

from config.settings import database_from_url


class DatabaseUrlTests(SimpleTestCase):
    def test_parses_a_standard_url(self):
        cfg = database_from_url("postgresql://app:s3cret@db.example.com:6543/shop?sslmode=require")
        self.assertEqual((cfg["NAME"], cfg["USER"], cfg["PASSWORD"], cfg["HOST"], cfg["PORT"]), ("shop", "app", "s3cret", "db.example.com", "6543"))
        self.assertEqual(cfg["OPTIONS"]["sslmode"], "require")
        self.assertIn("pool", cfg["OPTIONS"])

    def test_decodes_special_characters_and_defaults_the_port(self):
        cfg = database_from_url("postgres://app:p%40ss%2Fword@localhost/shop")
        self.assertEqual((cfg["PASSWORD"], cfg["PORT"]), ("p@ss/word", "5432"))

    def test_ignores_prisma_only_parameters(self):
        cfg = database_from_url("postgresql://u:p@h/db?schema=public&connection_limit=5")
        self.assertEqual(cfg["OPTIONS"].keys(), {"pool"})

    def test_pgbouncer_flag_turns_off_our_own_pool(self):
        cfg = database_from_url("postgresql://u:p@h/db?pgbouncer=true")
        self.assertNotIn("pool", cfg["OPTIONS"])
        self.assertTrue(cfg["DISABLE_SERVER_SIDE_CURSORS"])

    def test_rejects_other_schemes(self):
        with self.assertRaises(ImproperlyConfigured):
            database_from_url("mysql://u:p@h/db")
