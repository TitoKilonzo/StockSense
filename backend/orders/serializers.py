from rest_framework import serializers

from accounts.validators import normalize_msisdn
from catalog.models import Product

from .models import Order, OrderItem

MAX_LINES = 50


class OrderItemSerializer(serializers.ModelSerializer):
    sku = serializers.CharField(source="product.sku", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    line_total = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = OrderItem
        fields = ["product", "sku", "product_name", "quantity", "unit_price", "line_total"]
        read_only_fields = fields


class OrderSerializer(serializers.ModelSerializer):
    reference = serializers.CharField(read_only=True)
    customer_username = serializers.CharField(source="customer.username", read_only=True)
    items = OrderItemSerializer(many=True, read_only=True)

    class Meta:
        model = Order
        fields = [
            "id", "reference", "customer", "customer_username", "status", "total",
            "phone", "note", "items", "created_at", "updated_at",
        ]
        read_only_fields = fields


class OrderLineInputSerializer(serializers.Serializer):
    product = serializers.PrimaryKeyRelatedField(queryset=Product.objects.filter(is_active=True))
    quantity = serializers.IntegerField(min_value=1, max_value=1000)


class OrderCreateSerializer(serializers.Serializer):
    items = OrderLineInputSerializer(many=True, allow_empty=False)
    phone = serializers.CharField(required=False, allow_blank=True, help_text="M-Pesa number, e.g. 0712345678.")
    note = serializers.CharField(required=False, allow_blank=True, max_length=255)

    def validate_items(self, value):
        if len(value) > MAX_LINES:
            raise serializers.ValidationError(f"An order can have at most {MAX_LINES} lines.")
        return value

    def validate_phone(self, value):
        return normalize_msisdn(value)


class OrderStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Order.Status.choices)


class DashboardSerializer(serializers.Serializer):
    generated_at = serializers.DateTimeField()
    products_active = serializers.IntegerField()
    products_low_stock = serializers.IntegerField()
    products_out_of_stock = serializers.IntegerField()
    stock_value_at_cost = serializers.DecimalField(max_digits=14, decimal_places=2)
    orders_today = serializers.IntegerField()
    orders_pending = serializers.IntegerField()
    payments_needing_review = serializers.IntegerField()
    revenue_last_30_days = serializers.DecimalField(max_digits=14, decimal_places=2)
    previous_revenue_30_days = serializers.DecimalField(max_digits=14, decimal_places=2)
    orders_last_30_days = serializers.IntegerField()
    orders_previous_30_days = serializers.IntegerField()
    customers_total = serializers.IntegerField()
    customers_new_30_days = serializers.IntegerField()
    monthly = serializers.ListField(child=serializers.DictField())
    stock_health = serializers.DictField(child=serializers.IntegerField())
    sales_by_category = serializers.ListField(child=serializers.DictField())
    top_products_last_30_days = serializers.ListField(child=serializers.DictField())
