from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    class Role(models.TextChoices):
        ADMIN = "admin", "Admin"
        MANAGER = "manager", "Manager"
        STAFF = "staff", "Cashier"
        CUSTOMER = "customer", "Customer"

    email = models.EmailField("email address", unique=True)
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.CUSTOMER, db_index=True)
    # Stored in international format without a plus sign, e.g. 254712345678.
    phone = models.CharField(max_length=12, blank=True, db_index=True)
    # Google account id (the "sub" claim), set when the person signs in with Google.
    google_sub = models.CharField(max_length=64, unique=True, null=True, blank=True)

    class Meta(AbstractUser.Meta):
        indexes = [models.Index(fields=["date_joined"])]

    def save(self, *args, **kwargs):
        if self.is_superuser and self.role != self.Role.ADMIN:
            self.role = self.Role.ADMIN
            update_fields = kwargs.get("update_fields")
            if update_fields is not None:
                kwargs["update_fields"] = {*update_fields, "role"}
        super().save(*args, **kwargs)

    @property
    def is_team(self):
        return self.role in (self.Role.ADMIN, self.Role.MANAGER, self.Role.STAFF)


class PhoneOTP(models.Model):
    """A one-time sign-in code sent by SMS. Only a salted hash of the code is stored."""

    phone = models.CharField(max_length=12, db_index=True)
    code_hash = models.CharField(max_length=64)
    attempts = models.PositiveSmallIntegerField(default=0)
    used = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["phone", "-created_at"])]


class PasswordResetCode(models.Model):
    """A one-time code emailed for a password reset. Only a salted hash of the code is stored."""

    email = models.CharField(max_length=254, db_index=True)
    code_hash = models.CharField(max_length=64)
    attempts = models.PositiveSmallIntegerField(default=0)
    used = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["email", "-created_at"])]
