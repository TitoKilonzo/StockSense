from django.urls import include, path
from rest_framework.routers import DefaultRouter

from accounts import views as account_views
from analytics import views as analytics_views
from assistant import views as assistant_views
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
    path("auth/google/", account_views.GoogleLoginView.as_view(), name="auth-google"),
    path("auth/phone/request/", account_views.PhoneRequestView.as_view(), name="auth-phone-request"),
    path("auth/phone/verify/", account_views.PhoneVerifyView.as_view(), name="auth-phone-verify"),
    path("auth/password-reset/request/", account_views.PasswordResetRequestView.as_view(), name="auth-reset-request"),
    path("auth/password-reset/verify/", account_views.PasswordResetVerifyView.as_view(), name="auth-reset-verify"),
    path("auth/password-reset/confirm/", account_views.PasswordResetConfirmView.as_view(), name="auth-reset-confirm"),
    path("auth/me/", account_views.MeView.as_view(), name="auth-me"),
    path("auth/change-password/", account_views.ChangePasswordView.as_view(), name="auth-change-password"),
    path("payments/callback/<str:secret>/", CallbackView.as_view(), name="payment-callback"),
    path("dashboard/", DashboardView.as_view(), name="dashboard"),
    path("assistant/chat/", assistant_views.ChatView.as_view(), name="assistant-chat"),
    path("analytics/overview/", analytics_views.OverviewView.as_view(), name="analytics-overview"),
    path("analytics/me/", analytics_views.MyOverviewView.as_view(), name="analytics-me"),
    path("analytics/export/", analytics_views.ExportView.as_view(), name="analytics-export"),
    path("", include(router.urls)),
]
