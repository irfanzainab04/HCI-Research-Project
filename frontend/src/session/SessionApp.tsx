import { useEffect, useMemo, useRef, useState } from "react";
import { getConfig } from "../dashboard/studyFiles";
import { Logger } from "../logging/logger";
import AwarenessForm from "../questionnaires/AwarenessForm";
import { BACKGROUND, POST_DASHBOARD, finalInstruments } from "../questionnaires/instruments";
import QuestionnaireStep from "../questionnaires/QuestionnaireStep";
import type { SessionInfo } from "../types/log";
import DashboardStep from "./DashboardStep";
import ExitControl from "./ExitControl";
import { buildSteps } from "./flow";
import RecordingBanner from "../recording/RecordingBanner";
import { recorder } from "../recording/recorder";
import RecordingStep from "../recording/RecordingStep";
import SessionSetup from "./SessionSetup";
import TrainingStep from "./TrainingStep";

const SAVED = "study.session";

interface Progress {
  session: SessionInfo;
  step: number;
  /** Task number on a dashboard step, instrument number on a questionnaire step. */
  taskIndex: number;
  awaitingSeq: boolean;
  /** True when the participant continued without a screen recording. */
  recordingSkipped?: boolean;
}

function readProgress(): Progress | null {
  try {
    return JSON.parse(sessionStorage.getItem(SAVED) ?? "null") as Progress | null;
  } catch {
    return null;
  }
}

function writeProgress(p: Progress | null) {
  try {
    if (p) sessionStorage.setItem(SAVED, JSON.stringify(p));
    else sessionStorage.removeItem(SAVED);
  } catch {
    // A reload would return to the code screen; the session itself is unaffected.
  }
}

// One logger per page, even when React runs effects twice in development.
let activeLogger: Logger | null = null;
function loggerFor(session: SessionInfo): Logger {
  activeLogger ??= new Logger(session.participantCode, session.condition);
  activeLogger.start();
  return activeLogger;
}

/** Runs a participant through the whole session, one screen at a time. */
export default function SessionApp() {
  const [progress, setProgress] = useState<Progress | null>(readProgress);
  const [exited, setExited] = useState(false);
  const exitDetails = useRef<(() => Record<string, unknown>) | null>(null);
  const update = (next: Progress | null) => {
    writeProgress(next);
    setProgress(next);
  };

  const session = progress?.session ?? null;
  const steps = useMemo(() => (session ? buildSteps(session) : []), [session]);
  const step = progress ? steps[progress.step] : null;
  const logger = session ? loggerFor(session) : null;
  const atEnd = step?.kind === "end";

  useEffect(() => {
    if (!atEnd || !logger) return;
    logger.setContext({ dashboardId: null, taskId: null });
    logger.log("session_end", {});
    recorder.stop("session_end");
    void logger.drain();
    writeProgress(null);
  }, [atEnd, logger]);

  if (exited) {
    return (
      <main className="screen" data-testid="session-exited">
        <h1>Session ended</h1>
        <p>Thank you. What you did so far has been saved. Please let the experimenter know.</p>
      </main>
    );
  }

  if (!progress || !step || !logger) return <SessionSetup onStart={(s) => update({ session: s, step: 0, taskIndex: 0, awaitingSeq: false })} />;

  const next = () => update({ ...progress, step: progress.step + 1, taskIndex: 0, awaitingSeq: false });
  const setIndex = (taskIndex: number) => update({ ...progress, taskIndex });

  const exit = () => {
    logger.log("session_exit", { step: step.kind, stepIndex: progress.step, ...(exitDetails.current?.() ?? {}) });
    recorder.stop("exit");
    void logger.drain();
    update(null);
    setExited(true);
  };

  const screen = () => {
    switch (step.kind) {
      case "consent":
        return (
          <main className="screen">
            <h1>Before we begin</h1>
            {/* TEAM INPUT NEEDED: final consent reminder wording */}
            <p>Experimenter: confirm the participant has signed the consent form and that the audio and screen recordings have started. Remind the participant to think aloud throughout.</p>
            <button type="button" className="primary" data-testid="consent-continue" onClick={next}>Continue</button>
          </main>
        );
      case "recording":
        return <RecordingStep participant={progress.session.participantCode} logger={logger}
          onDone={(skipped) => update({ ...progress, step: progress.step + 1, taskIndex: 0, awaitingSeq: false, recordingSkipped: skipped })} />;
      case "background":
        logger.setContext({ dashboardId: null, taskId: null });
        return <QuestionnaireStep instruments={[BACKGROUND]} index={0} logger={logger} onIndex={setIndex} onDone={next} />;
      case "training":
        return <TrainingStep session={progress.session} logger={logger} onDone={next} />;
      case "dashboard":
        return (
          <DashboardStep key={step.dashboardId} session={progress.session} dashboardId={step.dashboardId} logger={logger} taskIndex={progress.taskIndex}
            awaitingSeq={progress.awaitingSeq} exitDetails={exitDetails} onProgress={(taskIndex, awaitingSeq) => update({ ...progress, taskIndex, awaitingSeq })} onDone={next} />
        );
      case "questionnaires":
        logger.setContext({ dashboardId: step.dashboardId, taskId: null });
        return <QuestionnaireStep instruments={POST_DASHBOARD} index={progress.taskIndex} logger={logger} onIndex={setIndex} onDone={next} />;
      case "awareness":
        return (
          <main className="screen screen-wide">
            <AwarenessForm logger={logger} onDone={next}
              dashboards={progress.session.sequence.filter((id) => id !== "practice").map((id) => ({ id, title: getConfig(id)!.title }))} />
          </main>
        );
      case "final":
        logger.setContext({ dashboardId: null, taskId: null });
        return <QuestionnaireStep instruments={finalInstruments(session!.condition)} index={progress.taskIndex} logger={logger} onIndex={setIndex} onDone={next} />;
      case "end":
        return (
          <main className="screen" data-testid="session-end">
            <h1>Thank you</h1>
            <p>The session is complete. Please let the experimenter know.</p>
          </main>
        );
    }
  };

  return (
    <>
      {screen()}
      {step.kind !== "end" && <ExitControl onExit={exit} />}
      {progress.step > steps.findIndex((s) => s.kind === "recording") && !progress.recordingSkipped && step.kind !== "end" && (
        <RecordingBanner participant={progress.session.participantCode} logger={logger} />
      )}
    </>
  );
}
