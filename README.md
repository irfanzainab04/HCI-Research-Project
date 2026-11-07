# Dashboard Assistant Study

Study software for our HCI project extending "Hey Dashboard!" (Dhanoa et al., CHI 2026).
Read [CLAUDE.md](CLAUDE.md) for the project rules and [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md) for the build phases.

## Requirements

- Node.js 20+ and npm
- Python 3.11+
- Google Chrome (needed later for voice input)

## First-time setup

```bash
# Backend
cd backend
python -m venv .venv
# Windows:   .venv\Scripts\activate
# Mac/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # then paste your Groq API key into .env

# Frontend
cd ../frontend
npm install
npx playwright install chromium
```

Never commit `backend/.env` or anything in `logs/`. Both are gitignored.

## Running

Use two terminals:

```bash
# Terminal 1, in backend/ (with the venv activated)
uvicorn app.main:app --reload --port 8765

# Terminal 2, in frontend/
npm run dev
```

Open http://127.0.0.1:5173. It should say **backend OK**.

## Tests

```bash
cd backend  && pytest            # backend unit tests
cd frontend && npm test          # frontend unit tests (Vitest)
cd frontend && npm run test:e2e  # end-to-end tests (Playwright, starts both servers itself)
```
