"""POST /api/log: validates a batch of events and appends it to the JSONL files."""
from collections import defaultdict

from fastapi import APIRouter, HTTPException

from app.assignment import load_assignment
from app.logstore import append_events, session_exists
from app.schemas import LogBatch, LogEvent

router = APIRouter()


@router.post("/api/log")
def write_log(batch: LogBatch) -> dict:
    assignment = load_assignment()
    by_participant: dict[str, list[LogEvent]] = defaultdict(list)
    for event in batch.events:
        row = assignment.get(event.participant)
        if row is None:
            raise HTTPException(status_code=422, detail=f"Unknown participant '{event.participant}'")
        if row.condition != event.condition:
            raise HTTPException(status_code=422, detail=f"Wrong condition for '{event.participant}'")
        if not session_exists(event.participant):
            raise HTTPException(status_code=409, detail=f"No session started for '{event.participant}'")
        by_participant[event.participant].append(event)
    written = sum(append_events(p, events) for p, events in by_participant.items())
    return {"received": len(batch.events), "written": written}
