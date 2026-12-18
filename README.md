# StockSense

AI-powered inventory and demand forecasting for Kenyan retail SMEs.

**Status: full-stack foundation.** Working end to end: Django REST API, a customer shop that installs as a PWA, M-Pesa STK Push payments, and a shop-team dashboard (products, stock ledger, orders, payments, users, audit log). Still to build: the demand-forecasting model, the AI assistant, Celery queues, load testing and deployment.

```
Browser (customer PWA + /admin dashboard)  ──►  Next.js 16 (BFF)  ──►  Django REST API  ──►  PostgreSQL / SQLite
                                                   │                        ▲
                                                   └ httpOnly cookies        └── Safaricom Daraja (STK Push + callback)
```

One Next.js app serves two areas: the customer shop at `/` and the shop-team dashboard at `/admin`. Browsers never see a JWT. Sign-in tokens live in httpOnly cookies, and Next.js adds them when it forwards `/api/v1/\*` calls to Django.

## Run it locally

**1. Database and API** (PostgreSQL 16, the same engine as production)

```bash
# Make a database password just for this machine. Nothing secret is committed to the repository.

export POSTGRES\_PASSWORD="$(python -c 'import secrets; print(secrets.token\_hex(16))')"

docker compose up -d db               # PostgreSQL on localhost:5432
cd backend
cp .env.example .env
echo "DATABASE\_URL=postgresql://stocksense:${POSTGRES\_PASSWORD}@localhost:5432/stocksense" >> .env
py -m venv .venv
.venv\\Scripts\\Activate.ps1 # Windows PowerShell
py -m pip install -r requirements.txt                                          
py manage.py migrate    
py manage.py seed\_demo      # demo users, 22 products, one year of synthetic sales; local demo accounts
py manage.py runserver
````

manage.py` and gunicorn read `backend/.env` automatically, and real environment variables always win over it. `.env` is git-ignored. No Docker? Skip the first two lines and the `DATABASE\_URL` line, and the API falls back to SQLite. Set `NUM\_PROXIES=1` in `.env` once the web app is in front, so rate limits count each customer separately.

* API docs (Swagger UI): http://127.0.0.1:8000/api/docs/
* Demo logins (sign in with the email or the username): `admin@stocksense.com` (Tito Kilonzo, admin), `manager@stocksense.com` (Wanjiru Kamau), `cashier@stocksense.com` (Brian Otieno, the staff role) and `customer@stocksense.com` (Amina Hassan). On a local run (`DJANGO\_DEBUG=1`) the shared password is `StockSense@123!`. Anywhere else the command refuses to run unless you pass `--password` or set `DEMO\_PASSWORD`, so that default never works on a deployed shop. Because it is a fixed string in the source, a secret scanner may flag it: it is a local demo value, not a secret.

**2. Web app** (Node 22)

```bash
cd frontend
cp .env.example .env                  # set COOKIE\_SECURE=0 for plain-http local runs
npm install
npm run dev                           # http://localhost:3000
```

* Shop: http://localhost:3000. Team dashboard: http://localhost:3000/admin (sign in as `admin@stocksense.com`).
* For the installable PWA and service worker, use a production build: `npm run build \&\& npm start` (the service worker is off in development so stale code never lingers).

**3. Try a payment without Safaricom**

```bash
cd backend
python scripts/mock\_daraja.py --pay-after 4        # fake Daraja on :9000; add --decline to simulate a cancelled prompt
MPESA\_ENV=sandbox MPESA\_BASE\_URL=http://127.0.0.1:9000 MPESA\_CONSUMER\_KEY=k MPESA\_CONSUMER\_SECRET=s \\
MPESA\_SHORTCODE=174379 MPESA\_PASSKEY=p MPESA\_CALLBACK\_BASE\_URL=http://127.0.0.1:8000 \\
MPESA\_CALLBACK\_SECRET=any-random-string-of-24-or-more-characters NUM\_PROXIES=1 python manage.py runserver
```

Sign in as `customer`, add items, check out, and the receipt flips to **Paid** a few seconds later.

## M-Pesa setup (real Daraja sandbox)

1. Create a Daraja app at developer.safaricom.co.ke and note the consumer key and secret, the test shortcode and the passkey.
2. Expose Django on a public HTTPS address (a tunnel is fine for the sandbox). Safaricom must reach **only** `/api/v1/payments/callback/<secret>/` there. Browsers and the dashboard go through Next.js.
3. Set `MPESA\_ENV`, `MPESA\_CONSUMER\_KEY`, `MPESA\_CONSUMER\_SECRET`, `MPESA\_SHORTCODE`, `MPESA\_PASSKEY`, `MPESA\_CALLBACK\_BASE\_URL` and `MPESA\_CALLBACK\_SECRET` (at least 24 random characters). Payments stay off, and the API answers 503, until all are set.

How the callback is protected: the secret is part of the URL and compared in constant time; the CheckoutRequestID must match a payment we created; the paid amount must equal the order total; repeats are ignored; and money that arrives but can't be applied (wrong amount, order already cancelled, double payment) is flagged **Check by hand** instead of being lost. Unpaid orders are closed and their stock released by `python manage.py expire\_unpaid` (run it every few minutes from cron until Celery lands).

## Environment variables

|Variable|Where|Purpose|
|-|-|-|
|`DJANGO\_SECRET\_KEY`|backend|Required unless `DJANGO\_DEBUG=1` (local runs make a random one in the git-ignored `.dev-secret-key`). The app refuses to start without it in production.|
|`DJANGO\_ALLOWED\_HOSTS`|backend|Include the hostname Next.js uses to reach Django (`backend` in Docker).|
|`NUM\_PROXIES`|backend|`1` when Next.js sits in front. `0` ignores `X-Forwarded-For`, so a client can't dodge rate limits by forging it.|
|`TRUST\_X\_FORWARDED\_FOR`|backend|`1` to record the forwarded client address in the audit log.|
|`MPESA\_\*`|backend|Daraja credentials, see above. `MPESA\_BASE\_URL` is for the mock only and is refused in production.|
|`DATABASE\_URL`|backend|PostgreSQL connection URL, as Prisma, Neon, Supabase, Railway and Render give it (`POSTGRES\_URL` also works). Add `?sslmode=require` for hosted databases. Connections are pooled.|
|`POSTGRES\_\*`|backend|Alternative to the URL: `POSTGRES\_DB`, `\_USER`, `\_PASSWORD`, `\_HOST`, `\_PORT`. SQLite is used only when neither is set.|
|`REDIS\_URL`, `SENTRY\_DSN`|backend|Optional.|
|`BACKEND\_URL`|frontend|Where Next.js reaches Django. Server side only.|
|`COOKIE\_SECURE`|frontend|Defaults to on in production builds. Set `0` only to test over plain http.|
|`ANTHROPIC\_API\_KEY`|backend|Optional. Turns on the Claude-powered Ghala assistant. Without it a built-in rule-based fallback answers. Set it in the environment only, never in code.|
|`GROQ\_API\_KEY`, `GROQ\_MODEL`|backend|Optional. Ghala uses Groq first when the key is set (default model `llama-3.3-70b-versatile`; check current names at console.groq.com/docs/models). Environment only, never in code.|
|`ASSISTANT\_USER\_DAILY\_TOKENS`, `ASSISTANT\_ANON\_DAILY\_TOKENS`, `ASSISTANT\_GLOBAL\_DAILY\_TOKENS`, `ASSISTANT\_MAX\_OUTPUT\_TOKENS`|backend|Token budgets per Nairobi day (defaults 15000 per signed-in person, 5000 per visitor, 300000 for the whole shop) and the reply cap (300).|
|`ASSISTANT\_MODEL`, `ASSISTANT\_NAME`|backend|Model id (default `claude-haiku-5-5`) and the assistant's name (default Ghala).|
|`NEXT\_PUBLIC\_ASSISTANT\_NAME`|frontend|Name on the chat button. Set at build time, keep it equal to `ASSISTANT\_NAME`.|
|`NEXT\_PUBLIC\_SHOP\_NAME`|frontend|Name in the header, footer, manifest and install prompt. Defaults to StockSense; set a retailer's own name for a white-labelled shop. Set at build time.|

## Tests and checks

```bash
cd backend \&\& python manage.py test            # 159 tests (frontend: 18)
cd backend \&\& coverage run manage.py test \&\& coverage report
cd frontend \&\& npm run lint \&\& npm run typecheck \&\& npm test \&\& npm run build
```

Backend tests cover roles, stock rules, order rollback, cancellation, query counts, rate limiting (including forged `X-Forwarded-For`), the M-Pesa flow against a mocked Daraja, the public catalogue and the OpenAPI schema. Frontend unit tests cover the cart, error parsing and money/date formatting. GitHub Actions runs both sides on every push (`.github/workflows/ci.yml`).

## Docker (PostgreSQL + API + web app)

```bash
export DJANGO\_SECRET\_KEY="$(python -c 'import secrets; print(secrets.token\_urlsafe(50))')"
docker compose up --build            # shop on :3000, API on :8000
```

Compose sets `COOKIE\_SECURE=0` so it works on `http://localhost`. Behind HTTPS in production, set it to `1`.

## Roles

|Role|Can do|
|-|-|
|customer|Browse the shop, place and pay for their own orders, see their own receipts|
|staff|Everything customers can, plus the dashboard, stock updates, order status|
|manager|Staff, plus create and edit products and categories, and the payments screen|
|admin|Manager, plus users and the audit log|

The dashboard hides what a role can't use, but the API is what enforces it.

## API summary (`/api/v1/`)

|Area|Endpoints|
|-|-|
|Auth|`auth/token/`, `auth/token/refresh/`, `auth/register/`, `auth/me/`, `auth/change-password/`|
|Public shop (no sign-in, cached 30 s)|`shop/products/`, `shop/categories/` (no cost price, no exact stock)|
|Catalogue|`products/` (+ `adjust-stock`, `low-stock`, `movements`), `categories/`, `stock-movements/`|
|Orders|`orders/` (+ `cancel`, `set-status`)|
|Payments|`payments/` (create sends the STK prompt; `refresh` asks Safaricom), `payments/callback/<secret>/`|
|Analytics (managers and admins)|`analytics/overview/?days=7..365`, `analytics/export/?dataset=daily|
|Assistant (open to everyone, 20 requests a minute)|`assistant/chat/`|
|Users and reporting|`users/`, `audit-logs/`, `dashboard/`, `health/`|

All documented in the OpenAPI schema at `/api/schema/`.

## Sign-in options and the account portal

Everyone has a portal at `/account`: details, recent orders, sign-in methods, password change, and (for the team) shortcuts into the dashboard. Customers who register, sign in with Google or verify a phone number land there too.

* **The sign-in screen.** `/login` and `/register` are one full-screen glass card (cocoa glass, turquoise accents) that swaps between sign in, register, forgot password, email code, new password, a success state, and phone sign-in, with a Back home button. Register needs a full name, email and password; the username is derived from the email.
* **Email or username and password.** Both work in the one field. "Remember me" keeps you signed in for the refresh-token lifetime; unticked, the refresh cookie ends with the browser session.
* **Password reset by email.** A 6-digit code valid for 10 minutes (hashed, five tries, one request a minute) is mailed, then swapped for a single-use reset token. Set `EMAIL\_HOST`, `EMAIL\_PORT`, `EMAIL\_HOST\_USER`, `EMAIL\_HOST\_PASSWORD`, `EMAIL\_USE\_TLS` and `DEFAULT\_FROM\_EMAIL`; with `DJANGO\_DEBUG=1` the email is printed in the API console. The request always answers the same way, so it can't be used to find out which emails have accounts. Existing sign-ins stay valid until their tokens expire.
* **Google.** Create a Web client id in Google Cloud, then set `GOOGLE\_CLIENT\_ID` (backend) and `NEXT\_PUBLIC\_GOOGLE\_CLIENT\_ID` (frontend, build time). The API verifies Google's ID token and links to an existing account only when Google confirms the same email. Without the id, the button explains that Google sign-in is off.
* **Phone number.** A 6-digit code by SMS, valid for 5 minutes, five tries, one request a minute per number, stored only as a salted hash. A new number becomes a customer account. Set `AT\_USERNAME` and `AT\_API\_KEY` for Africa's Talking (`AT\_USERNAME=sandbox` to test). With `DJANGO\_DEBUG=1` and no provider the code is written to the API's log so you can try it locally; outside debug it returns 503 until SMS is configured.
* The Google and live SMS paths cannot be exercised without your keys, so the tests use stand-ins for both. Try each once with real credentials before launch.

## Speed

* **N+1 queries:** every list endpoint is covered by a test that grows the data and asserts the query count does not change.
* **Indexes:** on the columns lists search or sort by (product name, price and created date, payment and audit dates, user phone and join date), plus PostgreSQL trigram indexes for product name and SKU search where the host allows the `pg\_trgm` extension.
* **Caching:** category lists, which rarely change, are cached for 5 minutes and cleared when a category or a product's category or active state changes (stock movements don't clear it). The public catalogue also sends `Cache-Control` for browsers and the service worker.
* **Optimistic UI:** cancelling or advancing an order, blocking a user and saving your profile update the screen before the server answers, and roll back with an explanation if it refuses.

## Pagination and lazy loading

Every list endpoint is paginated (20 a page, up to 100 on request) and every table or grid in the UI uses the numbered pager, which jumps back to the top of the list when the page changes. Loading is deferred wherever the first paint doesn't need it: the Ghala widget and the product dialogs are separate chunks fetched after the page is interactive or when a dialog first opens, product cards use `content-visibility: auto` so off-screen cards aren't laid out, . The home hero stays eager because it is the first thing on screen.

## Analytics dashboard

`/admin/analytics` (managers and admins): sales, orders, average order and estimated margin against the previous period; daily sales with a 7-day average; a 14-day baseline forecast (same weekday over the last four weeks, the bar the ML model must beat); weekday rhythm, category and product rankings, ABC classes, stock cover against supplier lead time, and cash tied up in slow movers. Charts are hand-built SVG with hover and arrow-key readout plus a table view. Margin uses current cost prices, so it is an estimate. CSV exports are audit-logged and guard against spreadsheet formula injection.

## Ghala, the assistant

A chat button in the shop and the admin area. Ghala (Swahili for granary) answers in English or Swahili. It only calls read-only tools, and every tool checks the signed-in user's role itself, so the model cannot widen access: visitors get public prices and availability, customers add their own orders, staff add low stock and payments to review, managers add sales figures. Tool results are treated as data, history and message length are capped, and no message content is logged. Provider order: Groq (`GROQ\_API\_KEY`), then Claude (`ANTHROPIC\_API\_KEY`), then a keyword fallback.

**Staying on topic.** Ghala answers only about StockSense (products, prices, availability, the person's own orders and payments, and for the team stock and sales). The prompt tells the model to reply `OFF\_TOPIC` to anything else, and the server swaps that for a fixed refusal; obvious attempts to override the rules are refused before any model call. Facts come from the tools, never from the model's memory.

**Managing tokens.** Only the last six turns are sent, tool results are compacted and capped, replies are capped at 300 tokens, and repeat questions from visitors are cached for five minutes. Daily token budgets apply per signed-in person, per visitor address and for the whole shop (counted from the usage Groq reports). When a budget is used up, or Groq answers 429 or is down, Ghala pauses the smart replies for a while and answers from the rule-based fallback instead, so the chat never fails outright. The existing 20 messages a minute throttle still applies.

**Product photos.** Each product has an optional `image\_url` (https only; photos are not stored on the server, so redeploys never lose them). Set it in the product form, which shows a preview, or in bulk with `python manage.py set\_product\_images images.csv` (columns `sku,image\_url`). Products without a photo show their category icon. Live model calls are not exercised by the test suite, which uses a fake client.

## Design decisions

* **Stock is a ledger.** `Product.stock\_on\_hand` only changes through `catalog.services.apply\_stock\_change`, which locks the row, refuses to go below zero and writes a `StockMovement` with the balance after. The ledger is also the training data for forecasting. A database constraint backs this up.
* **Orders are all-or-nothing.** `orders.services.place\_order` runs in one transaction and locks products in a fixed order. If any line is short, nothing is saved and the API returns 409 with the SKU and available quantity. Cancelling returns stock exactly once. Prices are frozen on each order line.
* **No tokens in the browser.** The Next.js proxy blocks the token and register routes, checks the `Origin` header on writes, refreshes expired sign-ins quietly and forwards the client address for rate limiting.
* **Only the public catalogue is cached offline.** The service worker never stores orders, payments or admin data, so nothing private survives on a shared phone.
* **Nothing is hard-deleted** where history depends on it: products and users are deactivated.
* **M-Pesa numbers** are normalised to `254XXXXXXXXX` and masked in API output.

### Look and feel

A Kenyan duka counter. Palette split 60/30/10: Deep Cocoa `#2A1912` (canvas), Warm Sand `#F0E2C8` (price tags, receipts, dashboard sheets) and Bright Turquoise `#25DCCD` (primary actions, active navigation, focus rings and the PAID stamp). Products are price tags, orders are till receipts. Headings use Bricolage Grotesque and body text Instrument Sans, both self-hosted. All text and control colour pairs pass WCAG AA.

**Brand, icons and images.** The StockSense mark (a price tag whose bars climb) lives in `frontend/src/components/brand/logo.tsx`, with the favicon in `src/app/icon.svg` and the install icons in `public/icons/`. Interface icons come from Lucide. The hero and sign-in pictures are an original shelf illustration (`public/images/hero.webp`, 16 KB). To use a real photograph, save a compressed WebP or JPEG over that file, or point the `backgroundImage` in `src/app/(shop)/page.tsx` at your own. Products have no photos yet (no uploads), so each price tag shows its category icon.

## Performance and safety checklist

|Item|Status|
|-|-|
|Database indexes|Done: category, stock, order status and date, ledger by product and time, audit by entity, payments by order and status|
|Rate limiting|Done: 60/min anonymous, 600/min signed in, 20/min on sign-in, 10/min on payments, 300/min on the public shop|
|No N+1 queries|Done, with tests that fail if query count grows with page size|
|Caching|Dashboard 60 s and public catalogue 30 s (Redis when `REDIS\_URL` is set); SWR on the client|
|Pagination|Done on every list, in the API and in every screen|
|Connection pooling|Done for PostgreSQL (psycopg pool)|
|Error tracking|Optional: set `SENTRY\_DSN` and `pip install sentry-sdk`|
|Image compression|Not applicable yet: there are no product image uploads|
|Queue slow jobs|Next: forecasting and stale-payment expiry move to Celery with Redis|
|Load test before launch|Pending: run against the deployed system|

## About the demo data

`seed\_demo` produces **synthetic** sales: weekday and month-end patterns, school-term spikes, a December uplift, supplier lead times and occasional stock-outs. It exists so the forecasting model can be built before real shop data is available. Do not present it as real sales in the final demonstration; label it as simulated.

## Keeping secrets out of git

* No credential is committed: passwords, keys and tokens come from environment variables or the git-ignored `.env`. The `.env.example` files hold only variable names and placeholders.
* Demo and test passwords are generated at run time, never written in code.
* `.pre-commit-config.yaml` runs gitleaks before every commit (`pip install pre-commit \&\& pre-commit install`).
* If a real secret was ever pushed, rotate it first (a new key, a new database password, a new Daraja app secret), then remove it from history. Deleting it in a later commit does not remove it from earlier ones.

