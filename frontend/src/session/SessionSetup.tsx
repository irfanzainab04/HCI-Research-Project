import { useState, type FormEvent } from "react";
import type { SessionInfo } from "../types/log";
import { nextSession, startSession } from "./api";

// On the live site the code entry is only for the research team (resuming after a crash,
// test runs): it appears when the link ends in ?experimenter. Development always shows it.
const SHOW_CODE_ENTRY =
  import.meta.env.VITE_STUDY_MODE !== "on" || new URLSearchParams(window.location.search).has("experimenter");

/** First screen. A participant starts with one click and is given the next unused code;
 *  an experimenter can still type a code, for example to resume a session after a crash. */
export default function SessionSetup({ onStart }: { onStart: (s: SessionInfo) => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [existing, setExisting] = useState<SessionInfo | null>(null);
  const [assigned, setAssigned] = useState<SessionInfo | null>(null);

  const startNew = async () => {
    setError(null);
    setBusy(true);
    try {
      setAssigned(await nextSession());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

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

  if (assigned) {
    return (
      <main className="screen">
        <h1>Your participant code</h1>
        {/* TEAM INPUT NEEDED: wording about keeping the code (withdrawal requests) */}
        <p className="participant-code-shown" data-testid="assigned-code">{assigned.participantCode}</p>
        <p>Please write this code down. It is the only way we can find your data if you later want to withdraw it. We never store your name.</p>
        <button type="button" className="primary" data-testid="assigned-continue" onClick={() => onStart(assigned)}>Continue</button>
      </main>
    );
  }

  return (
    <main className="screen">
      <h1>Dashboard study</h1>
      {/* TEAM INPUT NEEDED: welcome wording */}
      <p>Thank you for taking part. The session takes about 45 minutes. Please use Chrome on a laptop or desktop computer.</p>
      <button type="button" className="primary" data-testid="start-study" disabled={busy} onClick={startNew}>Start the study</button>
      {error && <p className="form-error" role="alert">{error}</p>}

      {SHOW_CODE_ENTRY && <details className="experimenter-entry" data-testid="experimenter-entry">
        <summary>Experimenter: enter a participant code</summary>
        <form onSubmit={submit} className="setup-form">
          <label htmlFor="code">Participant code</label>
          <input id="code" data-testid="participant-code" value={code} autoComplete="off"
            onChange={(e) => { setCode(e.target.value); setExisting(null); }} />
          <button type="submit" data-testid="start-session" disabled={!code.trim()}>Start</button>
        </form>
        {existing && (
          <div className="form-warning" role="alert">
            <p>A log already exists for {existing.participantCode}. Continuing adds to the same file from the first screen.</p>
            <button type="button" data-testid="continue-existing" onClick={() => onStart(existing)}>Continue anyway</button>
          </div>
        )}
      </details>}
    </main>
  );
}
