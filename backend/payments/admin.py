from django.contrib import admin

from .models import Payment


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ("id", "order", "amount", "status", "mpesa_receipt", "needs_review", "created_at")
    list_filter = ("status", "needs_review")
    search_fields = ("mpesa_receipt", "checkout_request_id", "order__id")
    readonly_fields = [f.name for f in Payment._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
