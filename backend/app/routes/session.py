"""POST /api/session: looks up a participant and opens their log file.
POST /api/session/next: gives a new participant the next unused code."""
import threading

from fastapi import APIRouter, HTTPException

from app import config
from app.assignment import dashboard_sequence, load_assignment
from app.logstore import session_exists, start_session
from app.schemas import AssignmentRow, SessionRequest, SessionResponse

router = APIRouter()
_claim = threading.Lock()


def _response(row: AssignmentRow, already_started: bool) -> SessionResponse:
    return SessionResponse(
        participantCode=row.participantCode,
        condition=row.condition,
        assignment=row,
        sequence=dashboard_sequence(row),
        alreadyStarted=already_started,
        assistantBackend=config.ASSISTANT_BACKEND,
    )


@router.post("/api/session")
def create_session(body: SessionRequest) -> SessionResponse:
    code = body.participantCode.strip().upper()
    row = load_assignment().get(code)
    if row is None:
        raise HTTPException(status_code=404, detail=f"Unknown participant code '{code}'")
    return _response(row, start_session(row))


@router.post("/api/session/next")
def next_session() -> SessionResponse:
    """Takes the first code in the assignment table that has no log yet, in table order,
    so conditions and orders stay balanced as people arrive. Writing the log header claims
    the code; the lock stops two people arriving together from getting the same one."""
    with _claim:
        for row in load_assignment().values():
            if not session_exists(row.participantCode):
                start_session(row)
                return _response(row, False)
    raise HTTPException(status_code=409, detail="Every participant code in the assignment table has been used")
