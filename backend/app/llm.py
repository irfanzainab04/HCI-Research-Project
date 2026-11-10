"""One OpenAI-compatible chat client: Groq as primary, Ollama as fallback.

Only the dashboard description, the participant's question, their selection and
the recent conversation are sent. Dataset rows and task answers never reach
this module.
"""
from __future__ import annotations

import json
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

import httpx
from pydantic import BaseModel, ValidationError

from app import config
from app.schemas import AssistMessage, AssistStatus, DashboardDescription

PROMPTS_DIR = Path(__file__).resolve().parent / "prompts"
DESCRIPTION_PLACEHOLDER = "{{DESCRIPTION_JSON}}"
RETRY_DELAY_S = 0.5
JSON_REMINDER = 'Your last reply was not valid JSON. Return valid JSON only: {"answer": string, "status": "ok" or "NOT_IN_DASHBOARD", "highlight": [elementId, ...]}'
GENERIC_ANSWER = "Sorry, I could not work that out. Try asking about one chart or filter, or open the user guide."


class ModelReply(BaseModel):
    answer: str
    status: AssistStatus
    highlight: list[str] = []


@dataclass
class Provider:
    name: str
    base_url: str
    api_key: str
    model: str


@dataclass
class LLMResult:
    reply: ModelReply
    provider: str
    errors: list[str] = field(default_factory=list)
    invalid_json: bool = False


class AllProvidersFailed(Exception):
    def __init__(self, errors: list[str]):
        super().__init__("; ".join(errors))
        self.errors = errors


class _RetryableError(Exception):
    """Timeout, HTTP 429 or 5xx: worth one more try."""


class _ProviderError(Exception):
    """Any other failure: go straight to the fallback."""


def _new_client() -> httpx.Client:
    return httpx.Client(timeout=config.LLM_TIMEOUT_SECONDS)


def _providers() -> list[Provider]:
    return [
        Provider("primary", config.LLM_PRIMARY_BASE_URL, config.LLM_PRIMARY_API_KEY, config.LLM_PRIMARY_MODEL),
        Provider("fallback", config.LLM_FALLBACK_BASE_URL, config.LLM_FALLBACK_API_KEY, config.LLM_FALLBACK_MODEL),
    ]


def build_messages(
    description: DashboardDescription, question: str, selected_ids: list[str], history: list[AssistMessage]
) -> list[dict]:
    template = (PROMPTS_DIR / f"{config.PROMPT_VERSION}.txt").read_text(encoding="utf-8")
    system = template.replace(DESCRIPTION_PLACEHOLDER, description.model_dump_json(indent=1))
    known = description.highlight_ids()
    selected = [i for i in selected_ids if i in known]
    user = f"Selected elements: {', '.join(selected) or 'none'}\nQuestion: {question}"
    recent = [{"role": m.role, "content": m.content} for m in history[-config.LLM_HISTORY_MESSAGES:]]
    return [{"role": "system", "content": system}, *recent, {"role": "user", "content": user}]


def _request(client: httpx.Client, provider: Provider, messages: list[dict]) -> str:
    """Sends one request and returns the model's text ("" if it produced no usable text)."""
    try:
        response = client.post(
            f"{provider.base_url.rstrip('/')}/chat/completions",
            headers={"Authorization": f"Bearer {provider.api_key}"},
            json={
                "model": provider.model,
                "messages": messages,
                "temperature": config.LLM_TEMPERATURE,
                "response_format": {"type": "json_object"},
            },
        )
    except httpx.TimeoutException as e:
        raise _RetryableError("timeout") from e
    except httpx.TransportError as e:
        raise _ProviderError(f"connection failed: {type(e).__name__}") from e

    if response.status_code == 429 or response.status_code >= 500:
        raise _RetryableError(f"HTTP {response.status_code}")
    if response.status_code == 400 and "json_validate_failed" in response.text:
        return ""  # Groq refused the model's output for not being JSON
    if response.status_code != 200:
        raise _ProviderError(f"HTTP {response.status_code}")
    try:
        return response.json()["choices"][0]["message"]["content"] or ""
    except (ValueError, KeyError, IndexError, TypeError) as e:
        raise _ProviderError("malformed response") from e


def _request_with_retry(client: httpx.Client, provider: Provider, messages: list[dict]) -> str:
    try:
        return _request(client, provider, messages)
    except _RetryableError:
        time.sleep(RETRY_DELAY_S)
        return _request(client, provider, messages)


def _parse(text: str) -> Optional[ModelReply]:
    try:
        reply = ModelReply.model_validate(json.loads(text))
    except (ValueError, ValidationError):
        return None
    return reply if reply.answer.strip() else None


def complete(messages: list[dict]) -> LLMResult:
    """Returns the first usable reply, or raises AllProvidersFailed."""
    errors: list[str] = []
    with _new_client() as client:
        for provider in _providers():
            try:
                text = _request_with_retry(client, provider, messages)
            except (_RetryableError, _ProviderError) as e:
                errors.append(f"{provider.name}: {e}")
                continue

            reply = _parse(text)
            if reply is None:
                retry_messages = [*messages, {"role": "assistant", "content": text}, {"role": "user", "content": JSON_REMINDER}]
                try:
                    reply = _parse(_request_with_retry(client, provider, retry_messages))
                except (_RetryableError, _ProviderError) as e:
                    errors.append(f"{provider.name}: {e}")
            if reply is None:
                errors.append(f"{provider.name}: invalid JSON after retry")
                generic = ModelReply(answer=GENERIC_ANSWER, status="ok", highlight=[])
                return LLMResult(generic, provider.name, errors, invalid_json=True)
            return LLMResult(reply, provider.name, errors)
    raise AllProvidersFailed(errors)
