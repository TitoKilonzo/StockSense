from datetime import timedelta
from decimal import Decimal

from django.core.cache import cache
from django.db.models import DecimalField, ExpressionWrapper, F, Sum
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsTeamMember
from catalog.models import Product
from payments.models import Payment

from .models import Order, OrderItem
from .serializers import (
    DashboardSerializer,
    OrderCreateSerializer,
    OrderSerializer,
    OrderStatusSerializer,
)
from .services import change_status, place_order


class OrderViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """Customers see and place their own orders; the shop team sees all of them."""

    serializer_class = OrderSerializer
    filterset_fields = ["status", "customer"]
    ordering_fields = ["created_at", "total"]
    search_fields = ["customer__username", "phone"]

    def get_queryset(self):
        queryset = Order.objects.select_related("customer").prefetch_related("items__product")
        if getattr(self, "swagger_fake_view", False):  # schema generation has no real user
            return queryset
        if not self.request.user.is_team:
            queryset = queryset.filter(customer=self.request.user)
        return queryset

    @extend_schema(request=OrderCreateSerializer, responses={201: OrderSerializer})
    def create(self, request):
        serializer = OrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        order = place_order(
            customer=request.user,
            items=data["items"],
            phone=data.get("phone", ""),
            note=data.get("note", ""),
            request=request,
        )
        order = self.get_queryset().get(pk=order.pk)
        return Response(OrderSerializer(order).data, status=status.HTTP_201_CREATED)

    @extend_schema(request=None, responses=OrderSerializer)
    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        """Cancel an order and return its stock. Customers can cancel their own unpaid orders."""
        order = self.get_object()
        if not request.user.is_team and order.status != Order.Status.PENDING:
            raise ValidationError({"status": ["Only orders that are still pending can be cancelled."]})
        change_status(order=order, new_status=Order.Status.CANCELLED, actor=request.user, request=request)
        return Response(OrderSerializer(self.get_queryset().get(pk=order.pk)).data)

    @extend_schema(request=OrderStatusSerializer, responses=OrderSerializer)
    @action(detail=True, methods=["post"], url_path="set-status", permission_classes=[IsTeamMember])
    def set_status(self, request, pk=None):
        """Move an order to paid, fulfilled or cancelled. Shop team only."""
        order = self.get_object()
        serializer = OrderStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        change_status(
            order=order, new_status=serializer.validated_data["status"], actor=request.user, request=request
        )
        return Response(OrderSerializer(self.get_queryset().get(pk=order.pk)).data)


DASHBOARD_CACHE_KEY = "dashboard:v1"
DASHBOARD_CACHE_SECONDS = 60


def _build_dashboard():
    now = timezone.now()
    since = now - timedelta(days=30)
    start_of_day = timezone.localtime(now).replace(hour=0, minute=0, second=0, microsecond=0)

    active = Product.objects.filter(is_active=True)
    value = active.aggregate(
        v=Sum(ExpressionWrapper(F("stock_on_hand") * F("cost_price"), output_field=DecimalField(max_digits=16, decimal_places=2)))
    )["v"] or Decimal("0")
    live_orders = Order.objects.exclude(status=Order.Status.CANCELLED)
    top = (
        OrderItem.objects.filter(order__created_at__gte=since)
        .exclude(order__status=Order.Status.CANCELLED)
        .values("product__sku", "product__name")
        .annotate(units=Sum("quantity"))
        .order_by("-units")[:5]
    )
    return {
        "generated_at": now,
        "products_active": active.count(),
        "products_low_stock": active.filter(stock_on_hand__lte=F("reorder_level")).count(),
        "products_out_of_stock": active.filter(stock_on_hand=0).count(),
        "stock_value_at_cost": value,
        "orders_today": live_orders.filter(created_at__gte=start_of_day).count(),
        "orders_pending": Order.objects.filter(status=Order.Status.PENDING).count(),
        "payments_needing_review": Payment.objects.filter(needs_review=True).count(),
        "revenue_last_30_days": live_orders.filter(created_at__gte=since).aggregate(t=Sum("total"))["t"] or Decimal("0"),
        "top_products_last_30_days": [
            {"sku": row["product__sku"], "name": row["product__name"], "units": row["units"]} for row in top
        ],
    }


class DashboardView(APIView):
    """Headline numbers for the admin portal. Cached for a minute to absorb repeat refreshes."""

    permission_classes = [IsTeamMember]

    @extend_schema(responses=DashboardSerializer)
    def get(self, request):
        data = cache.get_or_set(DASHBOARD_CACHE_KEY, _build_dashboard, DASHBOARD_CACHE_SECONDS)
        return Response(DashboardSerializer(data).data)
