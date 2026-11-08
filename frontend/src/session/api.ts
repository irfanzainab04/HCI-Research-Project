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
