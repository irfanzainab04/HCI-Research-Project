"""Screen recordings: chunks are saved, joined in order and uploaded to Drive without ever losing one."""
import json
import os
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from app import config, drive, recordings
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "LOG_DIR", tmp_path)
    monkeypatch.setattr(config, "GOOGLE_TOKEN_FILE", tmp_path / "token.json")
    monkeypatch.setattr(recordings, "trigger_sync", lambda: None)  # tests call sync() themselves
    recordings._status.update(lastError=None, signInNeeded=None)
    return tmp_path


def start(code="P01"):
    client.post("/api/session", json={"participantCode": code})
    res = client.post("/api/recording/start", json={"participant": code})
    assert res.status_code == 200
    return res.json()["recordingId"]


def test_start_needs_a_known_participant_with_a_session():
    assert client.post("/api/recording/start", json={"participant": "P999"}).status_code == 404
    assert client.post("/api/recording/start", json={"participant": "P01"}).status_code == 409


def test_chunks_are_joined_in_order_and_the_parts_removed(isolated):
    rid = start()
    for seq, data in [(1, b"BBB"), (0, b"AAA"), (2, b"CCC")]:
        assert client.put(f"/api/recording/{rid}/chunk/{seq}", content=data).status_code == 200
    assert client.post(f"/api/recording/{rid}/finish", json={"chunks": 3, "reason": "session_end"}).status_code == 200
    folder = isolated / "recordings" / rid
    assert (folder / f"{rid}.webm").read_bytes() == b"AAABBBCCC"
    assert not (folder / "parts").exists()
    assert json.loads((folder / "finished.json").read_text())["missingChunks"] == []


def test_missing_chunks_are_recorded_and_late_chunks_refused(isolated):
    rid = start()
    client.put(f"/api/recording/{rid}/chunk/0", content=b"A")
    client.post(f"/api/recording/{rid}/finish", json={"chunks": 3, "reason": "exit"})
    assert json.loads((isolated / "recordings" / rid / "finished.json").read_text())["missingChunks"] == [1, 2]
    assert client.put(f"/api/recording/{rid}/chunk/1", content=b"B").status_code == 409


@pytest.mark.parametrize("rid", ["../evil", "P01_bad", "P02_20260101T000000Z"])
def test_unknown_or_malformed_recordings_are_refused(rid):
    start()
    # "../evil" is normalised into a path outside /api/recording, where only the website's
    # GET route exists, so it is refused with 405 rather than 404. Either way nothing is saved.
    assert client.put(f"/api/recording/{rid}/chunk/0", content=b"A").status_code in (404, 405)
    assert not list((config.LOG_DIR / "recordings").glob("**/evil*"))


def test_a_recording_whose_browser_vanished_is_finalized(isolated, monkeypatch):
    rid = start()
    client.put(f"/api/recording/{rid}/chunk/0", content=b"A")
    old = time.time() - 3600
    for p in (isolated / "recordings" / rid / "parts").iterdir():
        os.utime(p, (old, old))
    monkeypatch.setattr(config, "DRIVE_UPLOADS", "off")
    recordings.sync()
    assert (isolated / "recordings" / rid / f"{rid}.webm").read_bytes() == b"A"


class FakeDrive:
    """Stands in for Google's token and Drive endpoints."""

    def __init__(self, token_status=200):
        self.token_status = token_status
        self.uploaded = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.startswith(drive.TOKEN_URL):
            if self.token_status != 200:
                return httpx.Response(self.token_status, json={"error": "invalid_grant"})
            return httpx.Response(200, json={"access_token": "t"})
        if request.method == "GET" and url.startswith(drive.FILES_URL):
            return httpx.Response(200, json={"files": []})
        if request.method == "POST" and url.startswith(drive.FILES_URL):
            return httpx.Response(200, json={"id": "folder1"})
        if request.method == "POST" and url.startswith(drive.UPLOAD_URL):
            return httpx.Response(200, headers={"location": "https://upload.example/session1"})
        if request.method == "PUT":
            self.uploaded.append(request.read())
            return httpx.Response(200, json={"id": "file1"})
        return httpx.Response(500)


def finished_recording():
    rid = start()
    client.put(f"/api/recording/{rid}/chunk/0", content=b"VIDEO")
    client.post(f"/api/recording/{rid}/finish", json={"chunks": 1, "reason": "session_end"})
    return rid


def signed_in(monkeypatch, fake, isolated):
    (isolated / "token.json").write_text(json.dumps({"client_id": "c", "client_secret": "s", "refresh_token": "r"}))
    monkeypatch.setattr(config, "DRIVE_UPLOADS", "on")
    monkeypatch.setattr(drive, "_new_client", lambda: httpx.Client(transport=httpx.MockTransport(fake)))


def test_finished_recordings_upload_once(isolated, monkeypatch):
    rid = finished_recording()
    fake = FakeDrive()
    signed_in(monkeypatch, fake, isolated)
    recordings.sync()
    recordings.sync()
    assert fake.uploaded == [b"VIDEO"]
    assert json.loads((isolated / "recordings" / rid / "uploaded.json").read_text())["driveFileId"] == "file1"
    assert recordings.status()["pendingUploads"] == 0


def test_an_expired_sign_in_keeps_the_recording_and_reports_it(isolated, monkeypatch):
    rid = finished_recording()
    signed_in(monkeypatch, FakeDrive(token_status=400), isolated)
    recordings.sync()
    status = recordings.status()
    assert status["signedIn"] is False and status["pendingUploads"] == 1
    assert (isolated / "recordings" / rid / f"{rid}.webm").exists()


def test_without_a_sign_in_nothing_is_lost(isolated, monkeypatch):
    finished_recording()
    monkeypatch.setattr(config, "DRIVE_UPLOADS", "on")
    recordings.sync()
    assert recordings.status()["pendingUploads"] == 1


def test_health_reports_recording_status():
    body = client.get("/api/health").json()
    assert set(body["recordings"]) == {"uploads", "signedIn", "pendingUploads", "lastError"}
