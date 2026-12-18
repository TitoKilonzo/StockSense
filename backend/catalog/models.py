from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q
from django.utils import timezone


class Category(models.Model):
    name = models.CharField(max_length=80, unique=True)
    description = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "categories"

    def __str__(self):
        return self.name


class Product(models.Model):
    sku = models.CharField(max_length=32, unique=True)
    name = models.CharField(max_length=160, db_index=True)
    description = models.TextField(blank=True)
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="products")
    price = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(0)])
    cost_price = models.DecimalField(max_digits=10, decimal_places=2, default=0, validators=[MinValueValidator(0)])
    # Maintained only through catalog.services.apply_stock_change so it always equals the sum of movements.
    stock_on_hand = models.IntegerField(default=0)
    reorder_level = models.PositiveIntegerField(default=5)
    lead_time_days = models.PositiveSmallIntegerField(default=3)
    # A link to a photo hosted elsewhere (a CDN or image host). Files are not stored here, so deploys never lose them.
    image_url = models.URLField(max_length=500, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]
        indexes = [
            models.Index(fields=["category", "is_active"]),
            models.Index(fields=["is_active", "stock_on_hand"]),
            models.Index(fields=["is_active", "name"]),  # default shop listing: active, ordered by name
            models.Index(fields=["price"]),
            models.Index(fields=["created_at"]),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(stock_on_hand__gte=0), name="product_stock_non_negative"),
            models.CheckConstraint(condition=Q(price__gte=0), name="product_price_non_negative"),
        ]

    def __str__(self):
        return f"{self.sku} {self.name}"

    @property
    def is_low_stock(self):
        return self.stock_on_hand <= self.reorder_level


class StockMovement(models.Model):
    """One signed change to a product's stock. The ledger the forecasting model learns from."""

    class Reason(models.TextChoices):
        PURCHASE = "purchase", "Purchase / restock"
        SALE = "sale", "Sale"
        RETURN = "return", "Return or cancelled order"
        ADJUSTMENT = "adjustment", "Manual adjustment"

    product = models.ForeignKey(Product, on_delete=models.PROTECT, related_name="movements")
    quantity = models.IntegerField(help_text="Signed: negative removes stock.")
    balance_after = models.IntegerField()
    reason = models.CharField(max_length=12, choices=Reason.choices)
    reference = models.CharField(max_length=40, blank=True)
    note = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="stock_movements"
    )
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["product", "-created_at"]),
            models.Index(fields=["reason", "created_at"]),
            models.Index(fields=["reference"]),
        ]
        constraints = [
            models.CheckConstraint(condition=~Q(quantity=0), name="movement_quantity_non_zero"),
        ]

    def __str__(self):
        return f"{self.product_id} {self.quantity:+d} ({self.reason})"
