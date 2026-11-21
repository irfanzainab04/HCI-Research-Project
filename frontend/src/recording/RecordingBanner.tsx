import { useState, useSyncExternalStore } from "react";
import type { Logger } from "../logging/logger";
import { recorder } from "./recorder";

/**
 * Shown when the recording should be running but is not: after "Stop sharing",
 * or after a page reload (browsers end screen sharing on reload).
 */
export default function RecordingBanner({ participant, logger }: { participant: string; logger: Logger }) {
  const state = useSyncExternalStore(recorder.subscribe, () => recorder.state);
  const [problem, setProblem] = useState<string | null>(null);
  if (state === "recording") return null;

  const restart = async () => {
    const result = await recorder.start(participant, logger);
    setProblem(result.ok ? null : "Recording did not start. Choose Entire screen and allow sharing.");
  };

  return (
    <div className="recording-banner" role="alert" data-testid="recording-banner">
      Screen recording is off.
      <button type="button" data-testid="recording-restart" onClick={restart}>Start recording again</button>
      {problem && <span>{problem}</span>}
    </div>
  );
}
