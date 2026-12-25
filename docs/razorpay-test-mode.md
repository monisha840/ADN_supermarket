# Razorpay online payments in Test Mode

Test Mode lets you run the whole checkout (UPI, cards, net banking) **without moving real money**.
Nothing here needs KYC or a bank account.

> Safety: when `NODE_ENV` is not `production`, the server **refuses live keys** (`rzp_live_...`).
> It logs a warning and switches online payments off. Use `rzp_test_...` keys while developing.

---

## 1. Create a free Razorpay account and switch to Test Mode

1. Go to <https://dashboard.razorpay.com/signup> and sign up with your email or phone.
   You can skip the business/KYC steps. They are only needed for Live Mode.
2. In the dashboard, use the **Test Mode / Live Mode** switch at the top and choose **Test Mode**.
   Razorpay's guide: <https://razorpay.com/docs/payments/dashboard/test-live-modes/>

## 2. Get the test Key ID and Key Secret

1. In Test Mode, open **Account & Settings → API Keys** (on older dashboards: **Settings → API Keys**).
2. Click **Generate Test Key**. You get:
   - **Key ID**: starts with `rzp_test_`. The browser is allowed to see this one.
   - **Key Secret**: shown **once only**. Copy it now. It must never leave the server.
   Razorpay's guide: <https://razorpay.com/docs/payments/dashboard/account-settings/api-keys/>

## 3. Fill in `.env`

```env
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxxx
RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxxxxxx
# Optional. Only needed if you set up the webhook in step 4.
RAZORPAY_WEBHOOK_SECRET=any-long-random-string-you-choose
```

Restart the server (`npm run dev`). The log should say `Razorpay online payments: ENABLED`.
At checkout, the **Razorpay Online Checkout** option becomes selectable.

## 4. Webhook (optional but recommended)

**The flow works without webhooks.** After a successful payment, the Checkout popup gives the browser a
`razorpay_signature`. The browser posts it to `POST /api/v1/payments/razorpay/verify`. The server checks
`HMAC_SHA256(order_id + "|" + payment_id, KEY_SECRET)` and marks the order **Placed + Paid**.

The webhook is a safety net. It confirms the payment even if the shopper's browser closes or loses
its connection right after paying. Razorpay must be able to reach your server, so local development
needs a public URL (a tunnel):

1. Start a tunnel to your dev server, for example:
   - `cloudflared tunnel --url http://localhost:3000`, or
   - `ngrok http 3000`

   Copy the `https://...` URL it prints.
2. In the dashboard (Test Mode): **Account & Settings → Webhooks → Add New Webhook**.
   - Webhook URL: `https://<your-tunnel-host>/api/v1/webhooks/razorpay`
   - Secret: the same string you put in `RAZORPAY_WEBHOOK_SECRET`. This is **not** the Key Secret.
   - Active events: `payment.captured`, `payment.failed`, `order.paid`
3. Save, then restart the server so it picks up `RAZORPAY_WEBHOOK_SECRET`.

Razorpay's guide: <https://razorpay.com/docs/webhooks/>

Each webhook delivery is checked with `HMAC_SHA256(raw body, RAZORPAY_WEBHOOK_SECRET)`. Unsigned requests
get `401`. Repeated deliveries of the same event (`x-razorpay-event-id`) are ignored. Every event is
logged in the `payment_webhook_events` table.

## 5. Test cards and test UPI IDs

Use only Razorpay's official test details. They change from time to time, so take them from Razorpay's pages:

- Test cards (success, failure, international, OTP behaviour): <https://razorpay.com/docs/payments/payments/test-card-details/>
- Test UPI IDs (success / failure): <https://razorpay.com/docs/payments/payments/test-upi-details/>
- Net banking in Test Mode shows a mock bank page with **Success** and **Failure** buttons.

If a link has moved, search Razorpay Docs for "test card details" or "test UPI".

## 6. Do a test purchase

1. Sign in as a customer, add items to the basket, open **Checkout**.
2. Choose an address and a slot. Under payment, choose **Razorpay Online Checkout**. Place the order.
3. The Razorpay popup opens and shows **Test Mode**. Pay with a test card or UPI ID from step 5.
4. Expected results:

| What you do | What happens |
|---|---|
| Pay successfully | The `/verify` call succeeds. The order becomes **Placed / Paid**, the WhatsApp "new order" notification goes out, and you land on the order page. |
| Payment fails inside the popup | The popup lets you retry. The payment shows **Failed** (via webhook) and the order waits for payment. |
| Close the popup without paying | The order is **cancelled**, stock and coupon are released, and the items go **back into your basket**. |
| Close the browser mid-payment | After **30 minutes**, the server cancels the unpaid order and restocks it automatically. |
| Money arrives after the order was cancelled (e.g. a slow UPI approval) | The order stays Cancelled but is marked **Paid**. The server logs a warning. **Refund it from the Razorpay dashboard.** |

5. In the Razorpay dashboard (Test Mode → **Transactions → Payments**), you should see the payment as `captured`.
   Test Mode captures payments automatically by default.

## 7. Self-test without Razorpay (no network, fake secrets)

```bash
# terminal 1: throw-away server on port 3300 with fake secrets
PORT=3300 RAZORPAY_KEY_ID=rzp_test_selftest RAZORPAY_KEY_SECRET=selftest_key_secret \
  RAZORPAY_WEBHOOK_SECRET=selftest_whsec_local_only npx tsx server.ts

# terminal 2
npx tsx scripts/razorpay-selftest.ts        # signature vectors + webhook endpoint
npx tsx scripts/razorpay-selftest.ts --db   # + full lifecycle on temporary DB orders (cleaned up afterwards)
```

On Windows PowerShell, set the variables first, e.g. `$env:PORT=3300; $env:RAZORPAY_KEY_ID='rzp_test_selftest'; ...`.
The `--db` part only runs when `WHATSAPP_MODE=mock`, so no real WhatsApp messages are sent.

## Going live later

Switch the dashboard to Live Mode (KYC required), generate live keys, and create a separate live webhook.
Use the live keys only with `NODE_ENV=production`.
