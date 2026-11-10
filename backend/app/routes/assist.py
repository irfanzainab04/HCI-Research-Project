"""POST /api/assist: answers a participant's question about a dashboard.

The browser never talks to a model provider directly, so API keys stay here.
"""
import time

from fastapi import APIRouter, HTTPException

from app import config, llm
from app.assignment import load_assignment
from app.assistant_stub import respond
from app.logstore import append_events, now_timestamp, session_exists
from app.schemas import AssistRequest, AssistResponse, Condition, LogEvent
from app.study_files import ALL_DASHBOARDS, load_description

router = APIRouter()


def _log_errors(body: AssistRequest, condition: Condition, errors: list[str]) -> None:
    """Records provider problems in the participant's log; the browser cannot see them."""
    if not errors or not session_exists(body.participant):
        return
    events = [
        LogEvent(
            ts=now_timestamp(), participant=body.participant, condition=condition, dashboardId=body.dashboardId,
            taskId=body.taskId, event="assist_error",
            data={"modality": body.modality, "question": body.question, "message": message, "source": "backend"},
        )
        for message in errors
    ]
    append_events(body.participant, events)


@router.post("/api/assist")
def assist(body: AssistRequest) -> AssistResponse:
    row = load_assignment().get(body.participant)
    if row is None:
        raise HTTPException(status_code=404, detail="Unknown participant")
    if row.condition != "assistant":
        raise HTTPException(status_code=403, detail="This participant has no assistant")
    if body.dashboardId not in ALL_DASHBOARDS:
        raise HTTPException(status_code=404, detail="Unknown dashboard")

    started = time.perf_counter()
    description = load_description(body.dashboardId)
    if config.ASSISTANT_BACKEND == "stub":
        answer, status, highlight = respond(body.question, body.selectedElementIds, description)
        provider, prompt_version = "stub", "stub"
    else:
        messages = llm.build_messages(description, body.question, body.selectedElementIds, body.history)
        try:
            result = llm.complete(messages)
        except llm.AllProvidersFailed as e:
            _log_errors(body, row.condition, e.errors)
            raise HTTPException(status_code=503, detail="The assistant is unavailable") from e
        _log_errors(body, row.condition, result.errors)
        answer, status, highlight = result.reply.answer, result.reply.status, result.reply.highlight
        provider, prompt_version = result.provider, config.PROMPT_VERSION

    known_ids = description.highlight_ids()
    return AssistResponse(
        answer=answer,
        status=status,
        highlight=[i for i in highlight if i in known_ids],
        provider=provider,
        latencyMs=round((time.perf_counter() - started) * 1000),
        promptVersion=prompt_version,
    )
