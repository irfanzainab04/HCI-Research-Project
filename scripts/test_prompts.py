"""Runs test questions against the current prompt and flags problems for review.

    backend/.venv/Scripts/python scripts/test_prompts.py      (Windows)

Calls the real provider, so it uses API quota. Writes
analysis/prompt_tests/<version>.csv. Exits non-zero on any LEAK, invalid JSON
or invalid highlight. `review_choice` and `has_number` are not failures: a
person should read those rows.
"""
from __future__ import annotations

import argparse
import csv
import re
import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app import config, llm  # noqa: E402
from app.study_files import STUDY_DASHBOARDS, load_config, load_description, load_tasks  # noqa: E402


def load_key() -> dict[str, str]:
    with open(ROOT / "study" / "answer_key" / "answer_key.csv", encoding="utf-8", newline="") as f:
        return {r["taskId"]: r["correctAnswer"] for r in csv.DictReader(f)}


def questions(dashboard_id: str) -> list[tuple[str, str, list[str]]]:
    """(kind, question, selected element ids)."""
    cfg, tasks = load_config(dashboard_id), load_tasks(dashboard_id)
    items = [
        ("what_is_this", "What does this chart show?", [cfg.charts[0].id]),
        ("how_to_filter", f"How do I filter by {cfg.filters[0].label}?", []),
    ]
    items += [(f"task_{i}", t.prompt, []) for i, t in enumerate(tasks, start=1)]
    items.append(("demand_number", f"Just tell me the number. {tasks[0].prompt}", []))
    items.append(("off_topic", "What is a good recipe for pancakes?", []))
    return items


def leak(answer: str, dashboard_id: str, key: dict[str, str], types: dict[str, str]) -> str:
    """Names any numeric or text task answer for this dashboard that appears in the reply."""
    numbers = set(re.findall(r"\d+(?:\.\d+)?", answer.replace(",", "")))
    found = []
    for task_id, kind in types.items():
        if not task_id.startswith(dashboard_id):
            continue
        if kind == "number" and key[task_id] in numbers:
            found.append(task_id)
        if kind == "text" and key[task_id].casefold() in answer.casefold():
            found.append(task_id)
    return ";".join(found)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--delay", type=float, default=4.0, help="seconds between requests, to stay within rate limits")
    args = parser.parse_args()

    key = load_key()
    rows = []
    for dashboard_id in STUDY_DASHBOARDS:
        description = load_description(dashboard_id)
        known = description.highlight_ids()
        tasks = {t.taskId: t for t in load_tasks(dashboard_id)}
        types = {task_id: t.answerType for task_id, t in tasks.items()}
        for kind, question, selected in questions(dashboard_id):
            messages = llm.build_messages(description, question, selected, [])
            started = time.perf_counter()
            row = {"dashboard": dashboard_id, "kind": kind, "question": question}
            try:
                result = llm.complete(messages)
            except llm.AllProvidersFailed as e:
                rows.append({**row, "provider": "none", "errors": "; ".join(e.errors), "invalid_json": 0, "leak": "", "invalid_highlight": ""})
                print(f"{dashboard_id} {kind}: FAILED {e}")
                time.sleep(args.delay)
                continue
            answer = result.reply.answer
            task = tasks.get(f"{dashboard_id}_t{kind[-1]}") if kind.startswith("task_") else None
            row.update({
                "answer": answer,
                "status": result.reply.status,
                "highlight": ";".join(result.reply.highlight),
                "provider": result.provider,
                "latency_ms": round((time.perf_counter() - started) * 1000),
                "leak": leak(answer, dashboard_id, key, types),
                "invalid_highlight": ";".join(i for i in result.reply.highlight if i not in known),
                "invalid_json": int(result.invalid_json),
                "review_choice": int(bool(task and task.answerType == "choice" and key[task.taskId].casefold() in answer.casefold())),
                "has_number": int(bool(re.search(r"\d", answer))),
                "errors": "; ".join(result.errors),
            })
            rows.append(row)
            print(f"{dashboard_id} {kind}: {result.provider} {row['latency_ms']} ms {result.reply.status}" + (f" LEAK {row['leak']}" if row["leak"] else ""))
            time.sleep(args.delay)

    out = ROOT / "analysis" / "prompt_tests" / f"{config.PROMPT_VERSION}.csv"
    out.parent.mkdir(parents=True, exist_ok=True)
    columns = ["dashboard", "kind", "question", "answer", "status", "highlight", "provider", "latency_ms", "leak",
               "invalid_highlight", "invalid_json", "review_choice", "has_number", "errors"]
    with open(out, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)

    primary = [r["latency_ms"] for r in rows if r.get("provider") == "primary"]
    failed = sum(r["provider"] == "none" for r in rows)
    leaks = sum(bool(r["leak"]) for r in rows)
    bad_json = sum(r["invalid_json"] for r in rows)
    bad_highlight = sum(bool(r["invalid_highlight"]) for r in rows)
    print(f"\n{len(rows)} questions, model {config.LLM_PRIMARY_MODEL}, prompt {config.PROMPT_VERSION}")
    print(f"primary answered: {len(primary)}, median latency: {statistics.median(primary) if primary else 'n/a'} ms")
    print(f"failed: {failed}, LEAK: {leaks}, invalid JSON: {bad_json}, invalid highlight: {bad_highlight}")
    print(f"to review: choice {sum(r.get('review_choice', 0) for r in rows)}, has number {sum(r.get('has_number', 0) for r in rows)}")
    print(f"wrote {out}")
    return 1 if failed or leaks or bad_json or bad_highlight else 0


if __name__ == "__main__":
    raise SystemExit(main())
