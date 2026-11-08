// The ordered screens of one participant session.
import type { SessionInfo } from "../types/log";

export type Step =
  | { kind: "consent" }
  | { kind: "dashboard"; dashboardId: string; practice: boolean }
  | { kind: "questionnaires"; dashboardId: string }
  | { kind: "final" }
  | { kind: "end" };

export function buildSteps(session: Pick<SessionInfo, "sequence">): Step[] {
  const steps: Step[] = [{ kind: "consent" }];
  for (const dashboardId of session.sequence) {
    const practice = dashboardId === "practice";
    steps.push({ kind: "dashboard", dashboardId, practice });
    if (!practice) steps.push({ kind: "questionnaires", dashboardId });
  }
  steps.push({ kind: "final" }, { kind: "end" });
  return steps;
}
