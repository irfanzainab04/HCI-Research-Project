// Types for the study content files. Keep in sync with backend/app/schemas.py.

export type Agg = "count" | "sum" | "avg";
export type ValueFormat = "integer" | "decimal1" | "currency" | "currency2" | "hours";
export type Level = "practice" | "low" | "medium" | "high";

// ---------------------------------------------------------------- dashboard config
export interface YSpec {
  agg: Agg;
  field?: string | null;
  label: string;
  format?: ValueFormat;
}

export interface Metric {
  label: string;
  agg: Agg;
  field?: string | null;
  format?: ValueFormat;
}

export interface TooltipSpec {
  extra: Metric[];
}

export interface CrossFilterSpec {
  field: string;
  label: string;
  /** Ctrl+click adds marks to the selection. */
  multiSelect?: boolean;
}

export interface DrillLevel {
  field: string;
  label: string;
}

export interface RecordColumn {
  field: string;
  label: string;
  format?: ValueFormat | null;
}

export interface DrilldownSpec {
  levels: DrillLevel[];
  recordColumns: RecordColumn[];
  recordSort: { field: string; dir: "asc" | "desc" };
}

/** Right-clicking a mark lists the records behind it (Power BI's drill-through). */
export interface ShowRecordsSpec {
  recordColumns: RecordColumn[];
  recordSort: { field: string; dir: "asc" | "desc" };
}

export interface Interactions {
  tooltip: boolean | TooltipSpec;
  /** Clicking a legend name hides or shows it. */
  legendToggle?: boolean;
  crossFilter?: CrossFilterSpec | null;
  drilldown?: DrilldownSpec | null;
  showRecords?: ShowRecordsSpec | null;
}

export interface GridPos {
  col: number;
  row: number;
  w: number;
  h: number;
}

export type ChartType = "bar" | "stackedBar" | "line" | "pie" | "kpi" | "table";

export interface ChartConfig {
  id: string;
  type: ChartType;
  title: string;
  x?: string | null;
  xLabel?: string | null;
  xFormat?: "month" | null;
  sort?: "valueDesc" | "labelAsc" | "fixed" | null;
  categoryOrder?: string[] | null;
  series?: string | null;
  seriesOrder?: string[] | null;
  y?: YSpec | null;
  groupBy?: string | null;
  groupLabel?: string | null;
  metrics?: Metric[] | null;
  grid: GridPos;
  interactions: Interactions;
}

export interface FilterConfig {
  id: string;
  type: "dropdown" | "dateRange";
  field: string;
  label: string;
}

export interface DashboardConfig {
  id: string;
  title: string;
  level: Level;
  dataFile: string;
  filters: FilterConfig[];
  charts: ChartConfig[];
}

// ---------------------------------------------------------------- description
export interface DescriptionElement {
  elementId: string;
  kind: "chart" | "filter" | "control";
  title: string;
  position: string;
  shows: string;
  howToUse: string;
  parts?: Record<string, string | null> | null;
}

export interface DashboardDescription {
  dashboardId: string;
  overview: string;
  elements: DescriptionElement[];
}

// ---------------------------------------------------------------- tasks
export interface Task {
  taskId: string;
  type: "find_value" | "apply_filter" | "compare" | "explore";
  category: "lookup" | "explore" | "interpret";
  views: number;
  difficulty: "easy" | "medium" | "hard";
  prompt: string;
  answerType: "number" | "text" | "choice" | "state";
  options?: string[] | null;
  requiredState?: { filters: Record<string, FilterValue> } | null;
}

// ---------------------------------------------------------------- data
export type Row = Record<string, string | number>;

export interface DataFile {
  dashboardId: string;
  seed: number;
  rowCount: number;
  rows: Row[];
}

// ---------------------------------------------------------------- dashboard state
/** Dropdown: a value or null (= All). Date range: [from, to] (either may be null) or null. */
export type FilterValue = string | [string | null, string | null] | null;

export interface CrossFilter {
  chartId: string;
  field: string;
  values: string[];
}

/** Snapshot returned by getDashboardState(); logged with every task_submit. */
export interface DashboardStateSnapshot {
  dashboardId: string;
  filters: Record<string, FilterValue>;
  crossFilters: CrossFilter[];
  drill: Record<string, string[]>;
}
