"""Minimal client for Safaricom's Daraja API: OAuth token, STK Push and STK Push query."""

import base64
from datetime import datetime
from zoneinfo import ZoneInfo

import requests
from django.conf import settings
from django.core.cache import cache

BASE_URLS = {
    "sandbox": "https://sandbox.safaricom.co.ke",
    "production": "https://api.safaricom.co.ke",
}
TOKEN_CACHE_KEY = "mpesa:access-token"
TIMEOUT_SECONDS = 15
NAIROBI = ZoneInfo("Africa/Nairobi")


class DarajaError(Exception):
    """Safaricom refused the request or could not be reached."""


class DarajaClient:
    def __init__(self, config=None):
        self.config = config if config is not None else settings.MPESA

    @property
    def configured(self):
        required = ("CONSUMER_KEY", "CONSUMER_SECRET", "SHORTCODE", "PASSKEY", "CALLBACK_BASE_URL", "CALLBACK_SECRET")
        return all(self.config.get(key) for key in required)

    @property
    def base_url(self):
        override = self.config.get("BASE_URL")
        if override and self.config.get("ENV") != "production":
            return override.rstrip("/")
        return BASE_URLS.get(self.config.get("ENV", "sandbox"), BASE_URLS["sandbox"])

    @property
    def callback_url(self):
        base = self.config["CALLBACK_BASE_URL"].rstrip("/")
        return f"{base}/api/v1/payments/callback/{self.config['CALLBACK_SECRET']}/"

    def _timestamp(self):
        return datetime.now(NAIROBI).strftime("%Y%m%d%H%M%S")

    def _password(self, timestamp):
        raw = f"{self.config['SHORTCODE']}{self.config['PASSKEY']}{timestamp}"
        return base64.b64encode(raw.encode()).decode()

    def _access_token(self):
        token = cache.get(TOKEN_CACHE_KEY)
        if token:
            return token
        try:
            response = requests.get(
                f"{self.base_url}/oauth/v1/generate",
                params={"grant_type": "client_credentials"},
                auth=(self.config["CONSUMER_KEY"], self.config["CONSUMER_SECRET"]),
                timeout=TIMEOUT_SECONDS,
            )
            response.raise_for_status()
            data = response.json()
            token = data["access_token"]
        except (requests.RequestException, KeyError, ValueError) as exc:
            raise DarajaError("Could not get an M-Pesa access token.") from exc
        expires_in = int(data.get("expires_in", 3599))
        cache.set(TOKEN_CACHE_KEY, token, max(expires_in - 120, 60))
        return token

    def _post(self, path, payload):
        headers = {"Authorization": f"Bearer {self._access_token()}"}
        try:
            return requests.post(f"{self.base_url}{path}", json=payload, headers=headers, timeout=TIMEOUT_SECONDS)
        except requests.RequestException as exc:
            raise DarajaError("Could not reach M-Pesa.") from exc

    def stk_push(self, *, amount, phone, reference, description):
        """Ask the customer's phone for their M-Pesa PIN. Returns Safaricom's response body."""
        timestamp = self._timestamp()
        payload = {
            "BusinessShortCode": self.config["SHORTCODE"],
            "Password": self._password(timestamp),
            "Timestamp": timestamp,
            "TransactionType": "CustomerPayBillOnline",
            "Amount": int(amount),
            "PartyA": phone,
            "PartyB": self.config["SHORTCODE"],
            "PhoneNumber": phone,
            "CallBackURL": self.callback_url,
            "AccountReference": reference[:12],
            "TransactionDesc": description[:13],
        }
        response = self._post("/mpesa/stkpush/v1/processrequest", payload)
        try:
            data = response.json()
        except ValueError:
            data = {}
        if response.status_code != 200 or str(data.get("ResponseCode")) != "0":
            message = data.get("errorMessage") or data.get("ResponseDescription") or "M-Pesa rejected the request."
            raise DarajaError(message)
        return data

    def stk_query(self, checkout_request_id):
        """Ask Safaricom what happened to a push. `ResultCode` is None while it is still being processed."""
        timestamp = self._timestamp()
        payload = {
            "BusinessShortCode": self.config["SHORTCODE"],
            "Password": self._password(timestamp),
            "Timestamp": timestamp,
            "CheckoutRequestID": checkout_request_id,
        }
        response = self._post("/mpesa/stkpushquery/v1/query", payload)
        try:
            data = response.json()
        except ValueError:
            data = {}
        if response.status_code == 200 and "ResultCode" in data:
            return {"ResultCode": int(data["ResultCode"]), "ResultDesc": data.get("ResultDesc", "")}
        # Safaricom answers with an error while the customer has not finished: treat as still pending.
        if data.get("errorCode") == "500.001.1001":
            return {"ResultCode": None, "ResultDesc": data.get("errorMessage", "Still being processed.")}
        raise DarajaError(data.get("errorMessage") or "Could not check the payment status.")
