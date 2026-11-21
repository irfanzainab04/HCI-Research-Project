import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { getDescription } from "../dashboard/studyFiles";
import type { Logger } from "../logging/logger";
import type { AssistMessage, AssistRequest, AssistResponse, Modality } from "../types/assist";
import type { SessionInfo } from "../types/log";
import { LassoOverlay, Outlines, refineToPart, useHighlights } from "./overlays";
import { type Box, isTypingTarget, splitAnswer } from "./text";
import { LassoIcon, MicIcon } from "./icons";
import { speak, stopSpeaking, usePushToTalk } from "./voice";
import "./assistant.css";

const HISTORY_LENGTH = 6;

interface Message extends AssistMessage {
  id: number;
}

async function askAssistant(body: AssistRequest): Promise<AssistResponse> {
  const res = await fetch("/api/assist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export type AssistantActivity = Modality | "lasso";

const PART_NAMES: Record<string, string> = { x_axis: "horizontal axis", y_axis: "vertical axis", legend: "legend" };

interface Props {
  session: SessionInfo;
  dashboardId: string;
  taskId: string | null;
  logger: Logger;
  dashboardArea: () => HTMLElement | null;
  /** Reports each way of asking that was used; the training screen ticks these off. */
  onActivity?: (activity: AssistantActivity) => void;
}

/** Chat, voice and lasso for the assistant condition. */
export default function AssistantPanel({ session, dashboardId, taskId, logger, dashboardArea, onActivity }: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [lassoArea, setLassoArea] = useState<DOMRect | null>(null);
  const highlights = useHighlights();
  const nextId = useRef(1);
  const listEnd = useRef<HTMLDivElement>(null);

  const elements = useMemo(() => getDescription(dashboardId)?.elements ?? [], [dashboardId]);
  const titles = useMemo(() => elements.map((e) => ({ title: e.title, elementId: e.elementId })), [elements]);
  const partsOf = (elementId: string) =>
    Object.entries(elements.find((e) => e.elementId === elementId)?.parts ?? {}).filter(([, label]) => label).map(([part]) => part);

  const showHighlights = (ids: string[], source: "answer" | "chip") => {
    if (ids.length === 0) return;
    highlights.show(ids);
    logger.log("highlight_shown", { elementIds: ids, source });
  };

  const ask = async (question: string, inputMode: "chat" | "voice") => {
    const modality = (selected.length ? `lasso_${inputMode}` : inputMode) as Modality;
    const selectedElementIds = selected;
    onActivity?.(modality);
    const history = messages.slice(-HISTORY_LENGTH).map(({ role, content }) => ({ role, content }));
    setSelected([]);
    setNotice(null);
    setMessages((prev) => [...prev, { id: nextId.current++, role: "user", content: question }]);
    setPending(true);
    const context = { taskId };
    logger.log("assist_request", { modality, question, selectedElementIds }, context);
    try {
      const reply = await askAssistant({ participant: session.participantCode, dashboardId, taskId, modality, question, selectedElementIds, history });
      setMessages((prev) => [...prev, { id: nextId.current++, role: "assistant", content: reply.answer }]);
      logger.log("assist_response", {
        modality, answer: reply.answer, status: reply.status, highlights: reply.highlight,
        provider: reply.provider, latencyMs: reply.latencyMs, promptVersion: reply.promptVersion,
      }, context);
      if (inputMode === "voice") {
        setSpeaking(true);
        speak(reply.answer, () => showHighlights(reply.highlight, "answer"), () => setSpeaking(false));
      } else {
        showHighlights(reply.highlight, "answer");
      }
    } catch (e) {
      logger.log("assist_error", { modality, question, message: (e as Error).message }, context);
      setNotice("The assistant could not answer. Please try again.");
    } finally {
      setPending(false);
    }
  };

  const voice = usePushToTalk({
    onStart: () => logger.log("voice_start", {}),
    onFinish: (transcript, durationMs) => {
      logger.log("voice_end", { transcript, durationMs });
      if (transcript) void ask(transcript, "voice");
    },
    onError: (error) => logger.log("assist_error", { modality: "voice", message: error }),
  });

  // Hide the voice button and record why when the browser has no speech recognition.
  const reportedUnavailable = useRef(false);
  useEffect(() => {
    if (voice.available || reportedUnavailable.current) return;
    reportedUnavailable.current = true;
    logger.log("assist_error", { modality: "voice", message: "speech_recognition_unavailable" });
  }, [voice.available, logger]);

  // Space is push-to-talk outside text fields; Escape cancels a selection.
  const { begin, end, listening } = voice;
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLassoArea(null);
        setSelected([]);
      }
      if (e.code !== "Space" || isTypingTarget(document.activeElement)) return;
      e.preventDefault();
      if (!e.repeat) begin();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" && listening) {
        e.preventDefault();
        end();
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [begin, end, listening]);

  useEffect(() => {
    listEnd.current?.scrollIntoView?.({ block: "end" });
  }, [messages, pending]);
  useEffect(() => stopSpeaking, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const question = input.trim();
    if (!question || pending) return;
    setInput("");
    void ask(question, "chat");
  };

  const onLasso = (ids: string[], box: Box) => {
    const refined = refineToPart(ids, box, partsOf);
    setLassoArea(null);
    setSelected(refined);
    logger.log("lasso_select", { elementIds: refined, box });
    if (refined.length > 0) logger.log("info_box_shown", { elementIds: refined });
    onActivity?.("lasso");
  };

  const infoBoxes = selected.flatMap((id) => {
    const [elementId, part] = id.split(":");
    const element = elements.find((e) => e.elementId === elementId);
    if (!element) return [];
    const heading = part ? `${element.title}: ${PART_NAMES[part] ?? part} (${element.parts?.[part]})` : element.title;
    return [{ id, heading, shows: element.shows, howToUse: element.howToUse }];
  });

  const toggleLasso = () => {
    if (lassoArea) setLassoArea(null);
    else setLassoArea(dashboardArea()?.getBoundingClientRect() ?? null);
  };

  if (collapsed) {
    return (
      <aside className="assistant assistant-collapsed" data-testid="assistant-panel">
        <button type="button" data-testid="assistant-expand" aria-label="Open assistant" onClick={() => setCollapsed(false)}>‹</button>
      </aside>
    );
  }

  return (
    <aside className="assistant" data-testid="assistant-panel" aria-label="Assistant">
      <header className="assistant-header">
        <h2>Assistant</h2>
        <button type="button" data-testid="assistant-collapse" aria-label="Collapse assistant" onClick={() => setCollapsed(true)}>›</button>
      </header>
      {session.assistantBackend === "stub" && (
        <p className="assistant-placeholder" data-testid="assistant-placeholder">Test mode: placeholder assistant, AI model not connected.</p>
      )}
      <div className="assistant-messages" data-testid="chat-messages" aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className={`message message-${m.role}`} data-testid={`message-${m.role}`}>
            {m.role === "assistant"
              ? splitAnswer(m.content, titles).map((part, i) =>
                  part.elementId ? (
                    <span key={i} className="element-chip" data-testid={`chip-element-${part.elementId}`}
                      onMouseEnter={() => showHighlights([part.elementId!], "chip")}>{part.text}</span>
                  ) : (
                    <span key={i}>{part.text}</span>
                  ))
              : m.content}
          </div>
        ))}
        {voice.listening && <div className="message message-user message-live" data-testid="voice-transcript">{voice.transcript || "Listening…"}</div>}
        {pending && <div className="message message-thinking" data-testid="thinking">Thinking…</div>}
        <div ref={listEnd} />
      </div>
      {notice && <p className="form-error" role="alert">{notice}</p>}
      {selected.length > 0 && <p className="assistant-selection" data-testid="selection-note">{selected.length} selected. Your next question is about {selected.length === 1 ? "it" : "them"}.</p>}
      {infoBoxes.length > 0 && (
        <div className="assistant-info" data-testid="info-box">
          {infoBoxes.map((b) => (
            <div key={b.id}>
              <h3>{b.heading}</h3>
              <p>{b.shows}</p>
              <p>{b.howToUse}</p>
            </div>
          ))}
        </div>
      )}
      <div className="assistant-tools">
        <button type="button" data-testid="lasso-toggle" className="tool-button" aria-pressed={lassoArea !== null} onClick={toggleLasso}>
          <LassoIcon />
          <span className="tool-text">
            <strong>Lasso</strong>
            <span>{lassoArea ? "Cancel selection" : "Select area"}</span>
          </span>
        </button>
        {voice.available && (
          <button type="button" data-testid="voice-button" className={"tool-button" + (voice.listening ? " listening" : "")}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId); // the release counts even off the button
              voice.begin();
            }}
            onPointerUp={voice.end} onPointerCancel={voice.end}>
            <MicIcon />
            <span className="tool-text">
              <strong>Microphone</strong>
              <span>{voice.listening ? "Listening…" : "Hold to speak"}</span>
            </span>
          </button>
        )}
        {speaking && <button type="button" data-testid="stop-speaking" onClick={() => { stopSpeaking(); setSpeaking(false); }}>Stop speaking</button>}
      </div>
      <form className="assistant-input" onSubmit={submit}>
        <input data-testid="chat-input" value={input} placeholder="Ask about this dashboard" autoComplete="off" onChange={(e) => setInput(e.target.value)} />
        <button type="submit" data-testid="chat-send" disabled={!input.trim() || pending}>Send</button>
      </form>
      {lassoArea && <LassoOverlay area={lassoArea} onSelect={onLasso} />}
      <Outlines ids={selected} kind="selection" />
      <Outlines ids={highlights.ids} kind="highlight" stamp={highlights.stamp} />
    </aside>
  );
}
