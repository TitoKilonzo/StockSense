from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from . import cache
from .models import Category, Product

# Stock movements save only these fields, and they cannot change which category lists a product counts in.
_COUNT_FIELDS = {"is_active", "category"}


@receiver([post_save, post_delete], sender=Category)
def category_changed(sender, **kwargs):
    cache.bump()


@receiver(post_save, sender=Product)
def product_saved(sender, created, update_fields, **kwargs):
    if created or update_fields is None or _COUNT_FIELDS & set(update_fields):
        cache.bump()


@receiver(post_delete, sender=Product)
def product_deleted(sender, **kwargs):
    cache.bump()
