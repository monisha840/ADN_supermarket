# YelloMart — local setup

Grocery storefront and owner dashboard: Express + TypeScript server, React + Vite front end, PostgreSQL via Drizzle.

**Deploying to production (Vercel + Neon + Vercel Blob + Railway): see [docs/deployment.md](docs/deployment.md).**

## Requirements

- Node.js 20 or newer
- PostgreSQL 14 or newer (local install, Docker, or any hosted Postgres)

## 1. Install

```bash
npm install
```

## 2. Create the database

The database **must use UTF-8**. The seed data contains characters such as ₹ that other encodings (for example the Windows default) reject.

```sql
CREATE DATABASE adn_supermarket ENCODING 'UTF8' TEMPLATE template0;
```

With Docker instead of a local install:

```bash
docker run -d --name yellomart-db -p 5432:5432 \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=adn_supermarket postgres:16
```

(The official image creates UTF-8 databases by default.)

## 3. Configure

```bash
cp .env.example .env
```

Set at least:

| Variable | Example |
| --- | --- |
| `SQL_HOST` | `localhost` |
| `SQL_USER` / `SQL_PASSWORD` | user the app connects as |
| `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` | user that may create tables (used by `db:push`) |
| `SQL_DB_NAME` | `adn_supermarket` |
| `APP_URL` | `http://localhost:3000` |

Everything else is optional: Razorpay, WhatsApp and Gemini stay off (or in mock mode) until configured.

## 4. Create tables and sample data

```bash
npm run db:push   # creates/updates tables from src/db/schema.ts
npm run db:seed   # 10 categories, 51 products, coupons, delivery slots
```

## 5. Run

```bash
npm run dev
```

Open http://localhost:3000.

## Owner admin account

No admin exists after seeding. Either:

- open http://localhost:3000/admin and fill in the one-time **Owner Admin Setup** form (it locks itself once an owner exists), or
- set `SEED_ADMIN_EMAIL` in `.env` to an email address; that account becomes admin when it registers or signs in.

Then set the store's real support phone and email in **Admin → Settings**. The storefront hides the sample placeholders until you do.

## Payments and WhatsApp

- How WhatsApp (self-hosted Evolution Go) and Razorpay are connected: see [docs/integrations-overview.md](docs/integrations-overview.md)
- Razorpay test mode: see [docs/razorpay-test-mode.md](docs/razorpay-test-mode.md)
- WhatsApp through a self-hosted Evolution Go server: see [deploy/evolution-go/README.md](deploy/evolution-go/README.md)

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the server with Vite middleware (port `PORT`, default 3000) |
| `npm run build` | Build the front end into `dist/` |
| `npm run build:vercel` | Production build for Vercel (`.vercel/output`) |
| `npm run lint` | Type-check (`tsc --noEmit`) |
| `npm run db:push` | Sync the database schema |
| `npm run db:seed` | Load sample catalogue data |
