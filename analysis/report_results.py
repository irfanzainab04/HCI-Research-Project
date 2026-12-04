"""Results and figures for the Result Compilation Report.

    python analysis/report_results.py analysis/tables/real --out analysis/report_out \
        --exclude P04 P05 P07 P09 P11 P13 P15 P21

Writes results.json (every number quoted in the report) and figures/*.png.
Statistics use participants as the unit: bootstrap 95% CIs and two-sided
permutation tests on the condition label, as in analysis/summarize.py.
Tasks flagged `interrupted` (over 10 minutes) are left out of time measures only.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

LEVELS = ["low", "medium", "high"]
LEVEL_LABEL = {"low": "Low\n(1 hidden)", "medium": "Medium\n(8 hidden)", "high": "High\n(18 hidden)"}
CONDS = ["guide", "assistant"]
COND_LABEL = {"guide": "Guide only", "assistant": "Guide + AI assistant"}
COLOR = {"assistant": "#257de0", "guide": "#f47230"}   # categorical slots 1 and 2 (validated palette)
TEXT, TEXT2, GRID = "#191919", "#666666", "#e6e6e6"
RNG = np.random.default_rng(7)
N = 5000

plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 9, "axes.edgecolor": TEXT2, "axes.labelcolor": TEXT,
    "xtick.color": TEXT2, "ytick.color": TEXT2, "axes.spines.top": False, "axes.spines.right": False,
    "axes.grid": True, "axes.grid.axis": "y", "grid.color": GRID, "grid.linewidth": 0.8, "axes.axisbelow": True,
    "legend.frameon": False, "figure.dpi": 200, "savefig.bbox": "tight", "text.color": TEXT,
})


def r(x, d=3):
    return None if x is None or (isinstance(x, float) and np.isnan(x)) else round(float(x), d)


def boot_ci(v):
    v = np.asarray(v, float)
    v = v[~np.isnan(v)]
    if len(v) < 2:
        return [None, None]
    m = RNG.choice(v, (N, len(v))).mean(axis=1)
    return [r(np.percentile(m, 2.5)), r(np.percentile(m, 97.5))]


def summary(v):
    v = pd.Series(v, dtype=float).dropna()
    return {"mean": r(v.mean()) if len(v) else None, "sd": r(v.std(ddof=1)) if len(v) > 1 else None,
            "median": r(v.median()) if len(v) else None, "n": int(len(v)), "ci95": boot_ci(v)}


def perm(table, value):
    t = table.dropna(subset=[value])
    a = (t.condition == "assistant").to_numpy()
    v = t[value].to_numpy(float)
    obs = v[a].mean() - v[~a].mean()
    hits = sum(abs(v[s].mean() - v[~s].mean()) >= abs(obs) - 1e-12 for s in (RNG.permutation(a) for _ in range(N)))
    pooled = np.sqrt(((a.sum() - 1) * v[a].var(ddof=1) + ((~a).sum() - 1) * v[~a].var(ddof=1)) / (len(v) - 2))
    return {"assistant_minus_guide": r(obs), "p": r((hits + 1) / (N + 1), 4), "hedges_g": r(obs / pooled * (1 - 3 / (4 * len(v) - 9))) if pooled else None,
            "n_assistant": int(a.sum()), "n_guide": int((~a).sum())}


def by_cl(df, value):
    return {f"{c}/{lvl}": summary(df[(df.condition == c) & (df.level == lvl)][value]) for c in CONDS for lvl in LEVELS}


def save(fig, out, name):
    fig.savefig(out / "figures" / f"{name}.png", facecolor="white")
    plt.close(fig)


def dot_ci(ax, stats, ylabel, ylim=None, fmt="{:.0%}"):
    """Means with 95% CI per level, one series per condition, plus participant points."""
    x = np.arange(len(LEVELS))
    for i, c in enumerate(CONDS):
        off = (i - 0.5) * 0.28
        for j, lvl in enumerate(LEVELS):
            s = stats["summary"][f"{c}/{lvl}"]
            pts = stats["points"][(c, lvl)]
            ax.scatter(np.full(len(pts), j + off) + RNG.uniform(-0.04, 0.04, len(pts)), pts, s=14, color=COLOR[c], alpha=0.30, linewidths=0, zorder=2)
            if s["mean"] is None:
                continue
            lo, hi = s["ci95"]
            if lo is not None:
                ax.vlines(j + off, lo, hi, color=COLOR[c], lw=2, zorder=3)
            ax.scatter(j + off, s["mean"], s=56, color=COLOR[c], edgecolor="white", linewidth=2, zorder=4, label=COND_LABEL[c] if j == 0 else None)
            ax.annotate(fmt.format(s["mean"]), (j + off, s["mean"]), xytext=(9 if i else -9, 0), textcoords="offset points",
                        ha="left" if i else "right", va="center", fontsize=7.5, color=TEXT)
    ax.set_xticks(x, [LEVEL_LABEL[l] for l in LEVELS])
    ax.set_xlabel("Dashboard complexity (hidden interaction instances)")
    ax.set_ylabel(ylabel)
    if ylim:
        ax.set_ylim(*ylim)
    ax.legend(loc="upper right", fontsize=8)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("tables", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--exclude", nargs="*", default=[])
    args = ap.parse_args()
    (args.out / "figures").mkdir(parents=True, exist_ok=True)
    rd = lambda n: pd.read_csv(args.tables / f"{n}.csv")
    allp = rd("participants")
    keep = lambda t: t[~t.participant.isin(args.exclude)].copy()
    people, tasks, disc, aware, quest, seq, ai, qual = (keep(rd(n)) for n in
        ("participants", "tasks", "discoverability", "awareness", "questionnaires", "seq", "ai_responses", "qualitative"))
    lvl_of = tasks.drop_duplicates(["participant", "dashboardId"]).set_index(["participant", "dashboardId"]).level
    R: dict = {}

    # ---- Sample -------------------------------------------------------------
    R["recruited"] = {"total": int(len(allp)), "by_condition": allp.condition.value_counts().to_dict(),
                      "excluded": args.exclude}
    R["sample"] = {"n": int(len(people)), "by_condition": people.condition.value_counts().to_dict(),
                   "age_group": people.age_group.value_counts(dropna=False).to_dict(),
                   "gender": people.gender.value_counts(dropna=False).to_dict(),
                   "experience_means": {c: {k: r(people[people.condition == c][k].mean(), 2) for k in
                                            ("vis_experience", "dashboard_experience", "ai_chat_use", "ai_voice_use")} for c in CONDS},
                   "tasks_analysed": int(len(tasks)), "dashboard_sessions": int(tasks.groupby(["participant", "dashboardId"]).ngroups)}

    # ---- Effectiveness: completion, accuracy, errors -------------------------
    per = tasks.groupby(["participant", "condition", "level", "order_position"]).agg(
        accuracy=("correct", "mean"), completion=("skipped", lambda s: 1 - s.mean()),
        error_rate=("outcome", lambda s: (s == "incorrect").mean())).reset_index()
    timed = tasks[tasks.interrupted == 0]
    per_t = timed.groupby(["participant", "condition", "level", "order_position"]).time_on_task_s.median().rename("time").reset_index()
    per = per.merge(per_t, how="left")
    R["outcomes"] = {f"{c}/{lvl}": tasks[(tasks.condition == c) & (tasks.level == lvl)].outcome.value_counts().to_dict() for c in CONDS for lvl in LEVELS}
    R["outcomes_total"] = {c: tasks[tasks.condition == c].outcome.value_counts().to_dict() for c in CONDS}
    for m in ("accuracy", "completion", "error_rate", "time"):
        R[m] = by_cl(per, m)
        R[m + "_overall"] = {c: summary(per[per.condition == c].groupby("participant")[m].mean()) for c in CONDS}
    R["interrupted_tasks"] = tasks[tasks.interrupted == 1][["participant", "taskId", "time_on_task_s"]].to_dict("records")
    R["by_order_position"] = {f"{c}/{p}": {"accuracy": summary(per[(per.condition == c) & (per.order_position == p)].accuracy),
                                           "time": summary(per[(per.condition == c) & (per.order_position == p)].time)} for c in CONDS for p in (1, 2, 3)}
    tk = tasks.groupby(["taskId", "level", "task_type", "prompt"]).agg(n=("correct", "size"), accuracy=("correct", "mean"),
                                                                      skipped=("skipped", "sum"), median_time=("time_on_task_s", "median")).reset_index()
    R["by_task"] = tk.sort_values("accuracy").round(3).to_dict("records")
    R["by_task_type"] = {f"{c}/{t}": summary(tasks[(tasks.condition == c) & (tasks.task_type == t)].correct)
                         for c in CONDS for t in sorted(tasks.task_type.dropna().unique())}
    # Filter tasks: how many wrong answers were only a wrong day in the date range
    # (the date input pre-fills today's day of the month), re-scored at month level.
    f = tasks[tasks.task_type == "apply_filter"].copy()

    def month_ok(ans):
        try:
            s = json.loads(ans)
        except (TypeError, ValueError):
            return False
        dates = s.get(next((k for k in s if k.endswith("date")), ""), None)
        others = [v for k, v in s.items() if not k.endswith("date")]
        return bool(dates) and len(dates) == 2 and all(dates) and dates[0][5:7] == "04" and dates[1][5:7] == "06" and any(others)

    f["date_only_slip"] = (f.outcome == "incorrect") & f.answer.apply(month_ok) & f.taskId.str.contains("_t2") & ~f.taskId.str.startswith("low")
    f["no_filter_set"] = (f.outcome == "incorrect") & f.answer.fillna("").str.match(r'^\{("[a-z_]+": null(, )?)+\}$')
    R["filter_task_errors"] = {"incorrect": int((f.outcome == "incorrect").sum()), "date_day_slip": int(f.date_only_slip.sum()),
                               "nothing_set": int(f.no_filter_set.sum()),
                               "accuracy_strict": {c: r(f[f.condition == c].correct.mean()) for c in CONDS},
                               "accuracy_month_level": {c: r((f[f.condition == c].correct | f[f.condition == c].date_only_slip).mean()) for c in CONDS}}
    R["help_source"] = {c: tasks[tasks.condition == c].help_source.value_counts().to_dict() for c in CONDS}
    a_t = tasks[tasks.condition == "assistant"]
    R["assistant_accuracy_when_asked"] = {"asked": summary(a_t[a_t.n_assistant_requests > 0].correct),
                                          "not_asked": summary(a_t[a_t.n_assistant_requests == 0].correct)}

    # ---- RQ1 discovery -------------------------------------------------------
    d = disc.groupby(["participant", "condition", "level"]).agg(used=("used", "mean"), used_and_aware=("used_and_aware", "mean"),
                                                                n_used=("used", "sum"), n=("used", "size")).reset_index()
    R["discovery"] = by_cl(d, "used")
    R["discovery_used_and_aware"] = by_cl(d, "used_and_aware")
    R["discovery_by_kind"] = {f"{c}/{k}": r(v) for (c, k), v in disc.groupby(["condition", "interaction"]).used.mean().items()}
    R["discovery_by_kind_n"] = disc.groupby("interaction").size().to_dict()
    R["time_to_first_use_s"] = {f"{c}/{k}": r(v, 1) for (c, k), v in disc[disc.used == 1].groupby(["condition", "interaction"]).time_to_first_use_s.median().items()}
    aw = aware.groupby(["participant", "condition", "present"]).accurate.mean().reset_index()
    R["awareness_accuracy"] = {f"{c}/{'present' if p else 'absent'}": summary(aw[(aw.condition == c) & (aw.present == p)].accurate) for c in CONDS for p in (1, 0)}
    R["awareness_by_statement"] = {f"{c}/{s}": aware[(aware.condition == c) & (aware.statement == s)].answer.value_counts().to_dict()
                                   for c in CONDS for s in sorted(aware.statement.unique())}
    # link between discovery and accuracy, per dashboard session
    link = d.merge(per[["participant", "level", "accuracy"]], on=["participant", "level"])
    R["discovery_accuracy_spearman"] = r(link[["used", "accuracy"]].corr(method="spearman").iloc[0, 1])

    # ---- Satisfaction and workload ------------------------------------------
    R["sus"] = {c: summary(people[people.condition == c].sus) for c in CONDS}
    R["sus_by_participant"] = people[["participant", "condition", "sus"]].dropna().to_dict("records")
    R["seq"] = by_cl(seq, "seq")
    R["tlx_raw"] = by_cl(quest, "tlx_raw")
    R["tlx_items"] = {f"{c}/{i}": r(quest[quest.condition == c][i].mean(), 1) for c in CONDS for i in
                      ("tlx_mental", "tlx_physical", "tlx_temporal", "tlx_performance", "tlx_effort", "tlx_frustration")}
    R["help_items"] = {f"{c}/{i}": summary(quest[quest.condition == c][i]) for c in CONDS for i in ("help_access", "help_needed", "help_trust")}
    R["modality_preference"] = people[people.condition == "assistant"].get("modality", pd.Series(dtype=str)).value_counts().to_dict()

    # ---- Assistant -----------------------------------------------------------
    study_ai = ai[ai.dashboardId != "practice"]
    R["ai"] = {"requests_all": int(len(ai)), "requests_study": int(len(study_ai)), "requests_practice": int((ai.dashboardId == "practice").sum()),
               "by_status": study_ai.status.value_counts().to_dict(), "by_modality_all": ai.modality.value_counts().to_dict(),
               "per_participant": ai.groupby("participant").size().to_dict(),
               "latency_ms": summary(ai.latency_ms), "pasted_task_prompt": int((study_ai.question.str.strip().str.lower() == study_ai.task_prompt.str.strip().str.lower()).sum())}
    voice = qual[qual.kind == "voice"]
    R["voice"] = {"attempts": int(len(voice)), "recognised": int((voice.text != "(nothing recognised)").sum()),
                  "by_participant": voice.groupby("participant").size().to_dict(),
                  "errors": int((qual.kind == "ai_error").sum())}

    # ---- Tests ---------------------------------------------------------------
    pp = d.pivot_table(index=["participant", "condition"], columns="level", values="used").reset_index()
    pp["overall"] = pp[LEVELS].mean(axis=1)
    pp["high_minus_low"] = pp["high"] - pp["low"]
    pa = per.groupby(["participant", "condition"]).agg(accuracy=("accuracy", "mean"), time=("time", "mean"), completion=("completion", "mean")).reset_index()
    tl = quest.groupby(["participant", "condition"]).tlx_raw.mean().reset_index()
    R["tests"] = {"discovery_overall": perm(pp, "overall"), **{f"discovery_{l}": perm(pp, l) for l in LEVELS},
                  "discovery_gap_high_minus_low": perm(pp, "high_minus_low"),
                  "accuracy_overall": perm(pa, "accuracy"), "completion_overall": perm(pa, "completion"),
                  "time_overall": perm(pa, "time"), "sus": perm(people, "sus"), "tlx_raw": perm(tl, "tlx_raw")}
    # complexity effect regardless of condition (within participants)
    R["complexity_effect"] = {m: {lvl: summary(per[per.level == lvl][m]) for lvl in LEVELS} for m in ("accuracy", "time")}
    R["complexity_effect"]["discovery"] = {lvl: summary(d[d.level == lvl].used) for lvl in LEVELS}

    (args.out / "results.json").write_text(json.dumps(R, indent=1, default=str), encoding="utf-8")

    # ---- Figures -------------------------------------------------------------
    pts = lambda df, m: {(c, l): df[(df.condition == c) & (df.level == l)][m].dropna().to_numpy() for c in CONDS for l in LEVELS}

    fig, ax = plt.subplots(figsize=(6.2, 3.6))
    dot_ci(ax, {"summary": R["discovery"], "points": pts(d, "used")}, "Hidden interactions used (share)", (-0.04, 1.08))
    ax.set_title("Figure 5. Discovery of hidden interactions", loc="left", fontsize=10, fontweight="bold")
    save(fig, args.out, "fig1_discovery")

    fig, ax = plt.subplots(figsize=(6.2, 3.6))
    dot_ci(ax, {"summary": R["accuracy"], "points": pts(per, "accuracy")}, "Tasks answered correctly (share)", (-0.04, 1.08))
    ax.set_title("Figure 2. Task accuracy", loc="left", fontsize=10, fontweight="bold")
    save(fig, args.out, "fig2_accuracy")

    fig, ax = plt.subplots(figsize=(6.2, 3.6))
    dot_ci(ax, {"summary": R["time"], "points": pts(per, "time")}, "Median time per task (s)", (0, None), fmt="{:.0f} s")
    ax.set_title("Figure 4. Time on task", loc="left", fontsize=10, fontweight="bold")
    save(fig, args.out, "fig3_time")

    # outcomes stacked
    fig, ax = plt.subplots(figsize=(6.2, 3.0))
    cats = [("correct", "#00b894", "Correct"), ("incorrect", "#ec4647", "Incorrect"), ("not_solved", "#bdbdbd", "Skipped")]
    rows = [(c, l) for l in LEVELS for c in CONDS]
    y = np.arange(len(rows))[::-1]
    for (c, l), yy in zip(rows, y):
        counts = R["outcomes"][f"{c}/{l}"]
        tot = sum(counts.values()) or 1
        left = 0
        for k, col, lab in cats:
            w = counts.get(k, 0) / tot
            ax.barh(yy, w, left=left, color=col, height=0.7, edgecolor="white", linewidth=2, label=lab if (c, l) == rows[0] else None)
            if w >= 0.08:
                ax.text(left + w / 2, yy, f"{w:.0%}", ha="center", va="center", fontsize=7.5, color="white" if k != "not_solved" else TEXT)
            left += w
        ax.text(1.01, yy, f"n={tot}", va="center", fontsize=7, color=TEXT2)
    ax.set_yticks(y, [f"{l.capitalize()} · {COND_LABEL[c]}" for c, l in rows])
    ax.set_xlim(0, 1)
    ax.xaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(1))
    ax.grid(False)
    ax.legend(ncol=3, loc="lower center", bbox_to_anchor=(0.5, 1.0), fontsize=8)
    ax.set_title("Figure 1. Task outcomes by condition and complexity", loc="left", fontsize=10, fontweight="bold", pad=22)
    save(fig, args.out, "fig4_outcomes")

    # learning over order position
    fig, axs = plt.subplots(1, 2, figsize=(6.6, 2.8))
    for ax, m, lab, fmt in ((axs[0], "accuracy", "Accuracy", "{:.0%}"), (axs[1], "time", "Median time per task (s)", "{:.0f}")):
        for c in CONDS:
            vals = [R["by_order_position"][f"{c}/{p}"][m]["mean"] for p in (1, 2, 3)]
            ax.plot([1, 2, 3], vals, color=COLOR[c], lw=2, marker="o", ms=6, markeredgecolor="white", markeredgewidth=1.5, label=COND_LABEL[c])
            ax.annotate(fmt.format(vals[-1]), (3, vals[-1]), xytext=(6, 0), textcoords="offset points", va="center", fontsize=7.5)
        ax.set_xticks([1, 2, 3], ["1st", "2nd", "3rd"])
        ax.set_xlabel("Dashboard order in session")
        ax.set_ylabel(lab)
        ax.set_xlim(0.7, 3.4)
    axs[0].set_ylim(0, 1)
    axs[1].set_ylim(0, 60)
    axs[0].legend(fontsize=7.5, loc="lower left")
    fig.suptitle("Figure 7. Change across the three dashboards (learnability)", x=0.02, ha="left", fontsize=10, fontweight="bold")
    fig.tight_layout()
    save(fig, args.out, "fig5_order")

    # SUS strip
    fig, ax = plt.subplots(figsize=(6.2, 2.4))
    for i, c in enumerate(CONDS):
        v = people[people.condition == c].sus.dropna()
        ax.scatter(v, np.full(len(v), i) + RNG.uniform(-0.12, 0.12, len(v)), s=26, color=COLOR[c], alpha=0.55, linewidths=0)
        ax.scatter(v.mean(), i, marker="|", s=500, color=TEXT, linewidths=2)
        ax.annotate(f"mean {v.mean():.1f}", (v.mean(), i), xytext=(0, 13), textcoords="offset points", ha="center", fontsize=7.5)
    ax.axvline(68, color=TEXT2, lw=1, ls="--")
    ax.text(68.5, 1.45, "68 = average usability", fontsize=7, color=TEXT2)
    ax.set_yticks([0, 1], [COND_LABEL[c] for c in CONDS])
    ax.set_ylim(-0.5, 1.7)
    ax.set_xlim(0, 100)
    ax.set_xlabel("System Usability Scale score (0–100)")
    ax.grid(axis="x", color=GRID)
    ax.grid(axis="y", visible=False)
    ax.set_title("Figure 8. Satisfaction (SUS), one dot per participant", loc="left", fontsize=10, fontweight="bold")
    save(fig, args.out, "fig6_sus")

    # SEQ and TLX
    fig, axs = plt.subplots(1, 2, figsize=(6.6, 2.8))
    for ax, key, df, lab, lim in ((axs[0], "seq", seq, "Single Ease Question (1–7)", (1, 7.4)), (axs[1], "tlx_raw", quest, "Raw NASA-TLX (0–100)", (0, 60))):
        x = np.arange(3)
        for i, c in enumerate(CONDS):
            means = [R[key][f"{c}/{l}"]["mean"] for l in LEVELS]
            cis = [R[key][f"{c}/{l}"]["ci95"] for l in LEVELS]
            ax.bar(x + (i - 0.5) * 0.36, means, 0.34, color=COLOR[c], label=COND_LABEL[c], edgecolor="white", linewidth=2)
            for xx, m, (lo, hi) in zip(x + (i - 0.5) * 0.36, means, cis):
                if lo is not None:
                    ax.vlines(xx, lo, hi, color=TEXT, lw=1)
        ax.set_xticks(x, ["Low", "Medium", "High"])
        ax.set_ylabel(lab)
        ax.set_ylim(*lim)
    axs[0].legend(fontsize=7.5, loc="upper right")
    fig.suptitle("Figure 9. Perceived ease (SEQ) and workload (NASA-TLX) by complexity", x=0.02, ha="left", fontsize=10, fontweight="bold")
    fig.tight_layout()
    save(fig, args.out, "fig7_seq_tlx")

    # discovery by kind
    kinds = ["extra_tooltip", "cross_filter", "table_filter", "multi_select", "drilldown", "column_sort", "legend_toggle", "show_records"]
    names = {"extra_tooltip": "Hover for extra details", "cross_filter": "Click chart to filter others", "table_filter": "Click table row to filter",
             "multi_select": "Ctrl+click several", "drilldown": "Click to drill down", "column_sort": "Sort list by column",
             "legend_toggle": "Click legend to hide series", "show_records": "Right-click to list records"}
    kinds = [k for k in kinds if f"guide/{k}" in R["discovery_by_kind"] or f"assistant/{k}" in R["discovery_by_kind"]]
    fig, ax = plt.subplots(figsize=(6.2, 3.4))
    yk = np.arange(len(kinds))[::-1]
    for i, c in enumerate(CONDS):
        vals = [R["discovery_by_kind"].get(f"{c}/{k}", 0) or 0 for k in kinds]
        ax.barh(yk + (0.5 - i) * 0.36, vals, 0.34, color=COLOR[c], label=COND_LABEL[c], edgecolor="white", linewidth=1.5)
        for yy, v in zip(yk + (0.5 - i) * 0.36, vals):
            ax.text(v + 0.01, yy, f"{v:.0%}", va="center", fontsize=7)
    ax.set_yticks(yk, [f"{names[k]} (n={R['discovery_by_kind_n'][k]})" for k in kinds])
    ax.set_xlim(0, 1.1)
    ax.xaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(1))
    ax.grid(axis="x", color=GRID)
    ax.grid(axis="y", visible=False)
    ax.legend(fontsize=7.5, loc="lower right")
    ax.set_title("Figure 6. Share of hidden interactions used, by kind", loc="left", fontsize=10, fontweight="bold")
    save(fig, args.out, "fig8_kinds")

    # hardest tasks
    tk2 = tk.sort_values(["accuracy", "level"]).head(10)
    fig, ax = plt.subplots(figsize=(6.6, 3.6))
    yy = np.arange(len(tk2))[::-1]
    ax.barh(yy, tk2.accuracy, color="#6a4ce2", height=0.6)
    for y_, a, n in zip(yy, tk2.accuracy, tk2.n):
        ax.text(a + 0.01, y_, f"{a:.0%} (n={n})", va="center", fontsize=7)
    lab = [f"{t.split('_t')[0]} · {p[:58] + ('…' if len(p) > 58 else '')}" for t, p in zip(tk2.taskId, tk2.prompt)]
    ax.set_yticks(yy, lab, fontsize=7)
    ax.set_xlim(0, 1)
    ax.xaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(1))
    ax.grid(axis="x", color=GRID)
    ax.grid(axis="y", visible=False)
    ax.set_title("Figure 3. The ten hardest tasks (both conditions)", loc="left", fontsize=10, fontweight="bold")
    save(fig, args.out, "fig9_hard_tasks")
    print(f"wrote {args.out / 'results.json'} and {len(list((args.out / 'figures').glob('*.png')))} figures")


if __name__ == "__main__":
    main()
