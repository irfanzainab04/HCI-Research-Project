import csv
import re

import pytest
from fastapi.testclient import TestClient

from app.assignment import load_assignment
from app.main import app
from app.study_files import ALL_DASHBOARDS, STUDY_DASHBOARDS, STUDY_DIR, load_description, load_tasks

client = TestClient(app)
ASSISTANT = next(c for c, r in load_assignment().items() if r.condition == "assistant")
GUIDE = next(c for c, r in load_assignment().items() if r.condition == "guide")


def ask(question="what does this show?", dashboard="high_a", selected=(), participant=ASSISTANT, modality="chat"):
    return client.post("/api/assist", json={
        "participant": participant, "dashboardId": dashboard, "taskId": None, "modality": modality,
        "question": question, "selectedElementIds": list(selected), "history": [],
    })


@pytest.mark.parametrize("dashboard", ALL_DASHBOARDS)
def test_selected_element_is_answered_and_highlighted(dashboard):
    element = load_description(dashboard).elements[0]
    res = ask(dashboard=dashboard, selected=[element.elementId], modality="lasso_chat").json()
    assert res["status"] == "ok" and res["highlight"] == [element.elementId]
    assert element.shows in res["answer"]
    assert res["provider"] == "stub" and res["promptVersion"] == "stub"


def test_question_naming_a_chart_finds_it():
    element = load_description("high_a").elements[-1]
    assert element.elementId in ask(f"tell me about {element.title}").json()["highlight"]


def test_unrelated_question_is_not_in_dashboard():
    res = ask("xylophone quantum penguins").json()
    assert res["status"] == "NOT_IN_DASHBOARD" and res["highlight"] == []


def test_unknown_selected_ids_are_dropped():
    good = load_description("high_a").elements[0].elementId
    res = ask(selected=["does_not_exist", good]).json()
    assert res["highlight"] == [good]


def test_guide_participants_are_refused():
    assert ask(participant=GUIDE).status_code == 403


@pytest.mark.parametrize("kwargs", [{"participant": "P999"}, {"dashboard": "nope"}])
def test_unknown_ids_are_refused(kwargs):
    assert ask(**kwargs).status_code == 404


def test_invalid_modality_is_refused():
    assert ask(modality="telepathy").status_code == 422


def test_answers_never_contain_task_answers():
    with open(STUDY_DIR / "answer_key" / "answer_key.csv", encoding="utf-8", newline="") as f:
        key = {r["taskId"]: r["correctAnswer"] for r in csv.DictReader(f)}
    for dashboard in STUDY_DASHBOARDS:
        for task in load_tasks(dashboard):
            if task.answerType == "state":
                continue
            answer = ask(task.prompt, dashboard=dashboard).json()["answer"]
            correct = key[task.taskId]
            if task.answerType == "number":
                assert not re.search(rf"\b{re.escape(correct)}\b", answer), task.taskId
            elif task.answerType == "text":
                assert correct.lower() not in answer.lower(), task.taskId


def test_placeholder_imports_nothing_from_the_data_or_network():
    source = (STUDY_DIR.parent / "backend/app/assistant_stub.py").read_text(encoding="utf-8")
    for forbidden in ("httpx", "load_data", "answer_key", "requests"):
        assert forbidden not in source
