import { useState, type FormEvent } from "react";
import type { SessionInfo } from "../types/log";
import { startSession } from "./api";

/** Experimenter screen: enter the participant code. */
export default function SessionSetup({ onStart }: { onStart: (s: SessionInfo) => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [existing, setExisting] = useState<SessionInfo | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const session = await startSession(code.trim());
      if (session.alreadyStarted) setExisting(session);
      else onStart(session);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <main className="screen">
      <h1>Start session</h1>
      <p>Experimenter: enter the participant code from the assignment sheet.</p>
      <form onSubmit={submit} className="setup-form">
        <label htmlFor="code">Participant code</label>
        <input id="code" data-testid="participant-code" value={code} autoComplete="off"
          onChange={(e) => { setCode(e.target.value); setExisting(null); }} />
        <button type="submit" className="primary" data-testid="start-session" disabled={!code.trim()}>Start</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
      {existing && (
        <div className="form-warning" role="alert">
          <p>A log already exists for {existing.participantCode}. Continuing adds to the same file from the first screen.</p>
          <button type="button" data-testid="continue-existing" onClick={() => onStart(existing)}>Continue anyway</button>
        </div>
      )}
    </main>
  );
}
