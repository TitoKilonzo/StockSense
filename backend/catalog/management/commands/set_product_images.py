"""Set product photo links in bulk from a CSV with the columns sku,image_url."""
import csv

from django.core.management.base import BaseCommand, CommandError

from catalog.models import Product


class Command(BaseCommand):
    help = "Set product photo links from a CSV file with the columns sku,image_url. Links must start with https://."

    def add_arguments(self, parser):
        parser.add_argument("csv_file")

    def handle(self, *args, **options):
        try:
            handle = open(options["csv_file"], newline="", encoding="utf-8-sig")
        except OSError as exc:
            raise CommandError(f"Can't open the file: {exc.strerror}")
        updated, problems = 0, []
        with handle:
            reader = csv.DictReader(handle)
            if not reader.fieldnames or not {"sku", "image_url"} <= set(reader.fieldnames):
                raise CommandError("The CSV needs a header row with the columns sku and image_url.")
            for line, row in enumerate(reader, start=2):
                sku, url = (row["sku"] or "").strip().upper(), (row["image_url"] or "").strip()
                if url and not url.lower().startswith("https://"):
                    problems.append(f"line {line}: {sku} link must start with https://")
                elif not Product.objects.filter(sku=sku).update(image_url=url):
                    problems.append(f"line {line}: no product with SKU {sku}")
                else:
                    updated += 1
        self.stdout.write(self.style.SUCCESS(f"Updated {updated} product photo link(s)."))
        for problem in problems:
            self.stderr.write(problem)
