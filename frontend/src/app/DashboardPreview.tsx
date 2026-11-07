import { useCallback, useEffect, useRef, useState } from "react";
import DashboardView, { type DashboardHandle, type InteractionEvent } from "../dashboard/DashboardView";
import { getConfig, getTasks, loadData } from "../dashboard/studyFiles";
import type { DashboardStateSnapshot, Row } from "../types/study";

interface LoggedEvent {
  id: number;
  time: string;
  event: InteractionEvent;
  data: Record<string, unknown>;
}

/**
 * Team preview of one dashboard with an inspector panel showing the draft
 * tasks, the live getDashboardState() output and the interaction events that
 * Phase 3 will write to the participant log.
 */
export default function DashboardPreview({ dashboardId }: { dashboardId: string }) {
  const config = getConfig(dashboardId);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<LoggedEvent[]>([]);
  const [snap, setSnap] = useState<DashboardStateSnapshot | null>(null);
  const handle = useRef<DashboardHandle>(null);
  const nextId = useRef(1);

  useEffect(() => {
    loadData(dashboardId)
      .then((d) => setRows(d.rows))
      .catch((e: Error) => setError(e.message));
  }, [dashboardId]);

  const onEvent = useCallback((event: InteractionEvent, data: Record<string, unknown>) => {
    const time = new Date().toISOString().slice(11, 19);
    setEvents((prev) => [{ id: nextId.current++, time, event, data }, ...prev].slice(0, 50));
  }, []);

  // Refresh the state snapshot after every render-causing interaction.
  useEffect(() => {
    if (rows) setSnap(handle.current?.getDashboardState() ?? null);
  }, [events, rows]);

  if (!config) return <p className="dev-error">Unknown dashboard “{dashboardId}”. <a href="/">Back</a></p>;
  if (error) return <p className="dev-error">Could not load data: {error}</p>;
  if (!rows) return <p className="dev-loading">Loading {config.title}…</p>;

  return (
    <div className="preview">
      <div className="preview-dashboard">
        <DashboardView config={config} rows={rows} onEvent={onEvent} handleRef={handle} />
      </div>
      <aside className="inspector" aria-label="Inspector">
        <a href="/" className="inspector-back">
          ← All dashboards
        </a>
        <h2>Draft tasks</h2>
        <ol className="inspector-tasks">
          {getTasks(dashboardId).map((t) => (
            <li key={t.taskId}>
              <span className="task-type">{t.type}</span> {t.prompt}
            </li>
          ))}
        </ol>
        <h2>getDashboardState()</h2>
        <pre className="inspector-state" data-testid="dashboard-state">
          {JSON.stringify(snap, null, 2)}
        </pre>
        <h2>Interaction events</h2>
        <ul className="inspector-events" data-testid="event-list">
          {events.length === 0 && <li className="muted">Interact with the dashboard to see events.</li>}
          {events.map((e) => (
            <li key={e.id}>
              <span className="ev-time">{e.time}</span> <b>{e.event}</b>{" "}
              <code>{JSON.stringify(e.data)}</code>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
