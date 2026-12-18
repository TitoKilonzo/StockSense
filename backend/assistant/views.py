import logging

from django.conf import settings
from django.db import models
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from django.core.cache import cache
from rest_framework.throttling import BaseThrottle

from . import budget, providers, scope

log = logging.getLogger(__name__)
MAX_CHARS = 500
MAX_TURNS = 10


class Role(models.TextChoices):
    USER = "user"
    ASSISTANT = "assistant"


class TurnSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=Role.choices)
    content = serializers.CharField(max_length=MAX_CHARS, trim_whitespace=True)


class ChatRequestSerializer(serializers.Serializer):
    messages = TurnSerializer(many=True, allow_empty=False, max_length=MAX_TURNS)

    def validate_messages(self, turns):
        if turns[-1]["role"] != "user":
            raise serializers.ValidationError("The last message must come from the user.")
        return turns


class ChatResponseSerializer(serializers.Serializer):
    name = serializers.CharField()
    reply = serializers.CharField()


class ChatView(APIView):
    """Stateless chat: the client sends the last few text turns on each call."""

    permission_classes = [AllowAny]
    throttle_scope = "assistant"

    @extend_schema(request=ChatRequestSerializer, responses=ChatResponseSerializer)
    def post(self, request):
        ser = ChatRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        turns = [{"role": t["role"], "content": t["content"]} for t in ser.validated_data["messages"]]
        name = settings.ASSISTANT_NAME
        question = turns[-1]["content"]

        # Off-limits requests cost nothing: no model call at all.
        if scope.is_override_attempt(question):
            return Response({"name": name, "reply": scope.REFUSAL})

        ident = BaseThrottle().get_ident(request)
        user = request.user
        signed_in = user.is_authenticated

        # An identical one-line question from a visitor is answered from the cache for a few minutes.
        cache_key = None
        if not signed_in and len(turns) == 1:
            cache_key = "assistant:anon:" + " ".join(question.lower().split())[:200]
            hit = cache.get(cache_key)
            if hit:
                return Response({"name": name, "reply": hit})

        try:
            provider = providers.get_provider()
        except Exception:
            log.exception("assistant provider could not start")
            return Response({"detail": f"{name} can't answer right now. Try again in a moment."}, status=503)
        smart = not isinstance(provider, providers.RuleProvider)
        notice = ""
        if smart and (not budget.allowed(user, ident) or budget.paused()):
            provider, notice = providers.RuleProvider(), " (Quick answer: smart replies are resting for now.)"
        try:
            try:
                reply = provider.reply(user, turns)
            except providers.ProviderBusy as busy:
                budget.pause_for(busy.retry_after)
                provider, reply, notice = providers.RuleProvider(), providers.RuleProvider().reply(user, turns), " (Quick answer: smart replies are resting for now.)"
        except Exception:  # never leak provider errors to the client
            log.exception("assistant provider failed")
            return Response({"detail": f"{name} can't answer right now. Try again in a moment."}, status=503)
        budget.charge(user, ident, getattr(provider, "tokens_used", 0))

        # The rule-based fallback is already scoped to the shop; only model text needs the OFF_TOPIC check.
        reply = scope.finalize(reply) if not isinstance(provider, providers.RuleProvider) else (reply or "I don't have an answer for that.")
        if notice and reply != scope.REFUSAL:
            reply += notice
        elif cache_key and smart and not notice:
            cache.set(cache_key, reply, 300)
        return Response({"name": name, "reply": reply})
