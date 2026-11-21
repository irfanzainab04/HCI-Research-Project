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
        self.ev("task_start", {"position": int(task_id[-1])})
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
    p.ev("lasso_select", {"elementIds": ["c1"], "box": {}}, at=102.5)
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
    p.ev("questionnaire_submit", {"instrument": "after_dashboard", "responses": {**TLX, "help_access": 7, "help_needed": 6, "help_trust": 5}})
    # High: correct text answer in a different case; one wrong drill at item level, category level is free.
    chart = high_a_drill_chart()
    p.dash("high_a", at=400)
    p.start("high_a_t4")
    p.ev("drilldown", {"chartId": chart, "level": 1, "value": "Laptop", "path": ["Laptop"]})
    p.ev("drilldown", {"chartId": chart, "level": 2, "value": "Other Model", "path": ["Laptop", "Other Model"]})
    p.ev("drill_back", {"chartId": chart, "level": 1, "path": ["Laptop"]})
    p.ev("drilldown", {"chartId": chart, "level": 2, "value": "ProBook 14", "path": ["Laptop", "ProBook 14"]})
    p.submit(f"  {KEY['high_a_t4'].upper()} ")
    p.dashboard, p.task = None, None
    p.ev("questionnaire_submit", {"instrument": "SUS", "responses": SUS_EXAMPLE, "score": 75})
    p.write(folder)

    # P02 (guide): wrong number with the tooltip workaround and a guide open; a skip while in the right state.
    g = Session("P02")
    g.dash("low_a", at=10)
    g.start("low_a_t1")
    g.ev("guide_open")
    for category in ["A", "B", "C", "C"]:
        g.ev("tooltip_show", {"chartId": "c_month_line", "category": category})
    g.submit(str(int(KEY["low_a_t1"]) + 1))
    g.start("low_a_t2")
    g.ev("cross_filter", {"chartId": "c_genre_bar", "field": "genre", "value": "Fiction", "action": "add"})
    g.ev("task_skip", {"elapsedMs": 240000, "state": {"filters": {"f_branch": "Hillcrest"}}})
    g.task = None
    g.ev("questionnaire_submit", {"instrument": "awareness", "responses": {
        "cross_filter": "Yes", "multi_select": "No", "table_filter": "Not sure", "extra_tooltip": "No", "show_records": "No",
        "drilldown": "No", "column_sort": "No", "double_click": "Yes", "legend_toggle": "No"}})
    g.write(folder)

    # P03 (assistant): correct choice.
    a = Session("P03")
    a.dash("low_a")
    a.start("low_a_t3")
    a.ev("assist_response", {"answer": "Look at the bars.", "status": "ok", "highlights": ["c_genre_bar:x_axis"], "provider": "stub", "latencyMs": 1, "promptVersion": "stub"})
    a.ev("cross_filter", {"chartId": "c_genre_bar", "field": "genre", "value": "Fiction", "action": "add"})
    a.submit(KEY["low_a_t3"])
    a.write(folder)

    # P04 (guide): a skipped task.
    s = Session("P04")
    s.dash("low_a")
    s.start("low_a_t1")
    s.ev("task_skip", {"elapsedMs": 4000, "state": {"filters": {}}})
    s.write(folder)

    # P09: background answers, then exits during a task after opening a guide section.
    e = Session("P09")
    e.ev("questionnaire_submit", {"instrument": "background", "responses": {"age_group": "25-34", "dashboard_experience": 2}})
    e.dash("low_a")
    e.start("low_a_t1")
    e.submit(KEY["low_a_t1"])
    e.start("low_a_t2")
    e.ev("guide_section_view", {"elementId": "f_branch"})
    e.ev("guide_section_view", {"elementId": "interactions"})
    e.ev("cross_filter", {"chartId": "c_genre_bar", "field": "genre", "value": "Fiction", "action": "add"})
    e.ev("session_exit", {"step": "dashboard", "elapsedMs": 9000})
    e.write(folder)

    out = tmp_path_factory.mktemp("tables")
    built = ltt.build_tables(folder, out)
    built["log_dir"] = folder
    assert {p.name for p in out.iterdir()} == {"tasks.csv", "ai_responses.csv", "questionnaires.csv", "seq.csv", "discoverability.csv", "awareness.csv", "participants.csv"}
    return built


def row(frame, **where):
    selected = frame
    for column, value in where.items():
        selected = selected[selected[column] == value]
    assert len(selected) == 1, where
    return selected.iloc[0]


def task(tables, participant, task_id):
    return row(tables["tasks"], participant=participant, taskId=task_id)


def test_help_source_says_who_solved_it(tables):
    assert task(tables, "P01", "low_a_t1").help_source == "assistant"
    assert task(tables, "P02", "low_a_t1").help_source == "guide"
    assert task(tables, "P04", "low_a_t1").help_source == "none"


def test_viewing_a_guide_section_is_guide_use(tables):
    assert task(tables, "P09", "low_a_t1").help_source == "none"
    assert task(tables, "P09", "low_a_t2").help_source == "guide"


def test_modality_sequence_and_switches(tables):
    r = task(tables, "P01", "low_a_t1")
    assert r.modality_sequence == "mouse;voice"
    assert r.n_modality_switches == 1
    assert r.n_lasso_selects == 1


def test_outcomes_separate_accuracy_from_completeness(tables):
    assert task(tables, "P01", "low_a_t1").outcome == "correct"
    assert task(tables, "P02", "low_a_t1").outcome == "incorrect"
    assert task(tables, "P02", "low_a_t2").outcome == "not_solved"
    assert task(tables, "P04", "low_a_t1").outcome == "not_solved"


def test_exit_is_recorded_and_not_scored_as_wrong(tables):
    r = task(tables, "P09", "low_a_t2")
    assert r.outcome == "exited" and r.exited == 1 and pd.isna(r.correct) and r.time_on_task_s == 9
    person = row(tables["participants"], participant="P09")
    assert person.exited == 1 and person.finished == 0 and person.exit_step == "dashboard"
    assert person.age_group == "25-34" and person.dashboard_experience == 2


def test_task_metadata_columns(tables):
    r = task(tables, "P01", "high_a_t4")
    assert (r.task_category, r.task_views, r.task_difficulty) == ("explore", 1, "hard")


def test_practice_is_excluded(tables):
    assert "practice" not in set(tables["tasks"].dashboardId)


def test_correct_number_row(tables):
    r = task(tables, "P01", "low_a_t1")
    assert (r.condition, r.level, r.version, r.order_position) == ("assistant", "low", "a", 1)
    assert (r.correct, r.skipped, r.time_to_submit_s, r.time_on_task_s) == (1, 0, 12.5, 12.5)
    assert (r.n_filter_change, r.n_reset, r.n_assistant_requests, r.modalities_used) == (1, 1, 1, "lasso_voice")
    assert (r.task_position, r.hidden_count, r.hidden_kinds, r.task_restarted) == (1, 1, 1, 0)


def test_state_task_correct_after_wrong_filter(tables):
    r = task(tables, "P01", "low_a_t2")
    assert (r.correct, r.err_wrong_filter, r.n_filter_change) == (1, 1, 3)


def test_text_answer_ignores_case_and_spaces_and_drill_errors_are_per_level(tables):
    r = task(tables, "P01", "high_a_t4")
    assert (r.correct, r.err_wrong_drill, r.n_drilldown, r.n_drill_back) == (1, 1, 3, 1)


def test_wrong_number_with_tooltip_workaround_and_guide(tables):
    r = task(tables, "P02", "low_a_t1")
    assert (r.correct, r.err_tooltip_workaround, r.n_guide_events, r.n_tooltip_show) == (0, 1, 1, 4)


def test_a_skip_is_incorrect_even_in_the_right_state_but_keeps_its_time(tables):
    r = task(tables, "P02", "low_a_t2")
    assert (r.correct, r.skipped, r.time_on_task_s) == (0, 1, 240) and pd.isna(r.time_to_submit_s)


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
    assert (r.tlx_raw, r.tlx_frustration, r.help_trust) == (35, 60, 5)
    assert row(tables["participants"], participant="P01").sus == 75
    assert row(tables["seq"], participant="P01", taskId="low_a_t1").seq == 6


def test_complexity_counts_hidden_interactions_and_their_kinds():
    study = ltt.Study()
    for level, expected in {"low": (1, 1), "med": (8, 4), "high": (18, 6)}.items():
        for version in "ab":
            assert (study.hidden_count(f"{level}_{version}"), study.hidden_kinds(f"{level}_{version}")) == expected, level


def test_discovery_has_one_row_per_hidden_interaction(tables):
    d = tables["discoverability"]
    assert len(d[(d.participant == "P01") & (d.dashboardId == "high_a")]) == 18
    assert set(d[d.dashboardId == "low_a"].interaction) == {"cross_filter"}
    assert set(d[d.dashboardId == "high_a"].interaction) == {"cross_filter", "multi_select", "extra_tooltip", "drilldown", "column_sort", "show_records"}


def test_discovery_records_use_time_and_awareness(tables):
    d = tables["discoverability"]
    found = row(d, participant="P02", chart_id="c_genre_bar")
    assert (found.used, found.aware, found.used_and_aware, found.help_about_it) == (1, 1, 1, "none")
    assert found.time_to_first_use_s > 0
    missed = row(d, participant="P01", chart_id="c_genre_bar")
    assert missed.used == 0 and pd.isna(missed.time_to_first_use_s) and pd.isna(missed.aware)


def test_discovery_links_help_to_the_specific_chart(tables):
    d = tables["discoverability"]
    assert row(d, participant="P03", chart_id="c_genre_bar").help_about_it == "assistant"
    assert row(d, participant="P09", chart_id="c_genre_bar").help_about_it == "guide"


def test_each_kind_counts_only_its_own_events():
    ev = lambda name, **data: {"event": name, "data": {"chartId": "c1", **data}}
    assert ltt.is_use("multi_select", "c1", ev("cross_filter", action="add", multi=True))
    assert not ltt.is_use("multi_select", "c1", ev("cross_filter", action="add"))
    assert not ltt.is_use("cross_filter", "c1", ev("cross_filter", action="remove"))
    assert ltt.is_use("legend_toggle", "c1", ev("chart_click", action="legend"))
    assert ltt.is_use("show_records", "c1", ev("chart_click", action="show_records"))
    assert not ltt.is_use("show_records", "c1", ev("chart_click", action="close_records"))
    assert ltt.is_use("column_sort", "c1", ev("chart_click", action="sort"))
    assert not ltt.is_use("column_sort", "c2", ev("chart_click", action="sort"))


def test_awareness_table_scores_true_and_false_statements(tables):
    a = tables["awareness"]
    expected = {"cross_filter": (1, 1), "extra_tooltip": (0, 1), "table_filter": (0, 0), "double_click": (0, 0), "legend_toggle": (0, 1)}
    for statement, (present, accurate) in expected.items():
        r = row(a, participant="P02", statement=statement)
        assert (r.present, r.accurate) == (present, accurate), statement


def test_simulator_output_goes_through_the_pipeline(tmp_path):
    logs, out = tmp_path / "logs", tmp_path / "tables"
    python = sys.executable
    subprocess.run([python, str(ROOT / "scripts/simulate_sessions.py"), "--n", "4", "--out", str(logs)], check=True, capture_output=True)
    built = ltt.build_tables(logs, out)
    assert len(built["tasks"]) == 4 * 3 * 4
    assert built["tasks"].participant.nunique() == 4
    assert len(built["questionnaires"]) == 4 * 3
    assert set(built["tasks"].level) == {"low", "medium", "high"}


def test_readable_reports_cover_every_simulated_session(tables, tmp_path):
    import log_report

    study = ltt.Study()
    for code, events in ltt.read_logs(tables["log_dir"]).items():
        text = log_report.report(code, events, study)
        assert text.startswith(f"# {code}")
        assert "## Summary" in text
    p01 = log_report.report("P01", ltt.read_logs(tables["log_dir"])["P01"], study)
    assert "Correct" in p01 and "Asked the AI" in p01
