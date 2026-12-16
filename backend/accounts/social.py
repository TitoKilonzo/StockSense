"""Google sign-in: verify the ID token the browser got from Google Identity Services."""
from django.conf import settings


class GoogleNotConfigured(Exception):
    pass


class GoogleTokenInvalid(Exception):
    pass


def verify_google_credential(credential: str) -> dict:
    """Return the verified claims (sub, email, email_verified, given_name, family_name)."""
    if not settings.GOOGLE_CLIENT_ID:
        raise GoogleNotConfigured
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    try:
        claims = id_token.verify_oauth2_token(credential, google_requests.Request(), settings.GOOGLE_CLIENT_ID)
    except ValueError as exc:  # bad signature, wrong audience, expired
        raise GoogleTokenInvalid from exc
    return claims
