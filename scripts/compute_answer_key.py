"""Compute the correct answer of every task directly from the generated data.

Usage (from the repo root):
    python scripts/compute_answer_key.py

Reads study/answer_key/answer_specs.json (how each answer is derived),
study/tasks/*.tasks.json and study/data/*.json, and writes
study/answer_key/answer_key.csv with columns taskId, correctAnswer, tolerance.

Exits with an error if any answer is ambiguous: a tie, or a winner that leads
the runner-up by less than MIN_MARGIN (too close to read off a chart).
"""
from __future__ import annotations

import calendar
import csv
import json
import sys
from pathlib import Path

import pandas as pd

REPO = Path(__file__).resolve().parent.parent
STUDY = REPO / "study"
MIN_MARGIN = 0.03  # winner must beat the runner-up by at least 3 %


class AmbiguousAnswer(Exception):
    pass


def load_rows(dashboard_id: str) -> pd.DataFrame:
    with open(STUDY / "data" / f"{dashboard_id}.json", encoding="utf-8") as f:
        return pd.DataFrame(json.load(f)["rows"])


def apply_where(df: pd.DataFrame, where: dict | None) -> pd.DataFrame:
    for field, value in (where or {}).items():
        if field not in df.columns:
            raise KeyError(f"unknown field '{field}'")
        df = df[df[field].isin(value)] if isinstance(value, list) else df[df[field] == value]
    if df.empty:
        raise AmbiguousAnswer(f"no rows match {where}")
    return df


def metric(group: pd.core.groupby.DataFrameGroupBy, spec: dict) -> pd.Series:
    agg = spec["agg"]
    if agg == "count":
        return group.size()
    return group[spec["field"]].agg({"sum": "sum", "avg": "mean"}[agg])


def check_margin(task_id: str, top: float, second: float) -> None:
    if top == second:
        raise AmbiguousAnswer(f"{task_id}: tie ({top} vs {second})")
    if second > 0 and (top - second) / second < MIN_MARGIN:
        raise AmbiguousAnswer(f"{task_id}: winner {top} only {100 * (top - second) / second:.1f}% above runner-up {second}")


def compute(task: dict, spec: dict, df: pd.DataFrame) -> tuple[str, str]:
    op = spec["op"]
    task_id = task["taskId"]
    if op == "state":
        if not task.get("requiredState"):
            raise AmbiguousAnswer(f"{task_id}: state task without requiredState")
        return json.dumps(task["requiredState"], ensure_ascii=False, sort_keys=True), ""
    rows = apply_where(df, spec.get("where"))
    if op == "count":
        return str(len(rows)), "0"
    if op == "argmax":
        values = metric(rows.groupby(spec["groupBy"]), spec["metric"]).sort_values(ascending=False)
        if len(values) < 2:
            raise AmbiguousAnswer(f"{task_id}: only one group")
        check_margin(task_id, float(values.iloc[0]), float(values.iloc[1]))
        winner = str(values.index[0])
        if spec.get("label") == "monthName":
            winner = calendar.month_name[int(winner.split("-")[1])]
        return winner, ""
    if op == "argmax_row":
        ordered = rows.sort_values(spec["sortBy"], ascending=False)
        if len(ordered) >= 2 and ordered.iloc[0][spec["sortBy"]] == ordered.iloc[1][spec["sortBy"]]:
            raise AmbiguousAnswer(f"{task_id}: two rows share the largest {spec['sortBy']}")
        return str(ordered.iloc[0][spec["return"]]), spec.get("tolerance", "")
    raise ValueError(f"{task_id}: unknown op '{op}'")


def main() -> int:
    with open(STUDY / "answer_key" / "answer_specs.json", encoding="utf-8") as f:
        specs = {k: v for k, v in json.load(f).items() if not k.startswith("_")}

    results, errors = [], []
    for task_file in sorted((STUDY / "tasks").glob("*.tasks.json")):
        dashboard_id = task_file.name.removesuffix(".tasks.json")
        df = load_rows(dashboard_id)
        with open(task_file, encoding="utf-8") as f:
            tasks = json.load(f)
        for task in tasks:
            spec = specs.get(task["taskId"])
            if spec is None:
                errors.append(f"{task['taskId']}: no answer spec")
                continue
            try:
                answer, tolerance = compute(task, spec, df)
            except (AmbiguousAnswer, KeyError) as e:
                errors.append(str(e))
                continue
            if task.get("options") and answer not in task["options"]:
                errors.append(f"{task['taskId']}: answer '{answer}' is not one of the options")
            results.append({"taskId": task["taskId"], "correctAnswer": answer, "tolerance": tolerance})

    missing = set(specs) - {r["taskId"] for r in results} - {e.split(":")[0] for e in errors}
    errors += [f"{m}: spec has no matching task" for m in sorted(missing)]
    if errors:
        print("ANSWER KEY FAILED:", *errors, sep="\n  ", file=sys.stderr)
        return 1

    out = STUDY / "answer_key" / "answer_key.csv"
    with open(out, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["taskId", "correctAnswer", "tolerance"], lineterminator="\n")
        writer.writeheader()
        writer.writerows(results)

    study_tasks = [r for r in results if not r["taskId"].startswith("practice")]
    for r in results:
        print(f"  {r['taskId']:12s} {r['correctAnswer']}")
    print(f"{len(study_tasks)} study answers + {len(results) - len(study_tasks)} practice answers, all unambiguous -> {out.relative_to(REPO)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
