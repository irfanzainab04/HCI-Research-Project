"""Reads study/assignment/assignment.csv."""
from __future__ import annotations

import csv

from app.schemas import AssignmentRow
from app.study_files import STUDY_DIR

ASSIGNMENT_FILE = STUDY_DIR / "assignment" / "assignment.csv"


def load_assignment() -> dict[str, AssignmentRow]:
    with open(ASSIGNMENT_FILE, encoding="utf-8", newline="") as f:
        rows = [AssignmentRow.model_validate(r) for r in csv.DictReader(f)]
    return {r.participantCode: r for r in rows}


def dashboard_sequence(row: AssignmentRow) -> list[str]:
    """Practice first, then one dashboard per level in the row's order."""
    version = {"low": row.lowVersion, "med": row.medVersion, "high": row.highVersion}
    return ["practice", *(version[level] for level in row.order.split("-"))]
