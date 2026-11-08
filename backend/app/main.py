"""FastAPI app for the Dashboard Assistant Study.

Run from backend/:  uvicorn app.main:app --reload --port 8765
"""
from fastapi import FastAPI

from app import config
from app.routes import assist, log, session

app = FastAPI(title="Dashboard Assistant Study API")
app.include_router(assist.router)
app.include_router(session.router)
app.include_router(log.router)


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "promptVersion": config.PROMPT_VERSION}
