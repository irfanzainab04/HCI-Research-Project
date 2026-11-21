# CLAUDE.md — Dashboard Assistant Study

This repository contains the software for an HCI research study. Read this file fully before writing code, then follow `docs/DEVELOPMENT_PLAN.md` phase by phase.

## What the project is

A web app that runs one participant session of a user study. It extends the CHI 2026 paper "Hey Dashboard!" (Dhanoa et al.), which tested an LLM onboarding assistant ("Diana") on ONE Power BI dashboard. We test a Diana-style assistant across SIX dashboards at three complexity levels.

Research questions the software must support:
1. (Main) Does on-demand AI guidance help people discover hidden affordances better than a static guide, and does the gap grow as more of the dashboard's functions are hidden?
2. Does it improve initial learnability: time, errors and improvement across tasks?

Complexity is measured as the kinds of hidden interaction on a dashboard (1 low, 4 medium, 6 high; 1, 8 and 18 instances). Plain hover for a value is not counted. Hidden interactions must have no visible cue. AI accuracy and modality use are logged as secondary results.

Two conditions (between-subjects):
- `guide` — static user guide only (opens in a separate browser tab from a User guide button).
- `assistant` — the same static guide PLUS the AI assistant (chat, push-to-talk voice, lasso selection, highlights). This mirrors the original paper.

Each participant uses 3 of the 6 dashboards (one per level), in an order set by an assignment table.

## Stack (all free)

- Frontend: Vite + React + TypeScript, Apache ECharts (`echarts` + `echarts-for-react`)
- Backend: Python 3.11+, FastAPI, Uvicorn, `httpx`
- LLM: Groq free tier (OpenAI-compatible API) as primary; Ollama (local) as fallback. Both are called through ONE OpenAI-compatible client with a configurable `base_url`.
- Voice: browser Web Speech API (`SpeechRecognition` for input, `speechSynthesis` for output). No paid speech services.
- Data generation and log processing: Python (pandas, numpy)
- Analysis: R (lme4, tidyverse) — scripts only, not run by the app
- Tests: Vitest (frontend), pytest (backend), Playwright (end-to-end smoke test)

Do not add paid services, analytics SDKs, or any dependency that sends data to third parties other than the configured LLM provider.

## Non-negotiable rules

1. **API keys never reach the browser.** All LLM calls go through the backend. Keys live in `backend/.env` (gitignored). Provide `backend/.env.example`.
2. **The AI never sees data values.** The LLM receives only the dashboard description file (chart titles, types, positions, fields, filters, interactions, author descriptions) plus the participant's question and selection. Never send dataset rows, aggregates, or task answers.
3. **The AI explains how, not what.** The system prompt forbids giving numerical answers or task answers. If something is not on the dashboard, it returns status `NOT_IN_DASHBOARD` and suggests navigation steps.
4. **Help content never contains task answers.** Static guide and AI descriptions explain what elements show and how to use them.
5. **Identical experience within a condition.** Fixed model ID, fixed prompt version, temperature 0, fixed dataset seed. Every one of these is recorded in each log file's header.
6. **Log everything, decide later.** Every interaction, help use, AI request/response, and answer is logged with a timestamp. Never drop or summarise raw events.
7. **Participant data stays local.** `logs/` is gitignored. Logs contain participant codes only, never names or emails.
8. **One template, config-driven dashboards.** Adding a dashboard must require only a config file + data file + description file, never new component code.
9. **Do not invent study content silently.** Where the plan says `TEAM INPUT NEEDED` (final tasks, help wording, topics), create a clearly marked draft and list it in the phase summary for the team to review.

## Repository layout

```
dashboard-assistant-study/
  CLAUDE.md
  docs/DEVELOPMENT_PLAN.md
  frontend/
    src/
      app/            session flow, routing, participant setup
      dashboard/      template, chart renderer, filters, cross-filter, drill-down
      assistant/      chat panel, voice, lasso overlay, highlight layer
      guide/          static guide page (separate route, opened in new tab)
      tasks/          task runner, timer, answer capture, state snapshot
      questionnaires/ SUS, SEQ, difficulty, NASA-TLX (raw), help questions
      logging/        event logger (batches events to backend)
      types/          shared TypeScript types (mirror backend schemas)
  backend/
    app/
      main.py         FastAPI app
      llm.py          OpenAI-compatible client, Groq primary, Ollama fallback
      prompts/        system prompt templates (versioned: v1, v2, ...)
      routes/         /api/assist, /api/log, /api/session
      schemas.py      pydantic models
    tests/
    .env.example
  study/
    dashboards/       <id>.config.json  (layout, charts, filters, interactions)
    descriptions/     <id>.description.json (what the AI and guide know)
    data/             <id>.json (generated)
    tasks/            <id>.tasks.json
    answer_key/       answer_key.csv (generated by script)
    assignment/       assignment.csv
  scripts/
    generate_data.py
    compute_answer_key.py
    make_assignment.py
    logs_to_tables.py      -> tasks table, AI responses table, modality table
  analysis/
    models.R
  logs/                    (gitignored) one JSONL file per participant
```

## Commands (create these in Phase 0)

- `npm run dev` (in `frontend/`) — dev server
- `uvicorn app.main:app --reload --port 8765` (in `backend/`) — API (port 8765; 8000 is often taken by Docker)
- `npm test`, `pytest`, `npx playwright test`
- `python scripts/generate_data.py --seed 42`
- `python scripts/compute_answer_key.py`
- `python scripts/logs_to_tables.py logs/ --out analysis/tables/`
- `python scripts/log_report.py logs/ --out analysis/reports/` — readable timeline per participant (Markdown, gitignored)

## Working style

- Work one phase at a time from `docs/DEVELOPMENT_PLAN.md`. At the end of each phase: run tests, then write a short summary of what was built, how to verify it, and any `TEAM INPUT NEEDED` items.
- Keep TypeScript types and pydantic schemas in sync; the log event schema is defined once in the plan and must match exactly.
- Prefer simple, readable code; the research team must be able to maintain it.
- Ask before changing anything listed under "Non-negotiable rules".
