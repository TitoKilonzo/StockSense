"""A tiny stand-in for Safaricom's Daraja API, for local demos and end-to-end tests.

It answers the three calls StockSense makes (token, STK Push, STK Query) and, after a delay, posts a
"customer paid" callback back to your Django server, exactly like Safaricom does. It never moves real money.

Run it, then start Django pointed at it:

    python scripts/mock_daraja.py --callback-base http://127.0.0.1:8000 --pay-after 4

    MPESA_ENV=sandbox MPESA_BASE_URL=http://127.0.0.1:9000 MPESA_CONSUMER_KEY=k MPESA_CONSUMER_SECRET=s \
    MPESA_SHORTCODE=174379 MPESA_PASSKEY=p MPESA_CALLBACK_BASE_URL=http://127.0.0.1:8000 \
    MPESA_CALLBACK_SECRET=<at least 24 random characters> python manage.py runserver

Use --decline to simulate a customer cancelling on their phone. MPESA_BASE_URL is refused when MPESA_ENV=production.
"""
import argparse
import itertools
import json
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

counter = itertools.count(1)
args = None


def send_callback(checkout_id, merchant_id, amount, callback_path):
    time.sleep(args.pay_after)
    if args.decline:
        stk = {"MerchantRequestID": merchant_id, "CheckoutRequestID": checkout_id, "ResultCode": 1032, "ResultDesc": "Request cancelled by user"}
    else:
        stk = {
            "MerchantRequestID": merchant_id,
            "CheckoutRequestID": checkout_id,
            "ResultCode": 0,
            "ResultDesc": "The service request is processed successfully.",
            "CallbackMetadata": {"Item": [
                {"Name": "Amount", "Value": amount},
                {"Name": "MpesaReceiptNumber", "Value": f"MOCK{checkout_id[-6:].upper()}"},
                {"Name": "PhoneNumber", "Value": 254700000000},
            ]},
        }
    request = urllib.request.Request(
        args.callback_base.rstrip("/") + callback_path,
        data=json.dumps({"Body": {"stkCallback": stk}}).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        urllib.request.urlopen(request, timeout=10).read()
        print(f"callback delivered for {checkout_id}", flush=True)
    except Exception as exc:  # noqa: BLE001 - a demo tool: just report it
        print(f"callback failed for {checkout_id}: {exc}", flush=True)


class Handler(BaseHTTPRequestHandler):
    def _json(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if urlparse(self.path).path == "/oauth/v1/generate":
            return self._json(200, {"access_token": "mock-token", "expires_in": "3599"})
        self._json(404, {"errorMessage": "not found"})

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        payload = json.loads(self.rfile.read(length) or b"{}")
        path = urlparse(self.path).path
        if path == "/mpesa/stkpush/v1/processrequest":
            n = next(counter)
            checkout_id, merchant_id = f"ws_CO_MOCK{n:08d}", f"mock-merchant-{n}"
            callback_path = urlparse(payload["CallBackURL"]).path
            threading.Thread(target=send_callback, args=(checkout_id, merchant_id, payload["Amount"], callback_path), daemon=True).start()
            return self._json(200, {
                "MerchantRequestID": merchant_id, "CheckoutRequestID": checkout_id, "ResponseCode": "0",
                "ResponseDescription": "Success. Request accepted for processing", "CustomerMessage": "Success. Request accepted for processing",
            })
        if path == "/mpesa/stkpushquery/v1/query":
            return self._json(500, {"requestId": "mock", "errorCode": "500.001.1001", "errorMessage": "The transaction is being processed"})
        self._json(404, {"errorMessage": "not found"})

    def log_message(self, *_):
        pass


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--port", type=int, default=9000)
    parser.add_argument("--callback-base", default="http://127.0.0.1:8000", help="Where your Django server is listening.")
    parser.add_argument("--pay-after", type=float, default=4, help="Seconds before the simulated customer responds.")
    parser.add_argument("--decline", action="store_true", help="Simulate the customer cancelling instead of paying.")
    args = parser.parse_args()
    print(f"Mock Daraja listening on http://127.0.0.1:{args.port}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()
