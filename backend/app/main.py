"""FastAPI app for the Dashboard Assistant Study.

Run from backend/:  uvicorn app.main:app --reload --port 8765
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app import config, recordings
from app.routes import assist, log, recording, session


@asynccontextmanager
async def lifespan(_app: FastAPI):
    recordings.start_periodic_sync()  # uploads recordings left over from earlier, then retries every few minutes
    yield


app = FastAPI(title="Dashboard Assistant Study API", lifespan=lifespan)
app.include_router(assist.router)
app.include_router(session.router)
app.include_router(log.router)
app.include_router(recording.router)


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "promptVersion": config.PROMPT_VERSION, "recordings": recordings.status()}
