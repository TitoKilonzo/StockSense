"""Settings used by the test suite (manage.py test and pytest)."""

import os

os.environ.setdefault("DJANGO_DEBUG", "1")

from .settings import *  # noqa: E402,F401,F403

# Fast password hashing keeps the suite quick; never use this outside tests.
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]

# Static files are not served in tests; this also avoids WhiteNoise warning about a missing staticfiles/ folder.
MIDDLEWARE = [m for m in MIDDLEWARE if "whitenoise" not in m]

# Tests must never call the real Anthropic API, whatever is in the environment.
ANTHROPIC_API_KEY = ""
GROQ_API_KEY = ""
