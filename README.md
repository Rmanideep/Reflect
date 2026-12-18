# Reflect

AI-assisted psychology preparation and cross-test response analysis platform for Services Selection Board (SSB) candidates in India.

- **Live Web App:** https://reflect-inky.vercel.app
- **API Health:** https://reflect-backend-uori.onrender.com/health

## Features

- **Practice Workspace (Free):** Timed and untimed practice across **TAT** (52 visual prompts + blank slide), **WAT** (300+ cues), **SRT** (300+ situations with gender-aware pronouns), and **SDT** (5 perspectives), complete with SSB bell cues and 15-second page-turn intervals.
- **Full Psychological Evaluation:** Fullscreen battery runner with exit lock, **live page-by-page handwritten booklet OCR** (`pymupdf` + `opencv-python-headless` + Gemini Vision), and **PIQ cross-checking**.
- **Unified Report & PDF Export:** 15-OLQ spider graph, 4-factor breakdown (`Planning & Organising`, `Social Adjustment`, `Social Effectiveness`, `Dynamic`), Red/Amber/Green line-by-line feedback, and downloadable PDF report.
- **Dashboard & Tracking:** SSB countdown timer, attempt-by-attempt OLQ progress charts, and saved evaluation history.
- **First Evaluation Free:** Unlimited free practice; first full psychological evaluation is free, with optional Razorpay billing for additional evaluations.

## Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4 (deployed on **Vercel**)
- **Backend:** Python, FastAPI, SQLAlchemy, Alembic, PostgreSQL (`psycopg`), PyMuPDF, OpenCV (deployed on **Render**)
- **AI / OCR:** Google Gemini API (`AI_PROVIDER=gemini`)

## Repository Layout

```text
├── src/                    # Next.js frontend (landing, dashboard, practice, evaluation, reports)
├── backend/
│   ├── app/                # FastAPI routes, auth, test engine, OCR, evaluation engine, PDF generator
│   ├── alembic/            # Database migrations
│   ├── data/annotated/     # Seeded TAT images & WAT/SRT/SDT CSVs (auto-seeded on empty DB)
│   ├── scripts/            # Stimuli annotation utilities
│   └── tests/              # Backend unit tests
├── docker-compose.yml      # Local PostgreSQL service
├── render.yaml             # Render Blueprint (reflect-backend + reflect-db)
└── next.config.ts          # Next.js config & backend rewrites
```

## Local Development

### 1. Start PostgreSQL

```bash
docker compose up -d
```

### 2. Run the Backend

```bash
cd backend
cp .env.example .env
# Set GEMINI_API_KEY, AI_PROVIDER=gemini, and DATABASE_URL in backend/.env
.venv/bin/uvicorn app.main:app --reload
```

- API root: `http://127.0.0.1:8000/`
- Health check: `http://127.0.0.1:8000/health`
- Interactive docs: `http://127.0.0.1:8000/docs`

Run backend tests:

```bash
cd backend
.venv/bin/python -m unittest discover -s tests -v
```

### 3. Run the Frontend

```bash
npm install
npm run dev
```

- App URL: `http://127.0.0.1:3000`

## Deployment (Vercel + Render)

- **Backend (Render):** Deployed via `render.yaml` (`reflect-backend` + `reflect-db`). On startup, `seed_annotated_stimuli_if_empty()` automatically populates TAT, WAT, SRT, and SDT stimuli from `backend/data/annotated/` if the database is empty.
  - Required env vars on Render: `GEMINI_API_KEY`, `AI_PROVIDER=gemini`, `SECRET_KEY`, `DATABASE_URL`, and `FRONTEND_URL=https://reflect-inky.vercel.app` (CORS and report emails). Do not leave `FRONTEND_URL` unset in production.
  - Optional env vars: `GOOGLE_CLIENT_ID`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `SMTP_*`
- **Frontend (Vercel):** Connected to `main` on GitHub. The browser calls this site only. Next.js rewrites `/api`, `/media`, and `/health` to Render.
  - Required env var on Vercel: `BACKEND_INTERNAL_URL` (server-side only, the Render URL). Do not set `NEXT_PUBLIC_API_URL`.
  - Optional env vars: `NEXT_PUBLIC_GOOGLE_CLIENT_ID`
