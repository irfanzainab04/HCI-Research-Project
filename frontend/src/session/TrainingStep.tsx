import { useCallback, useEffect, useRef, useState } from "react";
import AssistantPanel, { type AssistantActivity } from "../assistant/AssistantPanel";
import DashboardView from "../dashboard/DashboardView";
import { getConfig, getDescription, loadData } from "../dashboard/studyFiles";
import { GUIDE_CHANNEL, openGuide, shareCurrentTask } from "../guide/GuidePage";
import type { Logger } from "../logging/logger";
import type { SessionInfo } from "../types/log";
import type { Row } from "../types/study";

const DASHBOARD = "practice";

// TEAM INPUT NEEDED: training wording is a draft. Both conditions get the same kind of
// four-item checklist, so neither group has more hands-on practice than the other.
const ASSISTANT_TRIALS = [
  { id: "chat", label: "Type a question in the chat box" },
  { id: "voice", label: "Hold the Microphone button and ask a question aloud" },
  { id: "lasso", label: "Click the Lasso button and draw around part of a chart" },
  { id: "combined", label: "Combine them: select an area, then ask about it" },
];
const GUIDE_TRIALS = [
  { id: "open", label: "Click “User guide” to open the guide in a new tab" },
  { id: "chart", label: "In the guide’s Contents list, click the name of a chart" },
  { id: "filter", label: "In the Contents list, click the name of a filter" },
  { id: "back", label: "Come back to this tab" },
];

function trialsFor(activity: AssistantActivity): string[] {
  if (activity === "lasso") return ["lasso"];
  if (activity === "lasso_chat") return ["chat", "combined"];
  if (activity === "lasso_voice") return ["voice", "combined"];
  return [activity];
}

interface Props {
  session: SessionInfo;
  logger: Logger;
  onDone: () => void;
}

/** A short hands-on introduction to the help, on the practice dashboard, before any task starts. */
export default function TrainingStep({ session, logger, onDone }: Props) {
  const config = getConfig(DASHBOARD)!;
  const assistant = session.condition === "assistant";
  const trials = assistant ? ASSISTANT_TRIALS : GUIDE_TRIALS;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [tried, setTried] = useState<string[]>([]);
  const area = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const usedGuide = useRef(false);

  const tick = useCallback((ids: string[]) => setTried((prev) => [...new Set([...prev, ...ids])]), []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    logger.setContext({ dashboardId: DASHBOARD, taskId: null });
    shareCurrentTask(null);
    logger.log("training_start", {});
    loadData(DASHBOARD).then((d) => setRows(d.rows));
  }, [logger]);

  // The guide is in another tab, so it reports what was clicked over a browser channel.
  useEffect(() => {
    if (assistant) return;
    const channel = new BroadcastChannel(GUIDE_CHANNEL);
    channel.onmessage = (e: MessageEvent<{ elementId: string }>) => {
      const kind = getDescription(DASHBOARD)?.elements.find((x) => x.elementId === e.data.elementId)?.kind;
      if (!kind) return;
      usedGuide.current = true;
      if (kind === "chart") tick(["chart"]);
      if (kind === "filter") tick(["filter"]);
    };
    const onReturn = () => {
      if (usedGuide.current) tick(["back"]);
    };
    window.addEventListener("focus", onReturn);
    return () => {
      channel.close();
      window.removeEventListener("focus", onReturn);
    };
  }, [assistant, tick]);

  const onEvent = useCallback((event: Parameters<Logger["log"]>[0], data: Record<string, unknown>) => logger.log(event, data), [logger]);
  const onActivity = useCallback((activity: AssistantActivity) => tick(trialsFor(activity)), [tick]);

  const finish = (override: boolean) => {
    logger.log("training_end", { tried, override });
    onDone();
  };

  if (!rows) return <p className="dev-loading">Loading…</p>;

  const allTried = trials.every((t) => tried.includes(t.id));
  return (
    <div className="session-dashboard">
      <div className="session-side">
        <section className="task-panel" aria-label="Training" data-testid="training-panel">
          <p className="task-count">Getting started</p>
          <p className="task-prompt">{assistant ? "Try each way of asking the assistant about this dashboard." : "Try each step to see how the user guide works."}</p>
          <ul className="training-list">
            {trials.map((t) => (
              <li key={t.id} data-testid={`training-${t.id}`} data-done={tried.includes(t.id)}>
                <span aria-hidden="true">{tried.includes(t.id) ? "✓" : "○"}</span> {t.label}
              </li>
            ))}
          </ul>
          {assistant && <p className="training-note">The User guide button opens a guide to this dashboard in a new tab. It is there during every task.</p>}
          <button type="button" className="guide-button" data-testid="open-guide"
            onClick={() => {
              if (!assistant) tick(["open"]);
              openGuide(DASHBOARD, session.participantCode, session.condition);
            }}>User guide</button>
          <div className="task-actions">
            <button type="button" className="primary" data-testid="training-continue" disabled={!allTried} onClick={() => finish(false)}>Start practice</button>
          </div>
          {!allTried && (
            <button type="button" className="training-override" data-testid="training-override" onClick={() => finish(true)}>Experimenter: continue anyway</button>
          )}
        </section>
      </div>
      <div className="session-dashboard-area" ref={area}>
        <DashboardView config={config} rows={rows} onEvent={onEvent} />
      </div>
      {assistant && (
        <AssistantPanel session={session} dashboardId={DASHBOARD} taskId={null} logger={logger} dashboardArea={() => area.current} onActivity={onActivity} />
      )}
    </div>
  );
}
