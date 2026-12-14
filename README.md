# Reflect

Independent AI-assisted preparation and response-analysis platform for Services Selection Board (SSB) candidates in India.

## Repository Layout

- `backend/` — Python / FastAPI backend (Phase 1 foundation)
- `src/` — Next.js App Router frontend (Phase 1 UI foundation)

## Backend Setup & Run (Phase 1)

```bash
cd backend
cp .env.example .env
.venv/bin/uvicorn app.main:app --reload
```

- API root: `http://127.0.0.1:8000/`
- Health check: `http://127.0.0.1:8000/health`
- Interactive API docs: `http://127.0.0.1:8000/docs`

### Run Backend Tests

```bash
cd backend
.venv/bin/python -m unittest discover -s tests -v
```
