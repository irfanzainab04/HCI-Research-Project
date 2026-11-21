"""Turns each participant log into a readable timeline, for checking a session by eye.

    python scripts/log_report.py logs/ --out analysis/reports/

Writes one Markdown file per participant. The raw logs are not changed and stay the
record used for analysis; these reports are only a way to read them. Runs of hovers on the
same chart are shown as one line, with every value hovered listed.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from logs_to_tables import Study, hidden_interactions, is_correct, is_use, read_logs, seconds  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MODALITY = {"chat": "typed", "voice": "spoken", "lasso_chat": "typed, with a lasso selection", "lasso_voice": "spoken, with a lasso selection"}
KIND_NAMES = {
    "cross_filter": "click a chart to filter the others", "table_filter": "click a table row to filter",
    "multi_select": "Ctrl+click to select several", "extra_tooltip": "hover for extra details",
    "drilldown": "click to drill down", "column_sort": "sort a list by its column heading",
    "legend_toggle": "click the legend to hide a series",
    "show_records": "right-click a mark to list its records",
}


def clock(ts: str, start: float) -> str:
    total = int(seconds(ts) - start)
    return f"{total // 3600}:{total % 3600 // 60:02d}:{total % 60:02d}"


def duration(ms_or_s: float) -> str:
    s = int(ms_or_s)
    return f"{s // 60} min {s % 60} s" if s >= 60 else f"{s} s"


def quote(text: str, limit: int = 400) -> str:
    text = " ".join(str(text).split())
    return "“" + (text if len(text) <= limit else text[:limit] + "…") + "”"


class Names:
    """Chart, filter and task names for one participant's dashboards."""

    def __init__(self, study: Study):
        self.study = study

    def chart(self, dashboard_id: str | None, chart_id: str | None) -> str:
        for chart in self.study.configs.get(dashboard_id or "", {}).get("charts", []):
            if chart["id"] == chart_id:
                return f"“{chart['title']}”"
        return f"`{chart_id}`"

    def charts(self, dashboard_id: str | None, ids: list[str]) -> str:
        return ", ".join(self.chart(dashboard_id, i) for i in ids) or "nothing"

    def filter(self, dashboard_id: str | None, filter_id: str) -> str:
        for f in self.study.configs.get(dashboard_id or "", {}).get("filters", []):
            if f["id"] == filter_id:
                return f["label"]
        return filter_id

    def dashboard(self, dashboard_id: str | None) -> str:
        config = self.study.configs.get(dashboard_id or "")
        if not config:
            return str(dashboard_id)
        return f"{config['title']} (practice)" if config["level"] == dashboard_id else f"{config['title']} ({dashboard_id}, {config['level']})"


def describe(e: dict, names: Names) -> str | None:
    """One readable line for an event, or None for events shown elsewhere."""
    d, dash, name = e["data"], e["dashboardId"], e["event"]
    chart = names.chart(dash, d.get("chartId"))
    if name == "filter_change":
        value = d.get("value")
        shown = "cleared" if value in (None, "", []) else (" to ".join(str(v or "…") for v in value) if isinstance(value, list) else value)
        return f"Filter **{names.filter(dash, d['filterId'])}** → {shown}"
    if name == "cross_filter":
        verb = {"add": "Selected", "replace": "Switched selection to", "remove": "Unselected"}.get(d.get("action"), d.get("action"))
        return f"{verb} **{d.get('value')}** in {chart}{' (Ctrl+click)' if d.get('multi') else ''} — filters the other charts"
    if name == "chart_click":
        if d.get("action") == "sort":
            return f"Sorted the list in {chart} by **{d.get('field')}** ({d.get('dir')})"
        if d.get("action") == "show_records":
            what = " › ".join(str(x) for x in (d.get("category"), d.get("series")) if x)
            return f"Right-clicked **{what}** in {chart} → list of {d.get('records')} records"
        if d.get("action") == "close_records":
            return f"Closed the record list in {chart}"
        if d.get("action") == "legend":
            details = ", ".join(f"{k}: {v}" for k, v in d.items() if k not in ("action", "chartId"))
            return f"Clicked the legend of {chart} ({details})"
        return f"Clicked **{d.get('category')}** in {chart}"
    if name == "drilldown":
        return f"Drilled down in {chart} → {' › '.join(map(str, d.get('path', [])))}"
    if name == "drill_back":
        return f"Went back up in {chart} → {' › '.join(map(str, d.get('path', []))) or 'top level'}"
    if name == "reset":
        return None if d.get("source") == "task_start" else "Clicked **Reset**"
    if name == "guide_open":
        return "📖 Opened the **user guide**"
    if name == "guide_section_view":
        return f"📖 Read guide section `{d.get('elementId')}`"
    if name == "guide_tab_focus":
        return "📖 Switched to the guide tab"
    if name == "guide_tab_blur":
        return "📖 Left the guide tab"
    if name == "assist_request":
        lasso = f" (selected: {names.charts(dash, d['selectedElementIds'])})" if d.get("selectedElementIds") else ""
        return f"💬 **Asked the AI** ({MODALITY.get(d.get('modality'), d.get('modality'))}){lasso}: {quote(d.get('question', ''))}"
    if name == "assist_response":
        flag = "" if d.get("status") == "ok" else f" — status **{d.get('status')}**"
        return f"🤖 AI answered in {d.get('latencyMs', 0) / 1000:.1f} s{flag}: {quote(d.get('answer', ''))}"
    if name == "assist_error":
        return f"⚠️ AI request failed: {d}"
    if name == "highlight_shown":
        return f"🤖 Highlighted {names.charts(dash, d.get('elementIds', []))}"
    if name == "info_box_shown":
        return f"🤖 Showed the info box for {names.charts(dash, d.get('elementIds', []))}"
    if name == "lasso_select":
        return f"Drew a lasso around {names.charts(dash, d.get('elementIds', []))}"
    if name == "voice_start":
        return None
    if name == "voice_end":
        said = quote(d["transcript"]) if d.get("transcript") else "(nothing recognised)"
        return f"🎤 Spoke for {d.get('durationMs', 0) / 1000:.1f} s: {said}"
    if name in ("recording_start", "recording_stop", "recording_skip", "recording_error"):
        return f"⏺ {name.replace('_', ' ').capitalize()}: {', '.join(f'{k} {v}' for k, v in d.items())}"
    if name in ("training_start", "training_end"):
        extra = f" (tried: {', '.join(d.get('tried', []))}{', experimenter override' if d.get('override') else ''})" if name == "training_end" else ""
        return f"Training {'started' if name == 'training_start' else 'finished'}{extra}"
    if name == "session_exit":
        return f"🚪 **Left the session early** (on the {d.get('step')} step)"
    if name == "session_end":
        return "Session finished"
    return f"`{name}` {json.dumps(d, ensure_ascii=False)}" if d else f"`{name}`"


def task_outcome(e: dict, study: Study) -> str:
    task = study.tasks.get(e["taskId"] or "")
    d, name = e["data"], e["event"]
    took = duration(d.get("elapsedMs", 0) / 1000)
    if name == "task_skip":
        return f"⏭ **Skipped** after {took}"
    if name == "task_timeout":
        return f"⏱ **Timed out** after {took}"
    shown = d.get("answer") if d.get("answer") not in (None, "") else json.dumps((d.get("state") or {}).get("filters"))
    if not task or task["taskId"] not in study.key:
        return f"✅ Submitted **{shown}** after {took}"
    right = is_correct(task, study.key[task["taskId"]], e)
    expected = study.key[task["taskId"]]["correctAnswer"]
    return f"{'✅ **Correct**' if right else '❌ **Wrong**'}: answered **{shown}** after {took}" + ("" if right else f" (expected {expected})")


def questionnaire_line(e: dict) -> str:
    d = e["data"]
    answers = ", ".join(f"{k} {v}" for k, v in d.get("responses", {}).items())
    return f"📝 **{d.get('instrument')}**: {answers}"


def discovery_summary(study: Study, dashboard_id: str, events: list[dict]) -> list[str]:
    lines = []
    for chart_id, kind in hidden_interactions(study.configs[dashboard_id]):
        used = any(is_use(kind, chart_id, e) for e in events)
        lines.append(f"- {'✔' if used else '✘'} {KIND_NAMES[kind]} — {Names(study).chart(dashboard_id, chart_id)}")
    return lines


def report(code: str, events: list[dict], study: Study) -> str:
    names = Names(study)
    head = next((e for e in events if e["event"] == "session_start"), None)
    if head is None:
        return f"# {code}\n\nNo session_start event; {len(events)} events.\n"
    start, h = seconds(head["ts"]), head["data"]
    a = h["assignment"]
    out = [
        f"# {code} — {head['condition']} condition",
        "",
        f"- **Started:** {head['ts'][:19].replace('T', ' ')} UTC · **length:** {duration(seconds(events[-1]['ts']) - start)} · **events:** {len(events)}",
        f"- **Dashboards:** order {a['order']}; low {a['lowVersion']}, medium {a['medVersion']}, high {a['highVersion']}; task order {a.get('taskOrder', '—')}",
        f"- **Setup:** model {h.get('modelPrimary')}, prompt {h.get('promptVersion')}, temperature {h.get('temperature')}, data seed {h.get('dataSeed')}, app {str(h.get('appGitCommit'))[:7]}",
        "",
        "Times are hours:minutes:seconds since the session started. Raw log: `logs/" + code + ".jsonl`.",
    ]

    # Per-dashboard summary first, so the outcome is visible before the detail.
    by_dash: dict[str, list[dict]] = {}
    for e in events:
        if e["dashboardId"]:
            by_dash.setdefault(e["dashboardId"], []).append(e)
    out += ["", "## Summary", "", "| Dashboard | Tasks correct | Skipped | Time on tasks | AI questions | Guide opened | Hidden interactions used |", "|---|---|---|---|---|---|---|"]
    for dash, evs in by_dash.items():
        outcomes = [e for e in evs if e["event"] in ("task_submit", "task_skip", "task_timeout")]
        scored = [is_correct(study.tasks[e["taskId"]], study.key[e["taskId"]], e) for e in outcomes if e["taskId"] in study.key]
        hidden = hidden_interactions(study.configs[dash]) if dash in study.configs else []
        used = sum(any(is_use(k, c, e) for e in evs) for c, k in hidden)
        out.append(
            f"| {names.dashboard(dash)} | {sum(scored)}/{len(scored) if scored else '—'} | {sum(e['event'] != 'task_submit' for e in outcomes)} "
            f"| {duration(sum(e['data'].get('elapsedMs', 0) for e in outcomes) / 1000)} | {sum(e['event'] == 'assist_request' for e in evs)} "
            f"| {'yes' if any(e['event'] == 'guide_open' for e in evs) else 'no'} | {f'{used}/{len(hidden)}' if hidden else '—'} |"
        )

    # Timeline.
    current_dash, i = "", 0
    while i < len(events):
        e = events[i]
        if e["dashboardId"] != current_dash and e["event"] != "session_start":
            current_dash = e["dashboardId"]
            title = names.dashboard(current_dash) if current_dash else "Outside the dashboards (consent, recording, questionnaires)"
            out += ["", f"## {title}", ""]
        if e["event"] == "task_start":
            task = study.tasks.get(e["taskId"] or "")
            prompt = task["prompt"] if task else e["taskId"]
            out += ["", f"### Task {e['data'].get('position', '?')}: {prompt}", ""]
            i += 1
            continue
        if e["event"] in ("dashboard_start", "dashboard_end", "session_start"):
            i += 1
            continue
        if e["event"] == "tooltip_show":
            # Collapse a run of hovers on one chart into one line.
            run = [e]
            while i + len(run) < len(events) and events[i + len(run)]["event"] == "tooltip_show" and events[i + len(run)]["data"].get("chartId") == e["data"].get("chartId"):
                run.append(events[i + len(run)])
            values = list(dict.fromkeys(str(r["data"].get("category")) + (f" / {r['data']['series']}" if r["data"].get("series") else "") for r in run))
            shown = ", ".join(values[:12]) + (f" and {len(values) - 12} more" if len(values) > 12 else "")
            out.append(f"- `{clock(e['ts'], start)}` Hovered {names.chart(e['dashboardId'], e['data'].get('chartId'))} {len(run)}× ({shown})")
            i += len(run)
            continue
        if e["event"] in ("task_submit", "task_skip", "task_timeout"):
            line = task_outcome(e, study)
        elif e["event"] == "questionnaire_submit":
            line = questionnaire_line(e)
        else:
            line = describe(e, names)
        if line:
            out.append(f"- `{clock(e['ts'], start)}` {line}")
        i += 1

    out += ["", "## Hidden interactions found", ""]
    for dash, evs in by_dash.items():
        if dash in study.configs and hidden_interactions(study.configs[dash]):
            out += [f"**{names.dashboard(dash)}**", "", *discovery_summary(study, dash, evs), ""]
    return "\n".join(out) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("logs", type=Path)
    parser.add_argument("--out", type=Path, default=ROOT / "analysis" / "reports")
    args = parser.parse_args()
    study = Study()
    args.out.mkdir(parents=True, exist_ok=True)
    for code, events in read_logs(args.logs).items():
        (args.out / f"{code}.md").write_text(report(code, events, study), encoding="utf-8")
        print(f"wrote {args.out / (code + '.md')}")


if __name__ == "__main__":
    main()
