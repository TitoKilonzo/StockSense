"""Password-reset email. SMTP when EMAIL_HOST is set, the server console in DEBUG, otherwise unavailable."""
from django.conf import settings
from django.core.mail import send_mail


class MailUnavailable(Exception):
    pass


def configured() -> bool:
    return bool(settings.EMAIL_HOST) or settings.DEBUG


def send_reset_code(email: str, code: str) -> None:
    if not configured():
        raise MailUnavailable
    send_mail(
        subject="Your StockSense password reset code",
        message=f"Your StockSense code is {code}. It expires in 10 minutes.\n\nIf you didn't ask for this, you can ignore this email.",
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[email],
        fail_silently=False,
    )
