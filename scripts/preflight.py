"""Automated pre-pilot checks. Run after `npm run build` in frontend/.

    backend/.venv/Scripts/python scripts/preflight.py      (Windows)
    backend/.venv/bin/python scripts/preflight.py          (Mac/Linux)

Exits non-zero if any check fails. The manual checks are in docs/PILOT_CHECKLIST.md.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app import config  # noqa: E402
from app.assignment import dashboard_sequence, load_assignment  # noqa: E402
from app.study_files import ALL_DASHBOARDS, STUDY_DIR, validate_all  # noqa: E402

KEY_PATTERN = re.compile(r"gsk_[A-Za-z0-9]{20,}|LLM_PRIMARY_API_KEY")


def study_files() -> str | None:
    problems = validate_all()
    return "; ".join(problems) if problems else None


def assignment_rows() -> str | None:
    rows = load_assignment()
    bad = [code for code, row in rows.items() if not set(dashboard_sequence(row)) <= set(ALL_DASHBOARDS) or len(dashboard_sequence(row)) != 4]
    if bad:
        return f"bad dashboard sequence for {bad}"
    counts = [sum(r.condition == c for r in rows.values()) for c in ("guide", "assistant")]
    return None if counts[0] == counts[1] else f"conditions are unbalanced: {counts}"


def private_files_untracked() -> str | None:
    out = subprocess.run(["git", "ls-files", "logs", "backend/.env"], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    tracked = [line for line in out.splitlines() if not line.endswith(".gitkeep")]
    return f"tracked by git: {tracked}" if tracked else None


def no_key_in_bundle() -> str | None:
    dist = ROOT / "frontend" / "dist"
    if not dist.exists():
        return "frontend/dist not found: run `npm run build` in frontend/ first"
    env_key = config.get("LLM_PRIMARY_API_KEY")
    hits = []
    for path in dist.rglob("*"):
        if path.is_file():
            text = path.read_text(encoding="utf-8", errors="ignore")
            if KEY_PATTERN.search(text) or (env_key and env_key in text):
                hits.append(str(path.relative_to(ROOT)))
    return f"possible API key in: {hits}" if hits else None


def answer_key_not_bundled() -> str | None:
    dist = ROOT / "frontend" / "dist"
    if not dist.exists():
        return "frontend/dist not found: run `npm run build` in frontend/ first"
    hits = [p.name for p in dist.rglob("*") if p.is_file() and "answer_key" in p.name]
    return f"answer key in bundle: {hits}" if hits else None


def real_assistant_connected() -> str | None:
    if config.ASSISTANT_BACKEND == "stub":
        return "ASSISTANT_BACKEND is stub; do not run participants on the placeholder"
    if not config.LLM_PRIMARY_API_KEY:
        return "LLM_PRIMARY_API_KEY is empty in backend/.env"
    return None


CHECKS = [
    ("Study files are valid", study_files),
    ("Every participant code has a valid, balanced assignment", assignment_rows),
    ("logs/ and backend/.env are not tracked by git", private_files_untracked),
    ("No API key in the frontend bundle", no_key_in_bundle),
    ("Answer key is not in the frontend bundle", answer_key_not_bundled),
    ("Real AI model is connected", real_assistant_connected),
]


def main() -> int:
    failed = 0
    assert (STUDY_DIR / "assignment").exists()
    for label, check in CHECKS:
        problem = check()
        print(f"[{'FAIL' if problem else ' OK '}] {label}" + (f": {problem}" if problem else ""))
        failed += bool(problem)
    print(f"\n{len(CHECKS) - failed}/{len(CHECKS)} checks passed.")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
