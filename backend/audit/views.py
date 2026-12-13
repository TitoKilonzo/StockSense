from rest_framework import viewsets

from accounts.permissions import IsAdminRole

from .models import AuditLog
from .serializers import AuditLogSerializer


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    """Read-only audit trail. Admins only."""

    serializer_class = AuditLogSerializer
    permission_classes = [IsAdminRole]
    queryset = AuditLog.objects.select_related("actor")
    filterset_fields = ["action", "entity", "entity_id", "actor"]
    search_fields = ["action", "entity", "entity_id"]
    ordering_fields = ["created_at", "action"]
