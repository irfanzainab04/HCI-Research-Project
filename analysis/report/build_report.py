"""Builds the Result Compilation Report (HTML, then PDF through headless Chrome).

    python analysis/report/build_report.py analysis/tables/real analysis/report_out \
        --exclude P04 P05 P07 P09 P11 P13 P15 P21

Reads results.json and figures/ from report_out (made by analysis/report_results.py),
fills the appendix tables into report_template.html, and writes report.html and
Result_Compilation_Report.pdf into report_out. Output stays local (gitignored).
"""
from __future__ import annotations

import argparse
import html
import shutil
import subprocess
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
CHROME = [r"C:\Program Files\Google\Chrome\Application\chrome.exe",
          r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"]


def table(df: pd.DataFrame, cls: str = "") -> str:
    head = "".join(f"<th>{html.escape(str(c))}</th>" for c in df.columns)
    rows = "".join("<tr>" + "".join(f"<td>{html.escape('' if pd.isna(v) else str(v))}</td>" for v in r) + "</tr>"
                   for r in df.itertuples(index=False))
    return f'<table class="{cls}"><thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table>'


def participants_table(tables: Path, exclude: list[str]) -> str:
    people = pd.read_csv(tables / "participants.csv")
    tasks = pd.read_csv(tables / "tasks.csv")
    disc = pd.read_csv(tables / "discoverability.csv")
    ai = pd.read_csv(tables / "ai_responses.csv")
    out = []
    for _, p in people[~people.participant.isin(exclude)].sort_values("participant").iterrows():
        code = p.participant
        t, d = tasks[tasks.participant == code], disc[disc.participant == code]
        status = "excluded" if code in exclude else "analysed"
        used = {lvl: f"{int(g.used.sum())}/{len(g)}" for lvl, g in d.groupby("level")}
        out.append({
            "Code": code, "Condition": p.condition,
            "Tasks correct": f"{int(t.correct.sum())}/{len(t)}" if len(t) else "–",
            "Skipped": int(t.skipped.sum()) if len(t) else "–",
            "Median s/task": int(t[t.interrupted == 0].time_on_task_s.median()) if len(t) else "–",
            "Hidden used L/M/H": " · ".join(used.get(l, "–") for l in ("low", "medium", "high")) if len(d) else "–",
            "AI questions": int((ai.participant == code).sum()) if p.condition == "assistant" else "n/a",
            "Guide in tasks": int(((t.help_source == "guide") | (t.help_source == "both")).sum()) if len(t) else "–",
            "SUS": "" if pd.isna(p.get("sus")) else f"{p.sus:.1f}",
        })
    return table(pd.DataFrame(out), "small")


def tasks_table(tables: Path, exclude: list[str]) -> str:
    t = pd.read_csv(tables / "tasks.csv")
    t = t[~t.participant.isin(exclude)]
    g = t.groupby(["taskId", "level", "task_type", "prompt"]).agg(n=("correct", "size"), correct=("correct", "sum"),
                                                                 skipped=("skipped", "sum"), median_s=("time_on_task_s", "median")).reset_index()
    g["accuracy"] = (g.correct / g.n).map("{:.0%}".format)
    g["median_s"] = g.median_s.round(0).astype(int)
    order = {"low": 0, "medium": 1, "high": 2}
    g = g.sort_values(["level", "taskId"], key=lambda s: s.map(order) if s.name == "level" else s)
    g = g[["taskId", "level", "task_type", "prompt", "n", "accuracy", "skipped", "median_s"]]
    g.columns = ["Task", "Level", "Type", "Prompt", "n", "Accuracy", "Skipped", "Median s"]
    return table(g, "small")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("tables", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--exclude", nargs="*", default=[])
    args = ap.parse_args()
    page = (HERE / "report_template.html").read_text(encoding="utf-8")
    page = page.replace("{{PARTICIPANTS_TABLE}}", participants_table(args.tables, args.exclude))
    page = page.replace("{{TASKS_TABLE}}", tasks_table(args.tables, args.exclude))
    out_html = args.out / "report.html"
    out_html.write_text(page, encoding="utf-8")
    chrome = next((c for c in CHROME if Path(c).exists()), None) or shutil.which("chrome")
    pdf = args.out / "Result_Compilation_Report.pdf"
    subprocess.run([chrome, "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
                    f"--print-to-pdf={pdf.resolve()}", out_html.resolve().as_uri()], check=True, capture_output=True)
    print(f"wrote {out_html} and {pdf}")


if __name__ == "__main__":
    main()
