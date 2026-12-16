"""Sign-in flows beyond username and password: email login, Google and phone codes."""
import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.tokens import RefreshToken

from .models import PhoneOTP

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


def _hash(phone: str, code: str) -> str:
    return salted_hmac("stocksense.phone-otp", f"{phone}:{code}", secret=settings.SECRET_KEY).hexdigest()


def issue_otp(phone: str):
    """Create a code for this number. Returns (code, None) or (None, seconds_to_wait)."""
    last = PhoneOTP.objects.filter(phone=phone).first()
    if last and timezone.now() - last.created_at < OTP_RESEND_AFTER:
        return None, int((OTP_RESEND_AFTER - (timezone.now() - last.created_at)).total_seconds()) + 1
    code = f"{secrets.randbelow(10**6):06d}"
    PhoneOTP.objects.create(phone=phone, code_hash=_hash(phone, code))
    return code, None


def check_otp(phone: str, code: str) -> bool:
    """True once for a correct, fresh, unused code. Wrong guesses count against the code."""
    otp = PhoneOTP.objects.filter(phone=phone, used=False, created_at__gte=timezone.now() - OTP_TTL).first()
    if not otp or otp.attempts >= OTP_MAX_ATTEMPTS:
        return False
    if not constant_time_compare(otp.code_hash, _hash(phone, code)):
        PhoneOTP.objects.filter(pk=otp.pk).update(attempts=otp.attempts + 1)
        return False
    PhoneOTP.objects.filter(pk=otp.pk).update(used=True)
    return True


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
