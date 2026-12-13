from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers, status, viewsets
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from audit.services import record

from .models import User
from .permissions import IsAdminRole
from .serializers import (
    AdminUserSerializer,
    ChangePasswordSerializer,
    MeUpdateSerializer,
    RegisterSerializer,
    UserSerializer,
)


class LoginView(TokenObtainPairView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"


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
