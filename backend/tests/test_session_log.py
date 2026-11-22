import json
import re
from collections import Counter
from pathlib import Path
from typing import get_args

import pytest
from fastapi.testclient import TestClient

from app import config
from app.assignment import dashboard_sequence, load_assignment
from app.main import app
from app.schemas import LogEventName

client = TestClient(app)


@pytest.fixture(autouse=True)
def log_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "LOG_DIR", tmp_path)
    return tmp_path


def event(name="filter_change", ts="2026-11-20T10:15:02.123Z", participant="P01", condition="assistant"):
    return {"ts": ts, "participant": participant, "condition": condition, "dashboardId": "low_a",
            "taskId": "low_a_t1", "event": name, "data": {"filterId": "f_branch", "value": "Central"}}


def lines(log_dir, code="P01"):
    return [json.loads(l) for l in (log_dir / f"{code}.jsonl").read_text(encoding="utf-8").splitlines()]


def test_session_returns_assignment_and_writes_header(log_dir):
    res = client.post("/api/session", json={"participantCode": " p01 "}).json()
    assert res["participantCode"] == "P01" and res["sequence"][0] == "practice" and len(res["sequence"]) == 4
    assert res["alreadyStarted"] is False
    first = lines(log_dir)[0]
    assert first["event"] == "session_start"
    for key in ("appGitCommit", "promptVersion", "modelPrimary", "modelFallback", "temperature", "dataSeed", "assignment"):
        assert key in first["data"]


def test_second_session_call_does_not_repeat_header(log_dir):
    client.post("/api/session", json={"participantCode": "P01"})
    res = client.post("/api/session", json={"participantCode": "P01"}).json()
    assert res["alreadyStarted"] is True
    assert len(lines(log_dir)) == 1


@pytest.mark.parametrize("code", ["P999", "../../evil", "", "P01/../P02"])
def test_unknown_code_rejected_without_a_file(code, log_dir):
    assert client.post("/api/session", json={"participantCode": code}).status_code == 404
    assert list(log_dir.iterdir()) == []


def test_every_assigned_code_gets_its_own_row_sequence():
    for code, row in load_assignment().items():
        seq = dashboard_sequence(row)
        assert [s.split("_")[0] for s in seq[1:]] == row.order.split("-"), code
        assert {seq[1], seq[2], seq[3]} == {row.lowVersion, row.medVersion, row.highVersion}, code


def test_every_participant_code_loads_the_assigned_session():
    for code, row in load_assignment().items():
        res = client.post("/api/session", json={"participantCode": code}).json()
        assert res["condition"] == row.condition, code
        assert res["sequence"] == dashboard_sequence(row), code


def test_log_appends_and_ignores_exact_resends(log_dir):
    client.post("/api/session", json={"participantCode": "P01"})
    assert client.post("/api/log", json={"events": [event()]}).json()["written"] == 1
    assert client.post("/api/log", json={"events": [event()]}).json()["written"] == 0
    assert client.post("/api/log", json={"events": [event(ts="2026-11-20T10:15:02.124Z")]}).json()["written"] == 1
    assert len(lines(log_dir)) == 3


def test_log_needs_a_started_session(log_dir):
    assert client.post("/api/log", json={"events": [event()]}).status_code == 409


@pytest.mark.parametrize("bad", [
    event(name="made_up"), event(ts="yesterday"), event(participant="P999"), event(condition="guide"),
    {**event(), "extra": 1},
])
def test_log_rejects_invalid_events(bad, log_dir):
    client.post("/api/session", json={"participantCode": "P01"})
    assert client.post("/api/log", json={"events": [bad]}).status_code == 422
    assert len(lines(log_dir)) == 1


def test_event_names_match_typescript():
    ts = (Path(__file__).parents[2] / "frontend/src/types/log.ts").read_text(encoding="utf-8")
    block = re.search(r"LOG_EVENT_NAMES = \[(.*?)\]", ts, re.S).group(1)
    assert set(re.findall(r'"(\w+)"', block)) == set(get_args(LogEventName))


def test_task_orders_are_valid_and_balanced_within_each_condition():
    rows = list(load_assignment().values())
    for row in rows:
        assert sorted(row.taskOrder.split("-")) == ["1", "2", "3", "4"], row.participantCode
    for condition in ("assistant", "guide"):
        counts = Counter(r.taskOrder for r in rows if r.condition == condition)
        assert len(counts) == 4 and len(set(counts.values())) == 1, counts


def test_next_session_hands_out_unused_codes_in_table_order(log_dir):
    codes = list(load_assignment())
    client.post("/api/session", json={"participantCode": codes[0]})  # already used, e.g. by the experimenter
    first = client.post("/api/session/next").json()
    second = client.post("/api/session/next").json()
    assert (first["participantCode"], second["participantCode"]) == (codes[1], codes[2])
    assert first["alreadyStarted"] is False and lines(log_dir, codes[1])[0]["event"] == "session_start"


def test_next_session_never_gives_two_people_the_same_code(log_dir):
    from concurrent.futures import ThreadPoolExecutor

    with ThreadPoolExecutor(8) as pool:
        got = list(pool.map(lambda _: client.post("/api/session/next").json()["participantCode"], range(8)))
    assert len(set(got)) == 8


def test_next_session_when_every_code_is_used(log_dir):
    for code in load_assignment():
        (log_dir / f"{code}.jsonl").write_text("{}\n", encoding="utf-8")
    assert client.post("/api/session/next").status_code == 409


def test_deployed_version_stamp_is_recorded(log_dir, tmp_path, monkeypatch):
    site = tmp_path / "dist"
    site.mkdir()
    (site / "version.txt").write_text("abc123+uncommitted-changes\n", encoding="utf-8")
    monkeypatch.setattr(config, "FRONTEND_DIST", site)
    client.post("/api/session", json={"participantCode": "P01"})
    assert lines(log_dir)[0]["data"]["appGitCommit"] == "abc123+uncommitted-changes"
