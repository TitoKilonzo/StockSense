import logging

from django.conf import settings
from django.db import models
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from . import providers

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
        try:
            reply = providers.get_provider().reply(request.user, turns)
        except Exception:  # never leak provider errors to the client
            log.exception("assistant provider failed")
            return Response({"detail": f"{settings.ASSISTANT_NAME} can't answer right now. Try again in a moment."}, status=503)
        return Response({"name": settings.ASSISTANT_NAME, "reply": reply or "I don't have an answer for that."})
