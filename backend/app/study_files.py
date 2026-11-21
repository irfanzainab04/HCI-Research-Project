"""Load and cross-check the study content files in study/.

`validate_all()` returns a list of human-readable problems (empty = all good).
It is used by the pytest suite and can be run directly:
    python -m app.study_files      (from backend/)
"""
from __future__ import annotations

import json
from pathlib import Path

from app.schemas import DashboardConfig, DashboardDescription, DataFile, Task

STUDY_DIR = Path(__file__).resolve().parent.parent.parent / "study"
STUDY_DASHBOARDS = ["low_a", "low_b", "med_a", "med_b", "high_a", "high_b"]
ALL_DASHBOARDS = ["practice", *STUDY_DASHBOARDS]
RESET_ELEMENT_ID = "btn_reset"
LEVEL_SPEC = {  # charts, filters (from the development plan, table 1a)
    "low": (3, 1), "medium": (5, 3), "high": (7, 4), "practice": (2, 1),
}


def _read(path: Path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def load_config(dashboard_id: str) -> DashboardConfig:
    return DashboardConfig.model_validate(_read(STUDY_DIR / "dashboards" / f"{dashboard_id}.config.json"))


def load_description(dashboard_id: str) -> DashboardDescription:
    return DashboardDescription.model_validate(_read(STUDY_DIR / "descriptions" / f"{dashboard_id}.description.json"))


def load_tasks(dashboard_id: str) -> list[Task]:
    return [Task.model_validate(t) for t in _read(STUDY_DIR / "tasks" / f"{dashboard_id}.tasks.json")]


def load_data(dashboard_id: str) -> DataFile:
    return DataFile.model_validate(_read(STUDY_DIR / "data" / f"{dashboard_id}.json"))


def complexity_profile(cfg: DashboardConfig) -> dict:
    """The counts that must be identical for paired (a/b) dashboards."""
    charts = cfg.charts
    return {
        "charts": len(charts),
        "filters": len(cfg.filters),
        "chartTypes": sorted(c.type for c in charts),
        "filterTypes": sorted(f.type for f in cfg.filters),
        "crossFilterCharts": sum(1 for c in charts if c.interactions.crossFilter),
        "hiddenTooltipCharts": sum(1 for c in charts if not isinstance(c.interactions.tooltip, bool)),
        "drilldownCharts": sum(1 for c in charts if c.interactions.drilldown),
    }


def _check_dashboard(dashboard_id: str) -> list[str]:
    p = []
    cfg = load_config(dashboard_id)
    desc = load_description(dashboard_id)
    tasks = load_tasks(dashboard_id)
    data = load_data(dashboard_id)
    fields = set(data.rows[0]) if data.rows else set()

    if cfg.id != dashboard_id or desc.dashboardId != dashboard_id or data.dashboardId != dashboard_id:
        p.append("id mismatch between file name, config, description or data")
    if cfg.dataFile != f"{dashboard_id}.json":
        p.append(f"dataFile should be {dashboard_id}.json")
    if data.rowCount != len(data.rows):
        p.append("rowCount does not match number of rows")

    n_charts, n_filters = LEVEL_SPEC[cfg.level]
    if len(cfg.charts) != n_charts or len(cfg.filters) != n_filters:
        p.append(f"{cfg.level} dashboards need {n_charts} charts and {n_filters} filters")

    def need(field, where):
        if field is not None and field not in fields:
            p.append(f"{where}: field '{field}' not in data")

    ids = [f.id for f in cfg.filters] + [c.id for c in cfg.charts]
    if len(ids) != len(set(ids)):
        p.append("duplicate element ids")
    for f in cfg.filters:
        need(f.field, f.id)
    for c in cfg.charts:
        ia = c.interactions
        need(c.x, c.id)
        need(c.series, c.id)
        need(c.groupBy, c.id)
        if c.y:
            need(c.y.field, c.id)
            if c.y.agg != "count" and not c.y.field:
                p.append(f"{c.id}: y.agg '{c.y.agg}' needs a field")
        for m in (c.metrics or []) + ([] if isinstance(ia.tooltip, bool) else ia.tooltip.extra):
            need(m.field, c.id)
            if m.agg != "count" and not m.field:
                p.append(f"{c.id}: metric '{m.label}' needs a field")
        if c.type in ("bar", "stackedBar", "line", "pie") and (not c.x or not c.y):
            p.append(f"{c.id}: {c.type} needs x and y")
        if c.type == "stackedBar" and not c.series:
            p.append(f"{c.id}: stackedBar needs series")
        if c.type == "kpi" and not c.y:
            p.append(f"{c.id}: kpi needs y")
        if c.type == "table" and (not c.groupBy or not c.metrics):
            p.append(f"{c.id}: table needs groupBy and metrics")
        if c.sort == "fixed" and not c.categoryOrder:
            p.append(f"{c.id}: sort 'fixed' needs categoryOrder")
        if ia.crossFilter and ia.drilldown:
            p.append(f"{c.id}: a chart cannot have both crossFilter and drilldown")
        grouped_by = c.groupBy if c.type == "table" else c.x  # a table filters by the column it groups on
        if ia.crossFilter and ia.crossFilter.field != grouped_by:
            p.append(f"{c.id}: crossFilter.field must equal {'groupBy' if c.type == 'table' else 'x'}")
        if ia.drilldown:
            dd = ia.drilldown
            if len(dd.levels) != 2 or dd.levels[0].field != c.x:
                p.append(f"{c.id}: drilldown needs 2 levels and levels[0].field must equal x")
            for lv in dd.levels:
                need(lv.field, c.id)
            for col in dd.recordColumns:
                need(col.field, c.id)
            need(dd.recordSort.field, c.id)
        if ia.showRecords:
            if c.type not in ("bar", "stackedBar", "pie", "line") or ia.drilldown:
                p.append(f"{c.id}: showRecords needs a bar, stacked bar, pie or line chart without drilldown")
            for col in ia.showRecords.recordColumns:
                need(col.field, c.id)
            need(ia.showRecords.recordSort.field, c.id)
        g = c.grid
        if g.col < 1 or g.w < 1 or g.col + g.w - 1 > 12:
            p.append(f"{c.id}: grid must fit in 12 columns")

    desc_ids = [e.elementId for e in desc.elements]
    expected = set(ids) | {RESET_ELEMENT_ID}
    if set(desc_ids) != expected or len(desc_ids) != len(set(desc_ids)):
        p.append(f"description elements {sorted(desc_ids)} != config elements {sorted(expected)}")

    filter_ids = {f.id for f in cfg.filters}
    want_tasks = 2 if cfg.level == "practice" else 4
    if len(tasks) != want_tasks:
        p.append(f"expected {want_tasks} tasks, found {len(tasks)}")
    for i, t in enumerate(tasks, start=1):
        if t.taskId != f"{dashboard_id}_t{i}":
            p.append(f"task id '{t.taskId}' should be '{dashboard_id}_t{i}'")
        if t.answerType == "choice" and not t.options:
            p.append(f"{t.taskId}: choice task needs options")
        if t.answerType == "state":
            unknown = set((t.requiredState or {}).get("filters", {})) - filter_ids
            if not t.requiredState or unknown:
                p.append(f"{t.taskId}: requiredState missing or uses unknown filters {sorted(unknown)}")
    return [f"{dashboard_id}: {msg}" for msg in p]


def validate_all() -> list[str]:
    problems: list[str] = []
    for d in ALL_DASHBOARDS:
        try:
            problems += _check_dashboard(d)
        except Exception as e:  # schema errors, missing files
            problems.append(f"{d}: {type(e).__name__}: {e}")
    if not problems:
        for level in ["low", "med", "high"]:
            a, b = (complexity_profile(load_config(f"{level}_{v}")) for v in "ab")
            if a != b:
                problems.append(f"{level}_a and {level}_b differ in complexity: {a} vs {b}")
    return problems


if __name__ == "__main__":
    found = validate_all()
    print("\n".join(found) if found else "All study files valid.")
    raise SystemExit(1 if found else 0)
