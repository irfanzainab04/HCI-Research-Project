# Team input needed

Draft study content created by the developers. Everything here works in the app
today but must be reviewed (and changed if needed) by the research team before
the pilot. When you change a file, re-run the checks at the bottom.

## 1. Dashboard topics (Phase 1a)

| ID | Level | Topic | Notes |
|---|---|---|---|
| `practice` | — | Campus bike rentals | 2 charts, 1 filter, practice only |
| `low_a` | low | Library book loans | |
| `low_b` | low | Cafeteria orders | |
| `med_a` | medium | Event registrations | |
| `med_b` | medium | Room bookings | |
| `high_a` | high | Equipment requests | |
| `high_b` | high | IT helpdesk tickets | |

Paired dashboards are structurally identical (same chart types, filter types,
number of cross-filter, hidden-tooltip and drill-down charts). This is enforced
by `backend/tests/test_study_files.py`.

## 2. Tasks — `study/tasks/*.tasks.json`

Four tasks per dashboard with the same goals at every level:

| # | Type | Goal | Low | Medium | High |
|---|---|---|---|---|---|
| t1 | `find_value` | a number | 1 filter → KPI | **Ctrl+click** two bars → KPI | **right-click** one department-and-status segment → list, then **sort** it |
| t2 | `apply_filter` | put the dashboard in a required state (visible baseline) | 1 dropdown | dropdown + date range | dropdown + date range |
| t3 | `compare` | find the largest group | **click a bar** → line peak | **click a table row** → pie | hover for **extra tooltip details** |
| t4 | `explore` | a harder look-up | **click a bar**, then hover a month | hover for **extra tooltip details** | **drill down**, then **sort** the list |

**Decision needed:** the plan's example used `drill_down` as task 4's type, but
low and medium dashboards have no drill-down. We named it `explore` and made it
use whichever feature is characteristic of the level. Please confirm.

**High t1 (draft, please review):** "What did the most expensive rejected request from
Engineering cost? (in dollars)" ($2,582) and "How many hours were spent on the longest
in-progress ticket from Finance?" (23.2 h). The slower route is to drill down through each
category with filters on.

Text answers (high t4) should be compared case-insensitively with surrounding
spaces ignored (Phase 4 will implement this).

## 3. Help / description wording — `study/descriptions/*.description.json`

Every chart, filter and the Reset button has a `shows` and `howToUse` text. The
static guide (Phase 5) and the AI prompt (Phase 6) are both generated from these
files. A test checks that no task answer appears in them.

## 4. Built-in data patterns — `scripts/generate_data.py`

Each task has one clear answer because of deliberate patterns, e.g. Fiction is
the top genre overall but Science is top at the Central branch (so the filter
matters), Business has by far the most rejected equipment requests.
`compute_answer_key.py` refuses any answer where the winner leads the runner-up
by less than 3 %.

## 5. Design choices made during Phase 2 (please confirm)

- Medium-level tables show only a count column. An average column would have
  given away task 4's answer without the tooltip.
- Cross-filters apply to every chart except the one clicked (that chart dims
  the other marks instead). Clicking another mark in the same chart replaces the
  selection; holding Ctrl while clicking adds or removes a mark, as in Power BI.
- Drill-down charts do not cross-filter other charts; they do respond to
  filters and cross-filters from elsewhere.
- Record tables are sortable by clicking a column heading (logged as
  `chart_click` with `action: "sort"`).
- Dashboard data covers the calendar year 2026.

## 6. Session and questionnaire drafts (Phases 3-4)

- Consent reminder wording: `frontend/src/session/SessionApp.tsx`.
- Perceived difficulty item, modality preference options and comment prompt:
  `frontend/src/questionnaires/instruments.ts`. SUS, SEQ and NASA-TLX use their
  standard wording.
- Practice tasks also ask the SEQ, so participants learn the form. Practice is
  left out of the analysis tables.
- Skipped tasks still get the SEQ.
- A page reload restarts the current task and its time. `task_restarted` in `tasks.csv` marks these.

## 7. Scoring rules (Phase 8, please confirm)

Implemented in `scripts/logs_to_tables.py`:

- Skipped tasks count as incorrect, even if the dashboard happened
  to be in the required state.
- A state task is correct when the filters match exactly and no other filter is
  set. Cross-filters and drill-downs are ignored.
- Wrong filter: each filter change contradicting the required state, on
  `apply_filter` tasks. A half-entered date range is not an error.
- Wrong drill-down: a drill into a value other than the one the answer depends
  on, checked at each level.
- Tooltip workaround: three or more different marks hovered with no filter or
  cross-filter, on `find_value` tasks.
- `tlx_raw` is the mean of the six subscales.

## 8. Assistant behaviour decisions (Phase 7, please confirm)

- Answers are read aloud only for questions asked by voice, not typed ones.
- Speech recognition is fixed to `en-US`.
- Collapsing the assistant panel is not logged (no event for it in the schema).

## 9. AI model limits and behaviour (Phase 6, please confirm)

- Groq's free tier for `openai/gpt-oss-20b` allows 8,000 tokens per minute and
  1,000 requests per day. One question uses about 1,000 to 2,400 tokens, so
  several quick questions on a high-complexity dashboard can hit the limit. The
  app then switches to Ollama, so the fallback model must be installed on the
  study machine, and answers may differ in quality when it is used. The logs
  record which provider answered.
- If both providers fail, the participant sees "The assistant could not answer"
  and can try again. The task timer keeps running.
- The current prompt is `backend/app/prompts/v2.txt`. Changing its wording means
  creating a new version and setting `PROMPT_VERSION`. It is frozen after the pilot.

## 10. Research angle: hidden affordances and learnability (please review)

RQ1 is discovery of hidden affordances, and RQ2 is initial learnability.

- **Hidden interactions counted in RQ1:** click to filter, click a table row to filter,
  Ctrl+click multi-select, hover for extra details, right-click for the records behind a
  mark, drill-down and column sort. Plain hover for a value is not counted, because
  everyone tries it. Low dashboards have 1 kind, medium 4 and high 6 (1, 8 and 18 instances).
- **Right-click replaced legend toggle** (team decision): no task needed the legend toggle,
  so it measured nothing useful. Right-click → records works like Power BI's drill-through,
  on the priority pie and the department-and-status chart. High t1 now needs it (draft
  wording below). Multi-select is still required at medium (t1) and available at high.
  "Click a legend name to hide it" is now a false statement in the awareness check, in
  place of the old right-click one.
- **Not finding an interaction is data, not a bug.** Tasks need the interactions but never
  name them; hinting in the task wording would remove the "hidden" part RQ1 measures.
- **Visible cues removed:** the drill-down hint is gone and every chart mark uses the
  same cursor.
- **Tasks rewritten (drafts):** see the table in section 2. Each new task has a different
  answer from the unfiltered view, so it cannot be answered without the interaction. Where
  possible a slower manual route also exists, such as adding two values by hand.
- **Fewer questionnaires:** guidance and autonomy after each task, and perceived difficulty,
  are removed. SUS is asked once at the end. NASA-TLX and the help items share one page.
- **Task order:** the `taskOrder` column in `assignment.csv` applies one order to all
  three study dashboards for a participant.
- **Awareness check (draft wording):** `AWARENESS_STATEMENTS` in
  `frontend/src/questionnaires/instruments.ts`. It comes after all three dashboards,
  because asking earlier would teach features still to be discovered. Two statements
  are false on every dashboard, to catch people who answer Yes to everything. It is
  asked per kind of interaction, not per chart.
- **Equal training:** guide participants now practise using the guide, with the same
  four-item checklist format as assistant participants.

## 11. Matching the original paper (please review)

See [PAPER_COMPARISON.md](PAPER_COMPARISON.md). These are drafts:

- **Experimenter script:** the whole of [EXPERIMENTER_PROTOCOL.md](EXPERIMENTER_PROTOCOL.md).
- **Background questions:** `BACKGROUND` in `frontend/src/questionnaires/instruments.ts`.
  Age group and gender are personal data, so the consent form must cover them.
- **After each task:** the guidance and autonomy items (`SEQ` in the same file).
- **End of session:** the `reflection` questions in the same file.
- **Training and exit wording:** `frontend/src/session/TrainingStep.tsx` and
  `ExitControl.tsx`. The exit wording must match the consent form.
- **Guide tips:** `GUIDE_TIPS` in `frontend/src/guide/guideContent.tsx`.
- **Task coding:** the `category`, `views` and `difficulty` fields in
  `study/tasks/*.tasks.json`. We coded our existing tasks and did not change them.
  `compare` tasks are coded as `interpret`. The paper's interpretive tasks are
  harder (for example, the smallest gap between two measures), so please decide
  whether to add tasks of that kind.

Decisions to confirm:

- **No time limit:** tasks stay open until the participant submits, skips or exits,
  and the time taken is recorded. Session length is therefore open-ended, so the
  pilot must show how long sessions really take.
- **Exits:** a task left through Exit session has a blank `correct`, not 0, and
  `outcome` is `exited`. The team decides whether to keep or replace that participant.
- **Guide use:** the guide opens from a button, so any guide event during a task
  counts as use in `help_source`.

## Checks to run after editing study content

```bash
python scripts/generate_data.py --seed 42     # only if the generator changed
python scripts/compute_answer_key.py          # must report 24 unambiguous answers
cd backend && pytest                          # validates every study file
cd frontend && npm test && npm run test:e2e   # frontend checks + clicks every dashboard
```
