import { useEffect, useMemo, useRef } from "react";
import { getConfig, getDescription } from "../dashboard/studyFiles";
import { Logger } from "../logging/logger";
import type { Condition } from "../types/log";
import { GUIDE_TIPS, GuideFigure, interactionSummary } from "./guideContent";
import "./guide.css";

export const CURRENT_TASK_KEY = "study.currentTask";
export const GUIDE_CHANNEL = "study.guide";

function currentTask(): string | null {
  try {
    return localStorage.getItem(CURRENT_TASK_KEY);
  } catch {
    return null;
  }
}

/** Tells a guide tab which task is on screen. Null while no task is running. */
export function shareCurrentTask(taskId: string | null) {
  try {
    if (taskId) localStorage.setItem(CURRENT_TASK_KEY, taskId);
    else localStorage.removeItem(CURRENT_TASK_KEY);
  } catch {
    // The guide then logs a null taskId; timestamps still place its events.
  }
}

export function guideUrl(dashboardId: string, participant: string, condition: Condition): string {
  return `/guide/${dashboardId}?participant=${encodeURIComponent(participant)}&condition=${condition}`;
}

/** Opens the guide in its own tab. Each dashboard reuses one tab. */
export function openGuide(dashboardId: string, participant: string, condition: Condition) {
  window.open(guideUrl(dashboardId, participant, condition), `study-guide-${dashboardId}`);
}

function guideLogger(dashboardId: string): Logger | null {
  const q = new URLSearchParams(window.location.search);
  const participant = q.get("participant");
  const condition = q.get("condition");
  if (!participant || (condition !== "guide" && condition !== "assistant")) return null; // team preview
  const logger = new Logger(participant, condition, `guide.${dashboardId}`);
  logger.setContext({ dashboardId });
  return logger;
}

/** Static user guide, generated from the description file. Opened in its own tab. */
export default function GuidePage({ dashboardId }: { dashboardId: string }) {
  const config = getConfig(dashboardId);
  const description = getDescription(dashboardId);
  const logger = useMemo(() => guideLogger(dashboardId), [dashboardId]);
  const opened = useRef(false);

  useEffect(() => {
    if (!logger || opened.current) return;
    opened.current = true;
    logger.start();

    const log = (event: Parameters<Logger["log"]>[0], data: Record<string, unknown> = {}) => {
      logger.setContext({ taskId: currentTask() });
      logger.log(event, data);
    };

    log("guide_open");
    if (document.visibilityState === "visible") log("guide_tab_focus");
    document.addEventListener("visibilitychange", () => {
      log(document.visibilityState === "visible" ? "guide_tab_focus" : "guide_tab_blur");
    });

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) log("guide_section_view", { elementId: (entry.target as HTMLElement).dataset.section });
        }
      },
      { threshold: 0.6 },
    );
    document.querySelectorAll("[data-section]").forEach((s) => observer.observe(s));
  }, [logger]);

  // Lets the training screen in the other tab tick off what was clicked in the contents list.
  useEffect(() => {
    const channel = new BroadcastChannel(GUIDE_CHANNEL);
    const onHash = () => channel.postMessage({ elementId: window.location.hash.slice(1) });
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("hashchange", onHash);
      channel.close();
    };
  }, []);

  if (!config || !description) return <p className="dev-error">Unknown dashboard “{dashboardId}”.</p>;

  return (
    <div className="guide">
      <nav className="guide-toc" aria-label="Contents">
        <h2>Contents</h2>
        <ol>
          <li><a href="#overview">Purpose and overview</a></li>
          <li><a href="#interactions">What you can do here</a></li>
          <li><a href="#tips">Tips</a></li>
          {description.elements.map((e) => (
            <li key={e.elementId}><a href={`#${e.elementId}`}>{e.title}</a></li>
          ))}
        </ol>
      </nav>
      <main className="guide-body">
        <h1>{config.title}: user guide</h1>
        <section id="overview" data-section="overview" data-testid="guide-overview">
          <h2>Purpose and overview</h2>
          <p>{description.overview}</p>
        </section>
        <section id="interactions" data-section="interactions" data-testid="guide-interactions">
          <h2>What you can do here</h2>
          <ul>{interactionSummary(config).map((line) => <li key={line}>{line}</li>)}</ul>
        </section>
        <section id="tips" data-section="tips" data-testid="guide-tips">
          <h2>Tips</h2>
          <ul>{GUIDE_TIPS.map((tip) => <li key={tip}>{tip}</li>)}</ul>
        </section>
        {description.elements.map((e) => (
          <section key={e.elementId} id={e.elementId} data-section={e.elementId} data-testid={`guide-section-${e.elementId}`}>
            <h2>{e.title}</h2>
            <GuideFigure config={config} elementId={e.elementId} title={e.title} />
            <h3>What it shows</h3>
            <p>{e.shows}</p>
            <h3>How to use it</h3>
            <p>{e.howToUse}</p>
          </section>
        ))}
      </main>
    </div>
  );
}
