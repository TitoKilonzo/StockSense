"""PostgreSQL only: trigram indexes so the shop's contains-style search on name and SKU doesn't scan the table.

Best effort. Hosts that don't allow the pg_trgm extension simply skip it; search still works, just without the index.
"""
from django.db import migrations, transaction


def add_trigram(apps, schema_editor):
    conn = schema_editor.connection
    if conn.vendor != "postgresql":
        return
    try:
        with transaction.atomic(using=conn.alias):
            with conn.cursor() as cur:
                cur.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
                cur.execute("CREATE INDEX IF NOT EXISTS catalog_product_name_trgm ON catalog_product USING gin (name gin_trgm_ops)")
                cur.execute("CREATE INDEX IF NOT EXISTS catalog_product_sku_trgm ON catalog_product USING gin (sku gin_trgm_ops)")
    except Exception:  # extension not permitted on this host
        pass


def drop_trigram(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        with schema_editor.connection.cursor() as cur:
            cur.execute("DROP INDEX IF EXISTS catalog_product_name_trgm")
            cur.execute("DROP INDEX IF EXISTS catalog_product_sku_trgm")


class Migration(migrations.Migration):
    dependencies = [("catalog", "0002_product_catalog_pro_is_acti_d8c282_idx_and_more")]
    operations = [migrations.RunPython(add_trigram, drop_trigram)]
