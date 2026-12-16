"""Server-side cache for catalogue data that rarely changes (categories and their product counts).

A version number is part of every key, so bumping it invalidates all entries at once on any cache backend.
"""
from django.core.cache import cache

TTL = 300
_VERSION_KEY = "catalog:categories:version"


def _version() -> int:
    return cache.get_or_set(_VERSION_KEY, 1, None)


def bump() -> None:
    try:
        cache.incr(_VERSION_KEY)
    except ValueError:
        cache.set(_VERSION_KEY, 2, None)


def key_for(scope: str, query_string: str) -> str:
    return f"catalog:categories:{_version()}:{scope}:{query_string}"


class CachedListMixin:
    """Caches the paginated list response. Detail and write endpoints are untouched."""

    cache_scope = "default"

    def list(self, request, *args, **kwargs):
        key = key_for(self.cache_scope, request.META.get("QUERY_STRING", ""))
        data = cache.get(key)
        if data is None:
            response = super().list(request, *args, **kwargs)
            cache.set(key, response.data, TTL)
            return response
        from rest_framework.response import Response

        return Response(data)
