"""Turns participant logs into analysis tables.

    python scripts/logs_to_tables.py logs/ --out analysis/tables/

Reads logs/*.jsonl (not subfolders) and writes tasks.csv, ai_responses.csv,
questionnaires.csv, seq.csv and discoverability.csv. Practice is left out of
every table. Error rules are drafts (see docs/TEAM_INPUT_NEEDED.md).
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
HELP_EVENTS = {"guide_open", "guide_section_view", "guide_tab_focus", "assist_response", "highlight_shown"}
HELP_WINDOW_S = 30
DISCOVERABLE = {"filter": "filter_change", "cross_filter": "cross_filter", "tooltip": "tooltip_show", "drilldown": "drilldown"}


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


class Study:
    """The study content needed to interpret the logs."""

    def __init__(self):
        self.configs = {p.name.split(".")[0]: read_json(p) for p in (STUDY / "dashboards").glob("*.config.json")}
        self.tasks = {}
        for path in (STUDY / "tasks").glob("*.tasks.json"):
            for position, task in enumerate(read_json(path), start=1):
                self.tasks[task["taskId"]] = {**task, "position": position}
        with open(STUDY / "answer_key" / "answer_key.csv", encoding="utf-8", newline="") as f:
            self.key = {r["taskId"]: r for r in csv.DictReader(f)}
        self.specs = read_json(STUDY / "answer_key" / "answer_specs.json")

    def level(self, dashboard_id: str) -> str:
        return self.configs[dashboard_id]["level"]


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
            terminal = [e for e in task_events if e["event"] in ("task_submit", "task_skip", "task_timeout")]
            outcome = terminal[-1] if terminal else None
            name = outcome["event"] if outcome else None
            modalities = sorted({e["data"]["modality"] for e in task_events if e["event"] == "assist_request"})
            row = {
                "participant": participant,
                "condition": info["condition"],
                "dashboardId": dashboard_id,
                "level": study.level(dashboard_id),
                "version": dashboard_id.rsplit("_", 1)[1],
                "order_position": info["sequence"].index(dashboard_id) + 1,
                "task_position": task["position"],
                "taskId": task_id,
                "task_type": task["type"],
                "answer": outcome["data"].get("answer") if name == "task_submit" else None,
                "correct": is_correct(task, study.key[task_id], outcome),
                "timed_out": int(name == "task_timeout"),
                "skipped": int(name == "task_skip"),
                "time_to_submit_s": outcome["data"]["elapsedMs"] / 1000 if name == "task_submit" else None,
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
            if e["event"] != "questionnaire_submit" or e["dashboardId"] in (None, "practice"):
                continue
            instrument, responses, dashboard_id = e["data"]["instrument"], e["data"]["responses"], e["dashboardId"]
            base = {"participant": participant, "condition": condition, "dashboardId": dashboard_id, "level": study.level(dashboard_id)}
            if instrument == "SEQ":
                seq.append({**base, "taskId": e["taskId"], "seq": responses["seq"]})
                continue
            row = per_dashboard.setdefault((participant, dashboard_id), base)
            if instrument == "SUS":
                row["sus"] = sus_score(responses)
            elif instrument == "difficulty":
                row["difficulty"] = responses["difficulty"]
            elif instrument == "NASA-TLX":
                row.update({item: responses[item] for item in TLX_ITEMS})
                row["tlx_raw"] = sum(responses[item] for item in TLX_ITEMS) / len(TLX_ITEMS)
            elif instrument == "help":
                row.update({item: responses[item] for item in HELP_ITEMS})
    return pd.DataFrame(list(per_dashboard.values())), pd.DataFrame(seq)


def feature_available(config: dict, interaction: str) -> bool:
    if interaction == "filter":
        return bool(config["filters"])
    interactions = [c["interactions"] for c in config["charts"]]
    if interaction == "cross_filter":
        return any(i.get("crossFilter") for i in interactions)
    if interaction == "drilldown":
        return any(i.get("drilldown") for i in interactions)
    return any(i.get("tooltip") for i in interactions)


def discoverability_table(study: Study, logs: dict[str, list[dict]]) -> pd.DataFrame:
    rows = []
    for participant, events in logs.items():
        info = session_info(events)
        for dashboard_id in info["sequence"]:
            dash = [e for e in events if e["dashboardId"] == dashboard_id]
            starts = [e for e in dash if e["event"] == "dashboard_start"]
            if not starts:
                continue
            t0 = seconds(starts[-1]["ts"])
            help_times = [seconds(e["ts"]) for e in dash if e["event"] in HELP_EVENTS]
            for name, event in DISCOVERABLE.items():
                uses = [e for e in dash if e["event"] == event and e["data"].get("action") != "remove"]
                first = seconds(uses[0]["ts"]) if uses else None
                rows.append({
                    "participant": participant,
                    "condition": info["condition"],
                    "dashboardId": dashboard_id,
                    "level": study.level(dashboard_id),
                    "interaction": name,
                    "available": int(feature_available(study.configs[dashboard_id], name)),
                    "used": int(bool(uses)),
                    "time_to_first_use_s": round(first - t0, 3) if uses else None,
                    "after_help_30s": int(any(0 <= first - h <= HELP_WINDOW_S for h in help_times)) if uses else 0,
                })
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
