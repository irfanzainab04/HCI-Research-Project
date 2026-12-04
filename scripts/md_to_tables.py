"""Rebuilds the analysis tables from the readable Markdown reports, when the raw logs are gone.

    python scripts/md_to_tables.py logs/ --out analysis/tables/real/

Reads logs/P*.md (made by log_report.py) and writes the same CSV tables as
logs_to_tables.py, with the columns analysis/summarize.py needs: participants.csv,
tasks.csv, discoverability.csv, awareness.csv, questionnaires.csv, seq.csv and
ai_responses.csv. Plus qualitative.csv: every AI question and spoken request.

The reports lose some detail (hover runs are merged, AI text is cut at 400 characters,
times are whole seconds), so prefer logs_to_tables.py whenever the .jsonl files exist.
If a code was reused for a second run, only the first run (up to the first
"Session finished") is read.
"""
from __future__ import annotations

import argparse
import re
from pathlib import Path

import pandas as pd

from logs_to_tables import TLX_ITEMS, Study, hidden_interactions, sus_score

LINE = re.compile(r"^- `(-?)(\d+):(\d\d):(\d\d)` (.*)$")
DASH = re.compile(r"^## (.+?) \((?:(\w+), \w+|practice)\)$")
TASK = re.compile(r"^### Task (\d+): (.*)$")
CHART = r"“([^”]+)”"
INTERRUPTED_S = 600  # a task over 10 minutes means the participant stepped away; left out of time measures


def clock(sign: str, h: str, m: str, s: str) -> int:
    total = int(h) * 3600 + int(m) * 60 + int(s)
    return -total if sign else total


def duration_s(text: str) -> int:
    m = re.match(r"(?:(\d+) min )?(\d+) s", text)
    return int(m.group(1) or 0) * 60 + int(m.group(2))


def answers(text: str) -> dict:
    """'a 1, b Yes, c' -> {'a': '1', 'b': 'Yes', 'c': ''}"""
    out = {}
    for part in [p for p in text.split(", ") if p.strip()]:
        key, _, value = part.strip().partition(" ")
        out[key] = value
    return out


def number(value: str):
    try:
        return float(value)
    except ValueError:
        return value


def parse(path: Path, study: Study) -> dict:
    lines = path.read_text(encoding="utf-8").splitlines()
    head = re.match(r"# (\w+) — (\w+) condition", lines[0])
    order = re.search(r"order (\S+); low (\w+), medium (\w+), high (\w+)", "\n".join(lines[:6]))
    versions = {"low": order.group(2), "med": order.group(3), "high": order.group(4)}
    p = {"participant": head.group(1), "condition": head.group(2),
         "sequence": [versions[x] for x in order.group(1).split("-")], "events": []}
    title_to_id = {c["title"]: did for did, c in study.configs.items()}
    dash, task = None, None
    open_task = {}  # a task whose section was interrupted (e.g. by the guide tab) and has no outcome yet
    for line in lines:
        if line.startswith("## Hidden interactions found"):
            break
        if (m := DASH.match(line)):
            dash = m.group(2) or "practice"
            dash = dash if dash in study.configs else title_to_id.get(m.group(1), dash)
            task = open_task.get(dash)
            continue
        if line.startswith("## "):
            dash, task = None, None
            continue
        if (m := TASK.match(line)):
            task = (int(m.group(1)), m.group(2))
            open_task[dash] = task
            continue
        if (m := LINE.match(line)):
            if task is None and dash not in (None, "practice") and re.match(r"(✅|❌|⏭|⏱)", m.group(5)):
                task = (0, None)  # a reload lost this task's heading; resolved by elimination in build()
            p["events"].append({"t": clock(*m.groups()[:4]), "dash": dash, "task": task, "text": m.group(5)})
            if re.match(r"(✅|❌|⏭|⏱)", m.group(5)):
                open_task.pop(dash, None)
            if m.group(5) == "Session finished":
                break  # a reused code: keep the first run only
    return p


def chart_ids(dash: str, study: Study) -> dict:
    return {c["title"]: c["id"] for c in study.configs[dash]["charts"]}


def uses(kind: str, chart_id: str, text: str, titles: dict) -> bool:
    """The Markdown equivalent of logs_to_tables.is_use."""
    charts = [titles.get(t) for t in re.findall(CHART, text)]
    if chart_id not in charts:
        return False
    if kind == "extra_tooltip":
        return text.startswith("Hovered ")
    if kind in ("cross_filter", "table_filter"):
        return text.startswith(("Selected ", "Switched selection to ")) and "filters the other charts" in text
    if kind == "multi_select":
        return text.startswith("Selected ") and "(Ctrl+click)" in text
    if kind == "drilldown":
        return text.startswith("Drilled down in ")
    if kind == "column_sort":
        return text.startswith("Sorted the list in ")
    if kind == "legend_toggle":
        return text.startswith("Clicked the legend of ")
    if kind == "show_records":
        return text.startswith("Right-clicked ")
    raise ValueError(kind)


def build(log_dir: Path, study: Study) -> dict[str, pd.DataFrame]:
    rows = {k: [] for k in ("participants", "tasks", "discoverability", "awareness", "questionnaires", "seq", "ai_responses", "qualitative")}
    prompts = {(t["taskId"].rsplit("_t", 1)[0], t["prompt"]): t for t in study.tasks.values()}
    for path in sorted(log_dir.glob("P*.md")):
        p = parse(path, study)
        code, cond, ev = p["participant"], p["condition"], p["events"]
        person = {"participant": code, "condition": cond,
                  "finished": int(any(e["text"] == "Session finished" for e in ev)),
                  "exited": int(any("Left the session early" in e["text"] for e in ev))}
        awareness = {}
        for e in ev:
            m = re.match(r"📝 \*\*(\w+)\*\*: ?(.*)$", e["text"])
            if not m:
                continue
            inst, resp = m.group(1), answers(m.group(2))
            if inst in ("background", "modality_preference", "reflection"):
                person.update(resp)
            elif inst == "SUS":
                person["sus"] = sus_score({k: int(v) for k, v in resp.items()})
                person.update({k: int(v) for k, v in resp.items()})
            elif inst == "awareness" and e["dash"] in study.configs:
                awareness[e["dash"]] = resp
            elif inst in ("SEQ", "after_dashboard") and e["dash"] not in (None, "practice"):
                base = {"participant": code, "condition": cond, "dashboardId": e["dash"], "level": study.level(e["dash"])}
                if inst == "SEQ":
                    rows["seq"].append({**base, "task_position": e["task"][0] if e["task"] else None, "seq": int(resp["seq"])})
                else:
                    r = {**base, **{k: number(v) for k, v in resp.items()}}
                    r["tlx_raw"] = sum(r[i] for i in TLX_ITEMS) / len(TLX_ITEMS)
                    rows["questionnaires"].append(r)
        rows["participants"].append(person)

        # Tasks: the events under each '### Task' heading.
        tasks = {}
        for e in ev:
            if e["task"] and e["dash"] not in (None, "practice"):
                tasks.setdefault((e["dash"], e["task"]), []).append(e)
        for (dash, (pos, prompt)), tev in tasks.items():
            if prompt is None:  # the one task of this dashboard with no heading
                seen = {pr for (d, (_, pr)) in tasks if d == dash}
                missing = [t for (d, pr), t in prompts.items() if d == dash and pr not in seen]
                prompt = missing[0]["prompt"] if len(missing) == 1 else None
                pos = 1
            task = prompts.get((dash, prompt), {})
            end = next((e for e in tev if re.match(r"(✅|❌|⏭|⏱)", e["text"])), None)
            text = end["text"] if end else ""
            outcome = ("correct" if text.startswith("✅") else "incorrect" if text.startswith("❌")
                       else "not_solved" if text.startswith(("⏭", "⏱")) else "not_finished")
            took = re.search(r"after ((?:\d+ min )?\d+ s)", text)
            guide = any(x["text"].startswith("📖") for x in tev)
            asked = sum(x["text"].startswith("💬") for x in tev)
            answered = re.search(r"answered \*\*(.*?)\*\* after", text)
            rows["tasks"].append({
                "participant": code, "condition": cond, "dashboardId": dash, "level": study.level(dash),
                "hidden_count": study.hidden_count(dash), "order_position": p["sequence"].index(dash) + 1,
                "task_position": pos, "taskId": task.get("taskId"), "task_type": task.get("type"),
                "task_difficulty": task.get("difficulty"), "prompt": prompt,
                "answer": answered.group(1) if answered else None,
                "correct": int(outcome == "correct"), "outcome": outcome, "skipped": int(outcome == "not_solved"),
                "time_on_task_s": duration_s(took.group(1)) if took else None,
                "interrupted": int(bool(took) and duration_s(took.group(1)) > INTERRUPTED_S),
                "n_interactions": sum(x["text"].startswith(("Filter ", "Clicked ", "Drilled", "Went back", "Sorted", "Right-clicked")) for x in tev),
                "n_resets": sum("Clicked **Reset**" in x["text"] for x in tev),
                "n_assistant_requests": asked,
                "help_source": "both" if guide and asked else "guide" if guide else "assistant" if asked else "none",
            })

        # RQ1 discovery, recomputed from the event lines.
        for dash in p["sequence"]:
            dev = [e for e in ev if e["dash"] == dash]
            if not any(e["task"] for e in dev):
                continue  # this dashboard was never worked on
            titles = chart_ids(dash, study)
            t0 = min(e["t"] for e in dev if e["task"])
            for chart_id, kind in hidden_interactions(study.configs[dash]):
                hits = [e for e in dev if uses(kind, chart_id, e["text"], titles)]
                aware = int(awareness[dash].get(kind) == "Yes") if dash in awareness else None
                rows["discoverability"].append({
                    "participant": code, "condition": cond, "dashboardId": dash, "level": study.level(dash),
                    "hidden_count": study.hidden_count(dash), "chart_id": chart_id, "interaction": kind,
                    "used": int(bool(hits)), "aware": aware,
                    "used_and_aware": None if aware is None else int(bool(hits) and aware == 1),
                    "time_to_first_use_s": hits[0]["t"] - t0 if hits else None,
                })
        for dash, resp in awareness.items():
            kinds = {k for _, k in hidden_interactions(study.configs[dash])}
            for statement, answer in resp.items():
                present = statement in kinds
                rows["awareness"].append({"participant": code, "condition": cond, "dashboardId": dash, "level": study.level(dash),
                                          "statement": statement, "present": int(present), "answer": answer,
                                          "accurate": int(answer == ("Yes" if present else "No"))})

        # AI requests and responses, and spoken input.
        for i, e in enumerate(ev):
            m = re.match(r"💬 \*\*Asked the AI\*\* \(([^)]*)\)(?: \(selected: (.*?)\))?: “(.*)”$", e["text"])
            if m:
                reply = next((x for x in ev[i + 1:i + 4] if x["text"].startswith(("🤖 AI answered", "⚠️"))), None)
                r = re.match(r"🤖 AI answered in ([\d.]+) s(?: — status \*\*(\w+)\*\*)?: “(.*)”$", reply["text"]) if reply else None
                rows["ai_responses"].append({
                    "participant": code, "dashboardId": e["dash"], "level": study.level(e["dash"]) if e["dash"] in study.configs else None,
                    "task_position": e["task"][0] if e["task"] else None, "task_prompt": e["task"][1] if e["task"] else None,
                    "modality": ("lasso_" if m.group(2) else "") + ("voice" if m.group(1).startswith("spoken") else "chat"),
                    "selection": m.group(2), "question": m.group(3),
                    "answer": r.group(3) if r else None, "status": (r.group(2) or "ok") if r else "error",
                    "latency_ms": float(r.group(1)) * 1000 if r else None,
                })
            v = re.match(r"🎤 Spoke for ([\d.]+) s: (.*)$", e["text"])
            if v:
                rows["qualitative"].append({"participant": code, "condition": cond, "dashboardId": e["dash"],
                                            "kind": "voice", "seconds": float(v.group(1)), "text": v.group(2).strip("“”")})
            if e["text"].startswith("⚠️ AI request failed"):
                rows["qualitative"].append({"participant": code, "condition": cond, "dashboardId": e["dash"], "kind": "ai_error", "text": e["text"]})
    return {k: pd.DataFrame(v) for k, v in rows.items()}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("logs", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    for name, table in build(args.logs, Study()).items():
        table.to_csv(args.out / f"{name}.csv", index=False)
        print(f"{name}: {len(table)} rows")


if __name__ == "__main__":
    main()
