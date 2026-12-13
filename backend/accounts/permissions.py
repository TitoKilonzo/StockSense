from rest_framework.permissions import SAFE_METHODS, BasePermission

ADMIN = ("admin",)
MANAGERS = ("admin", "manager")
TEAM = ("admin", "manager", "staff")


def _has_role(request, roles):
    user = request.user
    return bool(user and user.is_authenticated and user.is_active and user.role in roles)


class IsAdminRole(BasePermission):
    def has_permission(self, request, view):
        return _has_role(request, ADMIN)


class IsManagerOrAdmin(BasePermission):
    def has_permission(self, request, view):
        return _has_role(request, MANAGERS)


class IsTeamMember(BasePermission):
    """Admins, managers and shop staff. Excludes customers."""

    def has_permission(self, request, view):
        return _has_role(request, TEAM)


class ManagerWriteOrReadOnly(BasePermission):
    """Any signed-in user may read; only managers and admins may change data."""

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.method in SAFE_METHODS:
            return True
        return _has_role(request, MANAGERS)
