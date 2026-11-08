"""POST /api/session: looks up a participant and opens their log file."""
from fastapi import APIRouter, HTTPException

from app import config
from app.assignment import dashboard_sequence, load_assignment
from app.logstore import start_session
from app.schemas import SessionRequest, SessionResponse

router = APIRouter()


@router.post("/api/session")
def create_session(body: SessionRequest) -> SessionResponse:
    code = body.participantCode.strip().upper()
    row = load_assignment().get(code)
    if row is None:
        raise HTTPException(status_code=404, detail=f"Unknown participant code '{code}'")
    already_started = start_session(row)
    return SessionResponse(
        participantCode=code,
        condition=row.condition,
        assignment=row,
        sequence=dashboard_sequence(row),
        alreadyStarted=already_started,
        assistantBackend=config.ASSISTANT_BACKEND,
    )
