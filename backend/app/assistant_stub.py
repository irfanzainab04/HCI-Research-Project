"""Placeholder assistant used until the Groq model is integrated.

It makes no network call and contains no AI. It builds a reply from the
dashboard description only (never from the data or the answer key), so the
assistant interface can be built and tested. To integrate the model, replace
the call to `respond` in routes/assist.py and set config.ASSISTANT_BACKEND.
"""
from __future__ import annotations

import re

from app.schemas import AssistStatus, DashboardDescription, DescriptionElement

MAX_ELEMENTS = 2
STOP_WORDS = {"the", "and", "for", "by", "of", "per", "over", "with", "this", "that", "what", "how", "does"}


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z]+", text.lower()) if len(w) > 2 and w not in STOP_WORDS}


def _singular(words: set[str]) -> set[str]:
    return {w[:-1] if w.endswith("s") else w for w in words}


def _best_matches(question: str, description: DashboardDescription) -> list[DescriptionElement]:
    asked = _singular(_words(question))
    scored = [(len(asked & _singular(_words(e.title))), e) for e in description.elements]
    best = max((score for score, _ in scored), default=0)
    return [e for score, e in scored if score == best][:MAX_ELEMENTS] if best else []


def respond(
    question: str, selected_ids: list[str], description: DashboardDescription
) -> tuple[str, AssistStatus, list[str]]:
    """Returns (answer, status, element ids to highlight)."""
    by_id = {e.elementId: e for e in description.elements}
    whole_elements = [i.split(":", 1)[0] for i in selected_ids]  # "chart:x_axis" counts as its chart
    selected = [by_id[i] for i in whole_elements if i in by_id][:MAX_ELEMENTS]
    elements = selected or _best_matches(question, description)
    if not elements:
        return (
            "That is not something this dashboard describes. "
            "Try the filters along the top, then look at the charts, or open the user guide.",
            "NOT_IN_DASHBOARD",
            [],
        )
    answer = " ".join(f"{e.title}: {e.shows} {e.howToUse}" for e in elements)
    return answer, "ok", [e.elementId for e in elements]
