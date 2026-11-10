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
