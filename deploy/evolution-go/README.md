# WhatsApp via self-hosted Evolution Go

The store sends WhatsApp order notifications (owner new-order alert, customer order confirmation, customer status updates) through a self-hosted [Evolution Go](https://github.com/EvolutionAPI/evolution-go) server when `WHATSAPP_MODE=evolution`. Evolution Go links a normal WhatsApp account by QR code, the same way WhatsApp Web does, and sends plain-text messages. It does not need Meta templates.

API reference used:
- Instance: https://docs.evolutionfoundation.com.br/api-reference/openapi/Evolution-Go/evo-go-instance.yaml
- Send message: https://docs.evolutionfoundation.com.br/api-reference/openapi/Evolution-Go/send-message.yaml
- Installation: https://docs.evolutionfoundation.com.br/evolution-go/installation.md

## 1. Run Evolution Go with Docker

Needs Docker Desktop (or Docker Engine with the compose plugin).

```bash
cd deploy/evolution-go
cp .env.example .env        # then edit .env: set EVO_GLOBAL_API_KEY and EVO_POSTGRES_PASSWORD
docker compose up -d
docker compose logs -f evolution-go
```

This starts:
- `evolution-go` on `http://localhost:8080` (change the port with `EVOLUTION_GO_PORT`). Swagger is at `http://localhost:8080/swagger/index.html`.
- `evolution-postgres`, a private Postgres 15 holding the `evogo_auth` and `evogo_users` databases. It is not published on the host, so it does not clash with the app's Postgres on 5432.

**License activation (one time):** open `http://localhost:8080` in a browser and complete the activation (name and email, then the magic link). Until it is activated, the API returns HTTP 503.

## 2. Point the app at it (root `.env`)

```env
WHATSAPP_MODE=evolution
EVOLUTION_API_URL=http://localhost:8080
EVOLUTION_API_KEY=<same value as EVO_GLOBAL_API_KEY>
EVOLUTION_INSTANCE=adn-supermarket
EVOLUTION_INSTANCE_TOKEN=<a UUID you choose, e.g. from `node -e "console.log(crypto.randomUUID())"`>
WHATSAPP_OWNER_PHONE=9876543210   # store owner's WhatsApp, for new-order alerts (Store settings can override)
```

| Variable | Meaning |
|---|---|
| `WHATSAPP_MODE` | `mock` (nothing is sent; events are logged as MOCK_LOGGED), `evolution` (this server), or `cloud` (Meta WhatsApp Cloud API) |
| `EVOLUTION_API_URL` | Base URL of Evolution Go, with no trailing slash |
| `EVOLUTION_API_KEY` | Evolution Go `GLOBAL_API_KEY`. Used only for admin calls: create the instance and list instances |
| `EVOLUTION_INSTANCE` | Instance name (letters, numbers, `-`, `_`) |
| `EVOLUTION_INSTANCE_TOKEN` | Per-instance token, sent as the `apikey` header for connect, QR, status and send. If it is empty, the app looks it up by instance name using the global key |

Restart the app server after you change `.env`.

## 3. Create the instance and link a phone (admin panel)

1. Sign in as admin and open **Admin → WhatsApp Notification Log** (`/admin/notifications`).
2. In the **WhatsApp connection (Evolution Go)** panel, click **Connect & show QR**. The app:
   - creates the instance if it does not exist (`POST /instance/create`, global key, body `{ name, token }`), then
   - starts the connection (`POST /instance/connect`, instance token), then
   - fetches the QR code (`GET /instance/qr`, instance token).
3. On the store's phone, open WhatsApp → **Settings → Linked devices → Link a device** and scan the QR code. The panel checks every 5 seconds and switches to **Connected** once the phone is linked. QR codes expire quickly, so click **Connect & show QR** again if a code goes stale.
4. Use **Send test message** to send a message to any number. A 10-digit Indian number gets `91` added automatically.

### Doing it with curl instead

```bash
# create the instance (global key)
curl -X POST http://localhost:8080/instance/create -H "apikey: $EVO_GLOBAL_API_KEY" \
  -H "Content-Type: application/json" -d '{"name":"adn-supermarket","token":"<instance-token>"}'
# start the connection, then fetch the QR (instance token)
curl -X POST http://localhost:8080/instance/connect -H "apikey: <instance-token>" \
  -H "Content-Type: application/json" -d '{"subscribe":[],"webhookUrl":""}'
curl http://localhost:8080/instance/qr -H "apikey: <instance-token>"   # data.Qrcode = base64 PNG
curl http://localhost:8080/instance/status -H "apikey: <instance-token>"  # data.Connected / data.LoggedIn
# send a text
curl -X POST http://localhost:8080/send/text -H "apikey: <instance-token>" \
  -H "Content-Type: application/json" -d '{"number":"919876543210","text":"Hello"}'
```

## Notes

- Phone numbers are sent as digits with the country code (`919876543210`). `+91 98765-43210`, `09876543210` and `9876543210` are all normalised to that form.
- Every send is recorded in the notification log with mode `EVOLUTION`. A failed send shows the Evolution Go error and can be retried from the log.
- If Evolution Go is down, placing an order still succeeds. The notification is marked FAILED and can be retried.
- Keep `deploy/evolution-go/.env` out of version control (it is listed in `.gitignore`). For production, put Evolution Go behind HTTPS and do not expose port 8080 publicly without a firewall.
