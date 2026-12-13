import hmac

from django.conf import settings
from django.http import Http404
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Payment
from .serializers import PaymentCreateSerializer, PaymentSerializer
from .services import InvalidCallback, handle_callback, initiate_payment, refresh_payment


class PaymentViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """Start an M-Pesa payment for an order and follow its progress."""

    serializer_class = PaymentSerializer
    filterset_fields = ["status", "order", "needs_review"]
    ordering_fields = ["created_at", "amount"]
    search_fields = ["mpesa_receipt", "order__customer__username"]

    def get_queryset(self):
        queryset = Payment.objects.select_related("order")
        if getattr(self, "swagger_fake_view", False):
            return queryset
        if not self.request.user.is_team:
            queryset = queryset.filter(order__customer=self.request.user)
        return queryset

    def get_throttles(self):
        # Starting or re-checking a payment calls Safaricom, so it gets its own, tighter limit.
        if self.action in ("create", "refresh"):
            self.throttle_scope = "payment"
        return super().get_throttles()

    @extend_schema(request=PaymentCreateSerializer, responses={201: PaymentSerializer})
    def create(self, request):
        """Send an M-Pesa prompt to the customer's phone for a pending order."""
        serializer = PaymentCreateSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        payment = initiate_payment(
            order=serializer.validated_data["order"],
            phone=serializer.validated_data.get("phone", ""),
            user=request.user,
            request=request,
        )
        return Response(PaymentSerializer(payment).data, status=status.HTTP_201_CREATED)

    @extend_schema(request=None, responses=PaymentSerializer)
    @action(detail=True, methods=["post"])
    def refresh(self, request, pk=None):
        """Ask M-Pesa for the result when the confirmation has not arrived."""
        payment = refresh_payment(self.get_object())
        return Response(PaymentSerializer(payment).data)


class CallbackView(APIView):
    """Receives Safaricom's payment result.

    Safaricom does not sign callbacks, so the URL carries a long random secret, the payment must
    already exist, and the amount is checked against the order before anything is marked paid.
    """

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = []

    @extend_schema(exclude=True)
    def post(self, request, secret):
        expected = settings.MPESA.get("CALLBACK_SECRET") or ""
        if not expected or not hmac.compare_digest(secret.encode(), expected.encode()):
            raise Http404
        try:
            handle_callback(request.data)
        except InvalidCallback:
            return Response({"ResultCode": 1, "ResultDesc": "Invalid payload"}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"ResultCode": 0, "ResultDesc": "Accepted"})
