"""Screen recording upload: start, one chunk at a time, finish."""
from fastapi import APIRouter, HTTPException, Request

from app import config, recordings
from app.assignment import load_assignment
from app.logstore import session_exists
from app.schemas import RecordingFinish, RecordingStart

router = APIRouter()


@router.post("/api/recording/start")
def start(body: RecordingStart) -> dict:
    if body.participant not in load_assignment():
        raise HTTPException(status_code=404, detail="Unknown participant")
    if not session_exists(body.participant):
        raise HTTPException(status_code=409, detail="No session started")
    return {"recordingId": recordings.new_recording_id(body.participant)}


def _folder(recording_id: str):
    folder = recordings.folder_of(recording_id)
    if folder is None:
        raise HTTPException(status_code=404, detail="Unknown recording")
    return folder


@router.put("/api/recording/{recording_id}/chunk/{seq}")
async def chunk(recording_id: str, seq: int, request: Request) -> dict:
    folder = _folder(recording_id)
    if not 0 <= seq < 100_000:
        raise HTTPException(status_code=422, detail="Bad chunk number")
    data = await request.body()
    if not data or len(data) > config.RECORDING_MAX_CHUNK_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Chunk empty or too large")
    try:
        recordings.save_chunk(folder, seq, data)
    except FileExistsError:
        raise HTTPException(status_code=409, detail="Recording already finished")
    return {"saved": seq}


@router.post("/api/recording/{recording_id}/finish")
def finish(recording_id: str, body: RecordingFinish) -> dict:
    recordings.finish(_folder(recording_id), body.chunks, body.reason)
    return {"finished": recording_id}
