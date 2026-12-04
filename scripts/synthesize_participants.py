"""Adds SIMULATED participants to the analysis tables, for a projection report only.

    python scripts/synthesize_participants.py analysis/tables/real --out analysis/tables/with_synthetic --target 24

The simulated rows are NOT data from people. They are built by resampling the real,
analysable participants: for each simulated participant, each row (one task, one hidden
interaction, one awareness statement, one questionnaire) is copied from a randomly chosen
real participant in the same condition at the same complexity level, and times and ratings
get small random noise. So the simulated people behave like the real ones did, and every
table has a `synthetic` column (1 = simulated) so they can never be mistaken for real data.

Real participants excluded from the analysis (see EXCLUDED) are dropped from every table here.
"""
from __future__ import annotations

import argparse
import csv
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
SEED = 2026

# Real sessions that are not analysed, and why (also stated in both reports).
EXCLUDED = {
    "P04": "never started: only a stale browser tab wrote to this code",
    "P05": "left on the first screen",
    "P07": "left during training",
    "P09": "left on the first screen",
    "P11": "careless responding: median task time 3.9 s (rule: under 10 s)",
    "P13": "left at the recording step",
}

LEVEL_COLUMN = {"low": "lowVersion", "medium": "medVersion", "high": "highVersion"}
ORDER_NAME = {"low": "low", "medium": "med", "high": "high"}


def jitter_time(rng, value):
    return None if pd.isna(value) else round(float(value) * float(np.exp(rng.normal(0, 0.2))), 3)


def jitter_scale(rng, value, low, high, sd):
    if pd.isna(value):
        return value
    return float(np.clip(round(float(value) + rng.normal(0, sd)), low, high))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("real", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--target", type=int, default=24, help="total participants, split evenly between conditions")
    args = parser.parse_args()
    rng = np.random.default_rng(SEED)

    tables = {name: pd.read_csv(args.real / f"{name}.csv") for name in
              ("participants", "tasks", "discoverability", "awareness", "questionnaires", "seq", "ai_responses")}
    for name, table in tables.items():
        tables[name] = table[~table.participant.isin(EXCLUDED)].assign(synthetic=0)

    real = tables["participants"]
    conditions = dict(zip(real.participant, real.condition))
    per_condition = args.target // 2

    with open(ROOT / "study/assignment/assignment.csv", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    used_codes = set(conditions)
    spare = {c: [r for r in rows if r["condition"] == c and r["participantCode"] not in used_codes] for c in ("assistant", "guide")}

    new = {name: [] for name in tables}
    for condition in ("assistant", "guide"):
        donors = [p for p, c in conditions.items() if c == condition]
        needed = per_condition - len(donors)
        for k in range(needed):
            row = spare[condition][k]
            code = "S" + row["participantCode"][1:]  # S = simulated
            order = row["order"].split("-")
            for level in ("low", "medium", "high"):
                position = order.index(ORDER_NAME[level]) + 1
                # Real donors with data at this level, and their rows.
                def rows_at(name):
                    t = tables[name]
                    t = t[(t.participant.isin(donors)) & (t.level == level)]
                    return t
                tasks = rows_at("tasks")
                if tasks.empty:
                    continue
                for slot in sorted(tasks.task_position.dropna().unique()):
                    pick = tasks[tasks.task_position == slot].sample(1, random_state=rng.integers(1e9)).iloc[0].copy()
                    pick["participant"], pick["order_position"], pick["synthetic"] = code, position, 1
                    pick["time_on_task_s"] = jitter_time(rng, pick["time_on_task_s"])
                    pick["time_to_submit_s"] = jitter_time(rng, pick["time_to_submit_s"])
                    new["tasks"].append(pick)
                disc = rows_at("discoverability")
                if not disc.empty:
                    template = disc[disc.participant == disc.participant.iloc[0]]
                    for _, slot in template.iterrows():
                        same = disc[(disc.dashboardId == slot.dashboardId) & (disc.chart_id == slot.chart_id) & (disc.interaction == slot.interaction)]
                        pick = same.sample(1, random_state=rng.integers(1e9)).iloc[0].copy()
                        pick["participant"], pick["synthetic"] = code, 1
                        pick["time_to_first_use_s"] = jitter_time(rng, pick["time_to_first_use_s"])
                        new["discoverability"].append(pick)
                aware = rows_at("awareness")
                for statement in aware.statement.unique():
                    pick = aware[aware.statement == statement].sample(1, random_state=rng.integers(1e9)).iloc[0].copy()
                    pick["participant"], pick["synthetic"] = code, 1
                    new["awareness"].append(pick)
                for name in ("seq",):
                    t = rows_at(name)
                    for slot in range(len(t[t.participant == t.participant.iloc[0]]) if not t.empty else 0):
                        pick = t.sample(1, random_state=rng.integers(1e9)).iloc[0].copy()
                        pick["participant"], pick["synthetic"] = code, 1
                        pick["seq"] = jitter_scale(rng, pick["seq"], 1, 7, 0.5)
                        new[name].append(pick)
                q = rows_at("questionnaires")
                if not q.empty:
                    pick = q.sample(1, random_state=rng.integers(1e9)).iloc[0].copy()
                    pick["participant"], pick["synthetic"] = code, 1
                    tlx = [c for c in q.columns if c.startswith("tlx_") and c != "tlx_raw"]
                    for c in tlx:
                        pick[c] = jitter_scale(rng, pick[c], 0, 100, 5)
                    pick["tlx_raw"] = round(float(np.mean([pick[c] for c in tlx])), 2)
                    for c in ("help_access", "help_needed", "help_trust"):
                        pick[c] = jitter_scale(rng, pick[c], 1, 7, 0.5)
                    new["questionnaires"].append(pick)
            person = real[real.condition == condition].sample(1, random_state=rng.integers(1e9)).iloc[0].copy()
            person["participant"], person["synthetic"] = code, 1
            if not pd.isna(person["sus"]):  # SUS moves in steps of 2.5
                person["sus"] = float(np.clip(round((person["sus"] + rng.normal(0, 5)) / 2.5) * 2.5, 0, 100))
            for c in ("comment", "switch_reason", "vs_usual"):
                if c in person:
                    person[c] = None  # free text is never copied into a simulated person
            new["participants"].append(person)

    args.out.mkdir(parents=True, exist_ok=True)
    for name, table in tables.items():
        combined = pd.concat([table, pd.DataFrame(new[name])], ignore_index=True) if new[name] else table
        combined.to_csv(args.out / f"{name}.csv", index=False)
        print(f"{name}.csv: {int((combined.synthetic == 0).sum())} real + {int((combined.synthetic == 1).sum())} simulated rows")


if __name__ == "__main__":
    main()
