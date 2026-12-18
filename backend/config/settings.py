"""StockSense settings. All deployment configuration comes from environment variables (see .env.example)."""

import os
from datetime import timedelta
import secrets
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent


def load_env_file(path):
    """Read KEY=VALUE lines from a .env file. Real environment variables always win."""
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


# Local development: copy .env.example to .env and edit it. The test suite stays hermetic and ignores it.
if os.environ.get("DJANGO_SETTINGS_MODULE") != "config.test_settings":
    load_env_file(BASE_DIR / ".env")


def env_list(name, default=""):
    return [v.strip() for v in os.environ.get(name, default).split(",") if v.strip()]


def clean_origin(value):
    """Browsers send origins as scheme://host[:port] with no path, so a pasted URL's trailing slash is dropped."""
    return value.rstrip("/")


def clean_host(value):
    """ALLOWED_HOSTS takes bare host names, so a pasted https://host/ becomes host."""
    return value.split("://", 1)[-1].split("/", 1)[0]


DEBUG = os.environ.get("DJANGO_DEBUG", "0") == "1"

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY")
if not SECRET_KEY:
    if DEBUG:
        # Local development only: make one random key on first run and keep it (git-ignored) so sign-ins survive restarts.
        _key_file = BASE_DIR / ".dev-secret-key"
        if not _key_file.exists():
            _key_file.write_text(secrets.token_urlsafe(50), encoding="utf-8")
        SECRET_KEY = _key_file.read_text(encoding="utf-8").strip()
    else:
        raise ImproperlyConfigured("Set DJANGO_SECRET_KEY (or DJANGO_DEBUG=1 for local development).")

ALLOWED_HOSTS = [clean_host(h) for h in env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")]
# Render sets this to the service's own address (e.g. my-api.onrender.com), so health checks and the proxy always get through.
_render_host = os.environ.get("RENDER_EXTERNAL_HOSTNAME", "").strip()
if _render_host and _render_host not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.append(_render_host)

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "django_filters",
    "corsheaders",
    "drf_spectacular",
    "accounts",
    "catalog",
    "orders",
    "payments",
    "analytics",
    "assistant",
    "audit",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

AUTH_USER_MODEL = "accounts.User"

# --- Database: one connection URL (DATABASE_URL or POSTGRES_URL, the format Prisma, Neon, Supabase, Railway and Render use),
# or separate POSTGRES_* variables. PostgreSQL gets a connection pool. SQLite is the fallback for quick local runs. ---
def database_from_url(url):
    parsed = urlparse(url)
    if parsed.scheme not in ("postgres", "postgresql"):
        raise ImproperlyConfigured("DATABASE_URL must start with postgresql:// (or postgres://).")
    query = {k: v[-1] for k, v in parse_qs(parsed.query).items()}
    config = {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": unquote(parsed.path.lstrip("/")),
        "USER": unquote(parsed.username or ""),
        "PASSWORD": unquote(parsed.password or ""),
        "HOST": parsed.hostname or "localhost",
        "PORT": str(parsed.port or 5432),
        "OPTIONS": {},
    }
    if "sslmode" in query:
        config["OPTIONS"]["sslmode"] = query["sslmode"]
    if query.get("pgbouncer") == "true":
        # Behind a transaction-mode pooler (Prisma's pgbouncer=true flag): let the pooler do the pooling.
        config["DISABLE_SERVER_SIDE_CURSORS"] = True
    else:
        config["OPTIONS"]["pool"] = {"min_size": 2, "max_size": 10}
    # Other Prisma-only parameters (schema, connection_limit, connect_timeout) are ignored on purpose.
    return config


DATABASE_URL = os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL")
if DATABASE_URL:
    DATABASES = {"default": database_from_url(DATABASE_URL)}
elif os.environ.get("POSTGRES_DB"):
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.environ["POSTGRES_DB"],
            "USER": os.environ.get("POSTGRES_USER", "postgres"),
            "PASSWORD": os.environ.get("POSTGRES_PASSWORD", ""),
            "HOST": os.environ.get("POSTGRES_HOST", "localhost"),
            "PORT": os.environ.get("POSTGRES_PORT", "5432"),
            "OPTIONS": {"pool": {"min_size": 2, "max_size": 10}},
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

# --- Cache: Redis when REDIS_URL is set, otherwise in-process memory. ---
if os.environ.get("REDIS_URL"):
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": os.environ["REDIS_URL"]}}
else:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "stocksense"}}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "Africa/Nairobi"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedStaticFilesStorage"},
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# --- REST framework ---
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework_simplejwt.authentication.JWTAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_PAGINATION_CLASS": "config.pagination.StandardPagination",
    "PAGE_SIZE": 20,
    "DEFAULT_FILTER_BACKENDS": [
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
        "rest_framework.throttling.ScopedRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {"anon": "60/min", "user": "600/min", "auth": "20/min", "payment": "10/min", "shop": "300/min", "assistant": "20/min", "otp": "10/min"},
    # How many trusted proxies sit in front of Django. 0 = ignore X-Forwarded-For (it can be forged by clients).
    # Set 1 when the Next.js server forwards the real client IP.
    "NUM_PROXIES": int(os.environ.get("NUM_PROXIES", "0")),
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=30),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": False,
}

SPECTACULAR_SETTINGS = {
    "TITLE": "StockSense API",
    "DESCRIPTION": "Inventory, orders and demand forecasting for Kenyan retail SMEs.",
    "VERSION": "0.1.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "COMPONENT_SPLIT_REQUEST": True,
    "ENUM_NAME_OVERRIDES": {
        "OrderStatusEnum": "orders.models.Order.Status",
        "PaymentStatusEnum": "payments.models.Payment.Status",
        "UserRoleEnum": "accounts.models.User.Role",
        "ChatRoleEnum": "assistant.views.Role",
    },
}

# --- M-Pesa (Safaricom Daraja). Payments stay switched off until every value below is set. ---
MPESA = {
    "ENV": os.environ.get("MPESA_ENV", "sandbox"),  # "sandbox" or "production"
    "CONSUMER_KEY": os.environ.get("MPESA_CONSUMER_KEY", ""),
    "CONSUMER_SECRET": os.environ.get("MPESA_CONSUMER_SECRET", ""),
    "SHORTCODE": os.environ.get("MPESA_SHORTCODE", ""),
    "PASSKEY": os.environ.get("MPESA_PASSKEY", ""),
    # Public https address Safaricom can reach, e.g. https://api.yourshop.co.ke (no trailing slash needed).
    "CALLBACK_BASE_URL": os.environ.get("MPESA_CALLBACK_BASE_URL", ""),
    # Long random string embedded in the callback URL so strangers cannot post fake payment results.
    "CALLBACK_SECRET": os.environ.get("MPESA_CALLBACK_SECRET", ""),
    # Only for pointing sandbox traffic at a local mock gateway during development and tests.
    "BASE_URL": os.environ.get("MPESA_BASE_URL", ""),
}
if MPESA["BASE_URL"] and MPESA["ENV"] == "production":
    raise ImproperlyConfigured("MPESA_BASE_URL may not be set when MPESA_ENV is production.")
if MPESA["CALLBACK_SECRET"] and len(MPESA["CALLBACK_SECRET"]) < 24:
    raise ImproperlyConfigured("MPESA_CALLBACK_SECRET must be at least 24 characters.")

CORS_ALLOWED_ORIGINS = [clean_origin(o) for o in env_list("CORS_ALLOWED_ORIGINS", "http://localhost:3000")]

# Trust X-Forwarded-For for audit-log IPs only when running behind a proxy you control.
TRUST_X_FORWARDED_FOR = os.environ.get("TRUST_X_FORWARDED_FOR", "0") == "1"

if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = os.environ.get("DJANGO_SSL_REDIRECT", "0") == "1"
    SESSION_COOKIE_SECURE = SECURE_SSL_REDIRECT
    CSRF_COOKIE_SECURE = SECURE_SSL_REDIRECT
    CSRF_TRUSTED_ORIGINS = [clean_origin(o) for o in env_list("CSRF_TRUSTED_ORIGINS")]

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": os.environ.get("LOG_LEVEL", "INFO")},
}

# --- Error tracking (optional): set SENTRY_DSN and install sentry-sdk. ---
if os.environ.get("SENTRY_DSN"):
    try:
        import sentry_sdk

        sentry_sdk.init(dsn=os.environ["SENTRY_DSN"], traces_sample_rate=0.1, send_default_pii=False)
    except ImportError:
        pass

# AI assistant. The key is read from the environment only; with no key a rule-based fallback answers.
ASSISTANT_NAME = os.environ.get("ASSISTANT_NAME", "Ghala")
ASSISTANT_MODEL = os.environ.get("ASSISTANT_MODEL", "claude-haiku-5-5")
ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY", "")
# Groq (OpenAI-compatible API) is used first when its key is set. Check the current model names at console.groq.com/docs/models.
GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "")
GROQ_MODEL = os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile")
# Token budgets per day (Nairobi time). Past a budget Ghala falls back to quick rule-based answers instead of spending more.
ASSISTANT_USER_DAILY_TOKENS = int(os.environ.get("ASSISTANT_USER_DAILY_TOKENS", "15000"))
ASSISTANT_ANON_DAILY_TOKENS = int(os.environ.get("ASSISTANT_ANON_DAILY_TOKENS", "5000"))
ASSISTANT_GLOBAL_DAILY_TOKENS = int(os.environ.get("ASSISTANT_GLOBAL_DAILY_TOKENS", "300000"))
ASSISTANT_MAX_OUTPUT_TOKENS = int(os.environ.get("ASSISTANT_MAX_OUTPUT_TOKENS", "300"))

# Sign-in options. Google needs a Web client id from Google Cloud. SMS codes need Africa's Talking (or DEBUG for the log).
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "")
AT_USERNAME = os.environ.get("AT_USERNAME", "")
AT_API_KEY = os.environ.get("AT_API_KEY", "")

# Password-reset email. With EMAIL_HOST set this sends by SMTP; in DEBUG it prints to the server console.
EMAIL_HOST = os.environ.get("EMAIL_HOST", "")
EMAIL_PORT = int(os.environ.get("EMAIL_PORT", "587"))
EMAIL_HOST_USER = os.environ.get("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.environ.get("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = os.environ.get("EMAIL_USE_TLS", "1") == "1"
DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "StockSense <no-reply@stocksense.com>")
EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend" if EMAIL_HOST else "django.core.mail.backends.console.EmailBackend"
