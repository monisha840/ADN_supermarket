# How WhatsApp and online payments are connected

YelloMart sends order updates on WhatsApp and takes online payments through Razorpay. This note explains how each one was set up and how the code uses it.

## System overview

```
 Customer / Admin browser
        │  HTTPS
        ▼
 Vercel ── static React app (Vite build)
        └─ /api/*  → one Node.js serverless function (Express), region sin1
                │                    │                      │
                │ SQL (TLS)          │ REST + apikey         │ REST (key/secret)
                ▼                    ▼                      ▼
         Neon Postgres        Evolution Go on Railway    Razorpay (Test Mode)
         (sin1)               (self-hosted, Docker)      Orders API + Checkout.js
                                     │
                                     ▼
                              Store's WhatsApp number
                              (linked as a device)
```

Secrets (API keys, the database URL) are stored as encrypted environment variables in Vercel. Locally they sit in a git-ignored `.env`, and none of them are in the repository.

---

## 1. WhatsApp: self-hosted Evolution Go

### Why Evolution Go
The official WhatsApp Cloud API needs Meta business verification and approved message templates. That takes days, which didn't fit the timeline. Evolution Go is an open-source Go server: it links an ordinary WhatsApp number as a "linked device" (the same multi-device protocol WhatsApp Web uses) and exposes a REST API for sending messages. Because it is self-hosted, no third-party SaaS ever handles the messages.

The app still supports the official Cloud API, so `WHATSAPP_MODE` picks the provider:
- `evolution`: the self-hosted server.
- `mock`: messages are only logged, for development.
- `live`: Meta's Cloud API, using a phone-number ID, an access token and approved templates.

### Hosting on Railway
- **Railway project** `yellomart-whatsapp` holds two services:
  - **Postgres** (Railway's managed database).
  - **evolution-go**, which runs the official Docker image `evoapicloud/evolution-go:latest`.
- **Databases:** Evolution Go needs two of them, both created on the Railway Postgres:
  - `evogo_auth` holds the WhatsApp device keys and session.
  - `evogo_users` holds the instance records.

  The Postgres has no public endpoint, so I ran a short-lived `postgres:16-alpine` container. It used `psql` over Railway's private network to create the two databases, and was deleted afterwards.
- **Configuration** (Railway variables):
  - `SERVER_PORT=8080`.
  - `GLOBAL_API_KEY`: a random 64-character hex key, the master admin key.
  - `POSTGRES_AUTH_DB` and `POSTGRES_USERS_DB`, built from Railway variable references (`${{Postgres.PGUSER}}`, …), so no credentials are copied by hand.
  - `DATABASE_SAVE_MESSAGES=false`, so message content is not stored.
- **Network:** Railway gives the service a public HTTPS domain, and every API call must carry an `apikey` header.
- **Activation:** Evolution Go asks for a one-time licence registration, which was done in its web manager.

### Linking the store's WhatsApp number
Evolution Go uses two levels of keys:

| Key | Used for |
|---|---|
| Global API key | `POST /instance/create`, `GET /instance/all` (admin actions) |
| Instance token | `/instance/connect`, `/instance/qr`, `/instance/status`, `/send/text` |

1. In **Admin → Notifications**, the owner clicks **Connect & show QR**. The server creates the instance `adn-supermarket` with the global key if it doesn't exist yet, starts the connection, and returns the QR code.
2. The owner scans it from WhatsApp → Linked devices on the store phone.
3. The admin panel polls `/instance/status` until it reports `LoggedIn: true`. It then shows a green tick, the linked number (read from the device JID) and the WhatsApp profile name.
4. **Send test message** calls `/send/text` to confirm delivery from end to end.

The instance token is looked up by instance name with the global key and cached in memory, so only the global key needs to be stored as a setting.

### When messages are sent
In `server/services/notification.service.ts`:

| Event | Recipient |
|---|---|
| `ORDER_PLACED_OWNER` | The store owner (the number set in Admin → Settings) |
| `ORDER_CONFIRMED_CUSTOMER` | The customer, when the order is placed or paid |
| `ORDER_STATUS_UPDATED_CUSTOMER` | The customer, on each status change (packed, out for delivery, delivered, …) |

- Every send is written to a notification log with its status and any error, and the admin can see that log.
- Each send has a dedupe key (`event:orderId`), so a retry never sends the same message twice.
- A WhatsApp failure never blocks or rolls back an order.
- Indian 10-digit numbers get the `91` country code added automatically.

Code: `server/integrations/whatsapp.ts` (Evolution adapter), `server/routes/admin.ts` (status/connect/QR/test routes), `src/pages/admin/AdminOperations.tsx` (panel).

---

## 2. Payments: Razorpay in Test Mode

### Account setup
- I created a Razorpay account and worked in **Test Mode**. Test Mode needs no KYC and moves no real money, but it behaves like production: the same API, Checkout popup and webhooks.
- I generated API keys under Account & Settings → API keys (Test Mode): a `rzp_test_…` Key ID and a Key Secret.
- The keys are stored as `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in Vercel and in the local `.env`. Only the Key ID ever reaches the browser.
- **Safety guard:** if a `rzp_live_…` key turns up outside production, the server turns online payments off (`isRazorpayConfigured()` in `server/config/env.ts`).

### Payment flow
```
Browser                       Our server (Vercel)                     Razorpay
───────                       ───────────────────                     ────────
Place order (Razorpay) ──▶  recompute cart total on the server
                            create order  status=PENDING_PAYMENT
                            orders.create({amount in paise}) ───────▶ order_xxx
                            payments row  status=CREATED
       ◀── key_id + order_xxx
Checkout.js popup ──────────────────────────────────────────────────▶ customer pays
       ◀────────────── payment_id + signature ──────────────────────
POST /payments/razorpay/verify ──▶ HMAC-SHA256(order_id|payment_id, key_secret)
                                   timing-safe compare with signature
                                   ✓ → order PLACED, payment CAPTURED, PAID
                                   → WhatsApp confirmation queued
                                                         ◀── webhook (server to server)
                            POST /api/v1/webhooks/razorpay
                            HMAC of the RAW body with webhook secret
                            payment.captured / order.paid → mark paid (idempotent)
                            payment.failed               → record failure
```

Key design points:
- **The amount is never trusted from the browser.** The server recalculates the total and creates the Razorpay order itself, in paise.
- **Signature verification:** the payment is marked paid only after the HMAC check passes. Verifying in the browser alone could be faked.
- **Webhook as a backup:** if the customer closes the tab after paying, Razorpay's server-to-server webhook still marks the order paid. The webhook route reads the raw request body before JSON parsing, because the signature is calculated over the exact bytes. Event IDs are stored, so a replayed or duplicate webhook does nothing.
- **Idempotent capture:** `recordRazorpayCapture()` can run from both the verify route and the webhook without double-counting.
- **Abandoned payments:** closing the popup calls `/payments/razorpay/abandon`. Unpaid orders are automatically cancelled after 30 minutes, by a Vercel Cron job protected by `CRON_SECRET` plus a throttled sweep inside normal requests.
- **Browser header fix:** the security headers use `Cross-Origin-Opener-Policy: same-origin-allow-popups`. The strict default cut the link to Razorpay's bank and 3-D Secure pop-ups and left them blank.

### How it was tested
- Using Razorpay's test bank, a Netbanking payment went through and the order became **Placed / Paid**, with the payment **Captured**.
- A failed and an abandoned attempt both left the order payable, and it was cancelled automatically after 30 minutes.
- `scripts/razorpay-selftest.ts` runs offline checks on signature and webhook verification.

Going live only means switching to Live Mode keys (after KYC) and the live webhook secret. No code changes are needed.
