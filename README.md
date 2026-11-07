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

Open http://127.0.0.1:5173. It should say **backend OK** and list every dashboard.
Click a dashboard ID to open its preview. The panel on the right shows the draft
tasks, the live `getDashboardState()` output and every interaction event.

## Study content

| Folder | What it holds |
|---|---|
| `study/dashboards/` | Layout, charts, filters and interactions of each dashboard (`<id>.config.json`) |
| `study/descriptions/` | What each element shows and how to use it; feeds the guide and the AI |
| `study/data/` | Generated fictional data (do not edit by hand) |
| `study/tasks/` | Four tasks per dashboard (two for practice) |
| `study/answer_key/` | `answer_specs.json` (how answers are derived) and the generated `answer_key.csv` |
| `study/assignment/` | Which participant gets which condition, versions and order |

Adding or changing a dashboard needs only these files, no component code.
Drafts awaiting team review are listed in [docs/TEAM_INPUT_NEEDED.md](docs/TEAM_INPUT_NEEDED.md).

Scripts (run from the repo root with the backend venv's Python):

```bash
python scripts/generate_data.py --seed 42   # regenerate study/data (deterministic)
python scripts/compute_answer_key.py        # recompute answers; fails on ties
python scripts/make_assignment.py --n 48    # participant assignment table
```

## Tests

```bash
cd backend  && pytest            # backend unit tests
cd frontend && npm test          # frontend unit tests (Vitest)
cd frontend && npm run test:e2e  # end-to-end tests (Playwright, starts both servers itself)
```
