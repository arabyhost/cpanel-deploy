from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db.models import Q
from django.utils import timezone

from customer_domains.conf import domain_model
from customer_domains.dns import DNSUnavailable


class Command(BaseCommand):
    help = "Checks the domains that wait for their records and the connected ones. Run it every few minutes."

    def add_arguments(self, parser):
        parser.add_argument(
            "--waiting-days", type=int, default=30, help="Leave a domain alone after so many days (30)."
        )
        parser.add_argument("--connected-hours", type=int, default=24, help="Look at a connected domain so often (24).")

    def handle(self, *args, waiting_days, connected_hours, **options):
        now = timezone.now()
        due = domain_model().objects.filter(
            Q(connected_at__isnull=True, created_at__gte=now - timedelta(days=waiting_days))
            | Q(connected_at__isnull=False, checked_at__lte=now - timedelta(hours=connected_hours))
        )
        for domain in due.order_by("checked_at", "pk").iterator():
            before = domain.is_connected
            try:
                after = domain.check_dns()
            except DNSUnavailable as error:
                self.stderr.write(str(error))
                continue
            if after != before:
                self.stdout.write(f"{domain.name}: {'connected' if after else 'released'}")
