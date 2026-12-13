from rest_framework import serializers

from accounts.validators import normalize_msisdn
from orders.models import Order

from .models import Payment


def mask_phone(phone):
    return f"{phone[:6]}***{phone[-3:]}" if len(phone) >= 9 else "***"


class PaymentSerializer(serializers.ModelSerializer):
    order_reference = serializers.CharField(source="order.reference", read_only=True)
    phone = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = [
            "id", "order", "order_reference", "phone", "amount", "status", "mpesa_receipt",
            "result_desc", "needs_review", "created_at", "updated_at",
        ]
        read_only_fields = fields

    def get_phone(self, obj) -> str:
        return mask_phone(obj.phone)


class PaymentCreateSerializer(serializers.Serializer):
    order = serializers.PrimaryKeyRelatedField(queryset=Order.objects.none())
    phone = serializers.CharField(required=False, allow_blank=True, help_text="M-Pesa number, e.g. 0712345678.")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        request = self.context.get("request")
        if request is not None:
            orders = Order.objects.all() if request.user.is_team else Order.objects.filter(customer=request.user)
            self.fields["order"].queryset = orders

    def validate_phone(self, value):
        return normalize_msisdn(value)
