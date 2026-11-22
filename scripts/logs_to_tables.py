"""Turns participant logs into analysis tables.

    python scripts/logs_to_tables.py logs/ --out analysis/tables/

Reads logs/*.jsonl (not subfolders) and writes tasks.csv, ai_responses.csv,
questionnaires.csv, seq.csv, discoverability.csv, awareness.csv and participants.csv. Practice
is left out of every task-level table. Error rules are drafts (see
docs/TEAM_INPUT_NEEDED.md).
"""
from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from datetime import datetime
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
STUDY = ROOT / "study"

INTERACTIONS = ["filter_change", "cross_filter", "tooltip_show", "drilldown", "drill_back", "reset", "chart_click"]
TLX_ITEMS = ["tlx_mental", "tlx_physical", "tlx_temporal", "tlx_performance", "tlx_effort", "tlx_frustration"]
HELP_ITEMS = ["help_access", "help_needed", "help_trust"]
ASKED_WITH = {"chat": "keyboard", "lasso_chat": "keyboard", "voice": "voice", "lasso_voice": "voice"}
PROFILE_INSTRUMENTS = {"consent", "background", "reflection", "modality_preference"}


def read_json(path: Path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def seconds(ts: str) -> float:
    return datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp()


def sus_score(responses: dict) -> float:
    total = 0
    for i in range(1, 11):
        value = responses[f"sus{i}"]
        total += value - 1 if i % 2 else 5 - value
    return total * 2.5


def hidden_interactions(config: dict) -> list[tuple[str, str]]:
    """Interactions with no visible cue, as (chart, kind). Plain hover for a value is not counted:
    everyone tries it. Their number is the dashboard's complexity."""
    found = []
    for chart in config["charts"]:
        interactions, chart_id = chart["interactions"], chart["id"]
        if isinstance(interactions.get("tooltip"), dict):
            found.append((chart_id, "extra_tooltip"))
        cross = interactions.get("crossFilter")
        if cross:
            found.append((chart_id, "table_filter" if chart["type"] == "table" else "cross_filter"))
            if cross.get("multiSelect"):
                found.append((chart_id, "multi_select"))
        if interactions.get("drilldown"):
            found += [(chart_id, "drilldown"), (chart_id, "column_sort")]
        if interactions.get("legendToggle"):
            found.append((chart_id, "legend_toggle"))
        if interactions.get("showRecords"):
            found.append((chart_id, "show_records"))
    return found


def is_use(kind: str, chart_id: str, event: dict) -> bool:
    """Whether a logged event is a use of one kind of hidden interaction on one chart."""
    data, name = event["data"], event["event"]
    if data.get("chartId") != chart_id:
        return False
    if kind == "extra_tooltip":
        return name == "tooltip_show"
    if kind in ("cross_filter", "table_filter"):
        return name == "cross_filter" and data.get("action") != "remove"
    if kind == "multi_select":
        return name == "cross_filter" and bool(data.get("multi")) and data.get("action") == "add"
    if kind == "drilldown":
        return name == "drilldown"
    if kind == "column_sort":
        return name == "chart_click" and data.get("action") == "sort"
    if kind == "legend_toggle":
        return name == "chart_click" and data.get("action") == "legend"
    if kind == "show_records":
        return name == "chart_click" and data.get("action") == "show_records"
    raise ValueError(kind)


class Study:
    """The study content needed to interpret the logs."""

    def __init__(self):
        self.configs = {p.name.split(".")[0]: read_json(p) for p in (STUDY / "dashboards").glob("*.config.json")}
        self.tasks = {}
        for path in (STUDY / "tasks").glob("*.tasks.json"):
            for task in read_json(path):
                self.tasks[task["taskId"]] = task
        with open(STUDY / "answer_key" / "answer_key.csv", encoding="utf-8", newline="") as f:
            self.key = {r["taskId"]: r for r in csv.DictReader(f)}
        self.specs = read_json(STUDY / "answer_key" / "answer_specs.json")

    def level(self, dashboard_id: str) -> str:
        return self.configs[dashboard_id]["level"]

    def hidden_count(self, dashboard_id: str) -> int:
        return len(hidden_interactions(self.configs[dashboard_id]))

    def hidden_kinds(self, dashboard_id: str) -> int:
        return len({kind for _, kind in hidden_interactions(self.configs[dashboard_id])})


def read_logs(log_dir: Path) -> dict[str, list[dict]]:
    logs = {}
    for path in sorted(log_dir.glob("*.jsonl")):
        with open(path, encoding="utf-8") as f:
            events = [json.loads(line) for line in f if line.strip()]
        logs[path.stem] = sorted(events, key=lambda e: e["ts"])  # guide-tab events arrive slightly out of order
    return logs


def session_info(events: list[dict]) -> dict:
    """Condition and the study dashboards in the order the participant saw them."""
    first = next(e for e in events if e["event"] == "session_start")
    assignment = first["data"]["assignment"]
    versions = {"low": assignment["lowVersion"], "med": assignment["medVersion"], "high": assignment["highVersion"]}
    return {"condition": first["condition"], "sequence": [versions[level] for level in assignment["order"].split("-")]}


def is_correct(task: dict, key: dict, outcome: dict | None) -> int:
    if outcome is None or outcome["event"] != "task_submit":
        return 0
    data = outcome["data"]
    if task["answerType"] == "state":
        wanted = json.loads(key["correctAnswer"])["filters"]
        actual = {k: v for k, v in ((data.get("state") or {}).get("filters") or {}).items() if v is not None}
        return int(actual == wanted)
    answer = str(data.get("answer") or "").strip()
    correct = key["correctAnswer"].strip()
    if task["answerType"] == "number":
        try:
            return int(abs(float(answer) - float(correct)) <= float(key["tolerance"] or 0))
        except ValueError:
            return 0
    return int(answer.casefold() == correct.casefold())


def wrong_filter_errors(task: dict, events: list[dict]) -> int:
    """Filter changes that contradict the required state of an apply_filter task."""
    if task["type"] != "apply_filter":
        return 0
    wanted = (task.get("requiredState") or {}).get("filters", {})
    errors = 0
    for e in events:
        if e["event"] != "filter_change" or e["data"].get("value") is None:
            continue
        value, target = e["data"]["value"], wanted.get(e["data"]["filterId"])
        if isinstance(value, list) and isinstance(target, list):
            errors += any(v is not None and v != t for v, t in zip(value, target))  # a half-entered range is fine
        else:
            errors += value != target
    return errors


def wrong_drill_errors(task: dict, spec: dict, config: dict, events: list[dict]) -> int:
    """Drill-downs into a category the task's answer does not depend on."""
    where = spec.get("where", {})
    charts = {c["id"]: c for c in config["charts"]}
    errors = 0
    for e in events:
        if e["event"] != "drilldown":
            continue
        field = charts[e["data"]["chartId"]]["interactions"]["drilldown"]["levels"][e["data"]["level"] - 1]["field"]
        errors += field in where and e["data"]["value"] != where[field]
    return errors


def tooltip_workaround(task: dict, events: list[dict]) -> int:
    """Three or more different marks hovered without filtering, on a find-value task."""
    if task["type"] != "find_value" or any(e["event"] in ("filter_change", "cross_filter") for e in events):
        return 0
    marks = {(e["data"].get("chartId"), e["data"].get("category"), e["data"].get("series")) for e in events if e["event"] == "tooltip_show"}
    return int(len(marks) >= 3)


def modality_sequence(events: list[dict]) -> list[str]:
    """The order of input modalities in a task: a lasso is mouse, then how the question was asked."""
    steps = []
    for e in events:
        if e["event"] == "lasso_select":
            steps.append("mouse")
        elif e["event"] == "assist_request":
            steps.append(ASKED_WITH[e["data"]["modality"]])
    return steps


def used_guide(events: list[dict]) -> bool:
    """The guide opens in its own tab through a button, so any of its events means it was used."""
    return any(e["event"] in ("guide_open", "guide_tab_focus", "guide_section_view") for e in events)


def help_source(events: list[dict]) -> str:
    """Which help was used on a task: none, guide, assistant or both."""
    guide = used_guide(events)
    assistant = any(e["event"] == "assist_request" for e in events)
    if guide and assistant:
        return "both"
    return "guide" if guide else "assistant" if assistant else "none"


def outcome_label(name: str | None, correct: int | None, exited: bool) -> str:
    """Separates accuracy (correct or incorrect) from completeness (not solved), as the original study did."""
    if name == "task_submit":
        return "correct" if correct else "incorrect"
    if name == "task_skip":
        return "not_solved"
    return "exited" if exited else "not_finished"


def tasks_table(study: Study, logs: dict[str, list[dict]]) -> pd.DataFrame:
    rows = []
    for participant, events in logs.items():
        info = session_info(events)
        by_task = defaultdict(list)
        for e in events:
            if e["taskId"]:
                by_task[e["taskId"]].append(e)
        for task_id, task_events in by_task.items():
            task = study.tasks[task_id]
            dashboard_id = task_events[0]["dashboardId"]
            if dashboard_id == "practice" or not any(e["event"] == "task_start" for e in task_events):
                continue
            terminal = [e for e in task_events if e["event"] in ("task_submit", "task_skip")]
            outcome = terminal[-1] if terminal else None
            name = outcome["event"] if outcome else None
            modalities = sorted({e["data"]["modality"] for e in task_events if e["event"] == "assist_request"})
            exit_event = next((e for e in task_events if e["event"] == "session_exit"), None) if outcome is None else None
            correct = None if exit_event else is_correct(task, study.key[task_id], outcome)  # an exit is not a wrong answer
            ended = outcome or exit_event
            sequence = modality_sequence(task_events)
            row = {
                "participant": participant,
                "condition": info["condition"],
                "dashboardId": dashboard_id,
                "level": study.level(dashboard_id),
                "hidden_count": study.hidden_count(dashboard_id),
                "hidden_kinds": study.hidden_kinds(dashboard_id),
                "version": dashboard_id.rsplit("_", 1)[1],
                "order_position": info["sequence"].index(dashboard_id) + 1,
                "task_position": next(e for e in task_events if e["event"] == "task_start")["data"]["position"],
                "taskId": task_id,
                "task_type": task["type"],
                "task_category": task["category"],
                "task_views": task["views"],
                "task_difficulty": task["difficulty"],
                "answer": outcome["data"].get("answer") if name == "task_submit" else None,
                "correct": correct,
                "outcome": outcome_label(name, correct, exit_event is not None),
                "skipped": int(name == "task_skip"),
                "exited": int(exit_event is not None),
                "time_to_submit_s": outcome["data"]["elapsedMs"] / 1000 if name == "task_submit" else None,
                "time_on_task_s": ended["data"]["elapsedMs"] / 1000 if ended and ended["data"].get("elapsedMs") is not None else None,
                "task_restarted": int(sum(e["event"] == "task_start" for e in task_events) > 1),  # a reload restarts the time
            }
            counted = [e for e in task_events if not (e["event"] == "reset" and e["data"].get("source") == "task_start")]
            for interaction in INTERACTIONS:
                row[f"n_{interaction}"] = sum(e["event"] == interaction for e in counted)
            row["err_wrong_filter"] = wrong_filter_errors(task, counted)
            row["err_wrong_drill"] = wrong_drill_errors(task, study.specs.get(task_id, {}), study.configs[dashboard_id], counted)
            row["err_tooltip_workaround"] = tooltip_workaround(task, counted)
            row["n_guide_events"] = sum(e["event"].startswith("guide_") for e in task_events)
            row["n_assistant_requests"] = sum(e["event"] == "assist_request" for e in task_events)
            row["modalities_used"] = ";".join(modalities)
            row["n_modalities"] = len(modalities)
            row["help_source"] = help_source(task_events)
            row["modality_sequence"] = ";".join(sequence)
            row["n_modality_switches"] = sum(a != b for a, b in zip(sequence, sequence[1:]))
            row["n_lasso_selects"] = sum(e["event"] == "lasso_select" for e in task_events)
            row["n_highlight_hovers"] = sum(e["event"] == "highlight_shown" and e["data"].get("source") == "chip" for e in task_events)
            rows.append(row)
    return pd.DataFrame(rows)


def ai_responses_table(study: Study, logs: dict[str, list[dict]]) -> pd.DataFrame:
    rows = []
    for participant, events in logs.items():
        waiting = defaultdict(list)
        for e in events:
            key = (e["dashboardId"], e["taskId"])
            if e["event"] == "assist_request":
                waiting[key].append(e)
            elif e["event"] == "assist_response" and e["dashboardId"] != "practice":
                request = waiting[key].pop(0) if waiting[key] else None
                data = e["data"]
                rows.append({
                    "participant": participant,
                    "dashboardId": e["dashboardId"],
                    "level": study.level(e["dashboardId"]),
                    "taskId": e["taskId"],
                    "modality": data.get("modality") or (request["data"]["modality"] if request else None),
                    "question": request["data"]["question"] if request else None,
                    "answer": data["answer"],
                    "status": data["status"],
                    "highlights": ";".join(data["highlights"]),
                    "provider": data["provider"],
                    "latency_ms": data["latencyMs"],
                    "prompt_version": data["promptVersion"],
                    "coder1_rating": "",
                    "coder2_rating": "",
                })
    return pd.DataFrame(rows)


def questionnaire_tables(study: Study, logs: dict[str, list[dict]]) -> tuple[pd.DataFrame, pd.DataFrame]:
    per_dashboard, seq = {}, []
    for participant, events in logs.items():
        condition = session_info(events)["condition"]
        for e in events:
            if e["event"] != "questionnaire_submit" or e["dashboardId"] in (None, "practice") or e["data"]["instrument"] == "awareness":
                continue
            instrument, responses, dashboard_id = e["data"]["instrument"], e["data"]["responses"], e["dashboardId"]
            base = {"participant": participant, "condition": condition, "dashboardId": dashboard_id, "level": study.level(dashboard_id)}
            if instrument == "SEQ":
                seq.append({**base, "taskId": e["taskId"], "seq": responses["seq"]})
                continue
            if instrument != "after_dashboard":
                continue
            row = per_dashboard.setdefault((participant, dashboard_id), base)
            row.update({item: responses[item] for item in TLX_ITEMS + HELP_ITEMS})
            row["tlx_raw"] = sum(responses[item] for item in TLX_ITEMS) / len(TLX_ITEMS)
    return pd.DataFrame(list(per_dashboard.values())), pd.DataFrame(seq)


def awareness_answers(events: list[dict]) -> dict[str, dict]:
    """The awareness form for each dashboard, keyed by dashboard id."""
    return {e["dashboardId"]: e["data"]["responses"] for e in events if e["event"] == "questionnaire_submit" and e["data"]["instrument"] == "awareness"}


def awareness_table(study: Study, logs: dict[str, list[dict]]) -> pd.DataFrame:
    """One row per participant, dashboard and statement, including the statements that are false everywhere."""
    rows = []
    for participant, events in logs.items():
        condition = session_info(events)["condition"]
        for dashboard_id, responses in awareness_answers(events).items():
            kinds = {kind for _, kind in hidden_interactions(study.configs[dashboard_id])}
            for statement, answer in responses.items():
                present = statement in kinds
                rows.append({
                    "participant": participant,
                    "condition": condition,
                    "dashboardId": dashboard_id,
                    "level": study.level(dashboard_id),
                    "hidden_count": study.hidden_count(dashboard_id),
                    "statement": statement,
                    "present": int(present),
                    "answer": answer,
                    "accurate": int(answer == ("Yes" if present else "No")),
                })
    return pd.DataFrame(rows)


def help_about(event: dict, chart_id: str, title: str) -> str | None:
    """Which help, if any, this event gave about one chart."""
    data, name = event["data"], event["event"]
    points_at_chart = lambda ids: any(i.split(":")[0] == chart_id for i in ids)
    if name == "guide_section_view":
        return "guide" if data.get("elementId") in (chart_id, "interactions") else None  # that section lists every hidden interaction
    if name == "assist_response":
        return "assistant" if points_at_chart(data["highlights"]) or title.casefold() in data["answer"].casefold() else None
    if name in ("highlight_shown", "info_box_shown"):
        return "assistant" if points_at_chart(data["elementIds"]) else None
    return None


def combine_help(kinds: set[str]) -> str:
    if len(kinds) == 2:
        return "both"
    return next(iter(kinds), "none")


def discoverability_table(study: Study, logs: dict[str, list[dict]]) -> pd.DataFrame:
    """RQ1: one row per participant and hidden interaction."""
    rows = []
    for participant, events in logs.items():
        info = session_info(events)
        answers = awareness_answers(events)
        for dashboard_id in info["sequence"]:
            dash = [e for e in events if e["dashboardId"] == dashboard_id]
            starts = [e for e in dash if e["event"] == "dashboard_start"]
            if not starts:
                continue
            t0 = seconds(starts[-1]["ts"])
            config = study.configs[dashboard_id]
            titles = {c["id"]: c["title"] for c in config["charts"]}
            for chart_id, interaction in hidden_interactions(config):
                uses = [e for e in dash if is_use(interaction, chart_id, e)]
                first = seconds(uses[0]["ts"]) if uses else None
                seen = [e for e in dash if first is None or seconds(e["ts"]) <= first]
                aware = int(answers[dashboard_id].get(interaction) == "Yes") if dashboard_id in answers else None
                rows.append({
                    "participant": participant,
                    "condition": info["condition"],
                    "dashboardId": dashboard_id,
                    "level": study.level(dashboard_id),
                    "hidden_count": study.hidden_count(dashboard_id),
                    "hidden_kinds": study.hidden_kinds(dashboard_id),
                    "chart_id": chart_id,
                    "interaction": interaction,
                    "used": int(bool(uses)),
                    "aware": aware,
                    "used_and_aware": None if aware is None else int(bool(uses) and aware == 1),  # guards against a chance hover
                    "time_to_first_use_s": round(first - t0, 3) if uses else None,
                    "help_about_it": combine_help({k for k in (help_about(e, chart_id, titles[chart_id]) for e in seen) if k}),  # before first use, if it was used
                })
    return pd.DataFrame(rows)


def participants_table(logs: dict[str, list[dict]]) -> pd.DataFrame:
    """One row per participant: background, SUS, final reflections and how the session ended."""
    rows = []
    for participant, events in logs.items():
        exits = [e for e in events if e["event"] == "session_exit"]
        row = {
            "participant": participant,
            "condition": session_info(events)["condition"],
            "finished": int(any(e["event"] == "session_end" for e in events)),
            "exited": int(bool(exits)),
            "exit_step": exits[-1]["data"].get("step") if exits else None,
        }
        for e in events:
            if e["event"] == "questionnaire_submit" and e["data"]["instrument"] in PROFILE_INSTRUMENTS:
                row.update(e["data"]["responses"])
            if e["event"] == "questionnaire_submit" and e["data"]["instrument"] == "SUS":
                row["sus"] = sus_score(e["data"]["responses"])  # once per session, about the whole system
        rows.append(row)
    return pd.DataFrame(rows)


def build_tables(log_dir: Path, out_dir: Path) -> dict[str, pd.DataFrame]:
    study = Study()
    logs = read_logs(log_dir)
    questionnaires, seq = questionnaire_tables(study, logs)
    tables = {
        "tasks": tasks_table(study, logs),
        "ai_responses": ai_responses_table(study, logs),
        "questionnaires": questionnaires,
        "seq": seq,
        "discoverability": discoverability_table(study, logs),
        "awareness": awareness_table(study, logs),
        "participants": participants_table(logs),
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, table in tables.items():
        table.to_csv(out_dir / f"{name}.csv", index=False)
    return tables


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("logs", type=Path)
    parser.add_argument("--out", type=Path, default=ROOT / "analysis" / "tables")
    args = parser.parse_args()
    for name, table in build_tables(args.logs, args.out).items():
        print(f"{name}.csv: {len(table)} rows")


if __name__ == "__main__":
    main()
