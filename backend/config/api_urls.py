from django.urls import include, path
from rest_framework.routers import DefaultRouter

from accounts import views as account_views
from audit.views import AuditLogViewSet
from catalog.views import (
    CategoryViewSet,
    ProductViewSet,
    PublicCategoryViewSet,
    PublicProductViewSet,
    StockMovementViewSet,
)
from orders.views import DashboardView, OrderViewSet
from payments.views import CallbackView, PaymentViewSet

from .views import HealthView

router = DefaultRouter()
router.register("users", account_views.UserViewSet, basename="user")
router.register("shop/products", PublicProductViewSet, basename="shop-product")
router.register("shop/categories", PublicCategoryViewSet, basename="shop-category")
router.register("categories", CategoryViewSet, basename="category")
router.register("products", ProductViewSet, basename="product")
router.register("stock-movements", StockMovementViewSet, basename="stockmovement")
router.register("orders", OrderViewSet, basename="order")
router.register("payments", PaymentViewSet, basename="payment")
router.register("audit-logs", AuditLogViewSet, basename="auditlog")

urlpatterns = [
    path("health/", HealthView.as_view(), name="health"),
    path("auth/register/", account_views.RegisterView.as_view(), name="auth-register"),
    path("auth/token/", account_views.LoginView.as_view(), name="auth-token"),
    path("auth/token/refresh/", account_views.RefreshView.as_view(), name="auth-token-refresh"),
    path("auth/me/", account_views.MeView.as_view(), name="auth-me"),
    path("auth/change-password/", account_views.ChangePasswordView.as_view(), name="auth-change-password"),
    path("payments/callback/<str:secret>/", CallbackView.as_view(), name="payment-callback"),
    path("dashboard/", DashboardView.as_view(), name="dashboard"),
    path("", include(router.urls)),
]
