import { useCallback, useEffect, useRef, useState } from "react";
import AssistantPanel from "../assistant/AssistantPanel";
import DashboardView, { type DashboardHandle } from "../dashboard/DashboardView";
import { getConfig, getTasks, loadData } from "../dashboard/studyFiles";
import { CURRENT_TASK_KEY, guideUrl } from "../guide/GuidePage";
import type { Logger } from "../logging/logger";
import { SEQ } from "../questionnaires/instruments";
import QuestionnaireForm from "../questionnaires/QuestionnaireForm";
import { logQuestionnaire } from "../questionnaires/QuestionnaireStep";
import TaskRunner, { type TaskOutcome } from "../tasks/TaskRunner";
import type { SessionInfo } from "../types/log";
import type { Row } from "../types/study";

function shareCurrentTask(taskId: string) {
  try {
    localStorage.setItem(CURRENT_TASK_KEY, taskId); // read by the guide tab for its log events
  } catch {
    // The guide then logs a null taskId; timestamps still place its events.
  }
}

interface Props {
  session: SessionInfo;
  dashboardId: string;
  logger: Logger;
  taskIndex: number;
  awaitingSeq: boolean;
  onProgress: (taskIndex: number, awaitingSeq: boolean) => void;
  onDone: () => void;
}

/** One dashboard with its tasks, from dashboard_start to dashboard_end. */
export default function DashboardStep({ session, dashboardId, logger, taskIndex, awaitingSeq, onProgress, onDone }: Props) {
  const config = getConfig(dashboardId)!;
  const tasks = getTasks(dashboardId);
  const task = tasks[taskIndex];
  const [rows, setRows] = useState<Row[] | null>(null);
  const handle = useRef<DashboardHandle>(null);
  const area = useRef<HTMLDivElement>(null);
  const started = useRef<string | null>(null);
  const taskStartedAt = useRef(0);
  const startedTask = useRef<string | null>(null);

  useEffect(() => {
    if (started.current === dashboardId) return;
    started.current = dashboardId;
    logger.setContext({ dashboardId, taskId: null });
    logger.log("dashboard_start", { level: config.level });
    loadData(dashboardId).then((d) => setRows(d.rows));
  }, [dashboardId, logger, config.level]);

  useEffect(() => {
    if (!rows || !task) return;
    logger.setContext({ taskId: task.taskId });
    shareCurrentTask(task.taskId);
    if (awaitingSeq || startedTask.current === task.taskId) return;
    startedTask.current = task.taskId;
    logger.log("task_start", { type: task.type, answerType: task.answerType, position: taskIndex + 1 });
    taskStartedAt.current = Date.now();
    handle.current?.reset("task_start");
  }, [rows, task, taskIndex, awaitingSeq, logger]);

  const onEvent = useCallback((event: Parameters<Logger["log"]>[0], data: Record<string, unknown>) => logger.log(event, data), [logger]);

  const finishTask = (outcome: TaskOutcome) => {
    const state = handle.current?.getDashboardState() ?? null;
    const elapsedMs = Date.now() - taskStartedAt.current;
    if (outcome.kind === "submit") logger.log("task_submit", { answer: outcome.answer, state, elapsedMs });
    else if (outcome.kind === "skip") logger.log("task_skip", { state, elapsedMs });
    else logger.log("task_timeout", { state, elapsedMs });
    onProgress(taskIndex, true);
  };

  const afterSeq = () => {
    if (taskIndex + 1 < tasks.length) {
      onProgress(taskIndex + 1, false);
    } else {
      logger.setContext({ taskId: null });
      logger.log("dashboard_end", {});
      onDone();
    }
  };

  if (!rows || !task) return <p className="dev-loading">Loading…</p>;

  return (
    <div className="session-dashboard">
      {awaitingSeq && <section className="task-panel" aria-hidden="true" />}
      {!awaitingSeq && <TaskRunner key={task.taskId} task={task} position={taskIndex + 1} total={tasks.length} onFinish={finishTask}
        onOpenGuide={() => window.open(guideUrl(dashboardId, session.participantCode, session.condition), `study-guide-${dashboardId}`)} />}
      <div className="session-dashboard-area" ref={area}>
        <DashboardView config={config} rows={rows} onEvent={onEvent} handleRef={handle} />
      </div>
      {session.condition === "assistant" && (
        <AssistantPanel session={session} dashboardId={dashboardId} taskId={task.taskId} logger={logger} dashboardArea={() => area.current} />
      )}
      {awaitingSeq && (
        <div className="modal-backdrop">
          <div className="modal" role="dialog" aria-modal="true">
            <QuestionnaireForm key={task.taskId} instrument={SEQ} onSubmit={(r) => { logQuestionnaire(logger, SEQ, r); afterSeq(); }} />
          </div>
        </div>
      )}
    </div>
  );
}
