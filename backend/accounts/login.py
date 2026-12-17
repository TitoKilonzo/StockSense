"""Sign-in flows beyond username and password: email login, Google and phone codes."""
import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core import signing
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.tokens import RefreshToken

from .models import PasswordResetCode, PhoneOTP

User = get_user_model()

OTP_TTL = timedelta(minutes=5)
OTP_RESEND_AFTER = timedelta(seconds=60)
OTP_MAX_ATTEMPTS = 5


class EmailOrUsernameTokenSerializer(TokenObtainPairSerializer):
    """Accepts an email address or a username in the `username` field."""

    def validate(self, attrs):
        ident = (attrs.get(self.username_field) or "").strip()
        if "@" in ident:
            match = User.objects.filter(email__iexact=ident).only("username").first()
            if match:
                attrs[self.username_field] = match.username
        return super().validate(attrs)


def tokens_for(user) -> dict:
    refresh = RefreshToken.for_user(user)
    return {"access": str(refresh.access_token), "refresh": str(refresh)}


def _hash(target: str, code: str) -> str:
    return salted_hmac("stocksense.one-time-code", f"{target}:{code}", secret=settings.SECRET_KEY).hexdigest()


def issue_code(model, field: str, target: str):
    """Create a code for this phone or email. Returns (code, None), or (None, seconds_to_wait) if one was just sent."""
    last = model.objects.filter(**{field: target}).first()
    if last and timezone.now() - last.created_at < OTP_RESEND_AFTER:
        return None, int((OTP_RESEND_AFTER - (timezone.now() - last.created_at)).total_seconds()) + 1
    code = f"{secrets.randbelow(10**6):06d}"
    model.objects.create(**{field: target, "code_hash": _hash(target, code)})
    return code, None


def check_code(model, field: str, target: str, code: str, ttl=OTP_TTL) -> bool:
    """True once for a correct, fresh, unused code. Wrong guesses count against the code."""
    row = model.objects.filter(**{field: target}, used=False, created_at__gte=timezone.now() - ttl).first()
    if not row or row.attempts >= OTP_MAX_ATTEMPTS:
        return False
    if not constant_time_compare(row.code_hash, _hash(target, code)):
        model.objects.filter(pk=row.pk).update(attempts=row.attempts + 1)
        return False
    model.objects.filter(pk=row.pk).update(used=True)
    return True


def issue_otp(phone: str):
    return issue_code(PhoneOTP, "phone", phone)


def check_otp(phone: str, code: str) -> bool:
    return check_code(PhoneOTP, "phone", phone, code)


# Password reset by email: request a code, trade it for a short-lived token, then set the new password.
RESET_CODE_TTL = timedelta(minutes=10)
RESET_TOKEN_MAX_AGE = 600
_RESET_SALT = "stocksense.password-reset"


def reset_user(email: str):
    """The account a reset email would go to, or None. Placeholder phone-only emails never qualify."""
    if email.endswith("@phone.invalid"):
        return None
    return User.objects.filter(email__iexact=email, is_active=True).first()


def _fingerprint(user) -> str:
    # Changes the moment the password changes, so a reset token works exactly once.
    return salted_hmac(_RESET_SALT, user.password, secret=settings.SECRET_KEY).hexdigest()[:16]


def make_reset_token(user) -> str:
    return signing.dumps({"u": user.pk, "f": _fingerprint(user)}, salt=_RESET_SALT)


def user_from_reset_token(token: str):
    try:
        data = signing.loads(token, salt=_RESET_SALT, max_age=RESET_TOKEN_MAX_AGE)
    except signing.BadSignature:
        return None
    user = User.objects.filter(pk=data.get("u"), is_active=True).first()
    return user if user and constant_time_compare(data.get("f", ""), _fingerprint(user)) else None


def _unique_username(base: str) -> str:
    base = re.sub(r"[^a-zA-Z0-9_.-]", "", base)[:20] or "user"
    name, n = base, 1
    while User.objects.filter(username__iexact=name).exists():
        n += 1
        name = f"{base}{n}"
    return name


def user_for_phone(phone: str):
    user = User.objects.filter(phone=phone, is_active=True).order_by("date_joined").first()
    if user:
        return user, False
    user = User(username=_unique_username(f"p{phone}"), email=f"{phone}@phone.invalid", phone=phone, role=User.Role.CUSTOMER)
    user.set_unusable_password()
    user.save()
    return user, True


def user_for_google(claims: dict):
    sub, email = claims["sub"], claims["email"].lower()
    user = User.objects.filter(google_sub=sub).first()
    if user:
        return user, False
    user = User.objects.filter(email__iexact=email).first()
    if user:  # same verified email: link the Google account to the existing one
        user.google_sub = sub
        user.save(update_fields=["google_sub"])
        return user, False
    user = User(
        username=_unique_username(email.split("@")[0]), email=email, google_sub=sub, role=User.Role.CUSTOMER,
        first_name=claims.get("given_name", "")[:150], last_name=claims.get("family_name", "")[:150],
    )
    user.set_unusable_password()
    user.save()
    return user, True


class GoogleSerializer(serializers.Serializer):
    credential = serializers.CharField(max_length=4096)


class PhoneRequestSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)


class PhoneVerifySerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)
    code = serializers.RegexField(r"^\d{6}$", error_messages={"invalid": "Enter the 6-digit code."})


class ResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)


class ResetVerifySerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    code = serializers.RegexField(r"^\d{6}$", error_messages={"invalid": "Enter the 6-digit code."})


class ResetConfirmSerializer(serializers.Serializer):
    reset_token = serializers.CharField(max_length=512)
    new_password = serializers.CharField(max_length=128, write_only=True)


class ResetTokenSerializer(serializers.Serializer):
    reset_token = serializers.CharField()
