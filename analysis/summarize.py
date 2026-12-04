"""Summary results for the report, from a folder of analysis tables.

    python analysis/summarize.py analysis/tables/real --exclude P04 P05 P07 P09 P11 P13
    python analysis/summarize.py analysis/tables/with_synthetic --tests

Prints JSON. Statistics use only numpy and pandas: bootstrap 95% confidence intervals
(resampling participants) and permutation tests (shuffling the condition labels across
participants), which suit small samples. --tests adds the tests; with a handful of
participants per group they are not meaningful, so the real-data report leaves them out.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

LEVELS = ["low", "medium", "high"]
RNG = np.random.default_rng(7)
N_BOOT = 5000
N_PERM = 5000


def mean_sd(series: pd.Series) -> dict:
    s = series.dropna()
    return {"mean": round(float(s.mean()), 3) if len(s) else None, "sd": round(float(s.std(ddof=1)), 3) if len(s) > 1 else None, "n": int(len(s))}


def boot_ci(values: np.ndarray) -> list:
    values = values[~np.isnan(values)]
    if len(values) < 2:
        return [None, None]
    means = RNG.choice(values, (N_BOOT, len(values))).mean(axis=1)
    return [round(float(np.percentile(means, 2.5)), 3), round(float(np.percentile(means, 97.5)), 3)]


def perm_test(table: pd.DataFrame, value: str) -> dict:
    """Assistant minus guide on one participant-level value, two-sided."""
    t = table.dropna(subset=[value])
    is_a = (t.condition == "assistant").to_numpy()
    v = t[value].to_numpy(float)
    observed = v[is_a].mean() - v[~is_a].mean()
    count = 0
    for _ in range(N_PERM):
        shuffled = RNG.permutation(is_a)
        count += abs(v[shuffled].mean() - v[~shuffled].mean()) >= abs(observed) - 1e-12
    return {"difference": round(float(observed), 3), "p": round((count + 1) / (N_PERM + 1), 4), "n_assistant": int(is_a.sum()), "n_guide": int((~is_a).sum())}


def by_condition_level(table: pd.DataFrame, value: str) -> dict:
    out = {}
    for condition in ("assistant", "guide"):
        for level in LEVELS:
            s = table[(table.condition == condition) & (table.level == level)][value]
            out[f"{condition}/{level}"] = {**mean_sd(s), "ci95": boot_ci(s.to_numpy(float))}
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("tables", type=Path)
    parser.add_argument("--exclude", nargs="*", default=[])
    parser.add_argument("--tests", action="store_true")
    args = parser.parse_args()

    read = lambda name: (lambda t: t[~t.participant.isin(args.exclude)])(pd.read_csv(args.tables / f"{name}.csv"))
    people, tasks, disc, aware, quest, seq, ai = (read(n) for n in
        ("participants", "tasks", "discoverability", "awareness", "questionnaires", "seq", "ai_responses"))
    synthetic = "synthetic" in people.columns
    result: dict = {"sample": {
        "participants": int(len(people)),
        "by_condition": people.condition.value_counts().to_dict(),
        "simulated": int(people.synthetic.sum()) if synthetic else 0,
        "age_group": people.age_group.value_counts(dropna=False).to_dict() if "age_group" in people else {},
        "gender": people.gender.value_counts(dropna=False).to_dict() if "gender" in people else {},
    }}

    # RQ1: discovery, per participant and dashboard.
    d = disc.groupby(["participant", "condition", "level"]).agg(used=("used", "mean"), used_and_aware=("used_and_aware", "mean")).reset_index()
    result["discovery_rate"] = by_condition_level(d, "used")
    result["used_and_aware_rate"] = by_condition_level(d, "used_and_aware")
    result["discovery_by_kind"] = {f"{c}/{lvl}/{k}": round(float(v), 3) for (c, lvl, k), v in
                                   disc.groupby(["condition", "level", "interaction"]).used.mean().items()}
    aw = aware.groupby(["participant", "condition", "present"]).accurate.mean().reset_index()
    result["awareness_accuracy"] = {f"{c}/{'true statements' if p else 'false statements'}": mean_sd(aw[(aw.condition == c) & (aw.present == p)].accurate)
                                    for c in ("assistant", "guide") for p in (1, 0)}

    # RQ2: learnability, per participant and dashboard.
    t = tasks[tasks.outcome != "exited"]
    per = t.groupby(["participant", "condition", "level", "order_position"]).agg(
        accuracy=("correct", "mean"), time=("time_on_task_s", "median"), skipped=("skipped", "sum")).reset_index()
    result["accuracy"] = by_condition_level(per, "accuracy")
    result["median_time_s"] = by_condition_level(per, "time")
    result["skips_total"] = {c: int(t[t.condition == c].skipped.sum()) for c in ("assistant", "guide")}
    result["by_order_position"] = {f"{c}/{pos}": {"accuracy": mean_sd(per[(per.condition == c) & (per.order_position == pos)].accuracy),
                                                  "time": mean_sd(per[(per.condition == c) & (per.order_position == pos)].time)}
                                   for c in ("assistant", "guide") for pos in (1, 2, 3)}
    result["help_source"] = {c: t[t.condition == c].help_source.value_counts().to_dict() for c in ("assistant", "guide")}

    # Ratings.
    result["seq"] = by_condition_level(seq, "seq")
    result["tlx_raw"] = by_condition_level(quest, "tlx_raw")
    result["sus"] = {c: mean_sd(people[people.condition == c].sus) for c in ("assistant", "guide")}

    # The assistant (real requests only; simulated people make none).
    real_ai = ai[ai.synthetic == 0] if "synthetic" in ai.columns else ai
    result["ai"] = {"requests": int(len(real_ai)), "by_status": real_ai.status.value_counts().to_dict(),
                    "by_modality": real_ai.modality.value_counts().to_dict(),
                    "participants_asking": int(real_ai.participant.nunique()),
                    "median_latency_ms": float(real_ai.latency_ms.median()) if len(real_ai) else None}

    if args.tests:
        pp = d.pivot_table(index=["participant", "condition"], columns="level", values="used").reset_index()
        pp["overall"] = pp[LEVELS].mean(axis=1)
        pp["high_minus_low"] = pp["high"] - pp["low"]
        acc = per.groupby(["participant", "condition"]).accuracy.mean().reset_index()
        tm = per.groupby(["participant", "condition"]).time.mean().reset_index()
        result["tests"] = {
            "discovery_overall": perm_test(pp, "overall"),
            **{f"discovery_{lvl}": perm_test(pp, lvl) for lvl in LEVELS},
            "discovery_gap_growth (high minus low)": perm_test(pp, "high_minus_low"),
            "accuracy_overall": perm_test(acc, "accuracy"),
            "median_time_overall": perm_test(tm, "time"),
            "sus": perm_test(people, "sus"),
        }
    print(json.dumps(result, indent=1))


if __name__ == "__main__":
    main()
