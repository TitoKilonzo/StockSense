import logging

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers, status, viewsets
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from audit.services import record

from . import login as flows, mail, sms, social

from .models import User
from .permissions import IsAdminRole
from .validators import normalize_msisdn
from .serializers import (
    AdminUserSerializer,
    ChangePasswordSerializer,
    MeUpdateSerializer,
    RegisterSerializer,
    UserSerializer,
)


log = logging.getLogger(__name__)


class LoginView(TokenObtainPairView):
    serializer_class = flows.EmailOrUsernameTokenSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"


class TokensSerializer(serializers.Serializer):
    access = serializers.CharField()
    refresh = serializers.CharField()


class GoogleLoginView(APIView):
    """Exchange a Google ID token for StockSense tokens."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    @extend_schema(request=flows.GoogleSerializer, responses=TokensSerializer)
    def post(self, request):
        ser = flows.GoogleSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        try:
            claims = social.verify_google_credential(ser.validated_data["credential"])
        except social.GoogleNotConfigured:
            return Response({"detail": "Google sign-in isn't set up on this server."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except social.GoogleTokenInvalid:
            return Response({"detail": "Google couldn't confirm that sign-in. Try again."}, status=status.HTTP_401_UNAUTHORIZED)
        if not claims.get("email_verified") or not claims.get("email"):
            return Response({"detail": "Your Google email isn't verified."}, status=status.HTTP_401_UNAUTHORIZED)
        user, created = flows.user_for_google(claims)
        if not user.is_active:
            return Response({"detail": "This account is turned off."}, status=status.HTTP_401_UNAUTHORIZED)
        record(user, "user.register" if created else "user.login_google", "user", user.pk, request=request)
        return Response(flows.tokens_for(user))


class PhoneRequestView(APIView):
    """Send a 6-digit sign-in code by SMS."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp"

    @extend_schema(request=flows.PhoneRequestSerializer, responses={202: None})
    def post(self, request):
        ser = flows.PhoneRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        try:
            phone = normalize_msisdn(ser.validated_data["phone"])
        except serializers.ValidationError as exc:
            raise serializers.ValidationError({"phone": exc.detail})
        code, wait = flows.issue_otp(phone)
        if code is None:
            return Response({"detail": f"A code was just sent. You can ask for another in {wait} seconds."}, status=status.HTTP_429_TOO_MANY_REQUESTS)
        try:
            sms.send_sms(phone, f"Your StockSense code is {code}. It expires in 5 minutes.")
        except sms.SmsUnavailable:
            return Response({"detail": "Phone sign-in isn't available right now. Use email or Google."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({"detail": "Code sent."}, status=status.HTTP_202_ACCEPTED)


class PhoneVerifyView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp"

    @extend_schema(request=flows.PhoneVerifySerializer, responses=TokensSerializer)
    def post(self, request):
        ser = flows.PhoneVerifySerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        try:
            phone = normalize_msisdn(ser.validated_data["phone"])
        except serializers.ValidationError as exc:
            raise serializers.ValidationError({"phone": exc.detail})
        if not flows.check_otp(phone, ser.validated_data["code"]):
            return Response({"detail": "That code is wrong or has expired. Ask for a new one."}, status=status.HTTP_401_UNAUTHORIZED)
        user, created = flows.user_for_phone(phone)
        if not user.is_active:
            return Response({"detail": "This account is turned off."}, status=status.HTTP_401_UNAUTHORIZED)
        record(user, "user.register" if created else "user.login_phone", "user", user.pk, request=request)
        return Response(flows.tokens_for(user))


class PasswordResetRequestView(APIView):
    """Email a 6-digit code. The answer is the same whether or not the email has an account."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp"

    @extend_schema(request=flows.ResetRequestSerializer, responses={202: None})
    def post(self, request):
        ser = flows.ResetRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        email = ser.validated_data["email"].strip().lower()
        if not mail.configured():
            return Response({"detail": "Password reset by email isn't available right now."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        user = flows.reset_user(email)
        if user:
            code, _wait = flows.issue_code(flows.PasswordResetCode, "email", email)
            if code:
                try:
                    mail.send_reset_code(email, code)
                except Exception:
                    log.exception("reset email failed")
                    return Response({"detail": "Couldn't send the email. Please try again."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response({"detail": "If that email has an account, a code is on its way."}, status=status.HTTP_202_ACCEPTED)


class PasswordResetVerifyView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp"

    @extend_schema(request=flows.ResetVerifySerializer, responses=flows.ResetTokenSerializer)
    def post(self, request):
        ser = flows.ResetVerifySerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        email = ser.validated_data["email"].strip().lower()
        user = flows.reset_user(email)
        ok = flows.check_code(flows.PasswordResetCode, "email", email, ser.validated_data["code"], ttl=flows.RESET_CODE_TTL)
        if not (user and ok):
            return Response({"detail": "That code is wrong or has expired. Ask for a new one."}, status=status.HTTP_401_UNAUTHORIZED)
        return Response({"reset_token": flows.make_reset_token(user)})


class PasswordResetConfirmView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "otp"

    @extend_schema(request=flows.ResetConfirmSerializer, responses={200: None})
    def post(self, request):
        ser = flows.ResetConfirmSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        user = flows.user_from_reset_token(ser.validated_data["reset_token"])
        if not user:
            return Response({"detail": "This reset link has expired. Start again from Forgot password."}, status=status.HTTP_401_UNAUTHORIZED)
        try:
            validate_password(ser.validated_data["new_password"], user=user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"new_password": list(exc.messages)})
        user.set_password(ser.validated_data["new_password"])
        user.save(update_fields=["password"])
        record(user, "user.password_reset", "user", user.pk, request=request)
        return Response({"detail": "Password changed."})


class RefreshView(TokenRefreshView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"


class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    @extend_schema(responses={201: UserSerializer})
    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        record(user, "user.register", "user", user.pk, request=request)
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)


class MeView(generics.RetrieveUpdateAPIView):
    def get_object(self):
        return self.request.user

    def get_serializer_class(self):
        return UserSerializer if self.request.method == "GET" else MeUpdateSerializer

    @extend_schema(request=MeUpdateSerializer, responses=UserSerializer)
    def patch(self, request, *args, **kwargs):
        return self._update(request, partial=True)

    @extend_schema(request=MeUpdateSerializer, responses=UserSerializer)
    def put(self, request, *args, **kwargs):
        return self._update(request, partial=False)

    def _update(self, request, partial):
        serializer = MeUpdateSerializer(request.user, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(UserSerializer(user).data)


class ChangePasswordView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    @extend_schema(request=ChangePasswordSerializer, responses={204: None})
    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password"])
        record(request.user, "user.password_change", "user", request.user.pk, request=request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class UserViewSet(viewsets.ModelViewSet):
    """User management. Admins only."""

    serializer_class = AdminUserSerializer
    permission_classes = [IsAdminRole]
    queryset = User.objects.order_by("username")
    filterset_fields = ["role", "is_active"]
    search_fields = ["username", "email", "first_name", "last_name", "phone"]
    ordering_fields = ["username", "date_joined", "role"]

    def perform_create(self, serializer):
        user = serializer.save()
        record(self.request.user, "user.create", "user", user.pk, request=self.request, role=user.role)

    def perform_update(self, serializer):
        target = serializer.instance
        if target.pk == self.request.user.pk:
            data = serializer.validated_data
            if data.get("role", target.role) != target.role or data.get("is_active", target.is_active) is False:
                raise serializers.ValidationError("You cannot change your own role or deactivate yourself.")
        old_role = target.role
        user = serializer.save()
        record(
            self.request.user, "user.update", "user", user.pk, request=self.request,
            old_role=old_role, new_role=user.role, is_active=user.is_active,
        )

    def perform_destroy(self, instance):
        if instance.pk == self.request.user.pk:
            raise serializers.ValidationError("You cannot delete your own account.")
        # Deactivate instead of deleting so orders and the audit trail keep their references.
        instance.is_active = False
        instance.save(update_fields=["is_active"])
        record(self.request.user, "user.deactivate", "user", instance.pk, request=self.request)
