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
