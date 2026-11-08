"""Settings loaded from backend/.env (see .env.example)."""
import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")


def get(name: str, default: str = "") -> str:
    return os.getenv(name, default)


PROMPT_VERSION = get("PROMPT_VERSION", "v1")
LOG_DIR = (BACKEND_DIR / get("LOG_DIR", "../logs")).resolve()

# Recorded in every log header. Nothing calls these models yet: the assistant
# currently answers from a placeholder (see ASSISTANT_BACKEND).
LLM_PRIMARY_MODEL = get("LLM_PRIMARY_MODEL", "openai/gpt-oss-20b")
LLM_FALLBACK_MODEL = get("LLM_FALLBACK_MODEL", "qwen2.5:7b")
LLM_TEMPERATURE = float(get("LLM_TEMPERATURE", "0"))
ASSISTANT_BACKEND = "stub"
