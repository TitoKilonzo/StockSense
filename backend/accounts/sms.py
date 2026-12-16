"""Send one SMS. Africa's Talking when configured, the server log in development, otherwise not available."""
import json
import logging
import urllib.parse
import urllib.request

from django.conf import settings

log = logging.getLogger(__name__)


class SmsUnavailable(Exception):
    pass


def configured() -> bool:
    return bool(settings.AT_USERNAME and settings.AT_API_KEY)


def send_sms(msisdn: str, text: str) -> None:
    if configured():
        host = "api.sandbox.africastalking.com" if settings.AT_USERNAME == "sandbox" else "api.africastalking.com"
        body = urllib.parse.urlencode({"username": settings.AT_USERNAME, "to": f"+{msisdn}", "message": text}).encode()
        req = urllib.request.Request(
            f"https://{host}/version1/messaging",
            data=body,
            headers={"apiKey": settings.AT_API_KEY, "Accept": "application/json", "Content-Type": "application/x-www-form-urlencoded"},
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as res:  # noqa: S310 - fixed https host
                json.load(res)
        except Exception as exc:
            log.exception("SMS send failed")
            raise SmsUnavailable from exc
        return
    if settings.DEBUG:
        log.warning("DEV SMS to %s: %s", msisdn, text)  # never reached in production
        return
    raise SmsUnavailable("No SMS provider is configured.")
