"""Appends events to one JSONL file per participant.

The browser may resend a batch after a lost response or a page hide, so an
exact repeat of a line already in the file is ignored. Events carry
millisecond timestamps, so two genuine events are never byte-identical.
"""
from __future__ import annotations

import json
import subprocess
import threading
from datetime import datetime, timezone
from pathlib import Path

from app import config
from app.schemas import AssignmentRow, LogEvent
from app.study_files import STUDY_DIR, load_data

_lock = threading.Lock()
_seen: dict[Path, set[str]] = {}


def now_timestamp() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def log_path(participant: str) -> Path:
    return Path(config.LOG_DIR) / f"{participant}.jsonl"


def _to_line(event: LogEvent) -> str:
    return json.dumps(event.model_dump(), ensure_ascii=False, sort_keys=True)


def _git_commit() -> str:
    """The code version. A deployed server has no git history, so deploy.ps1 writes the
    version into the uploaded website folder instead."""
    stamped = config.FRONTEND_DIST / "version.txt"
    if stamped.exists():
        return stamped.read_text(encoding="utf-8").strip()
    try:
        out = subprocess.run(
            ["git", "rev-parse", "HEAD"], cwd=STUDY_DIR, capture_output=True, text=True, timeout=5, check=True
        )
        return out.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return "unknown"


def _seen_lines(path: Path) -> set[str]:
    if path not in _seen:
        _seen[path] = set(path.read_text(encoding="utf-8").splitlines()) if path.exists() else set()
    return _seen[path]


def append_events(participant: str, events: list[LogEvent]) -> int:
    """Writes events not already in the file; returns how many were new."""
    path = log_path(participant)
    written = 0
    with _lock:
        seen = _seen_lines(path)
        with open(path, "a", encoding="utf-8", newline="\n") as f:
            for event in events:
                line = _to_line(event)
                if line in seen:
                    continue
                f.write(line + "\n")
                seen.add(line)
                written += 1
    return written


def session_exists(participant: str) -> bool:
    return log_path(participant).exists()


def start_session(row: AssignmentRow) -> bool:
    """Writes the session_start header once. Returns True if it already existed."""
    if session_exists(row.participantCode):
        return True
    Path(config.LOG_DIR).mkdir(parents=True, exist_ok=True)
    header = LogEvent(
        ts=now_timestamp(),
        participant=row.participantCode,
        condition=row.condition,
        dashboardId=None,
        taskId=None,
        event="session_start",
        data={
            "appGitCommit": _git_commit(),
            "promptVersion": config.PROMPT_VERSION,
            "assistantBackend": config.ASSISTANT_BACKEND,
            "modelPrimary": config.LLM_PRIMARY_MODEL,
            "modelFallback": config.LLM_FALLBACK_MODEL,
            "temperature": config.LLM_TEMPERATURE,
            "dataSeed": load_data("practice").seed,
            "assignment": row.model_dump(),
        },
    )
    append_events(row.participantCode, [header])
    return False
