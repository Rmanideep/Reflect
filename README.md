# Reflect SSB

AI-assisted practice and cross-test response analysis for Services Selection Board (SSB) candidates in India.

Reflect reads TAT, WAT, SRT, and SDT together with the candidate’s PIQ. Feedback quotes the lines the candidate actually wrote. Reports are practice aids, not official SSB or DIPR results.

- **Live web app:** https://www.reflectssb.in
- **API health:** https://reflectssb.onrender.com/health

## What candidates can do

### Free workspace

- **Psychology practice:** TAT, WAT, SRT, and SDT, timed or untimed, with hall bells and page-turn intervals.
- **Screening:** OIR (2 timed sets, 34 questions each) and PPDT (hazy picture, 30-second view, written story).
- **Interview:** 6 units, 18 lessons, and 55 questions, plus a PIQ-based session. Answers are saved.
- **Lecturette:** 50 four-topic GTO cards, 3 minutes of preparation, 3 minutes of speaking, then a second take.
- **First full evaluation:** one free psychological battery with PIQ cross-check and a colour-coded PDF.

### Pro and paid evaluations

- **Pro (₹299 / 30 days):** line-by-line practice feedback, OLQ dashboards, practice PDFs, interview feedback, lecturette pace/filler/structure review, and 3 full evaluations. Extra evaluations are ₹49 while Pro is active.
- **Evaluation (₹149):** full psych battery after the free first run. Type answers or upload handwritten sheets.

Fair-use caps on Pro (daily practice analyses and daily evaluations) are set in backend env vars.

## Catalog (seeded from `backend/data/`)

| Bank | Size |
| --- | --- |
| TAT | 296 active pictures (male, female, and neutral pools) plus the blank slide in a full battery |
| WAT | 890 cues |
| SRT | 900 situations, with gender-aware wording |
| SDT | 5 perspectives |
| OIR | 2 booklet sets |
| Lecturette | 50 cards / 200 topics |
| Interview | 6 CIQ-style units |

TAT images and OIR page scans are served from Cloudflare R2. Catalog CSVs stay in git.

## Product surfaces

- Public site: landing, FAQ, practice guides (`/tat-practice`, `/wat-practice`, `/srt-practice`, `/sdt-practice`, `/ppdt-practice`, `/oir-practice`, `/ssb-interview-practice`, `/lecturette-practice`, `/ssb-psychology-practice`), privacy, terms, refund, contact, and a coming-soon app page.
- Signed-in workspace: dashboard, screening, full test, GTO/lecturette, interview, practice, reports, sample booklet, pricing, and profile.
- Auth: email/password with email verification, Google Sign-In, and signup consent for Terms and Privacy.
- Payments: Razorpay checkout for Pro and extra evaluations.

GTO coverage today is lecturette. Group discussion, GPE, and the outdoor tasks are not in the product. Native Android and iOS apps are not shipped.

## Tech stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4. Production is **Cloudflare Workers** via OpenNext (`npm run deploy:cf`).
- **Backend:** Python, FastAPI, SQLAlchemy, Alembic, PostgreSQL (`psycopg`), PyMuPDF, OpenCV. Production API is **Render** (`reflectssb`).
- **Database:** Neon PostgreSQL in production. Local development uses Docker Postgres.
- **Media:** Cloudflare R2 for TAT and OIR assets.
- **AI / OCR:** provider and model are env-driven (`AI_PROVIDER`, `AI_MODEL`, `OCR_PROVIDER`, `OCR_MODEL`). Supported providers include Gemini, Qwen, OpenRouter, OpenAI, and DeepSeek. Practice analysis, OCR, lecturette, and evaluation can use different models.
- **Mail:** Resend, SMTP, or the site mail bridge (`/inbox/deliver`).
- **Billing:** Razorpay Standard Checkout and webhooks.

## Repository layout

```text
├── src/                      # Next.js frontend (public site, workspace, inbox mail routes)
├── backend/
│   ├── app/                  # FastAPI routes, auth, test engine, OCR, evaluation, interview, lecturette, screening
│   ├── alembic/              # Database migrations
│   ├── data/annotated/       # TAT catalog CSV and WAT/SRT/SDT CSVs (seeded on startup)
│   ├── data/oir/             # OIR booklet sets and answer keys
│   ├── scripts/              # Stimuli annotation utilities
│   └── tests/                # Backend unit tests
├── scripts/                  # R2 upload helpers for TAT and OIR
├── docker-compose.yml        # Local PostgreSQL
├── render.yaml               # Render Blueprint for the API
├── wrangler.jsonc            # Cloudflare Worker config
└── next.config.ts            # Security headers and /api, /media, /health rewrites
```

## Local development

### 1. Start PostgreSQL

```bash
docker compose up -d
```

### 2. Run the backend

```bash
cd backend
cp .env.example .env
# Set DATABASE_URL, SECRET_KEY, AI_PROVIDER, AI_MODEL, and the matching API key in backend/.env
.venv/bin/uvicorn app.main:app --reload
```

- API root: `http://127.0.0.1:8000/`
- Health check: `http://127.0.0.1:8000/health`
- Interactive docs: `http://127.0.0.1:8000/docs` (hidden when `ENVIRONMENT=production`)

Run backend tests:

```bash
cd backend
.venv/bin/python -m unittest discover -s tests -v
```

### 3. Run the frontend

```bash
npm install
npm run dev
```

- App URL: `http://127.0.0.1:3000`
- Local Next.js rewrites `/api`, `/media`, and `/health` to the backend (or to `BACKEND_INTERNAL_URL` / `MEDIA_PUBLIC_URL` when those are set).

## Deployment

### Frontend (Cloudflare)

The live site is the OpenNext Worker `reflect`, with custom domain `www.reflectssb.in`.

```bash
npm run deploy:cf
```

- Browser calls stay on this origin. The Worker rewrites `/api` and `/health` to Render, and `/media` to R2.
- Worker vars: `BACKEND_INTERNAL_URL`, `MEDIA_PUBLIC_URL`, `GOOGLE_CLIENT_ID`.
- Optional: `MAIL_BRIDGE_TOKEN` if the Worker handles `/inbox/deliver`.

`next.config.ts` still requires `BACKEND_INTERNAL_URL` when `VERCEL` is set, for any leftover Vercel build. Production traffic currently comes from Cloudflare (`x-opennext: 1`).

### Backend (Render)

Deployed from `render.yaml` as `reflectssb` in Singapore. On startup the API seeds TAT/WAT/SRT/SDT from `backend/data/annotated/` and fails any evaluation or practice job left pending by a restart.

Required production env vars:

- `SECRET_KEY`, `DATABASE_URL` (Neon), `FRONTEND_URL=https://www.reflectssb.in`
- `AI_PROVIDER`, `AI_MODEL`, and the matching `AI_API_KEY` (or provider-specific key such as `GEMINI_API_KEY` / `OPENROUTER_API_KEY`)
- `OCR_PROVIDER`, `OCR_MODEL`, and `OCR_API_KEY` when OCR should not inherit the evaluation model

Optional: `GOOGLE_CLIENT_ID`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RESEND_API_KEY`, `MAIL_BRIDGE_TOKEN`, `ADMIN_SECRET`, lecturette model vars, and the Pro/evaluation price and cap vars listed in `backend/.env.example`.

Do not leave `FRONTEND_URL` unset in production. CORS allows only that origin.

## Limits

- Reflect is independent practice software. It is not affiliated with the Indian Armed Forces, SSB, or DIPR.
- AI readings can miss handwriting, context, or nuance. Candidates should treat reports as a review aid.
- Signed-out visits to workspace URLs such as `/practice` return to the public home page.
