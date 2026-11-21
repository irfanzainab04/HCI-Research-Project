// Records the participant's screen and microphone in the browser and uploads it
// to the study server in chunks while the session runs. The server joins the
// chunks and sends the recording to Google Drive.
import type { Logger } from "../logging/logger";

export type RecordingState = "off" | "recording" | "stopped";
export type StartResult = { ok: true } | { ok: false; reason: "unsupported" | "denied" | "not_entire_screen" | "server" };

const CHUNK_MS = 10_000;
const RETRY_DELAYS_MS = [1000, 3000, 8000, 20000];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A test can shorten chunks by setting window.__recordingChunkMs. */
const chunkMs = () => (window as unknown as { __recordingChunkMs?: number }).__recordingChunkMs ?? CHUNK_MS;

class Recorder {
  state: RecordingState = "off";
  private media: MediaRecorder | null = null;
  private tracks: MediaStreamTrack[] = [];
  private recordingId: string | null = null;
  private seq = 0;
  private uploads: Promise<void> = Promise.resolve();
  private stopReason = "";
  private logger: Logger | null = null;
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private setState(state: RecordingState) {
    this.state = state;
    this.listeners.forEach((l) => l());
  }

  static supported(): boolean {
    return typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getDisplayMedia);
  }

  /** Must be called from a click: browsers only show the screen picker after a user action. */
  async start(participant: string, logger: Logger): Promise<StartResult> {
    if (!Recorder.supported()) return { ok: false, reason: "unsupported" };
    if (this.state === "recording") return { ok: true };
    this.logger = logger;

    let screen: MediaStream;
    try {
      screen = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: "monitor", frameRate: 10 }, audio: false });
    } catch {
      return { ok: false, reason: "denied" };
    }
    const video = screen.getVideoTracks()[0];
    const surface = video.getSettings().displaySurface;
    if (surface && surface !== "monitor") {
      screen.getTracks().forEach((t) => t.stop());
      return { ok: false, reason: "not_entire_screen" }; // the guide opens in another tab, so a single tab is not enough
    }

    let mic: MediaStream | null = null;
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      mic = null; // recording still goes ahead without sound; the log says so
    }

    try {
      const res = await fetch("/api/recording/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participant }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.recordingId = (await res.json()).recordingId as string;
    } catch (e) {
      [...screen.getTracks(), ...(mic?.getTracks() ?? [])].forEach((t) => t.stop());
      logger.log("recording_error", { message: `start failed: ${(e as Error).message}` });
      return { ok: false, reason: "server" };
    }

    this.tracks = [...screen.getTracks(), ...(mic?.getTracks() ?? [])];
    const stream = new MediaStream([video, ...(mic?.getAudioTracks() ?? [])]);
    const mimeType = ["video/webm;codecs=vp8,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    this.media = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 1_000_000 });
    this.seq = 0;
    this.media.ondataavailable = (e) => {
      if (e.data.size > 0) this.send(e.data);
    };
    this.media.onstop = () => this.finish();
    video.onended = () => this.stop("sharing_ended"); // the participant pressed "Stop sharing"
    this.media.start(chunkMs());
    this.setState("recording");
    logger.log("recording_start", { recordingId: this.recordingId, displaySurface: surface ?? "unknown", microphone: Boolean(mic) });
    return { ok: true };
  }

  private send(blob: Blob) {
    const id = this.recordingId!;
    const seq = this.seq++;
    this.uploads = this.uploads.then(async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const res = await fetch(`/api/recording/${id}/chunk/${seq}`, { method: "PUT", headers: { "Content-Type": "video/webm" }, body: blob });
          if (res.ok) return;
          throw new Error(`HTTP ${res.status}`);
        } catch (e) {
          if (attempt >= RETRY_DELAYS_MS.length) {
            this.logger?.log("recording_error", { recordingId: id, chunk: seq, message: (e as Error).message });
            return;
          }
          await wait(RETRY_DELAYS_MS[attempt]);
        }
      }
    });
  }

  private finish() {
    const id = this.recordingId;
    const chunks = this.seq;
    const reason = this.stopReason;
    this.tracks.forEach((t) => t.stop());
    this.tracks = [];
    this.media = null;
    this.setState("stopped");
    this.logger?.log("recording_stop", { recordingId: id, reason, chunks });
    this.uploads = this.uploads.then(() =>
      fetch(`/api/recording/${id}/finish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chunks, reason }),
        keepalive: true,
      }).then(() => undefined, () => undefined), // the server finalizes stale recordings anyway
    );
  }

  /** Stops recording; the last chunk and the finish call follow automatically. */
  stop(reason: string) {
    if (!this.media || this.media.state === "inactive") return;
    this.stopReason = reason;
    this.media.stop();
  }
}

export const recorder = new Recorder();
export const recordingSupported = () => Recorder.supported();
