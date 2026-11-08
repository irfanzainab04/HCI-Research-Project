"""Phase 8 acceptance: four simulated sessions, with hand-checked rows."""
import csv
import json
import subprocess
import sys
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import logs_to_tables as ltt  # noqa: E402

with open(ROOT / "study/answer_key/answer_key.csv", encoding="utf-8", newline="") as f:
    KEY = {r["taskId"]: r["correctAnswer"] for r in csv.DictReader(f)}
ROWS = {r["participantCode"]: r for r in csv.DictReader(open(ROOT / "study/assignment/assignment.csv", encoding="utf-8", newline=""))}
SUS_EXAMPLE = {f"sus{i + 1}": v for i, v in enumerate([4, 2, 4, 1, 3, 2, 5, 2, 4, 3])}  # scores 75
TLX = dict(zip(ltt.TLX_ITEMS, [10, 20, 30, 40, 50, 60]))  # raw mean 35


class Session:
    def __init__(self, code):
        self.code, self.t, self.lines = code, 0.0, []
        self.dashboard, self.task = None, None
        self.ev("session_start", {"assignment": ROWS[code]})

    def ev(self, event, data=None, at=None):
        self.t = self.t + 1 if at is None else at
        minutes, seconds = divmod(self.t, 60)
        self.lines.append({"ts": f"2026-12-01T10:{int(minutes):02d}:{seconds:06.3f}Z", "participant": self.code,
                           "condition": ROWS[self.code]["condition"], "dashboardId": self.dashboard,
                           "taskId": self.task, "event": event, "data": data or {}})

    def dash(self, dashboard_id, at=None):
        self.dashboard, self.task = dashboard_id, None
        self.ev("dashboard_start", {}, at)

    def start(self, task_id):
        self.task = task_id
        self.ev("task_start")
        self.ev("reset", {"source": "task_start"})

    def submit(self, answer, ms=12000, filters=None):
        self.ev("task_submit", {"answer": answer, "elapsedMs": ms, "state": {"filters": filters or {}, "crossFilters": [], "drill": {}}})

    def write(self, folder):
        with open(folder / f"{self.code}.jsonl", "w", encoding="utf-8") as f:
            f.writelines(json.dumps(line) + "\n" for line in self.lines)


def high_a_drill_chart():
    config = json.loads((ROOT / "study/dashboards/high_a.config.json").read_text(encoding="utf-8"))
    return next(c["id"] for c in config["charts"] if c["interactions"]["drilldown"] and c["interactions"]["drilldown"]["levels"][1]["field"] == "item")


@pytest.fixture(scope="module")
def tables(tmp_path_factory):
    folder = tmp_path_factory.mktemp("logs")

    # P01 (assistant): correct number, assistant help before a filter; state task after a wrong filter.
    p = Session("P01")
    p.dash("practice")
    p.start("practice_t1")
    p.submit("3")
    p.dash("low_a", at=100)
    p.start("low_a_t1")
    p.ev("assist_request", {"modality": "lasso_voice", "question": "how?", "selectedElementIds": ["c1"]}, at=103)
    p.ev("assist_response", {"answer": "Use the filter.", "status": "ok", "highlights": ["f_branch"], "provider": "stub",
                             "latencyMs": 42, "promptVersion": "stub"}, at=104)
    p.ev("filter_change", {"filterId": "f_branch", "value": "Riverside"}, at=110)
    p.ev("reset", {"source": "user"})
    p.submit(KEY["low_a_t1"], ms=12500)
    p.ev("questionnaire_submit", {"instrument": "SEQ", "responses": {"seq": 6}})
    p.start("low_a_t2")
    p.ev("filter_change", {"filterId": "f_branch", "value": "Central"})
    p.ev("filter_change", {"filterId": "f_branch", "value": None})
    p.ev("filter_change", {"filterId": "f_branch", "value": "Hillcrest"})
    p.submit(None, filters={"f_branch": "Hillcrest"})
    p.task = None
    p.ev("questionnaire_submit", {"instrument": "SUS", "responses": SUS_EXAMPLE, "score": 75})
    p.ev("questionnaire_submit", {"instrument": "difficulty", "responses": {"difficulty": 3}})
    p.ev("questionnaire_submit", {"instrument": "NASA-TLX", "responses": TLX})
    p.ev("questionnaire_submit", {"instrument": "help", "responses": {"help_access": 7, "help_needed": 6, "help_trust": 5}})
    # High: correct text answer in a different case; one wrong drill at item level, category level is free.
    chart = high_a_drill_chart()
    p.dash("high_a", at=400)
    p.start("high_a_t4")
    p.ev("drilldown", {"chartId": chart, "level": 1, "value": "Laptop", "path": ["Laptop"]})
    p.ev("drilldown", {"chartId": chart, "level": 2, "value": "Other Model", "path": ["Laptop", "Other Model"]})
    p.ev("drill_back", {"chartId": chart, "level": 1, "path": ["Laptop"]})
    p.ev("drilldown", {"chartId": chart, "level": 2, "value": "ProBook 14", "path": ["Laptop", "ProBook 14"]})
    p.submit(f"  {KEY['high_a_t4'].upper()} ")
    p.write(folder)

    # P02 (guide): wrong number with the tooltip workaround and a guide open; a timeout.
    g = Session("P02")
    g.dash("low_a", at=10)
    g.start("low_a_t1")
    g.ev("guide_open")
    for category in ["A", "B", "C", "C"]:
        g.ev("tooltip_show", {"chartId": "c1", "category": category})
    g.submit(str(int(KEY["low_a_t1"]) + 1))
    g.start("low_a_t2")
    g.ev("task_timeout", {"elapsedMs": 180000, "state": {"filters": {"f_branch": "Hillcrest"}}})
    g.write(folder)

    # P03 (assistant): correct choice.
    a = Session("P03")
    a.dash("low_a")
    a.start("low_a_t3")
    a.submit(KEY["low_a_t3"])
    a.write(folder)

    # P04 (guide): a skipped task.
    s = Session("P04")
    s.dash("low_a")
    s.start("low_a_t1")
    s.ev("task_skip", {"elapsedMs": 4000, "state": {"filters": {}}})
    s.write(folder)

    out = tmp_path_factory.mktemp("tables")
    built = ltt.build_tables(folder, out)
    assert {p.name for p in out.iterdir()} == {"tasks.csv", "ai_responses.csv", "questionnaires.csv", "seq.csv", "discoverability.csv"}
    return built


def row(frame, **where):
    selected = frame
    for column, value in where.items():
        selected = selected[selected[column] == value]
    assert len(selected) == 1, where
    return selected.iloc[0]


def task(tables, participant, task_id):
    return row(tables["tasks"], participant=participant, taskId=task_id)


def test_practice_is_excluded(tables):
    assert "practice" not in set(tables["tasks"].dashboardId)


def test_correct_number_row(tables):
    r = task(tables, "P01", "low_a_t1")
    assert (r.condition, r.level, r.version, r.order_position) == ("assistant", "low", "a", 1)
    assert (r.correct, r.timed_out, r.skipped, r.time_to_submit_s) == (1, 0, 0, 12.5)
    assert (r.n_filter_change, r.n_reset, r.n_assistant_requests, r.modalities_used) == (1, 1, 1, "lasso_voice")


def test_state_task_correct_after_wrong_filter(tables):
    r = task(tables, "P01", "low_a_t2")
    assert (r.correct, r.err_wrong_filter, r.n_filter_change) == (1, 1, 3)


def test_text_answer_ignores_case_and_spaces_and_drill_errors_are_per_level(tables):
    r = task(tables, "P01", "high_a_t4")
    assert (r.correct, r.err_wrong_drill, r.n_drilldown, r.n_drill_back) == (1, 1, 3, 1)


def test_wrong_number_with_tooltip_workaround_and_guide(tables):
    r = task(tables, "P02", "low_a_t1")
    assert (r.correct, r.err_tooltip_workaround, r.n_guide_events, r.n_tooltip_show) == (0, 1, 1, 4)


def test_timeout_is_incorrect_even_in_the_right_state(tables):
    r = task(tables, "P02", "low_a_t2")
    assert (r.correct, r.timed_out) == (0, 1) and pd.isna(r.time_to_submit_s)


def test_choice_and_skip(tables):
    assert task(tables, "P03", "low_a_t3").correct == 1
    r = task(tables, "P04", "low_a_t1")
    assert (r.correct, r.skipped) == (0, 1)


def test_ai_response_row_with_blank_coding_columns(tables):
    r = row(tables["ai_responses"], participant="P01")
    assert (r.level, r.modality, r.question, r.status, r.highlights, r.latency_ms, r.provider) == ("low", "lasso_voice", "how?", "ok", "f_branch", 42, "stub")
    assert r.coder1_rating == "" and r.coder2_rating == ""


def test_questionnaire_row(tables):
    r = row(tables["questionnaires"], participant="P01", dashboardId="low_a")
    assert (r.sus, r.difficulty, r.tlx_raw, r.tlx_frustration, r.help_trust) == (75, 3, 35, 60, 5)
    assert row(tables["seq"], participant="P01", taskId="low_a_t1").seq == 6


def test_discoverability(tables):
    d = tables["discoverability"]
    used = row(d, participant="P01", dashboardId="low_a", interaction="filter")
    assert (used.used, used.available, used.after_help_30s, used.time_to_first_use_s) == (1, 1, 1, 10)
    unused = row(d, participant="P01", dashboardId="low_a", interaction="drilldown")
    assert (unused.used, unused.available) == (0, 0) and pd.isna(unused.time_to_first_use_s)
    no_help = row(d, participant="P02", dashboardId="low_a", interaction="tooltip")
    assert (no_help.used, no_help.after_help_30s) == (1, 1)  # guide opened 1 s before


def test_simulator_output_goes_through_the_pipeline(tmp_path):
    logs, out = tmp_path / "logs", tmp_path / "tables"
    python = sys.executable
    subprocess.run([python, str(ROOT / "scripts/simulate_sessions.py"), "--n", "4", "--out", str(logs)], check=True, capture_output=True)
    built = ltt.build_tables(logs, out)
    assert len(built["tasks"]) == 4 * 3 * 4
    assert built["tasks"].participant.nunique() == 4
    assert len(built["questionnaires"]) == 4 * 3
    assert set(built["tasks"].level) == {"low", "medium", "high"}
