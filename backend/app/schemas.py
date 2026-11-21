"""Pydantic models for the study content files.

Keep in sync with frontend/src/types/study.ts. Every model forbids unknown
keys, so a typo in a JSON file fails validation instead of being ignored.
"""
from __future__ import annotations

from typing import Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field

Agg = Literal["count", "sum", "avg"]
ValueFormat = Literal["integer", "decimal1", "currency", "currency2", "hours"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------------------------------------------------------------- dashboard config
class YSpec(Strict):
    agg: Agg
    field: Optional[str] = None
    label: str
    format: ValueFormat = "integer"


class Metric(Strict):
    label: str
    agg: Agg
    field: Optional[str] = None
    format: ValueFormat = "integer"


class TooltipSpec(Strict):
    extra: list[Metric]


class CrossFilterSpec(Strict):
    field: str
    label: str
    multiSelect: bool = False  # Ctrl+click adds marks


class DrillLevel(Strict):
    field: str
    label: str


class RecordColumn(Strict):
    field: str
    label: str
    format: Optional[ValueFormat] = None


class RecordSort(Strict):
    field: str
    dir: Literal["asc", "desc"]


class DrilldownSpec(Strict):
    levels: list[DrillLevel]
    recordColumns: list[RecordColumn]
    recordSort: RecordSort


class ShowRecordsSpec(Strict):
    """Right-clicking a mark lists the records behind it (Power BI's drill-through)."""
    recordColumns: list[RecordColumn]
    recordSort: RecordSort


class Interactions(Strict):
    tooltip: Union[bool, TooltipSpec]
    legendToggle: bool = False  # clicking a legend name hides or shows it
    crossFilter: Optional[CrossFilterSpec] = None
    drilldown: Optional[DrilldownSpec] = None
    showRecords: Optional[ShowRecordsSpec] = None


class GridPos(Strict):
    col: int
    row: int
    w: int
    h: int


class ChartConfig(Strict):
    id: str
    type: Literal["bar", "stackedBar", "line", "pie", "kpi", "table"]
    title: str
    x: Optional[str] = None
    xLabel: Optional[str] = None
    xFormat: Optional[Literal["month"]] = None
    sort: Optional[Literal["valueDesc", "labelAsc", "fixed"]] = None
    categoryOrder: Optional[list[str]] = None
    series: Optional[str] = None
    seriesOrder: Optional[list[str]] = None
    y: Optional[YSpec] = None
    groupBy: Optional[str] = None
    groupLabel: Optional[str] = None
    metrics: Optional[list[Metric]] = None
    grid: GridPos
    interactions: Interactions


class FilterConfig(Strict):
    id: str
    type: Literal["dropdown", "dateRange"]
    field: str
    label: str


class DashboardConfig(Strict):
    id: str
    title: str
    level: Literal["practice", "low", "medium", "high"]
    dataFile: str
    filters: list[FilterConfig]
    charts: list[ChartConfig]


# ---------------------------------------------------------------- description
class DescriptionElement(Strict):
    elementId: str
    kind: Literal["chart", "filter", "control"]
    title: str
    position: str
    shows: str
    howToUse: str
    parts: Optional[dict[str, Optional[str]]] = None


class DashboardDescription(Strict):
    dashboardId: str
    overview: str
    elements: list[DescriptionElement]

    def highlight_ids(self) -> set[str]:
        """Everything that can be selected or highlighted: elements and "elementId:part" chart parts."""
        ids = {e.elementId for e in self.elements}
        for e in self.elements:
            ids |= {f"{e.elementId}:{part}" for part, label in (e.parts or {}).items() if label}
        return ids


# ---------------------------------------------------------------- tasks
class Task(Strict):
    taskId: str
    type: Literal["find_value", "apply_filter", "compare", "explore"]
    category: Literal["lookup", "explore", "interpret"]
    views: int = Field(ge=1)
    difficulty: Literal["easy", "medium", "hard"]
    prompt: str
    answerType: Literal["number", "text", "choice", "state"]
    options: Optional[list[str]] = None
    requiredState: Optional[dict] = None


# ---------------------------------------------------------------- data file
class DataFile(Strict):
    dashboardId: str
    seed: int
    rowCount: int
    rows: list[dict]


# ---------------------------------------------------------------- session and log
# Keep in sync with frontend/src/types/log.ts (test_session_log.py compares them).
Condition = Literal["guide", "assistant"]
LogEventName = Literal[
    "session_start", "session_end", "session_exit", "dashboard_start", "dashboard_end",
    "training_start", "training_end",
    "task_start", "task_submit", "task_skip",
    "filter_change", "cross_filter", "tooltip_show", "drilldown", "drill_back", "reset", "chart_click",
    "guide_open", "guide_section_view", "guide_tab_focus", "guide_tab_blur",
    "assist_request", "assist_response", "assist_error", "highlight_shown",
    "voice_start", "voice_end", "lasso_select", "info_box_shown",
    "questionnaire_submit",
    "recording_start", "recording_stop", "recording_skip", "recording_error",
]


class LogEvent(Strict):
    ts: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$")
    participant: str
    condition: Condition
    dashboardId: Optional[str]
    taskId: Optional[str]
    event: LogEventName
    data: dict


class LogBatch(Strict):
    events: list[LogEvent]


class RecordingStart(Strict):
    participant: str


class RecordingFinish(Strict):
    chunks: int = Field(ge=0)
    reason: str = Field(max_length=64)


class SessionRequest(Strict):
    participantCode: str


class AssignmentRow(Strict):
    participantCode: str
    condition: Condition
    lowVersion: str
    medVersion: str
    highVersion: str
    order: str
    taskOrder: str = Field(pattern=r"^[1-4]-[1-4]-[1-4]-[1-4]$")


class SessionResponse(Strict):
    participantCode: str
    condition: Condition
    assignment: AssignmentRow
    sequence: list[str]
    alreadyStarted: bool
    assistantBackend: str


# ---------------------------------------------------------------- assistant
# Keep in sync with frontend/src/types/assist.ts.
Modality = Literal["chat", "voice", "lasso_chat", "lasso_voice"]
AssistStatus = Literal["ok", "NOT_IN_DASHBOARD"]


class AssistMessage(Strict):
    role: Literal["user", "assistant"]
    content: str


class AssistRequest(Strict):
    participant: str
    dashboardId: str
    taskId: Optional[str]
    modality: Modality
    question: str = Field(min_length=1, max_length=2000)
    selectedElementIds: list[str]
    history: list[AssistMessage]


class AssistResponse(Strict):
    answer: str
    status: AssistStatus
    highlight: list[str]
    provider: str
    latencyMs: int
    promptVersion: str
