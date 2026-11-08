import { useCallback, useEffect, useRef, useState } from "react";
import DashboardView, { type DashboardHandle } from "../dashboard/DashboardView";
import { getConfig, getTasks, loadData } from "../dashboard/studyFiles";
import type { Logger } from "../logging/logger";
import TaskRunner, { type TaskOutcome } from "../tasks/TaskRunner";
import type { Row } from "../types/study";

interface Props {
  dashboardId: string;
  logger: Logger;
  taskIndex: number;
  onTaskIndex: (i: number) => void;
  onDone: () => void;
}

/** One dashboard with its tasks, from dashboard_start to dashboard_end. */
export default function DashboardStep({ dashboardId, logger, taskIndex, onTaskIndex, onDone }: Props) {
  const config = getConfig(dashboardId)!;
  const tasks = getTasks(dashboardId);
  const task = tasks[taskIndex];
  const [rows, setRows] = useState<Row[] | null>(null);
  const handle = useRef<DashboardHandle>(null);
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
    if (!rows || !task || startedTask.current === task.taskId) return;
    startedTask.current = task.taskId;
    logger.setContext({ taskId: task.taskId });
    logger.log("task_start", { type: task.type, answerType: task.answerType, position: taskIndex + 1 });
    taskStartedAt.current = Date.now();
    handle.current?.reset("task_start");
  }, [rows, task, taskIndex, logger]);

  const onEvent = useCallback((event: Parameters<Logger["log"]>[0], data: Record<string, unknown>) => logger.log(event, data), [logger]);

  const finish = (outcome: TaskOutcome) => {
    const state = handle.current?.getDashboardState() ?? null;
    const elapsedMs = Date.now() - taskStartedAt.current;
    if (outcome.kind === "submit") logger.log("task_submit", { answer: outcome.answer, state, elapsedMs });
    else logger.log("task_skip", { state, elapsedMs });
    if (taskIndex + 1 < tasks.length) {
      onTaskIndex(taskIndex + 1);
    } else {
      logger.setContext({ taskId: null });
      logger.log("dashboard_end", {});
      onDone();
    }
  };

  if (!rows || !task) return <p className="dev-loading">Loading…</p>;

  return (
    <div className="session-dashboard">
      <TaskRunner key={task.taskId} task={task} position={taskIndex + 1} total={tasks.length} onFinish={finish} />
      <div className="session-dashboard-area">
        <DashboardView config={config} rows={rows} onEvent={onEvent} handleRef={handle} />
      </div>
    </div>
  );
}
