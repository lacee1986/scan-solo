<div align="center">

# 🧾 Scan Solo

**Self-hosted receipt-based grocery price tracker, budget ledger, and smart shopping list**  
Mobile-first PWA + desktop Insights dashboard powered by **Vision LLMs (Gemini, OpenAI, Ollama, Claude)** and local **SQLite**

<p>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/SQLite-Drizzle%20ORM-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite + Drizzle ORM" />
  <img src="https://img.shields.io/badge/Vision%20LLM-Gemini%20%7C%20OpenAI%20%7C%20Ollama%20%7C%20Claude-4285F4?style=for-the-badge" alt="Vision LLM: Gemini, OpenAI, Ollama, Claude" />
  <img src="https://img.shields.io/badge/Docker-Self--Hosted-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker Self-Hosted" />
  <img src="https://img.shields.io/badge/PWA-Android%20Share%20Target-2EA44F?style=for-the-badge" alt="PWA Android Share Target" />
</p>

<p>
  <a href="#-screenshots">📸 Screenshots</a> •
  <a href="#-features">✨ Features</a> •
  <a href="#-quick-start">🚀 Quick Start</a> •
  <a href="#-how-a-receipt-flows">🧾 How a Receipt Flows</a> •
  <a href="#-configuration">⚙️ Configuration</a> •
  <a href="#-tech-stack--design-system">🧱 Tech Stack</a> •
  <a href="#-http-api">🔌 HTTP API</a> •
  <a href="#-local-development">💻 Local Development</a> •
  <a href="#-security--data">🛡️ Security & Data</a> •
  <a href="#-project-structure">📁 Project Structure</a> •
  <a href="#-license">📄 License</a>
</p>

</div>

---

> [!NOTE]
> **Optional Password Gate & Deployment Target:** By default (`APP_PASSWORD` blank), Scan Solo opens immediately with zero login prompts for private LAN/VPN use. Set `APP_PASSWORD` in `.env` to enable a lightweight household login gate (`/login`) when hosting on a VPS or behind a reverse proxy (use HTTPS if exposed publicly). Because Scan Solo stores SQLite and receipt photos on a persistent local volume, deploy it with Docker / NAS / VPS / container PaaS (not ephemeral serverless hosts like Vercel).

---

## 📸 Screenshots

**Desktop Overview** *(with optional `SECONDARY_CURRENCY=HUF` conversion enabled; hidden by default)*

![Desktop Overview](./assets/desktop-overview.jpg)

**Mobile PWA View**

<img src="./assets/mobile-overview.jpg" alt="Mobile Overview" width="340" />

---

## ✨ Features

- **📸 Multi-Photo Scanning & Android Share Sheet** — Upload up to 5 overlapping photos for long till slips (JPEG, PNG, WebP, or HEIC with automatic JPEG transcoding), drag-and-drop on desktop, or share photos straight from your phone camera roll via the PWA `share_target`.
- **🤖 Flexible Vision LLM OCR & Self-Learning Aliases** — Bring your own vision model (**Gemini**, **OpenAI**, **OpenRouter**, **Ollama / LM Studio / vLLM**, or **Anthropic Claude**) with tolerant JSON parsing for looser model outputs. Processes receipts asynchronously in the background, deduplicating overlapping sections, filtering container deposit lines (DRS / Pfand / Betétdíj), matching store-aware product aliases first, and suggesting clean canonical names and categories for new items.
- **✅ Fast Receipt Review & Total Verification** — Inspect uploaded receipt images alongside extracted line items on `/receipts/[id]`, edit quantities or prices inline, accept AI suggestions with one tap, verify totals, and retry failed or interrupted scans.
- **🛒 Smart Shopping List & Restock Radar** — Manage your family shopping list on `/shopping` with automatic **Restock Radar** suggestions calculated from staple purchase intervals (excluding treats, alcohol, and deposits), store-by-store basket price comparison, and one-tap plain-text list sharing.
- **🏷️ Product Catalog & Price History** — Track per-product purchase history, unit prices, and price movement percentages on `/products`.
- **📊 Monthly Budgets** — Set overall and per-category monthly budgets on `/budgets`, with automatic inheritance from the most recent configured month.
- **📈 Desktop Insights Dashboard** — Analyze 3M, 6M, or 12M spending trends, daily spend pace against budget, category mix, store split, and personal basket inflation on `/insights`.
- **🔌 External Inventory API** — Expose recent confirmed food purchases, high-protein staples, and urgent perishables via `GET /api/inventory` for home automation or personal bots (optionally protected by `GROCERY_API_KEY`).
- **💱 Multi-Currency Support** — Keep each receipt in the currency it was paid in (`EUR`, `USD`, `GBP`, `HUF`, `PLN`, `CHF`, `CZK`, `RON`, `CAD`, `AUD`, `SEK`, `NOK`, `DKK`) while reporting aggregated spend, budgets, and insights in `BASE_CURRENCY` using offline `FX_RATES` — plus an optional `SECONDARY_CURRENCY` display toggle (off by default).

---

## 🚀 Quick Start

Run Scan Solo as a single self-contained Docker container with persistent local storage:

```bash
# 1. Clone the repository
git clone https://github.com/lacee1986/scan-solo.git
cd scan-solo

# 2. Configure environment variables and add your LLM API key (or local Ollama URL)
cp .env.example .env

# 3. Create the persistent data directory and start the container
mkdir -p data
docker compose up -d --build
```

Open `http://<host-ip>:8788` on your phone or desktop.

> [!TIP]
> **NAS / TrueNAS SCALE & Custom Host Paths:** See [`DEPLOYMENT_GUIDE.md`](./DEPLOYMENT_GUIDE.md) for host port/volume `.env` overrides, `docker-compose.override.yml` examples, and uid `1001` write-permission setup for `data/`.

---

## 🧾 How a Receipt Flows

1. **Upload** — The Scan button (desktop drag-and-drop or Android share sheet) posts 1–5 photos to `POST /api/upload`. The route validates file types and sizes, converts HEIC uploads to JPEG when needed, saves them under `$DATA_DIR/receipts`, inserts a `processing` receipt, and returns `202` immediately (or `303` redirect for share-sheet navigations).
2. **Extraction (`after()`)** — After the response is sent, `processReceipt()` sends all photos together to your configured vision LLM (`extractReceiptFromImages`) to extract store, purchase date, currency, grand total, and deduplicated line items (tolerating markdown-fenced or loosely formatted JSON). Each item is matched against learned aliases (same store → store-agnostic → any store), and remaining items go to `matchUnmatchedItems` for product matching or clean name/category suggestions.
3. **Review** — `/receipts/[id]` polls while `status === "processing"`, offers one-tap retry if extraction failed, lets you flip through every uploaded photo, and pre-fills suggested names and categories.
4. **Confirm & Learn** — `POST /api/receipts/[id]/confirm` creates any new products, stores each raw receipt line as a store-scoped alias for future scans, and marks the receipt `confirmed`.

---

## ⚙️ Configuration

Copy [`.env.example`](./.env.example) to `.env` (keep `.env` out of version control):

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `LLM_PROVIDER` | *(auto)* | Vision LLM provider: `gemini` (default), `openai` (OpenAI, OpenRouter, Ollama, LM Studio, vLLM), or `anthropic` (Claude). Auto-detected from keys/URLs if blank. |
| `LLM_API_KEY` | *(blank)* | Generic API key override for the selected provider (optional for local `LLM_BASE_URL` servers). |
| `LLM_MODEL` | *(provider default)* | Model ID override (e.g. `gemini-3.6-flash`, `gpt-4o-mini`, `qwen2.5vl:7b`, `claude-sonnet-4-20250514`). |
| `LLM_BASE_URL` | *(provider default)* | Base URL for OpenAI-compatible endpoints (e.g. `http://host.docker.internal:11434/v1` for Ollama or `https://openrouter.ai/api/v1`). |
| `GEMINI_API_KEY` | — | Google Gemini API key (used by default when `LLM_PROVIDER` is `gemini` or unset). |
| `GEMINI_MODEL` | `gemini-3.6-flash` | Gemini model ID; change and restart without rebuilding if Google retires an older model. |
| `PORT` | `3000` | HTTP port inside the container. |
| `DATA_DIR` | `./data` | SQLite DB and receipt photo directory (`/app/data` inside Docker). |
| `TZ` | `UTC` | Process/container timezone (e.g. `UTC`, `Europe/Dublin`, `America/New_York`). |
| `BASE_CURRENCY` | `EUR` | Primary reporting currency (`EUR`, `USD`, `GBP`, `HUF`, `PLN`, `CHF`, `CZK`, `RON`, `CAD`, `AUD`, `SEK`, `NOK`, `DKK`). |
| `SECONDARY_CURRENCY` | *(blank)* | Optional secondary display currency (e.g. `HUF`, `USD`, `GBP`) shown alongside `BASE_CURRENCY`. Hidden when blank. |
| `FX_RATES` | *(blank)* | Optional comma-separated rates per 1 `BASE_CURRENCY` (e.g. `HUF:400,USD:1.08,GBP:0.85`). Legacy `HUF_PER_EUR` is also supported. |
| `MAX_UPLOAD_MB` | `12` | Maximum accepted size per uploaded receipt photo (MB). |
| `APP_PASSWORD` | *(blank)* | Optional household password to protect the web UI and APIs via `/login` (off by default). |
| `AUTH_SECRET` | *(derived)* | Optional secret used to sign `scan_solo_session` cookies when `APP_PASSWORD` is set. |
| `GROCERY_API_KEY` | *(blank)* | Optional API key (`x-api-key` or `Authorization: Bearer`) for `/api/inventory`. |

Docker Compose also supports optional host overrides (`HOST_PORT`, `HOST_DATA_DIR`, `BUILD_CONTEXT`, `CONTAINER_USER`) documented in [`DEPLOYMENT_GUIDE.md`](./DEPLOYMENT_GUIDE.md).

> [!NOTE]
> **Currency Scope:** Receipts support 13 currencies (`EUR`, `USD`, `GBP`, `HUF`, `PLN`, `CHF`, `CZK`, `RON`, `CAD`, `AUD`, `SEK`, `NOK`, `DKK`). Every amount is stored as an integer in the minor unit of its own currency (`€4.50` → `450`, `1 500 Ft` → `150000`) and converted to `BASE_CURRENCY` using your static `FX_RATES` (or built-in fallback rates) so the app works without any external exchange-rate API. Secondary currency equivalents (`≈ ...`) are hidden by default unless `SECONDARY_CURRENCY` is set.

---

## 🧱 Tech Stack & Design System

| Layer | Choice |
| :--- | :--- |
| **Framework** | Next.js 16 (App Router, `output: "standalone"`) & React 19 |
| **Database** | SQLite via `@libsql/client` + Drizzle ORM |
| **Storage** | Local filesystem (`$DATA_DIR/grocery.db` and `$DATA_DIR/receipts/`) |
| **AI** | Provider-agnostic vision LLM client (`src/lib/llm.ts`): Gemini (`@google/genai`), OpenAI-compatible (OpenAI, OpenRouter, Ollama, LM Studio, vLLM), and Anthropic Claude |
| **UI & Typography** | Tailwind CSS v4, Lucide icons, `Bricolage Grotesque` & `Plus Jakarta Sans` via `next/font/google` |
| **Media** | `heic-convert` for server-side HEIC-to-JPEG conversion |

The interface uses the light **"Family"** visual system defined in `src/app/globals.css`: a warm cream canvas (`#f2efe9`), hairline-bordered cards (`fam-card`, `fam-panel`, `fam-input`), and dark primary pills (`fam-pill-dark`) with no drop shadows or gradients.

---

## 🔌 HTTP API

| Endpoint | Purpose |
| :--- | :--- |
| `POST /api/upload` | Store 1–5 receipt photos and trigger async extraction (`202` JSON or `303` PWA redirect). |
| `GET /api/receipts/list` | List receipts ordered by scan timestamp. |
| `GET /api/receipts/[id]` | Fetch receipt metadata, line items, products, categories, and AI suggestions. |
| `DELETE /api/receipts/[id]` | Delete a receipt, its line items, and its stored photos. |
| `POST /api/receipts/[id]/confirm` | Confirm reviewed line items, create products, and learn store aliases. |
| `POST /api/receipts/[id]/reprocess` | Re-run extraction for a failed or interrupted scan. |
| `GET /api/receipts/image/[filename]` | Serve a stored receipt photo (transcoding HEIC on the fly if needed). |
| `GET /api/products` | List products with purchase history and price-change percentages. |
| `GET /api/budgets?month=YYYY-MM` | Get overall and per-category spend vs. budget for a month. |
| `POST /api/budgets` | Create or update overall and per-category monthly budgets. |
| `GET /api/insights?months=3\|6\|12` | Compute multi-month spending, category mix, store split, and inflation data. |
| `GET / POST / PATCH / DELETE /api/shopping-list` | Manage shopping list items, store basket comparisons, and Restock Radar suggestions. |
| `GET /api/inventory?days=14` | Return recent food items, high-protein staples, and urgent perishables (optional `GROCERY_API_KEY` or session cookie). |
| `POST /api/auth/login` | Verify `APP_PASSWORD` and issue an `HttpOnly` session cookie. |
| `POST /api/auth/logout` | Clear the active session cookie. |
| `GET /api/auth/status` | Report whether `APP_PASSWORD` auth is enabled and whether the caller is authenticated. |

---

## 💻 Local Development

```bash
npm install
cp .env.example .env   # add your GEMINI_API_KEY
npm run dev
```

| Script | Purpose |
| :--- | :--- |
| `npm run dev` | Start the Next.js development server on port `3000`. |
| `npm run build` | Build the production standalone bundle. |
| `npm run start` | Serve the production build. |
| `npm run lint` | Run ESLint. |
| `npm run typecheck` | Run `tsc --noEmit`. |
| `npm run test` | Run unit tests across the test suites via Node's built-in test runner. |
| `npm run icons` | Regenerate PWA icons in `public/`. |

Database tables, indexes, and default categories are created automatically on the first request by `ensureDbInitialized()` in `src/db/index.ts`, so no separate migration command is needed to start.

---

## 🛡️ Security & Data

### Data on Disk

```text
data/
├── grocery.db          # SQLite database
└── receipts/           # Uploaded receipt photos, named by receipt ID
```

Back up the entire `data/` directory; it is the only stateful part of the deployment.

### Known Limitations

- **Single-password auth only:** `APP_PASSWORD` provides an optional shared household gate (with no multi-user accounts or role permissions). Leave it blank only on a private LAN/VPN, and always use HTTPS when exposing the app publicly.
- **Persistent storage required:** SQLite (`data/grocery.db`) and uploaded photos (`data/receipts/`) live on local disk, so ephemeral serverless hosts like Vercel are not supported without switching to remote storage.
- **Dual schema definition:** Runtime DDL lives in `src/db/index.ts` alongside the Drizzle schema in `src/db/schema.ts`; keep both in sync when adding or renaming columns.
- **Test scope:** Automated unit tests cover core logic (currency/FX, LLM config & tolerant JSON parsing, date normalization, alias matching, product similarity, restock heuristics, insights math, shopping math/share formatting, and SQLite invariants); Next.js API routes and live LLM calls are verified manually.
- **Platform-specific native dependencies:** `node_modules` contains platform-specific binaries (such as `libsql` and `lightningcss`). Do not share `node_modules` across Windows and Linux; the `Dockerfile` runs its own `npm ci` inside Alpine.

---

## 📁 Project Structure

```text
scan-solo/
├── .dockerignore
├── .env.example                  # Environment variable template
├── .gitignore
├── DEPLOYMENT_GUIDE.md           # Docker, NAS, and permissions guide
├── Dockerfile                    # Multi-stage Next.js standalone + Alpine build
├── LICENSE                       # MIT License
├── README.md
├── assets/                       # README screenshots
├── docker-compose.yml            # Self-hosted container definition
├── next.config.ts
├── package.json
├── public/                       # PWA manifest and app icons
├── scripts/
│   └── generate-icons.mjs        # PWA icon generator
└── src/
    ├── app/                      # App Router pages & REST API routes
    │   ├── api/                  # upload, receipts, products, budgets, insights, shopping-list, inventory
    │   ├── budgets/
    │   ├── insights/
    │   ├── products/
    │   ├── receipts/
    │   └── shopping/
    ├── components/               # Mobile shell, desktop sidebar, charts, modals, scanner
    ├── db/                       # Drizzle schema & SQLite initializer
    └── lib/                      # Vision LLM client, matching, insights, restock engine & tests
```

---

## 📄 License

Distributed under the MIT License. See [`LICENSE`](./LICENSE) for details.
