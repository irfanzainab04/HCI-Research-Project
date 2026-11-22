"""Settings loaded from backend/.env (see .env.example)."""
import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")


def get(name: str, default: str = "") -> str:
    return os.getenv(name, default)


PROMPT_VERSION = get("PROMPT_VERSION", "v2")
LOG_DIR = (BACKEND_DIR / get("LOG_DIR", "../logs")).resolve()
FRONTEND_DIST = (BACKEND_DIR / get("FRONTEND_DIST", "../frontend/dist")).resolve()

LLM_PRIMARY_BASE_URL = get("LLM_PRIMARY_BASE_URL", "https://api.groq.com/openai/v1")
LLM_PRIMARY_API_KEY = get("LLM_PRIMARY_API_KEY")
LLM_PRIMARY_MODEL = get("LLM_PRIMARY_MODEL", "openai/gpt-oss-20b")
LLM_FALLBACK_BASE_URL = get("LLM_FALLBACK_BASE_URL", "http://localhost:11434/v1")
LLM_FALLBACK_API_KEY = get("LLM_FALLBACK_API_KEY", "ollama")
LLM_FALLBACK_MODEL = get("LLM_FALLBACK_MODEL", "qwen2.5:7b")
LLM_TEMPERATURE = float(get("LLM_TEMPERATURE", "0"))
LLM_TIMEOUT_SECONDS = float(get("LLM_TIMEOUT_SECONDS", "12"))
LLM_HISTORY_MESSAGES = 6

# "llm" calls the configured models. "stub" is the offline placeholder, used by
# the automated tests so they never call a provider.
ASSISTANT_BACKEND = get("ASSISTANT_BACKEND", "llm")

# Screen recordings: saved under LOG_DIR/recordings, then uploaded to Google Drive.
# "off" keeps them on the server only (the automated tests use this).
DRIVE_UPLOADS = get("DRIVE_UPLOADS", "on")
DRIVE_FOLDER_NAME = get("DRIVE_FOLDER_NAME", "Study recordings")
GOOGLE_CLIENT_FILE = (BACKEND_DIR / get("GOOGLE_CLIENT_FILE", "google-client.json")).resolve()
GOOGLE_TOKEN_FILE = (BACKEND_DIR / get("GOOGLE_TOKEN_FILE", "google-token.json")).resolve()
RECORDING_SYNC_SECONDS = int(get("RECORDING_SYNC_SECONDS", "300"))
RECORDING_STALE_MINUTES = int(get("RECORDING_STALE_MINUTES", "30"))
RECORDING_MAX_CHUNK_MB = int(get("RECORDING_MAX_CHUNK_MB", "25"))
RECORDINGS_DELETE_AFTER_UPLOAD = get("RECORDINGS_DELETE_AFTER_UPLOAD", "false").lower() == "true"
