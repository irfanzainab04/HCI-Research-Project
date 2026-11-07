"""Pydantic models for the study content files.

Keep in sync with frontend/src/types/study.ts. Every model forbids unknown
keys, so a typo in a JSON file fails validation instead of being ignored.
"""
from __future__ import annotations

from typing import Literal, Optional, Union

from pydantic import BaseModel, ConfigDict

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


class Interactions(Strict):
    tooltip: Union[bool, TooltipSpec]
    crossFilter: Optional[CrossFilterSpec] = None
    drilldown: Optional[DrilldownSpec] = None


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


# ---------------------------------------------------------------- tasks
class Task(Strict):
    taskId: str
    type: Literal["find_value", "apply_filter", "compare", "explore"]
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
