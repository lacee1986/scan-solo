# Deployment Guide — Scan Solo (Homelab)

> **Target**: Linux host or NAS (e.g., TrueNAS SCALE, Unraid, Debian/Ubuntu) running Docker + Docker Compose

## 1. Quick Start (Docker Compose)

### Step 1 — Clone the repository

```bash
git clone https://github.com/lacee1986/scan-solo.git
cd scan-solo
```

### Step 2 — Configure `.env`

Copy `.env.example` to `.env` and configure your vision LLM (Gemini by default, or OpenAI / OpenRouter / local Ollama / Anthropic Claude):

```bash
cp .env.example .env
```

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.6-flash
# Or switch to any OpenAI-compatible / Ollama / Anthropic vision model:
# LLM_PROVIDER=openai
# LLM_BASE_URL=http://host.docker.internal:11434/v1
# LLM_MODEL=qwen2.5vl:7b
PORT=3000
DATA_DIR=/app/data
TZ=UTC
BASE_CURRENCY=EUR
SECONDARY_CURRENCY=
FX_RATES=
MAX_UPLOAD_MB=12
```

If a provider retires a model ID, update `GEMINI_MODEL` (or `LLM_MODEL`) and restart
the container — no rebuild is needed.

Treat `.env` as a secret: it is gitignored and must never be committed.

### Step 3 — Prepare persistent data & start the container

```bash
mkdir -p data
docker compose up -d --build
```

`docker-compose.yml` builds from the repository directory and bind-mounts `./data`
to `/app/data` inside the container, so the SQLite database and uploaded receipt
photos survive rebuilds.

### Step 4 — Open the app

```text
http://<HOST-IP>:8788
```

Add it to your mobile home screen to get the standalone PWA, including the
Android share-sheet target for sending a photo straight from the camera roll.

---

## 2. Customizing Host Paths, Port & NAS Permissions

You can override defaults in `.env` without modifying tracked files:

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `HOST_PORT` | `8788` | Host port mapped to container port `3000` |
| `HOST_DATA_DIR` | `./data` | Host directory bind-mounted to `/app/data` |
| `BUILD_CONTEXT` | `.` | Docker build context path |
| `CONTAINER_USER` | `1001:1001` | Container `uid:gid` (see permissions below) |
| `TZ` | `UTC` | Container timezone (e.g., `Europe/London`, `America/New_York`) |

For larger host-specific customizations (such as NAS pool paths on TrueNAS SCALE,
e.g. `/mnt/pool/apps/grocery-tracker`), create a gitignored `docker-compose.override.yml`:

```yaml
services:
  grocery-tracker:
    user: "1001:<your-host-data-gid>"
    volumes:
      - /mnt/pool/apps/grocery-tracker/data:/app/data
    environment:
      - TZ=Europe/Dublin
```

### File ownership (`data/` permissions)

The container image runs as uid `1001` (`nextjs`). Make sure your host `data/`
directory is writable by uid `1001` (or by its group if you set `CONTAINER_USER=1001:<gid>`).
For example, if you run `mkdir -p data` as another user on Linux:

```bash
chown -R 1001:1001 ./data
```

If the app can read the database but cannot write to it, startup will abort with
a clear permissions error.

---

## 3. Local Verification Before Deploying

If you are editing the source locally before rebuilding the container:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

---

## 4. Operating Notes

- **Data**: Everything stateful lives in `data/` (`grocery.db` and `receipts/`).
  Back up that directory; nothing else needs to be preserved.
- **Timezone**: Set `TZ` in `.env` (or `docker-compose.override.yml`) so receipt
  date defaults and monthly boundaries match your local time.
- **Logs**: `docker compose logs -f grocery-tracker`. Extraction failures are
  also stored on the receipt row and shown on its review screen, where they can
  be retried.
- **Stuck scans**: A receipt left in `processing` for more than five minutes
  (e.g., if the container restarted mid-extraction) is reported as failed and can
  be retried from the review screen.
- **Cost control**: Each upload makes one Gemini extraction call, plus one
  matching call only when a line item is not already covered by a learned alias.
  Confirming a receipt teaches those aliases, so repeat shops get cheaper over
  time.
- **Schema changes**: Update both `src/db/schema.ts` (Drizzle) and the
  `CREATE TABLE` statements in `src/db/index.ts`. Existing databases are only
  created by `CREATE TABLE IF NOT EXISTS`, which cannot reshape a table that
  already exists, so a renamed or added column needs an entry in
  `LEGACY_COLUMN_RENAMES` or a manual `ALTER TABLE`. Startup logs any column the
  schema expects and the database lacks.

---

## 5. Security Posture

By default (`APP_PASSWORD` blank), the web UI and receipt endpoints have no
authentication for zero-friction single-family use on a private LAN or VPN.

- **Optional login gate (`APP_PASSWORD`)**: Set `APP_PASSWORD` (and optionally
  `AUTH_SECRET`) in `.env` if you host Scan Solo on a VPS or behind an
  internet-facing reverse proxy. When set, all pages and `/api/*` routes require
  a signed `HttpOnly` session cookie via `/login`. Serve over **HTTPS** when
  exposing the app outside your LAN/VPN so session cookies are marked `Secure`
  and encrypted in transit.
- **External inventory API (`GROCERY_API_KEY`)**: If you expose `/api/inventory`
  to external automation or bots, set `GROCERY_API_KEY` in `.env` so requests
  require a matching `x-api-key` or `Authorization: Bearer` header.
