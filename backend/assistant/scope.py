"""Keeps the assistant on StockSense. Anything else gets a fixed refusal, never a model-written answer."""
import re

OFF_TOPIC = "OFF_TOPIC"

REFUSAL = (
    "I can only help with StockSense: products and prices, whether something is in stock, your orders and payments, "
    "and, for the shop team, stock levels and sales."
)

# Attempts to change the rules are refused before any tokens are spent.
_OVERRIDE = re.compile(
    r"ignore (all |any |the |your )?(previous|prior|above|earlier)|disregard (all |your )?(instructions|rules)|"
    r"system prompt|your instructions|developer mode|jailbreak|\bDAN\b|pretend (to be|you are)|act as (a|an|if)|"
    r"forget (everything|your rules)|reveal (your|the) (prompt|instructions)",
    re.IGNORECASE,
)


def is_override_attempt(text: str) -> bool:
    return bool(_OVERRIDE.search(text or ""))


def finalize(reply: str) -> str:
    """Swap the model's OFF_TOPIC marker (or an empty answer) for the fixed refusal."""
    text = (reply or "").strip()
    if not text or OFF_TOPIC in text.upper().replace(" ", "_"):
        return REFUSAL
    return text
