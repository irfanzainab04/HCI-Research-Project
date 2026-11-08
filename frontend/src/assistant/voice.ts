// Browser speech: SpeechRecognition for input, speechSynthesis for output. No paid services.
import { useCallback, useMemo, useRef, useState } from "react";

const RECOGNITION_LANGUAGE = "en-US"; // fixed so every participant gets the same behaviour
const SPEECH_START_FALLBACK_MS = 1000;

interface RecognitionResultEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface PushToTalkHandlers {
  onStart: () => void;
  onFinish: (transcript: string, durationMs: number) => void;
  onError: (error: string) => void;
}

export function usePushToTalk(handlers: PushToTalkHandlers) {
  const Constructor = useMemo(recognitionConstructor, []);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const active = useRef<Recognition | null>(null);
  const latest = useRef(handlers);
  latest.current = handlers;

  const begin = useCallback(() => {
    if (!Constructor || active.current) return;
    const recognition = new Constructor();
    recognition.lang = RECOGNITION_LANGUAGE;
    recognition.interimResults = true;
    recognition.continuous = true;
    let text = "";
    const startedAt = Date.now();
    recognition.onresult = (e) => {
      text = Array.from(e.results).map((r) => r[0].transcript).join("").trim();
      setTranscript(text);
    };
    recognition.onerror = (e) => latest.current.onError(e.error);
    recognition.onend = () => {
      active.current = null;
      setListening(false);
      setTranscript("");
      latest.current.onFinish(text, Date.now() - startedAt);
    };
    active.current = recognition;
    setListening(true);
    latest.current.onStart();
    recognition.start();
  }, [Constructor]);

  const end = useCallback(() => active.current?.stop(), []);

  return { available: Constructor !== null, listening, transcript, begin, end };
}

/** Speaks text and calls onStart when speech begins (or shortly after, if the browser never reports it). */
export function speak(text: string, onStart: () => void, onEnd: () => void) {
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    onStart();
  };
  if (!window.speechSynthesis) {
    start();
    onEnd();
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = RECOGNITION_LANGUAGE;
  utterance.onstart = start;
  utterance.onend = onEnd;
  utterance.onerror = onEnd;
  window.speechSynthesis.speak(utterance);
  setTimeout(start, SPEECH_START_FALLBACK_MS);
}

export function stopSpeaking() {
  window.speechSynthesis?.cancel();
}
