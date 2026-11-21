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

| Address | Who uses it | What it is |
|---|---|---|
| http://127.0.0.1:5173/ | Experimenter and participant | A full session. **Start the study** assigns the next unused code; the experimenter entry below it takes a code by hand |
| http://127.0.0.1:5173/dev | Research team | Backend status and links to every dashboard preview |

Each session writes `logs/<code>.jsonl`. Re-entering a code that already has a log
shows a warning first.

The assistant calls the model set in `backend/.env` (Groq, with Ollama as fallback),
so that file needs a Groq API key. Automated tests use an offline placeholder instead
and never call a provider; set `ASSISTANT_BACKEND=stub` to use it by hand. See
[docs/PILOT_CHECKLIST.md](docs/PILOT_CHECKLIST.md) for what remains before the pilot.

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
[docs/PAPER_COMPARISON.md](docs/PAPER_COMPARISON.md) maps our study to the original paper, and
[docs/EXPERIMENTER_PROTOCOL.md](docs/EXPERIMENTER_PROTOCOL.md) is the script for running a session.

Scripts (run from the repo root with the backend venv's Python):

```bash
python scripts/generate_data.py --seed 42   # regenerate study/data (deterministic)
python scripts/compute_answer_key.py        # recompute answers; fails on ties
python scripts/make_assignment.py --n 48    # participant assignment table
python scripts/logs_to_tables.py logs/ --out analysis/tables/   # analysis tables from real logs
python scripts/simulate_sessions.py --n 48  # fake logs for trying the analysis (analysis/simulated_logs)
python scripts/preflight.py                 # automated pre-pilot checks (after npm run build)
python scripts/test_prompts.py --delay 22   # tests the prompt on the real model; uses API quota
Rscript analysis/models.R analysis/tables   # statistical models (needs R, lme4, tidyverse)
```

## Tests

```bash
cd backend  && pytest            # backend unit tests
cd frontend && npm test          # frontend unit tests (Vitest)
cd frontend && npm run test:e2e  # end-to-end tests (Playwright, starts both servers itself)
```
