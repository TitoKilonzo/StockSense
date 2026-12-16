from django.db.models import Count, F, Q
from drf_spectacular.utils import extend_schema
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.response import Response

from accounts.permissions import IsTeamMember, ManagerWriteOrReadOnly
from audit.services import record

from .cache import CachedListMixin
from .filters import ProductFilter, PublicProductFilter, StockMovementFilter
from .models import Category, Product, StockMovement
from .serializers import (
    CategorySerializer,
    ProductSerializer,
    PublicProductSerializer,
    StockAdjustSerializer,
    StockMovementSerializer,
)
from .services import apply_stock_change


class CategoryViewSet(CachedListMixin, viewsets.ModelViewSet):
    cache_scope = "admin"
    serializer_class = CategorySerializer
    permission_classes = [ManagerWriteOrReadOnly]
    search_fields = ["name"]
    ordering_fields = ["name"]

    def get_queryset(self):
        return Category.objects.annotate(
            product_count=Count("products", filter=Q(products__is_active=True))
        ).order_by("name")

    def perform_create(self, serializer):
        category = serializer.save()
        record(self.request.user, "category.create", "category", category.pk, request=self.request, name=category.name)

    def perform_update(self, serializer):
        category = serializer.save()
        record(self.request.user, "category.update", "category", category.pk, request=self.request, name=category.name)

    def perform_destroy(self, instance):
        pk, name = instance.pk, instance.name
        instance.delete()
        record(self.request.user, "category.delete", "category", pk, request=self.request, name=name)

    def destroy(self, request, *args, **kwargs):
        category = self.get_object()
        if category.products.exists():
            return Response(
                {"detail": "This category still has products. Move or deactivate them first."},
                status=status.HTTP_409_CONFLICT,
            )
        return super().destroy(request, *args, **kwargs)


class ProductViewSet(viewsets.ModelViewSet):
    serializer_class = ProductSerializer
    permission_classes = [ManagerWriteOrReadOnly]
    filterset_class = ProductFilter
    search_fields = ["name", "sku", "description"]
    ordering_fields = ["name", "sku", "price", "stock_on_hand", "created_at"]

    def get_queryset(self):
        queryset = Product.objects.select_related("category")
        if getattr(self, "swagger_fake_view", False):  # schema generation has no real user
            return queryset
        if not self.request.user.is_team:
            queryset = queryset.filter(is_active=True)
        return queryset

    def perform_create(self, serializer):
        product = serializer.save()
        record(self.request.user, "product.create", "product", product.pk, request=self.request, sku=product.sku)

    def perform_update(self, serializer):
        product = serializer.save()
        record(
            self.request.user, "product.update", "product", product.pk, request=self.request,
            sku=product.sku, fields=sorted(serializer.validated_data),
        )

    def perform_destroy(self, instance):
        # Soft delete: the stock ledger and past orders keep pointing at the product.
        instance.is_active = False
        instance.save(update_fields=["is_active", "updated_at"])
        record(self.request.user, "product.deactivate", "product", instance.pk, request=self.request, sku=instance.sku)

    @extend_schema(request=StockAdjustSerializer, responses={201: StockMovementSerializer})
    @action(detail=True, methods=["post"], url_path="adjust-stock", permission_classes=[IsTeamMember])
    def adjust_stock(self, request, pk=None):
        """Receive stock, record a return, or correct a miscount."""
        product = self.get_object()
        serializer = StockAdjustSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        movement = apply_stock_change(
            product=product,
            delta=data["quantity"],
            reason=data["reason"],
            user=request.user,
            note=data.get("note", ""),
        )
        record(
            request.user, "stock.adjust", "product", product.pk, request=request,
            quantity=data["quantity"], reason=data["reason"], balance_after=movement.balance_after,
        )
        movement = StockMovement.objects.select_related("product", "created_by").get(pk=movement.pk)
        return Response(StockMovementSerializer(movement).data, status=status.HTTP_201_CREATED)

    @extend_schema(responses=ProductSerializer(many=True))
    @action(detail=False, methods=["get"], url_path="low-stock", permission_classes=[IsTeamMember])
    def low_stock(self, request):
        """Active products at or below their reorder level, most urgent first."""
        queryset = self.filter_queryset(
            self.get_queryset().filter(is_active=True, stock_on_hand__lte=F("reorder_level"))
        ).order_by("stock_on_hand", "name")
        page = self.paginate_queryset(queryset)
        serializer = self.get_serializer(page, many=True)
        return self.get_paginated_response(serializer.data)

    @extend_schema(responses=StockMovementSerializer(many=True))
    @action(detail=True, methods=["get"], permission_classes=[IsTeamMember])
    def movements(self, request, pk=None):
        """Stock ledger for one product, newest first."""
        product = self.get_object()
        queryset = product.movements.select_related("created_by")
        page = self.paginate_queryset(queryset)
        serializer = StockMovementSerializer(page, many=True, context=self.get_serializer_context())
        return self.get_paginated_response(serializer.data)


class StockMovementViewSet(viewsets.ReadOnlyModelViewSet):
    """The full stock ledger across all products. Shop team only."""

    serializer_class = StockMovementSerializer
    permission_classes = [IsTeamMember]
    queryset = StockMovement.objects.select_related("product", "created_by")
    filterset_class = StockMovementFilter
    search_fields = ["product__sku", "product__name", "reference"]
    ordering_fields = ["created_at", "quantity"]


class PublicCatalogMixin:
    """The storefront catalogue: open to everyone, read-only, and safe for browsers and the service worker to cache."""

    authentication_classes = []  # an expired token in the browser must not turn a public page into a 401
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "shop"

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        if request.method == "GET" and response.status_code == 200:
            response["Cache-Control"] = "public, max-age=30"
        return response


class PublicProductViewSet(PublicCatalogMixin, viewsets.ReadOnlyModelViewSet):
    """Active products as shoppers see them."""

    serializer_class = PublicProductSerializer
    queryset = Product.objects.filter(is_active=True).select_related("category")
    filterset_class = PublicProductFilter
    search_fields = ["name", "sku", "description"]
    ordering_fields = ["name", "price"]


class PublicCategoryViewSet(CachedListMixin, PublicCatalogMixin, viewsets.ReadOnlyModelViewSet):
    cache_scope = "shop"
    serializer_class = CategorySerializer
    search_fields = ["name"]
    ordering_fields = ["name"]

    def get_queryset(self):
        return (
            Category.objects.annotate(product_count=Count("products", filter=Q(products__is_active=True)))
            .filter(product_count__gt=0)
            .order_by("name")
        )
