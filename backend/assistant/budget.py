"""Daily token budgets for the assistant, kept in the cache so every worker shares them.

Three limits apply, all counted per Nairobi day: one for each signed-in person, one for each anonymous visitor
(by address), and one for the whole shop. Going over a limit never errors: the caller falls back to quick
rule-based answers that cost no tokens.
"""
from django.conf import settings
from django.core.cache import cache
from django.utils import timezone

DAY = 60 * 60 * 26  # outlives the Nairobi day a little, so a counter can never reset mid-day


def _day() -> str:
    return timezone.localdate().isoformat()


def _person_key(user, ident: str) -> str:
    return f"assistant:tokens:{_day()}:" + (f"u{user.pk}" if user is not None and user.is_authenticated else f"ip{ident}")


def _global_key() -> str:
    return f"assistant:tokens:{_day()}:all"


def _limit(user) -> int:
    signed_in = user is not None and user.is_authenticated
    return settings.ASSISTANT_USER_DAILY_TOKENS if signed_in else settings.ASSISTANT_ANON_DAILY_TOKENS


def used(user, ident: str) -> int:
    return cache.get(_person_key(user, ident), 0)


def allowed(user, ident: str) -> bool:
    """True while this person and the shop as a whole are still under today's budgets."""
    return used(user, ident) < _limit(user) and cache.get(_global_key(), 0) < settings.ASSISTANT_GLOBAL_DAILY_TOKENS


def charge(user, ident: str, tokens: int) -> None:
    tokens = max(0, int(tokens or 0))
    if not tokens:
        return
    for key in (_person_key(user, ident), _global_key()):
        cache.add(key, 0, DAY)
        try:
            cache.incr(key, tokens)
        except ValueError:  # the key expired between add and incr
            cache.set(key, tokens, DAY)


# ---- a short pause after the provider says "slow down" (HTTP 429), shared by all workers ----
def pause_for(seconds: float) -> None:
    cache.set("assistant:provider-pause", 1, max(5, min(int(seconds) + 1, 300)))


def paused() -> bool:
    return bool(cache.get("assistant:provider-pause"))
