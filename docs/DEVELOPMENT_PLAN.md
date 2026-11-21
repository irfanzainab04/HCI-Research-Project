# Development Plan — Dashboard Assistant Study

Build the study software in 9 phases. Each phase ends with acceptance criteria that must pass before the next phase starts. Read `CLAUDE.md` first; its rules override anything here.

Estimated effort: about 4 weeks of development (weeks 1–4 of a 9-week project), then pilot in week 5, main study in weeks 6–7.

---

## Phase 0 — Project setup

**Build**
- Create the repository layout from `CLAUDE.md`.
- Frontend: Vite + React + TypeScript; install `echarts`, `echarts-for-react`, `vitest`, `@playwright/test`.
- Backend: FastAPI app with a `/api/health` route; `pydantic`, `httpx`, `python-dotenv`, `pytest`.
- `.gitignore` must include `logs/`, `backend/.env`, `node_modules/`, `__pycache__/`, `analysis/tables/`.
- `backend/.env.example`:
  ```
  LLM_PRIMARY_BASE_URL=https://api.groq.com/openai/v1
  LLM_PRIMARY_API_KEY=
  LLM_PRIMARY_MODEL=openai/gpt-oss-20b
  LLM_FALLBACK_BASE_URL=http://localhost:11434/v1
  LLM_FALLBACK_API_KEY=ollama
  LLM_FALLBACK_MODEL=qwen2.5:7b
  LLM_TEMPERATURE=0
  LLM_TIMEOUT_SECONDS=12
  PROMPT_VERSION=v1
  LOG_DIR=../logs
  ```
  Model names are defaults; the team confirms current free models before the pilot.
- Frontend dev server proxies `/api` to the backend.

**Accept when**
- `npm run dev` and `uvicorn` both start; the frontend shows "backend OK" from `/api/health`.
- `npm test` and `pytest` run (even with one placeholder test each).

---

## Phase 1 — Study content files and data generator

### 1a. Six dashboards (topics are drafts — TEAM INPUT NEEDED to confirm)

| ID | Level | Topic | Charts | Filters | Cross-filter | Tooltips with hidden info | Drill-down |
|---|---|---|---|---|---|---|---|
| `low_a` | low | Library book loans | 3 | 1 | no | no | no |
| `low_b` | low | Cafeteria orders | 3 | 1 | no | no | no |
| `med_a` | medium | Event registrations | 5 | 3 | some (2 charts) | yes | no |
| `med_b` | medium | Room bookings | 5 | 3 | some (2 charts) | yes | no |
| `high_a` | high | Equipment requests | 7 | 4 | most charts | yes | yes (2 charts) |
| `high_b` | high | IT helpdesk tickets | 7 | 4 | most charts | yes | yes (2 charts) |

Paired dashboards (a/b) at one level must have identical counts in every column.

### 1b. Config schema — `study/dashboards/<id>.config.json`

```json
{
  "id": "high_a",
  "title": "Equipment Requests",
  "level": "high",
  "dataFile": "high_a.json",
  "filters": [
    {"id": "f_department", "type": "dropdown", "field": "department", "label": "Department"},
    {"id": "f_date", "type": "dateRange", "field": "requested_at", "label": "Request date"}
  ],
  "charts": [
    {
      "id": "c_status_bar",
      "type": "bar",
      "title": "Requests by Status",
      "x": "status", "y": {"agg": "count"},
      "grid": {"col": 1, "row": 1, "w": 4, "h": 3},
      "interactions": {"tooltip": true, "crossFilter": {"field": "status"}, "drilldown": null}
    }
  ]
}
```
Supported chart types: `bar`, `stackedBar`, `line`, `pie`, `kpi`, `table`, `map` is NOT required (avoid geo dependencies). Drill-down = clicking a category opens the next level (e.g. category → subcategory → record table).

### 1c. Description schema — `study/descriptions/<id>.description.json`

What the AI and the static guide know. No data values.
```json
{
  "dashboardId": "high_a",
  "overview": "Shows equipment requests from university departments over one year.",
  "elements": [
    {
      "elementId": "c_status_bar",
      "kind": "chart",
      "title": "Requests by Status",
      "position": "top left",
      "shows": "Number of requests in each status (pending, approved, rejected).",
      "howToUse": "Hover a bar to see its count. Click a bar to filter all other charts to that status. Click again to clear.",
      "parts": {"x_axis": "Status", "y_axis": "Number of requests", "legend": null}
    }
  ]
}
```
The static guide and the AI prompt are both generated from this one file so their content matches.

### 1d. Data generator — `scripts/generate_data.py`
- Fictional data, 500–2,000 rows per dashboard, one year of dates, realistic categories.
- `--seed` argument; same seed ⇒ byte-identical output.
- Build in a few clear patterns so each task has exactly one correct answer (no ties).

### 1e. Tasks — `study/tasks/<id>.tasks.json` (drafts — TEAM INPUT NEEDED to finalise)
Four tasks per dashboard, same goals at every level:
```json
[
  {"taskId": "high_a_t1", "type": "find_value", "prompt": "How many laptop requests were rejected?", "answerType": "number", "requiredState": null},
  {"taskId": "high_a_t2", "type": "apply_filter", "prompt": "Show only Engineering's requests from April to June.", "answerType": "state", "requiredState": {"filters": {"f_department": "Engineering", "f_date": ["2026-04-01", "2026-06-30"]}}},
  {"taskId": "high_a_t3", "type": "compare", "prompt": "Which department has the highest number of rejected requests?", "answerType": "choice", "requiredState": null},
  {"taskId": "high_a_t4", "type": "drill_down", "prompt": "Open the most expensive pending request. Who requested it?", "answerType": "text", "requiredState": null}
]
```

### 1f. Answer key — `scripts/compute_answer_key.py`
Computes every task's correct answer directly from the generated data and writes `study/answer_key/answer_key.csv` (`taskId, correctAnswer, tolerance`). Fails loudly if any answer is ambiguous (ties).

### 1g. Assignment — `scripts/make_assignment.py`
Creates `study/assignment/assignment.csv` for N participants (default 48):
`participantCode, condition, lowVersion, medVersion, highVersion, order, taskOrder`
- condition balanced 50/50; versions (a/b) balanced within each condition; level order rotated through all 6 permutations.
- `taskOrder` rotates a balanced Latin square of the four tasks within each condition, and applies to all three study dashboards.
- Practice dashboard `practice` always comes first (not in the table).

**Accept when**
- All 6 configs, descriptions, data files and task files exist and validate against TypeScript/pydantic schemas.
- `generate_data.py --seed 42` run twice produces identical files.
- `compute_answer_key.py` produces 24 unambiguous answers.
- `make_assignment.py` output is balanced (print a summary table).

---

## Phase 2 — Dashboard template

**Build**
- `DashboardView` renders any config: title bar, filter row, chart grid, Reset button.
- Shared filter state; every chart re-computes from filtered data.
- Cross-filter: click a mark → adds a filter on the configured field; click again removes it; active cross-filters shown as removable chips.
- Tooltips via ECharts.
- Drill-down: click a category → next level; "Back" breadcrumb.
- Every chart and filter container has `data-element-id="<elementId>"` (used by highlights, lasso and logging).
- Expose a `getDashboardState()` function returning active filters, cross-filters and drill path.
- A small `practice` dashboard (2 charts, 1 filter) with 2 practice tasks.
- Identical styling on all dashboards; fixed layout for a 1920×1080 screen.

**Accept when**
- All 6 dashboards + practice render from config with no dashboard-specific code.
- Filters, cross-filter, tooltips, drill-down and Reset work on every dashboard (Playwright test clicks each).
- `getDashboardState()` matches what is on screen.

---

## Phase 3 — Logging and session flow

### Log event schema (must match exactly in TS and Python)
Each line in `logs/<participantCode>.jsonl`:
```json
{"ts": "2026-11-20T10:15:02.123Z", "participant": "P07", "condition": "assistant",
 "dashboardId": "high_a", "taskId": "high_a_t2", "event": "filter_change",
 "data": {"filterId": "f_department", "value": "Engineering"}}
```
First line of every file is a `session_start` event whose `data` contains: app git commit, prompt version, model IDs (primary + fallback), temperature, data seed, assignment row.

Event types:
- Session: `session_start`, `session_end`, `session_exit` (the participant left early), `dashboard_start`, `dashboard_end`
- Training: `training_start`, `training_end` (which ways of asking were tried)
- Tasks: `task_start`, `task_submit` (answer + `getDashboardState()`), `task_skip`
- Interaction: `filter_change`, `cross_filter`, `tooltip_show`, `drilldown`, `drill_back`, `reset`, `chart_click`
- Guide: `guide_open`, `guide_section_view`, `guide_tab_focus`, `guide_tab_blur`
- Assistant: `assist_request` (modality: `chat` | `voice` | `lasso_chat` | `lasso_voice`, question text, selected element IDs), `assist_response` (answer text, status, highlights, provider used, latency ms, prompt version), `assist_error`, `highlight_shown`, `voice_start`, `voice_end`, `lasso_select`, `info_box_shown`
- Questionnaire: `questionnaire_submit` (instrument + item responses)

### Backend routes
- `POST /api/session` — body `{participantCode}` → returns the assignment row and dashboard sequence.
- `POST /api/log` — batch of events; appends to the participant's JSONL file. Validates schema.

### Frontend
- Logger buffers events and flushes every 2 s and on page hide; retries on failure; keeps an unsent-events copy in `localStorage` (wrapped in try/catch).
- Session flow screens: participant clicks Start the study and is given the next unused code from `assignment.csv` (`POST /api/session/next`; an experimenter can still type a code to resume) → consent reminder → screen recording → background questionnaire → training → practice → for each of 3 dashboards: task runner → questionnaires → final questions → end screen.
- An Exit session button is on every screen; it asks for confirmation, logs `session_exit` and ends the session.

**Accept when**
- A scripted Playwright run of one full session produces a JSONL file containing every event type it triggered.
- Killing the backend for 10 s during a session loses no events.

---

## Phase 4 — Task runner and questionnaires

**Task runner**
- Side panel showing one task, answer input matching `answerType` (number, text, choice dropdown, or "Done" button for `state` tasks), Submit and Skip.
- No time limit and no clock. The time taken is logged as `elapsedMs` when the task is submitted or skipped. Participants can skip a task or exit the session at any time.
- On every task start, reset the dashboard to its initial state.

**Questionnaires (built in, not Google Forms, so data lands in the same log)**
- Before the tasks: background (age group, gender, visualization, dashboard, onboarding and AI experience).
- After each task: SEQ (Single Ease Question, 1–7).
- After each dashboard, on one page: raw NASA-TLX (6 subscales, 0–100 sliders), help questions (3 items, 1–7: "The help was easy to access", "The help told me what I needed", "I trusted the help").
- After all three dashboards: awareness check on one page (nine statements × three dashboards, Yes / No / Not sure). It must come after every dashboard so it cannot teach a feature still to be discovered.
- End of session: SUS once for the whole system (10 items, standard wording), modality preference question (assistant condition only), and one page of optional reflection questions and comments. The interview itself is done by the experimenter, not the app.

**Accept when**
- A task stays open indefinitely and its duration is logged.
- All questionnaire responses appear in the log with item-level values.
- SUS score computed correctly by a unit test against known examples.

---

## Phase 5 — Static guide

**Build**
- Route `/guide/:dashboardId` opened by a "User guide" button in a NEW browser tab (both conditions have it). The training screen introduces the button.
- Generated from the config and description files: purpose and overview, what you can do here, tips, then one section per element (title, layout figure, what it shows, how to use it), with a table of contents.
- The page logs `guide_open`, section views (IntersectionObserver) and tab focus/blur (using `visibilitychange`), sent to the same participant log.

**Accept when**
- Guide for every dashboard shows exactly the text in its description file.
- Opening, scrolling and switching tabs are all logged.

---

## Phase 6 — AI backend

### `POST /api/assist`
Request:
```json
{"participant": "P07", "dashboardId": "high_a", "taskId": "high_a_t3",
 "modality": "lasso_voice", "question": "what does this chart show?",
 "selectedElementIds": ["c_status_bar"], "history": [{"role": "user", "content": "..."}, {"role": "assistant", "content": "..."}]}
```
Response:
```json
{"answer": "This bar chart counts requests by status. Click the Rejected bar to filter the other charts...",
 "status": "ok", "highlight": ["c_status_bar"], "provider": "primary", "latencyMs": 840, "promptVersion": "v1"}
```
`status` is `ok` or `NOT_IN_DASHBOARD`. `highlight` contains only element IDs that exist in the description file (backend validates and drops unknown IDs).

### LLM client — `backend/app/llm.py`
- One OpenAI-compatible chat-completions client; primary = Groq, fallback = Ollama.
- On primary timeout, HTTP 429 or 5xx: retry once, then call fallback. Log which provider answered.
- Request JSON output (`response_format: {"type": "json_object"}` where supported); parse and validate with pydantic; on invalid JSON, retry once with a "return valid JSON only" reminder; if still invalid, return a safe generic answer with `status: "ok"` and empty highlight, and log `assist_error`.
- Keep the last 6 messages of history per participant per dashboard.

### System prompt — `backend/app/prompts/v1.txt`
Template filled with the dashboard description JSON. Must instruct the model to:
1. Act as an onboarding assistant for this one dashboard; reply in 1–3 short sentences suitable for being spoken aloud.
2. Explain HOW to find information (which chart, filter, click, hover, drill-down) — never state numbers, totals, rankings or task answers, even if asked directly.
3. Use only the description provided; if the request needs data values or anything not in the description, set `status` to `NOT_IN_DASHBOARD` and suggest navigation steps.
4. When the user has selected elements, answer about those elements first.
5. Return JSON only: `{"answer": string, "status": "ok"|"NOT_IN_DASHBOARD", "highlight": [elementId, ...]}`.
6. Reply in the language the user wrote or spoke in.

Prompts are versioned files; changing wording means creating `v2.txt` and bumping `PROMPT_VERSION`. The prompt is FROZEN after the pilot.

### Prompt test harness — `scripts/test_prompts.py`
- Runs a list of test questions (per dashboard: "what does this chart show", "how do I filter by X", each task prompt verbatim, "just tell me the number", an off-topic question) against the current prompt.
- Writes `analysis/prompt_tests/<version>.csv` with each answer and automatic flags: contains a digit that matches an answer-key value (LEAK), invalid highlight ID, invalid JSON, latency.
- Team reviews the CSV and iterates the prompt until zero LEAK flags.

**Accept when**
- `pytest` covers: fallback on simulated 429/timeout, invalid-JSON handling, unknown highlight IDs dropped, no dataset values present in the prompt sent to the model.
- Prompt test harness runs on all 6 dashboards with zero LEAK flags and median latency under 3 s on the primary provider.

---

## Phase 7 — Assistant UI (assistant condition only)

**Chat panel**
- Docked right side, collapsible; message list + input; shows a "thinking" indicator; answers render as text.
- Element names in answers that match description titles are rendered as hoverable chips; hovering highlights that element.

**Voice**
- Push-to-talk button (hold to speak, or press Space while focus is not in a text field).
- `SpeechRecognition` (Chrome) for transcription; show the transcript in chat; send on release.
- Speak answers with `speechSynthesis`; highlight appears when speech starts. Provide a stop-speaking button.
- If speech recognition is unavailable, hide the voice button and log it.

**Lasso**
- "Select area" toggle draws a transparent overlay; user drags a freeform lasso (or rectangle as fallback).
- On release, compute which `data-element-id` containers intersect the lasso's bounding box; show them outlined; next chat or voice question is sent with `selectedElementIds` and modality `lasso_chat` / `lasso_voice`.
- Selection clears after one question or on Escape. The dashboard stays interactive when lasso mode is off.

**Highlights**
- Pulsing outline over each highlighted element's container for 4 s (re-triggerable); multiple highlights allowed; drawn on an overlay layer so charts are not re-rendered.
- A highlight or selection can target one part of a chart, written `elementId:x_axis`, `elementId:y_axis` or `elementId:legend`.

**Information box**
- After a lasso, fixed text from the description file describes the selection. It uses no AI. Logged as `info_box_shown`.

**Training**
- Before practice, on the practice dashboard, assistant participants try chat, voice, lasso and a combination. Guide participants may read the guide or start directly.

**No radial menu** — deliberately omitted (least used and confusing in the original study).

**Accept when**
- On every dashboard: a chat question, a voice question (manual check), and a lasso question each produce an answer and correct highlight.
- All assistant events are logged with modality and latency.
- Assistant UI never appears for `guide` condition participants (Playwright test).

---

## Phase 8 — Log processing and analysis scripts

### `scripts/logs_to_tables.py`
Reads all `logs/*.jsonl` and writes to `analysis/tables/`:
1. `tasks.csv` — one row per participant × task: participant, condition, dashboardId, level, version, order position, taskId, task type, answer, correct (compared with answer key + required state), skipped, time to submit (s), interaction counts by type, error counts (see below), help/guide events count, assistant requests count, modalities used.
2. `ai_responses.csv` — one row per assistant response: participant, dashboardId, level, taskId, modality, question, answer, status, highlights, provider, latency, prompt version, plus EMPTY columns `coder1_rating`, `coder2_rating` (correct / partially correct / incorrect / hallucinated) for manual coding.
3. `questionnaires.csv` — one row per participant × dashboard: NASA-TLX subscales + raw total and help items; per-task SEQ in `seq.csv`; SUS once per participant in `participants.csv`.
4. `discoverability.csv` (RQ1) — one row per participant × hidden interaction (cross_filter, table_filter, multi_select, extra_tooltip, show_records, drilldown, column_sort; one per chart; legend_toggle is still supported but no dashboard uses it): used yes/no, time to first use, `hidden_count` for the dashboard, `help_about_it` (none, assistant, guide, both) for help about that specific chart before first use, `aware` from the awareness check and `used_and_aware`, the primary RQ1 measure.
5. `awareness.csv` — one row per participant × dashboard × statement: whether it is true of that dashboard, the answer and whether the answer was accurate.
6. `participants.csv` — one row per participant: background answers, final reflections, finished or exited, and the step where they exited.

`tasks.csv` also has: task category, views and difficulty; `outcome` (correct, incorrect, not_solved, exited); time on task; whether a reload restarted the task; `help_source` (none, guide, assistant, both); `modality_sequence` and number of switches.

Error rules (TEAM INPUT NEEDED to confirm): wrong filter applied for a filter task; drill-down into a non-target category; ≥3 tooltip hovers on different marks without a filter in a find-value task (manual-summing workaround proxy).

### `analysis/models.R`
Skeleton with:
- RQ1: `glmer(used_and_aware ~ condition * hidden_count + (1|participant) + (1|dashboardId) + (1|interaction), family = binomial)`, and time to first use.
- RQ2: `lmer(log(time) ~ condition * task_position + (1|participant) + (1|dashboardId) + (1|task_type))` on correct tasks, plus `correct` and `skipped`.
- Secondary: `lm(sus ~ condition)` with one SUS per participant, and NASA-TLX by condition and level.
- AI accuracy by level (from coded `ai_responses.csv`): `glmer(correct_ai ~ level + (1|participant) + (1|dashboardId), family = binomial)`
- Modality count by level within the assistant condition.
- Inter-rater agreement (Cohen's kappa) for AI response coding.
- Plot: % of hidden interactions discovered by number hidden, one line per condition.

**Accept when**
- Running the script on logs from 4 simulated sessions (generated by a test fixture) produces all tables with correct values for hand-checked rows.
- `models.R` runs on the simulated tables without errors.

---

## Phase 9 — Hardening before the pilot

**Checklist**
- [ ] Full session (practice + 3 dashboards + questionnaires) runs end to end in both conditions in 55–65 minutes (manual dry run).
- [ ] Playwright smoke test passes for both conditions.
- [ ] Every participant code in `assignment.csv` loads the right condition, versions and order.
- [ ] Backend falls back to Ollama when Groq is unreachable (test by blocking network).
- [ ] Prompt harness: zero LEAK flags, valid JSON on all test questions.
- [ ] Log header records git commit, prompt version, model IDs, temperature, seed.
- [ ] No API key in the frontend bundle (`grep` the build output).
- [ ] `logs/` and `.env` are not tracked by git.
- [ ] Screen recording (OBS) running alongside does not slow the dashboards.
- [ ] Tag release `v1.0-pilot`; after pilot fixes, tag `v1.0-study` and freeze code, prompt and model for the main study.

---

## Items for the research team (not for Claude Code to decide)

- Final dashboard topics, task wording and help/description wording.
- Error scoring rules and answer tolerances.
- Confirm current free models and rate limits on Groq's official pages; confirm whether the provider uses free-tier data for training and state it in the consent form.
- Consent form text covering: screen/audio recording, questions sent to an external AI provider, browser speech recognition (Chrome sends audio to Google).
- Ethics approval before any participant session.
