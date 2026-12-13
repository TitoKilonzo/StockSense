import re

from rest_framework import serializers

_MSISDN = re.compile(r"^(?:\+?254|0)([17]\d{8})$")


def normalize_msisdn(value):
    """Return a Kenyan mobile number as 254XXXXXXXXX, the format the Daraja API expects.

    Accepts 07XXXXXXXX, 01XXXXXXXX, 2547XXXXXXXX and +2547XXXXXXXX. Blank stays blank.
    """
    if not value:
        return ""
    cleaned = re.sub(r"[\s-]", "", value)
    match = _MSISDN.match(cleaned)
    if not match:
        raise serializers.ValidationError("Enter a valid Kenyan mobile number, e.g. 0712345678.")
    return "254" + match.group(1)
