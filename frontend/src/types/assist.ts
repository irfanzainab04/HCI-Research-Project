// Assistant API types. Keep in sync with backend/app/schemas.py.

export type Modality = "chat" | "voice" | "lasso_chat" | "lasso_voice";
export type AssistStatus = "ok" | "NOT_IN_DASHBOARD";

export interface AssistMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AssistRequest {
  participant: string;
  dashboardId: string;
  taskId: string | null;
  modality: Modality;
  question: string;
  selectedElementIds: string[];
  history: AssistMessage[];
}

export interface AssistResponse {
  answer: string;
  status: AssistStatus;
  highlight: string[];
  provider: string;
  latencyMs: number;
  promptVersion: string;
}
