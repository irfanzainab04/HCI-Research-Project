"""Writes fake participant logs for testing the analysis pipeline. NOT real data.

    python scripts/simulate_sessions.py --n 48 --out analysis/simulated_logs
    python scripts/logs_to_tables.py analysis/simulated_logs --out analysis/tables
    Rscript analysis/models.R analysis/tables

The output folder is separate from logs/ so it can never mix with real sessions.
"""
from __future__ import annotations

import argparse
import csv
import json
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STUDY = ROOT / "study"
LEVEL_OF = {"low": 0, "med": 1, "high": 2}
MODALITIES = ["chat", "voice", "lasso_chat", "lasso_voice"]


class Writer:
    def __init__(self, row: dict, start: datetime):
        self.row, self.now, self.lines = row, start, []
        self.dashboard = self.task = None

    def emit(self, event: str, data: dict, advance_s: float = 1.0) -> None:
        self.now += timedelta(seconds=advance_s)
        self.lines.append({
            "ts": self.now.strftime("%Y-%m-%dT%H:%M:%S.") + f"{self.now.microsecond // 1000:03d}Z",
            "participant": self.row["participantCode"], "condition": self.row["condition"],
            "dashboardId": self.dashboard, "taskId": self.task, "event": event, "data": data,
        })


def read_json(path: Path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def answer_for(task: dict, correct_answer: str, is_correct: bool) -> tuple[object, dict]:
    """Returns (answer, state.filters) for a submitted task."""
    kind = task["answerType"]
    if kind == "state":
        filters = json.loads(correct_answer)["filters"]
        return None, filters if is_correct else {}
    if is_correct:
        return correct_answer, {}
    if kind == "number":
        return str(int(float(correct_answer)) + 7), {}
    if kind == "choice":
        return next(o for o in task["options"] if o != correct_answer), {}
    return "Wrong Name", {}


def simulate(row: dict, key: dict, rng: random.Random, day: int) -> list[dict]:
    w = Writer(row, datetime(2026, 12, 1, 9, 0, tzinfo=timezone.utc) + timedelta(days=day))
    assistant = row["condition"] == "assistant"
    w.emit("session_start", {
        "simulated": True, "appGitCommit": "simulated", "promptVersion": "stub", "assistantBackend": "stub",
        "modelPrimary": "simulated", "modelFallback": "simulated", "temperature": 0, "dataSeed": 42, "assignment": row,
    })
    versions = {"low": row["lowVersion"], "med": row["medVersion"], "high": row["highVersion"]}
    for level in row["order"].split("-"):
        dashboard_id = versions[level]
        difficulty = LEVEL_OF[level]
        w.dashboard, w.task = dashboard_id, None
        w.emit("dashboard_start", {})
        for task in read_json(STUDY / "tasks" / f"{dashboard_id}.tasks.json"):
            w.task = task["taskId"]
            w.emit("task_start", {"type": task["type"], "answerType": task["answerType"]})
            if assistant and rng.random() < 0.3 + 0.2 * difficulty:
                modality = rng.choice(MODALITIES[: 1 + difficulty + rng.randint(0, 1)])
                w.emit("assist_request", {"modality": modality, "question": "How do I use this?", "selectedElementIds": []}, 4)
                w.emit("assist_response", {"modality": modality, "answer": "Use the filters.", "status": "ok", "highlights": [],
                                           "provider": "stub", "latencyMs": rng.randint(300, 1500), "promptVersion": "stub"})
            elif not assistant and rng.random() < 0.4:
                w.emit("guide_open", {}, 4)
            for _ in range(rng.randint(0, 2 + difficulty)):
                filter_id = "f_x"
                w.emit("tooltip_show", {"chartId": filter_id, "category": str(rng.randint(0, 9))}, 2)
            p_correct = 0.92 - difficulty * (0.12 if assistant else 0.22)
            is_correct = rng.random() < p_correct
            elapsed = min(179.0, rng.lognormvariate(3.2 + difficulty * (0.15 if assistant else 0.3), 0.35))
            answer, filters = answer_for(task, key[task["taskId"]], is_correct)
            state = {"dashboardId": dashboard_id, "filters": filters, "crossFilters": [], "drill": {}}
            w.emit("task_submit", {"answer": answer, "state": state, "elapsedMs": int(elapsed * 1000)}, elapsed)
            w.emit("questionnaire_submit", {"instrument": "SEQ", "responses": {"seq": rng.randint(1, 7)}}, 3)
        w.task = None
        w.emit("dashboard_end", {})
        w.emit("questionnaire_submit", {"instrument": "SUS", "responses": {f"sus{i}": rng.randint(1, 5) for i in range(1, 11)}}, 40)
        w.emit("questionnaire_submit", {"instrument": "difficulty", "responses": {"difficulty": min(7, 2 + difficulty + rng.randint(0, 2))}}, 5)
        tlx = ["tlx_mental", "tlx_physical", "tlx_temporal", "tlx_performance", "tlx_effort", "tlx_frustration"]
        w.emit("questionnaire_submit", {"instrument": "NASA-TLX", "responses": {t: 5 * rng.randint(0, 20) for t in tlx}}, 30)
        help_items = ["help_access", "help_needed", "help_trust"]
        w.emit("questionnaire_submit", {"instrument": "help", "responses": {h: rng.randint(1, 7) for h in help_items}}, 10)
    w.dashboard = None
    w.emit("session_end", {})
    return w.lines


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--n", type=int, default=48)
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--out", type=Path, default=ROOT / "analysis" / "simulated_logs")
    args = parser.parse_args()
    rng = random.Random(args.seed)
    with open(STUDY / "answer_key" / "answer_key.csv", encoding="utf-8", newline="") as f:
        key = {r["taskId"]: r["correctAnswer"] for r in csv.DictReader(f)}
    with open(STUDY / "assignment" / "assignment.csv", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))[: args.n]
    args.out.mkdir(parents=True, exist_ok=True)
    for day, row in enumerate(rows):
        lines = simulate(row, key, rng, day)
        with open(args.out / f"{row['participantCode']}.jsonl", "w", encoding="utf-8", newline="\n") as f:
            f.writelines(json.dumps(line) + "\n" for line in lines)
    print(f"Wrote {len(rows)} simulated sessions to {args.out}")


if __name__ == "__main__":
    main()
