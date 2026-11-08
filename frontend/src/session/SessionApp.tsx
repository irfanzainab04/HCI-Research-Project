import { useEffect, useMemo, useState } from "react";
import { Logger } from "../logging/logger";
import { POST_DASHBOARD, finalInstruments } from "../questionnaires/instruments";
import QuestionnaireStep from "../questionnaires/QuestionnaireStep";
import type { SessionInfo } from "../types/log";
import DashboardStep from "./DashboardStep";
import { buildSteps } from "./flow";
import SessionSetup from "./SessionSetup";

const SAVED = "study.session";

interface Progress {
  session: SessionInfo;
  step: number;
  /** Task number on a dashboard step, instrument number on a questionnaire step. */
  taskIndex: number;
  awaitingSeq: boolean;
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
    void logger.drain();
    writeProgress(null);
  }, [atEnd, logger]);

  if (!progress || !step || !logger) return <SessionSetup onStart={(s) => update({ session: s, step: 0, taskIndex: 0, awaitingSeq: false })} />;

  const next = () => update({ ...progress, step: progress.step + 1, taskIndex: 0, awaitingSeq: false });
  const setIndex = (taskIndex: number) => update({ ...progress, taskIndex });

  switch (step.kind) {
    case "consent":
      return (
        <main className="screen">
          <h1>Before we begin</h1>
          {/* TEAM INPUT NEEDED: final consent reminder wording */}
          <p>Experimenter: confirm the participant has signed the consent form and that the screen recording has started.</p>
          <button type="button" className="primary" data-testid="consent-continue" onClick={next}>Continue to practice</button>
        </main>
      );
    case "dashboard":
      return (
        <DashboardStep key={step.dashboardId} session={progress.session} dashboardId={step.dashboardId} logger={logger} taskIndex={progress.taskIndex}
          awaitingSeq={progress.awaitingSeq} onProgress={(taskIndex, awaitingSeq) => update({ ...progress, taskIndex, awaitingSeq })} onDone={next} />
      );
    case "questionnaires":
      logger.setContext({ dashboardId: step.dashboardId, taskId: null });
      return <QuestionnaireStep instruments={POST_DASHBOARD} index={progress.taskIndex} logger={logger} onIndex={setIndex} onDone={next} />;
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
}
