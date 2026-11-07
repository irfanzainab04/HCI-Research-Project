"""FastAPI app for the Dashboard Assistant Study.

Run from backend/:  uvicorn app.main:app --reload
"""
from fastapi import FastAPI

from app import config

app = FastAPI(title="Dashboard Assistant Study API")


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "promptVersion": config.PROMPT_VERSION}
