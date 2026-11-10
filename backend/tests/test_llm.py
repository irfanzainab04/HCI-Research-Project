"""The Groq/Ollama client, tested against simulated providers."""
import csv
import json
import re

import httpx
import pytest
from fastapi.testclient import TestClient

from app import config, llm
from app.assignment import load_assignment
from app.main import app
from app.schemas import AssistMessage
from app.study_files import ALL_DASHBOARDS, STUDY_DIR, load_data, load_description

client = TestClient(app)
ASSISTANT = next(c for c, r in load_assignment().items() if r.condition == "assistant")
PRIMARY = "https://primary.test/v1"
FALLBACK = "https://fallback.test/v1"
GOOD = json.dumps({"answer": "Use the filter.", "status": "ok", "highlight": ["c_status_bar"]})


def completion(content):
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})


class Providers:
    """Plays back a list of responses per provider and records every request."""

    def __init__(self, monkeypatch, primary=(), fallback=()):
        self.queues = {"primary.test": list(primary), "fallback.test": list(fallback)}
        self.calls, self.bodies = [], []
        monkeypatch.setattr(config, "LLM_PRIMARY_BASE_URL", PRIMARY)
        monkeypatch.setattr(config, "LLM_FALLBACK_BASE_URL", FALLBACK)
        monkeypatch.setattr(config, "LLM_PRIMARY_API_KEY", "test-key")
        monkeypatch.setattr(llm, "RETRY_DELAY_S", 0)
        transport = httpx.MockTransport(self.handle)
        monkeypatch.setattr(llm, "_new_client", lambda: httpx.Client(transport=transport))

    def handle(self, request):
        host = request.url.host
        self.calls.append(host.split(".")[0])
        self.bodies.append((request, json.loads(request.content)))
        item = self.queues[host].pop(0)
        if isinstance(item, Exception):
            raise item
        return item


MESSAGES = [{"role": "user", "content": "hi"}]
TIMEOUT = httpx.ReadTimeout("slow")


def test_primary_answers_with_the_configured_settings(monkeypatch):
    p = Providers(monkeypatch, primary=[completion(GOOD)])
    result = llm.complete(MESSAGES)
    assert result.provider == "primary" and result.reply.answer == "Use the filter." and result.errors == []
    request, body = p.bodies[0]
    assert request.headers["authorization"] == "Bearer test-key"
    assert str(request.url) == f"{PRIMARY}/chat/completions"
    assert body["model"] == config.LLM_PRIMARY_MODEL and body["temperature"] == 0
    assert body["response_format"] == {"type": "json_object"}


@pytest.mark.parametrize("failure", [httpx.Response(429), httpx.Response(503), TIMEOUT])
def test_retries_once_then_uses_fallback(monkeypatch, failure):
    p = Providers(monkeypatch, primary=[failure, failure], fallback=[completion(GOOD)])
    result = llm.complete(MESSAGES)
    assert p.calls == ["primary", "primary", "fallback"]
    assert result.provider == "fallback" and len(result.errors) == 1


def test_a_successful_retry_stays_on_primary(monkeypatch):
    p = Providers(monkeypatch, primary=[httpx.Response(429), completion(GOOD)])
    assert llm.complete(MESSAGES).provider == "primary" and p.calls == ["primary", "primary"]


def test_bad_key_goes_straight_to_fallback(monkeypatch):
    p = Providers(monkeypatch, primary=[httpx.Response(401)], fallback=[completion(GOOD)])
    assert llm.complete(MESSAGES).errors == ["primary: HTTP 401"] and p.calls == ["primary", "fallback"]


def test_unreachable_primary_goes_to_fallback(monkeypatch):
    p = Providers(monkeypatch, primary=[httpx.ConnectError("no route")], fallback=[completion(GOOD)])
    assert llm.complete(MESSAGES).provider == "fallback" and p.calls == ["primary", "fallback"]


def test_both_failing_raises(monkeypatch):
    Providers(monkeypatch, primary=[httpx.Response(500), httpx.Response(500)], fallback=[httpx.ConnectError("off")])
    with pytest.raises(llm.AllProvidersFailed) as e:
        llm.complete(MESSAGES)
    assert len(e.value.errors) == 2


@pytest.mark.parametrize("bad", [
    completion("not json"), completion(None), completion('{"answer": "x"}'), completion('{"answer": " ", "status": "ok"}'),
    httpx.Response(400, json={"error": {"code": "json_validate_failed"}}),
])
def test_invalid_output_is_retried_with_a_reminder(monkeypatch, bad):
    p = Providers(monkeypatch, primary=[bad, completion(GOOD)])
    result = llm.complete(MESSAGES)
    assert result.reply.answer == "Use the filter." and not result.invalid_json
    assert p.bodies[1][1]["messages"][-1]["content"] == llm.JSON_REMINDER


def test_still_invalid_gives_the_safe_answer(monkeypatch):
    Providers(monkeypatch, primary=[completion("nope"), completion("still nope")])
    result = llm.complete(MESSAGES)
    assert result.invalid_json and result.reply.answer == llm.GENERIC_ANSWER
    assert result.reply.status == "ok" and result.reply.highlight == []
    assert result.errors == ["primary: invalid JSON after retry"]


# ------------------------------------------------------------------ what the model is sent
@pytest.mark.parametrize("dashboard", ALL_DASHBOARDS)
def test_system_prompt_is_only_the_template_and_description(dashboard):
    description = load_description(dashboard)
    messages = llm.build_messages(description, "How?", [], [])
    template = (llm.PROMPTS_DIR / f"{config.PROMPT_VERSION}.txt").read_text(encoding="utf-8")
    assert messages[0]["content"] == template.replace(llm.DESCRIPTION_PLACEHOLDER, description.model_dump_json(indent=1))
    assert llm.DESCRIPTION_PLACEHOLDER not in messages[0]["content"]


@pytest.mark.parametrize("dashboard", ALL_DASHBOARDS)
def test_no_dataset_values_or_answers_in_the_prompt(dashboard):
    prompt = llm.build_messages(load_description(dashboard), "How?", [], [])[0]["content"]
    rows = load_data(dashboard).rows
    for column in rows[0]:
        values = {r[column] for r in rows}
        if len(values) >= 30 and isinstance(rows[0][column], str):  # names, ids, dates: individual records
            assert not [v for v in values if v in prompt], column
    with open(STUDY_DIR / "answer_key" / "answer_key.csv", encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            if row["taskId"].startswith(dashboard) and re.fullmatch(r"\d+", row["correctAnswer"]) and int(row["correctAnswer"]) > 12:
                assert not re.search(rf"\b{row['correctAnswer']}\b", prompt), row["taskId"]


def test_user_message_has_known_selection_and_only_recent_history():
    description = load_description("high_a")
    good = description.elements[0].elementId
    history = [AssistMessage(role="user", content=str(i)) for i in range(10)]
    messages = llm.build_messages(description, "What is this?", [good, "fake_id"], history)
    assert [m["content"] for m in messages[1:-1]] == [str(i) for i in range(4, 10)]
    assert messages[-1]["content"] == f"Selected elements: {good}\nQuestion: What is this?"


# ------------------------------------------------------------------ the route, using the model
@pytest.fixture
def real_backend(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "ASSISTANT_BACKEND", "llm")
    monkeypatch.setattr(config, "LOG_DIR", tmp_path)
    client.post("/api/session", json={"participantCode": ASSISTANT})
    return tmp_path


def ask(dashboard="high_a"):
    return client.post("/api/assist", json={
        "participant": ASSISTANT, "dashboardId": dashboard, "taskId": f"{dashboard}_t1", "modality": "chat",
        "question": "How?", "selectedElementIds": [], "history": [],
    })


def logged(log_dir):
    return [json.loads(l) for l in (log_dir / f"{ASSISTANT}.jsonl").read_text(encoding="utf-8").splitlines()]


def test_route_reports_provider_and_drops_unknown_highlights(monkeypatch, real_backend):
    known = load_description("high_a").elements[0].elementId
    reply = json.dumps({"answer": "Look here.", "status": "ok", "highlight": [known, "invented_id"]})
    Providers(monkeypatch, primary=[completion(reply)])
    res = ask().json()
    assert res["highlight"] == [known] and res["provider"] == "primary"
    assert res["promptVersion"] == config.PROMPT_VERSION and isinstance(res["latencyMs"], int)


def test_route_returns_503_and_logs_when_both_fail(monkeypatch, real_backend):
    Providers(monkeypatch, primary=[httpx.Response(401)], fallback=[httpx.ConnectError("off")])
    assert ask().status_code == 503
    errors = [e for e in logged(real_backend) if e["event"] == "assist_error"]
    assert [e["data"]["message"] for e in errors] == ["primary: HTTP 401", "fallback: connection failed: ConnectError"]


def test_route_logs_invalid_json_and_still_answers(monkeypatch, real_backend):
    Providers(monkeypatch, primary=[completion("x"), completion("y")])
    res = ask().json()
    assert res["answer"] == llm.GENERIC_ANSWER and res["status"] == "ok" and res["highlight"] == []
    errors = [e for e in logged(real_backend) if e["event"] == "assist_error"]
    assert errors[0]["data"]["message"] == "primary: invalid JSON after retry" and errors[0]["taskId"] == "high_a_t1"
