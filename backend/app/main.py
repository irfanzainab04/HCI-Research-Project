"""FastAPI app for the Dashboard Assistant Study.

Run from backend/:  uvicorn app.main:app --reload --port 8765

When frontend/dist exists (after `npm run build`), the app also serves the website,
so a deployed study is one program on one port. In development Vite serves it instead.
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse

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


# The built website. Registered last, so every /api route above wins.
@app.get("/{path:path}", include_in_schema=False)
def website(path: str) -> FileResponse:
    dist = config.FRONTEND_DIST
    if path.startswith("api/") or not (dist / "index.html").exists():
        raise HTTPException(status_code=404)
    file = (dist / path).resolve()
    if path and file.is_file() and file.is_relative_to(dist):
        return FileResponse(file)
    return FileResponse(dist / "index.html")  # the page routes itself (/, /guide/<id>)
