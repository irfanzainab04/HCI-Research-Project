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
| t1 | `find_value` | read a number after filtering | 1 filter → KPI | 2 filters → KPI | cross-filter + drill bar tooltip |
| t2 | `apply_filter` | put the dashboard in a required state | 1 dropdown | dropdown + date range | dropdown + date range |
| t3 | `compare` | find the largest group | filter → bar chart | cross-filter → pie | stacked bar / cross-filter |
| t4 | `explore` | use the level's distinctive feature | line chart peak | hidden tooltip info | drill-down to records |

**Decision needed:** the plan's example used `drill_down` as task 4's type, but
low and medium dashboards have no drill-down. We named it `explore` and made it
use whichever feature is characteristic of the level. Please confirm.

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
  the other marks instead). One selection per chart; clicking another mark in
  the same chart replaces it.
- Drill-down charts do not cross-filter other charts; they do respond to
  filters and cross-filters from elsewhere.
- Record tables are sortable by clicking a column heading (logged as
  `chart_click` with `action: "sort"`).
- Dashboard data covers the calendar year 2026.

## Checks to run after editing study content

```bash
python scripts/generate_data.py --seed 42     # only if the generator changed
python scripts/compute_answer_key.py          # must report 24 unambiguous answers
cd backend && pytest                          # validates every study file
cd frontend && npm test && npm run test:e2e   # frontend checks + clicks every dashboard
```
