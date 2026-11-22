import { useState } from "react";
import type { Logger } from "../logging/logger";
import { recorder, recordingSupported, type StartResult } from "./recorder";

// Only development builds can skip (automated tests, local previews). The live site cannot.
const CAN_SKIP = import.meta.env.VITE_STUDY_MODE !== "on";

const PROBLEM: Record<Exclude<StartResult, { ok: true }>["reason"], string> = {
  unsupported: "This browser cannot record the screen. Please use Google Chrome on a computer.",
  denied: "Recording did not start. Click Start recording again and allow screen sharing.",
  not_entire_screen: "Please choose Entire screen, not a window or a tab.",
  server: "The study server could not start the recording. Please try again in a moment.",
};

interface Props {
  participant: string;
  logger: Logger;
  onDone: (skipped: boolean) => void;
}

/** Starts the screen and microphone recording before the study begins. */
export default function RecordingStep({ participant, logger, onDone }: Props) {
  const [problem, setProblem] = useState<string | null>(recordingSupported() ? null : PROBLEM.unsupported);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    setProblem(null);
    const result = await recorder.start(participant, logger);
    setBusy(false);
    if (result.ok) onDone(false);
    else setProblem(PROBLEM[result.reason]);
  };

  const skip = () => {
    logger.log("recording_skip", { reason: problem ?? "chose to skip" });
    onDone(true);
  };

  return (
    <main className="screen" data-testid="recording-step">
      {/* TEAM INPUT NEEDED: recording wording must match the consent form */}
      <h1>Screen recording</h1>
      <p>This session is recorded so the research team can review it. We record your whole screen and your microphone.</p>
      <ol>
        <li>Click <b>Start recording</b>.</li>
        <li>In the window that opens, choose <b>Entire screen</b> and click <b>Share</b>.</li>
        <li>Allow the microphone if the browser asks.</li>
      </ol>
      <p>Please do not press <b>Stop sharing</b> until the session is over.</p>
      {problem && <p className="form-error" role="alert">{problem}</p>}
      <div className="task-actions">
        <button type="button" className="primary" data-testid="recording-start" disabled={busy || !recordingSupported()} onClick={start}>
          {busy ? "Starting…" : "Start recording"}
        </button>
      </div>
      {problem && <p>If it still does not work, please contact the research team; the study cannot continue without the recording.</p>}
      {CAN_SKIP && <p><button type="button" className="link-button" data-testid="recording-skip" onClick={skip}>Skip recording (development only)</button></p>}
    </main>
  );
}
