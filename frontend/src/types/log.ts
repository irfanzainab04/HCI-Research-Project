// Log event schema. Keep in sync with backend/app/schemas.py (a pytest compares the names).

export const LOG_EVENT_NAMES = [
  "session_start", "session_end", "dashboard_start", "dashboard_end",
  "task_start", "task_submit", "task_skip", "task_timeout",
  "filter_change", "cross_filter", "tooltip_show", "drilldown", "drill_back", "reset", "chart_click",
  "guide_open", "guide_section_view", "guide_tab_focus", "guide_tab_blur",
  "assist_request", "assist_response", "assist_error", "highlight_shown",
  "voice_start", "voice_end", "lasso_select",
  "questionnaire_submit",
] as const;

export type LogEventName = (typeof LOG_EVENT_NAMES)[number];
export type Condition = "guide" | "assistant";

export interface LogEvent {
  ts: string;
  participant: string;
  condition: Condition;
  dashboardId: string | null;
  taskId: string | null;
  event: LogEventName;
  data: Record<string, unknown>;
}

export interface AssignmentRow {
  participantCode: string;
  condition: Condition;
  lowVersion: string;
  medVersion: string;
  highVersion: string;
  order: string;
}

export interface SessionInfo {
  participantCode: string;
  condition: Condition;
  assignment: AssignmentRow;
  sequence: string[];
  alreadyStarted: boolean;
  /** "stub" until the AI model is integrated; the assistant panel says so. */
  assistantBackend: string;
}
