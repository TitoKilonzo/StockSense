from rest_framework import serializers

from .models import Category, Product, StockMovement


class CategorySerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Category
        fields = ["id", "name", "description", "product_count"]


class ProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    is_low_stock = serializers.BooleanField(read_only=True)

    class Meta:
        model = Product
        fields = [
            "id", "sku", "name", "description", "category", "category_name",
            "price", "cost_price", "stock_on_hand", "reorder_level", "lead_time_days", "image_url",
            "is_active", "is_low_stock", "created_at", "updated_at",
        ]
        # Stock changes only through the stock endpoint and orders, so the ledger stays complete.
        read_only_fields = ["id", "stock_on_hand", "created_at", "updated_at"]

    def validate_sku(self, value):
        return value.strip().upper()

    def validate_image_url(self, value):
        value = value.strip()
        if value and not value.lower().startswith("https://"):
            raise serializers.ValidationError("Use a secure link that starts with https://.")
        return value

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get("request")
        if request is not None and not request.user.is_team:
            data.pop("cost_price", None)
        return data


class StockMovementSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source="product.sku", read_only=True)
    created_by_username = serializers.CharField(source="created_by.username", read_only=True, default=None)

    class Meta:
        model = StockMovement
        fields = [
            "id", "product", "product_sku", "quantity", "balance_after", "reason",
            "reference", "note", "created_by", "created_by_username", "created_at",
        ]
        read_only_fields = fields


class StockAdjustSerializer(serializers.Serializer):
    ALLOWED_REASONS = [
        StockMovement.Reason.PURCHASE,
        StockMovement.Reason.RETURN,
        StockMovement.Reason.ADJUSTMENT,
    ]

    quantity = serializers.IntegerField(help_text="Units to add (positive) or remove (negative, adjustments only).")
    reason = serializers.ChoiceField(choices=[(r.value, r.label) for r in ALLOWED_REASONS])
    note = serializers.CharField(required=False, allow_blank=True, max_length=255)

    def validate_quantity(self, value):
        if value == 0:
            raise serializers.ValidationError("Quantity must not be zero.")
        if abs(value) > 100000:
            raise serializers.ValidationError("Quantity is too large.")
        return value

    def validate(self, attrs):
        if attrs["reason"] != StockMovement.Reason.ADJUSTMENT and attrs["quantity"] < 0:
            raise serializers.ValidationError({"quantity": "Only manual adjustments can remove stock."})
        return attrs


MAX_PUBLIC_QUANTITY = 50


class PublicProductSerializer(serializers.ModelSerializer):
    """What shoppers may see: no cost price, no exact stock beyond what they can order at once."""

    category_name = serializers.CharField(source="category.name", read_only=True)
    availability = serializers.SerializerMethodField()
    max_quantity = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = ["id", "sku", "name", "description", "category", "category_name", "price", "image_url", "availability", "max_quantity"]
        read_only_fields = fields

    def get_availability(self, obj) -> str:
        if obj.stock_on_hand <= 0:
            return "out"
        return "low" if obj.stock_on_hand <= obj.reorder_level else "in_stock"

    def get_max_quantity(self, obj) -> int:
        return min(max(obj.stock_on_hand, 0), MAX_PUBLIC_QUANTITY)
