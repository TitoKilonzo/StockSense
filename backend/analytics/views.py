import csv

from django.core.cache import cache
from django.http import HttpResponse
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsManagerOrAdmin
from audit.services import record

from rest_framework.permissions import IsAuthenticated

from . import personal, services
from .serializers import MyOverviewSerializer, OverviewSerializer

CACHE_SECONDS = 300
DAYS_PARAM = OpenApiParameter("days", int, description="Look-back window in days, 7 to 365. Default 90.")


def _days(request) -> int:
    raw = request.query_params.get("days", "90")
    try:
        days = int(raw)
    except ValueError:
        raise ValidationError({"days": "Use a whole number of days."})
    if not 7 <= days <= 365:
        raise ValidationError({"days": "Choose between 7 and 365 days."})
    return days


def _safe(cell):
    """Stop spreadsheet formula injection: a product named '=HYPERLINK(...)' must open as text, not run."""
    text = str(cell)
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


class OverviewView(APIView):
    """Sales, category, weekday, Pareto and inventory-health figures for managers and admins. Cached for five minutes."""

    permission_classes = [IsManagerOrAdmin]

    @extend_schema(parameters=[DAYS_PARAM], responses=OverviewSerializer)
    def get(self, request):
        days = _days(request)
        data = cache.get_or_set(f"analytics:overview:{days}", lambda: services.build_overview(days), CACHE_SECONDS)
        return Response(OverviewSerializer(data).data)


class MyOverviewView(APIView):
    """The signed-in person's own spending, products, order statuses and recent activity. Never shows anyone else's."""

    permission_classes = [IsAuthenticated]

    @extend_schema(parameters=[DAYS_PARAM], responses=MyOverviewSerializer)
    def get(self, request):
        return Response(MyOverviewSerializer(personal.build_personal(request.user, _days(request))).data)


class ExportView(APIView):
    """Download the same figures as CSV for a spreadsheet."""

    permission_classes = [IsManagerOrAdmin]

    @extend_schema(
        parameters=[DAYS_PARAM, OpenApiParameter("dataset", str, enum=["daily", "products"], description="daily (default) or products")],
        responses={(200, "text/csv"): bytes},
    )
    def get(self, request):
        days = _days(request)
        dataset = request.query_params.get("dataset", "daily")
        if dataset not in ("daily", "products"):
            raise ValidationError({"dataset": "Choose daily or products."})
        header, rows = services.export_rows(dataset, days)
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = f'attachment; filename="stocksense-{dataset}-{days}d.csv"'
        writer = csv.writer(response)
        writer.writerow(header)
        for row in rows:
            writer.writerow([_safe(c) for c in row])
        record(request.user, "analytics.export", "analytics", dataset, request=request, days=days)
        return response
