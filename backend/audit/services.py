from django.conf import settings

from .models import AuditLog


def _client_ip(request):
    if request is None:
        return None
    if settings.TRUST_X_FORWARDED_FOR:
        forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
        if forwarded:
            return forwarded.split(",")[0].strip() or None
    return request.META.get("REMOTE_ADDR") or None


def record(actor, action, entity, entity_id, *, request=None, **metadata):
    """Write one audit entry. Call it inside the same transaction as the change it describes."""
    if actor is not None and not getattr(actor, "pk", None):
        actor = None
    return AuditLog.objects.create(
        actor=actor,
        action=action,
        entity=entity,
        entity_id=str(entity_id),
        metadata=metadata,
        ip_address=_client_ip(request),
    )
