// Buffers events and sends them to /api/log. Unsent events are mirrored to
// localStorage so an outage or a reload loses nothing; the backend ignores
// exact repeats, so resending is always safe.
import type { Condition, LogEvent, LogEventName } from "../types/log";

const FLUSH_MS = 2000;
const MAX_BATCH = 200;
const MAX_BEACON = 100; // sendBeacon payloads are limited to about 64 KB

export interface LogContext {
  dashboardId: string | null;
  taskId: string | null;
}

function readJson(key: string): LogEvent[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]") as LogEvent[];
  } catch {
    return [];
  }
}

function writeJson(key: string, value: LogEvent[]) {
  try {
    if (value.length) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch {
    // Storage may be unavailable; the in-memory buffer still works.
  }
}

export class Logger {
  private readonly participant: string;
  private readonly condition: Condition;
  private readonly storageKey: string;
  private readonly rejectedKey: string;
  private context: LogContext = { dashboardId: null, taskId: null };
  private unsent: LogEvent[];
  private sending = false;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(participant: string, condition: Condition, source = "main") {
    this.participant = participant;
    this.condition = condition;
    this.storageKey = `study.unsent.${participant}.${source}`;
    this.rejectedKey = `study.rejected.${participant}.${source}`;
    this.unsent = readJson(this.storageKey);
  }

  setContext(context: Partial<LogContext>) {
    this.context = { ...this.context, ...context };
  }

  /** `context` overrides the current one, e.g. for a reply that arrives after the task has changed. */
  log(event: LogEventName, data: Record<string, unknown> = {}, context: Partial<LogContext> = {}) {
    const { dashboardId, taskId } = { ...this.context, ...context };
    this.unsent.push({
      ts: new Date().toISOString(),
      participant: this.participant,
      condition: this.condition,
      dashboardId,
      taskId,
      event,
      data,
    });
    writeJson(this.storageKey, this.unsent);
  }

  get pendingCount() {
    return this.unsent.length;
  }

  async flush(): Promise<void> {
    if (this.sending || this.unsent.length === 0) return;
    this.sending = true;
    const batch = this.unsent.slice(0, MAX_BATCH);
    try {
      const res = await fetch("/api/log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ events: batch }),
      });
      if (res.ok) {
        this.acknowledge(batch.length);
      } else if (res.status >= 400 && res.status < 500) {
        // The backend refused this batch; retrying cannot help. Keep it for the team.
        console.error("Log batch rejected", res.status, await res.text());
        writeJson(this.rejectedKey, [...readJson(this.rejectedKey), ...batch]);
        this.acknowledge(batch.length);
      }
    } catch {
      // Backend unreachable: the events stay queued for the next flush.
    } finally {
      this.sending = false;
    }
  }

  /** Waits until everything queued has been accepted, or gives up after timeoutMs. */
  async drain(timeoutMs = 15000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (this.unsent.length && Date.now() < deadline) {
      await this.flush();
      if (this.unsent.length) await new Promise((r) => setTimeout(r, 300));
    }
    return this.unsent.length === 0;
  }

  private acknowledge(count: number) {
    this.unsent = this.unsent.slice(count);
    writeJson(this.storageKey, this.unsent);
  }

  private onVisibility = () => {
    if (document.visibilityState === "hidden") this.beacon();
  };

  private beacon = () => {
    // Events stay queued: the backend ignores them if they are sent again later.
    if (!this.unsent.length || !navigator.sendBeacon) return;
    const body = JSON.stringify({ events: this.unsent.slice(0, MAX_BEACON) });
    navigator.sendBeacon("/api/log", new Blob([body], { type: "application/json" }));
  };

  start() {
    if (this.timer !== null) return;
    this.timer = setInterval(() => void this.flush(), FLUSH_MS);
    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener("pagehide", this.beacon);
  }

  stop() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("pagehide", this.beacon);
  }
}
