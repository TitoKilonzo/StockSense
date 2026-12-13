from django.core.management.base import BaseCommand

from payments.services import expire_stale


class Command(BaseCommand):
    help = (
        "Close M-Pesa payments that never completed and cancel unpaid orders so their stock is released. "
        "Run every few minutes (cron now, a Celery beat task later)."
    )

    def add_arguments(self, parser):
        parser.add_argument("--payment-minutes", type=int, default=10, help="Close payments older than this.")
        parser.add_argument("--order-minutes", type=int, default=30, help="Cancel unpaid orders older than this.")

    def handle(self, *args, **options):
        closed, cancelled = expire_stale(
            payment_minutes=options["payment_minutes"], order_minutes=options["order_minutes"]
        )
        if options["verbosity"] > 0:
            self.stdout.write(f"Closed {closed} stale payment(s); cancelled {cancelled} unpaid order(s).")
