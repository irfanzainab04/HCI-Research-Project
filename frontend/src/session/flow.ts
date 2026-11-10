// The ordered screens of one participant session.
import type { SessionInfo } from "../types/log";

export type Step =
  | { kind: "consent" }
  | { kind: "background" }
  | { kind: "training" }
  | { kind: "dashboard"; dashboardId: string; practice: boolean }
  | { kind: "questionnaires"; dashboardId: string }
  | { kind: "awareness"; dashboardId: string }
  | { kind: "final" }
  | { kind: "end" };

/** Puts a dashboard's tasks in the participant's order. Practice has fewer tasks and keeps its own order. */
export function orderTasks<T>(tasks: T[], taskOrder: string): T[] {
  const numbers = taskOrder.split("-").map(Number);
  return tasks.length === numbers.length ? numbers.map((n) => tasks[n - 1]) : tasks;
}

export function buildSteps(session: Pick<SessionInfo, "sequence">): Step[] {
  const steps: Step[] = [{ kind: "consent" }, { kind: "background" }, { kind: "training" }];
  for (const dashboardId of session.sequence) {
    const practice = dashboardId === "practice";
    steps.push({ kind: "dashboard", dashboardId, practice });
    if (!practice) steps.push({ kind: "questionnaires", dashboardId });
  }
  // After every dashboard is finished, so these questions cannot teach what is still to be discovered.
  for (const dashboardId of session.sequence) {
    if (dashboardId !== "practice") steps.push({ kind: "awareness", dashboardId });
  }
  steps.push({ kind: "final" }, { kind: "end" });
  return steps;
}
