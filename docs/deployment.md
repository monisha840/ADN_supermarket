# Production deployment

| Part | Runs on |
| --- | --- |
| Storefront, admin panel and API | **Vercel** (static site + one Node.js serverless function) |
| Database | **Neon** Postgres, added from the Vercel dashboard |
| Product image uploads | **Vercel Blob** |
| WhatsApp | **Evolution Go on Railway** (must run 24/7; Vercel can't host it) |
| Online payments | **Razorpay** (Test Mode first) |

`vercel.json` makes Vercel run `npm run build:vercel`, which writes `.vercel/output` (Vercel's Build Output API). Vercel deploys that folder as-is:

- `/api/*` goes to the Express API function.
- Every other path serves the React app.
- A daily cron (03:00 UTC) cancels unpaid online orders older than 30 minutes and returns their stock. The API also runs this cleanup at most every 5 minutes while it is serving traffic.

---

## 1. Import the repository into Vercel

1. Go to vercel.com → **Add New… → Project** and import `monisha840/ADN_supermarket`.
2. Leave the framework preset, build command and output directory as they are; `vercel.json` sets them.
3. Don't deploy yet. Add the storage first (steps 2 and 3).

## 2. Database: Neon

1. In the project: **Storage → Create Database → Neon** (free plan), and connect it to the project for all environments.
2. Vercel adds `DATABASE_URL` and `DATABASE_URL_UNPOOLED` (plus a few other `PG*` variables). The app reads `DATABASE_URL` automatically, with SSL.
3. Create the tables and the sample catalogue from your computer, once. Copy `DATABASE_URL_UNPOOLED` from **Settings → Environment Variables**, then run:

   PowerShell:
   ```powershell
   $env:DATABASE_URL_UNPOOLED = "postgresql://...neon.tech/neondb?sslmode=require"
   $env:DATABASE_URL = $env:DATABASE_URL_UNPOOLED
   npm run db:push
   npm run db:seed
   ```
   Bash:
   ```bash
   export DATABASE_URL_UNPOOLED="postgresql://...neon.tech/neondb?sslmode=require"
   DATABASE_URL="$DATABASE_URL_UNPOOLED" npm run db:push
   DATABASE_URL="$DATABASE_URL_UNPOOLED" npm run db:seed
   ```

   Run `npm run db:push` again whenever `src/db/schema.ts` changes.

## 3. Image uploads: Vercel Blob

**Storage → Create → Blob**, then connect it to the project. Vercel adds `BLOB_READ_WRITE_TOKEN`, and the app switches uploads to Blob automatically.

## 4. Environment variables

In **Settings → Environment Variables**, add:

| Variable | Value |
| --- | --- |
| `CRON_SECRET` | A long random string. Vercel sends it to the cron endpoint. |
| `SEED_ADMIN_EMAIL` | Optional: the email that becomes the store owner when it signs up |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Test Mode keys (section 6) |
| `RAZORPAY_WEBHOOK_SECRET` | Optional (section 6) |
| `WHATSAPP_MODE` | `mock` until Evolution Go is running, then `evolution` |
| `EVOLUTION_API_URL` / `EVOLUTION_API_KEY` / `EVOLUTION_INSTANCE` | Section 5 |
| `WHATSAPP_OWNER_PHONE` | The owner's WhatsApp number, for new-order alerts |
| `GEMINI_API_KEY` | Optional |

**Do not set `NODE_ENV`.** Setting it to `production` makes `npm ci` skip the build tools, and the build fails. The app treats a Vercel production deployment as production anyway (`VERCEL_ENV`).

Then **Deploy**. After you change environment variables, redeploy (**Deployments → … → Redeploy**).

## 5. First login

1. Open `https://<your-project>.vercel.app/admin` and fill in **Owner Admin Setup**. It works once and then locks itself.
   - If you set `SEED_ADMIN_EMAIL`, register with that email at `/login` instead.
2. **Admin → Settings**: enter the store's real support phone and email. The storefront hides contact details until you do.

## 6. Razorpay (Test Mode)

Full guide: [razorpay-test-mode.md](razorpay-test-mode.md).

1. Create a Razorpay account and switch to **Test Mode**. Under **Account & Settings → API Keys**, generate a key.
2. In Vercel, set `RAZORPAY_KEY_ID` (`rzp_test_…`) and `RAZORPAY_KEY_SECRET`, then redeploy.
3. Webhook (recommended in production): **Account & Settings → Webhooks → Add**.
   - URL: `https://<your-project>.vercel.app/api/v1/webhooks/razorpay`
   - Events: `payment.captured`, `payment.failed`, `order.paid`
   - Choose a secret, and put the same value in `RAZORPAY_WEBHOOK_SECRET`.
4. Buy something with Razorpay's test card or UPI details (linked in the guide).

To go live later: complete Razorpay's KYC, generate live keys, and replace the two keys in the **Production** environment only. Preview deployments refuse `rzp_live_` keys.

## 7. WhatsApp: Evolution Go on Railway

Evolution Go keeps a WhatsApp session open all the time, so it needs an always-on server with a public URL. These steps use Railway; the Docker Compose file in `deploy/evolution-go/` works on any VPS instead (see that folder's README).

1. railway.com → **New Project → Deploy PostgreSQL**.
2. Open the Postgres service → **Database → Query** and run:
   ```sql
   CREATE DATABASE evogo_auth;
   CREATE DATABASE evogo_users;
   ```
3. In the same project: **+ Create → Docker Image** → `evoapicloud/evolution-go:latest`.
4. On that service, under **Variables**, add the following. The `${{Postgres.*}}` references are filled in by Railway; keep them exactly as written.
   ```
   SERVER_PORT=8080
   CLIENT_NAME=evolution
   GLOBAL_API_KEY=<long random string — this is your EVOLUTION_API_KEY>
   POSTGRES_AUTH_DB=postgresql://${{Postgres.PGUSER}}:${{Postgres.PGPASSWORD}}@${{Postgres.PGHOST}}:${{Postgres.PGPORT}}/evogo_auth?sslmode=disable
   POSTGRES_USERS_DB=postgresql://${{Postgres.PGUSER}}:${{Postgres.PGPASSWORD}}@${{Postgres.PGHOST}}:${{Postgres.PGPORT}}/evogo_users?sslmode=disable
   DATABASE_SAVE_MESSAGES=false
   WADEBUG=INFO
   LOGTYPE=console
   ```
5. **Settings → Networking → Generate Domain**, with target port **8080**. You get a URL like `https://evolution-go-production-xxxx.up.railway.app`.
6. Open that URL once in a browser and complete Evolution Go's one-time license activation (name, email, then the magic link). Until you do, the API answers 503.
7. In Vercel, set the following, then redeploy:
   - `WHATSAPP_MODE=evolution`
   - `EVOLUTION_API_URL=<the Railway URL>`
   - `EVOLUTION_API_KEY=<the GLOBAL_API_KEY>`
   - `EVOLUTION_INSTANCE=adn-supermarket`
8. **Admin → Notifications → Connect & show QR**. On the store phone, scan it from WhatsApp → **Linked devices → Link a device**. Then use **Send test message**.

## 8. Checklist after the first deploy

- [ ] The storefront loads, and categories and products show.
- [ ] You can sign up and log in, and you stay logged in after refreshing.
- [ ] A cash-on-delivery order goes through, and the tracking page loads.
- [ ] Admin → Products: uploading an image works (the image URL is on `blob.vercel-storage.com`).
- [ ] A Razorpay test payment succeeds, and closing the popup puts the items back in the basket.
- [ ] Admin → Notifications shows Evolution Go as connected, and a test message arrives.
- [ ] **Settings → Cron Jobs** in Vercel lists `/api/v1/cron/expire-pending-payments`.

## Building locally like Vercel

```bash
npm run build:vercel   # writes .vercel/output (static/, functions/api/index.func, config.json)
```
