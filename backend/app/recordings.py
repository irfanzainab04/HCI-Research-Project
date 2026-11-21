"""Screen recordings, from browser chunks to a file in Google Drive.

The browser sends a chunk every few seconds. Chunks are saved under
logs/recordings/<recording id>/parts/, so a crash loses at most the last few
seconds. When the recording ends (or its chunks stop arriving for a while),
the chunks are joined into <recording id>.webm and uploaded to Drive.

A recording stays on the server until Drive confirms the upload, so an
expired Google sign-in only delays uploads; it never loses a recording.
"""
from __future__ import annotations

import json
import re
import shutil
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

from app import config, drive

RECORDING_ID = re.compile(r"^(P\d+)_(\d{8}T\d{6}Z)$")

_sync_lock = threading.Lock()
_status: dict = {"lastError": None, "signInNeeded": None}


def root() -> Path:
    return Path(config.LOG_DIR) / "recordings"


def new_recording_id(participant: str) -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    recording_id = f"{participant}_{stamp}"
    folder = root() / recording_id
    while folder.exists():  # two starts in the same second
        time.sleep(1)
        return new_recording_id(participant)
    (folder / "parts").mkdir(parents=True)
    return recording_id


def folder_of(recording_id: str) -> Path | None:
    """The recording's folder, or None if the id is malformed or unknown."""
    if not RECORDING_ID.match(recording_id):
        return None
    folder = root() / recording_id
    return folder if folder.is_dir() else None


def save_chunk(folder: Path, seq: int, data: bytes) -> None:
    parts = folder / "parts"
    if not parts.is_dir():
        raise FileExistsError("recording already finished")
    (parts / f"{seq:06d}.webm").write_bytes(data)  # a resend of the same chunk simply overwrites it


def _join(folder: Path, reason: str, expected: int | None) -> None:
    """Joins the chunks in order into one playable .webm file."""
    parts = folder / "parts"
    if not parts.is_dir():
        return
    files = sorted(parts.glob("*.webm"))
    numbers = [int(p.stem) for p in files]
    missing = sorted(set(range(expected if expected is not None else (max(numbers) + 1 if numbers else 0))) - set(numbers))
    with open(folder / f"{folder.name}.webm", "wb") as out:
        for part in files:
            out.write(part.read_bytes())
    marker = {"reason": reason, "chunks": len(files), "expected": expected, "missingChunks": missing,
              "joinedAt": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    (folder / "finished.json").write_text(json.dumps(marker, indent=1), encoding="utf-8")
    shutil.rmtree(parts)


def finish(folder: Path, chunks: int, reason: str) -> None:
    _join(folder, reason, chunks)
    trigger_sync()


def _finalize_stale() -> None:
    """Joins recordings whose browser vanished (tab closed, crash) after a quiet period."""
    cutoff = time.time() - config.RECORDING_STALE_MINUTES * 60
    for folder in root().glob("*/"):
        parts = folder / "parts"
        if not parts.is_dir():
            continue
        newest = max((p.stat().st_mtime for p in parts.iterdir()), default=parts.stat().st_mtime)
        if newest < cutoff:
            _join(folder, "stale", None)


def pending() -> list[Path]:
    """Joined recordings that Drive has not confirmed yet."""
    return sorted(f / f"{f.name}.webm" for f in root().glob("*/")
                  if (f / "finished.json").exists() and not (f / "uploaded.json").exists() and (f / f"{f.name}.webm").exists())


def sync() -> None:
    """Finalizes stale recordings, then uploads everything Drive does not have yet."""
    if not _sync_lock.acquire(blocking=False):
        return  # a sync is already running
    try:
        root().mkdir(parents=True, exist_ok=True)
        _finalize_stale()
        if config.DRIVE_UPLOADS != "on":
            return
        for video in pending():
            try:
                file_id = drive.upload(video)
            except drive.SignInNeeded as e:
                _status.update(signInNeeded=True, lastError=str(e))
                return
            except (drive.DriveError, OSError, ValueError) as e:  # network problems included; retried next sync
                _status.update(lastError=f"{video.name}: {e}")
                continue
            _status.update(signInNeeded=False, lastError=None)
            folder = video.parent
            (folder / "uploaded.json").write_text(json.dumps({"driveFileId": file_id, "uploadedAt": datetime.now(timezone.utc).isoformat(timespec="seconds")}), encoding="utf-8")
            if config.RECORDINGS_DELETE_AFTER_UPLOAD:
                video.unlink()
    finally:
        _sync_lock.release()


def trigger_sync() -> None:
    threading.Thread(target=sync, daemon=True).start()


def start_periodic_sync() -> None:
    """Retries uploads in the background, e.g. after the Google sign-in was renewed."""
    if config.RECORDING_SYNC_SECONDS <= 0:
        return

    def loop():
        while True:
            sync()
            time.sleep(config.RECORDING_SYNC_SECONDS)

    threading.Thread(target=loop, daemon=True).start()


def status() -> dict:
    """Shown on the /dev page so the team notices an expired sign-in before recordings pile up."""
    return {
        "uploads": config.DRIVE_UPLOADS,
        "signedIn": drive.signed_in() and _status["signInNeeded"] is not True,
        "pendingUploads": len(pending()) if root().exists() else 0,
        "lastError": _status["lastError"],
    }
