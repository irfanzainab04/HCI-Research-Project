"""POST /api/assist: answers a participant's question about a dashboard.

The browser never talks to a model provider directly. For now the answer comes
from the placeholder in assistant_stub.py.
"""
import time

from fastapi import APIRouter, HTTPException

from app.assignment import load_assignment
from app.assistant_stub import respond
from app.schemas import AssistRequest, AssistResponse
from app.study_files import ALL_DASHBOARDS, load_description

router = APIRouter()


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
    answer, status, highlight = respond(body.question, body.selectedElementIds, description)
    known_ids = {e.elementId for e in description.elements}
    return AssistResponse(
        answer=answer,
        status=status,
        highlight=[i for i in highlight if i in known_ids],
        provider="stub",
        latencyMs=round((time.perf_counter() - started) * 1000),
        promptVersion="stub",
    )
