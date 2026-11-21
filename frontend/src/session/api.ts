import type { SessionInfo } from "../types/log";

export async function startSession(participantCode: string): Promise<SessionInfo> {
  const res = await fetch("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ participantCode }),
  });
  if (res.status === 404) throw new Error(`The code "${participantCode}" is not in the assignment table.`);
  if (!res.ok) throw new Error("The server could not start the session. Is the backend running?");
  return res.json();
}

/** Gives a new participant the next unused code from the assignment table. */
export async function nextSession(): Promise<SessionInfo> {
  const res = await fetch("/api/session/next", { method: "POST" });
  if (res.status === 409) throw new Error("The study is full: every participant code has been used. Please contact the research team.");
  if (!res.ok) throw new Error("The study could not be started. Please try again in a moment, or contact the research team.");
  return res.json();
}
