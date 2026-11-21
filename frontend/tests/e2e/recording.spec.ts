// Screen recording: a scripted screen and microphone stand in for the real ones,
// because the browser's screen picker cannot be clicked by an automated test.
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { LOG_DIR, clearLog, enterCode, readLog, skipTraining, fillInstrument } from "./helpers";

// Chrome's own fake microphone; the screen is a canvas, because the screen picker cannot be automated.
test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

async function fakeScreenAndMicrophone(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __recordingChunkMs: number }).__recordingChunkMs = 500;
    const fakeScreen = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 180;
      const ctx = canvas.getContext("2d")!;
      let n = 0;
      setInterval(() => { ctx.fillStyle = `hsl(${(n += 10) % 360} 60% 50%)`; ctx.fillRect(0, 0, 320, 180); }, 50);
      return canvas.captureStream(10);
    };
    Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", { value: async () => fakeScreen(), configurable: true });
  });
}

test("the session records the screen and the recording is saved when the participant exits", async ({ page }) => {
  test.setTimeout(60_000);
  clearLog("P18");
  await fakeScreenAndMicrophone(page);
  await page.goto("/");
  await enterCode(page, "P18");
  await page.getByTestId("consent-continue").click();
  await page.getByTestId("recording-start").click();
  await fillInstrument(page, "background");
  await expect(page.getByTestId("training-panel")).toBeVisible();
  await skipTraining(page);
  await expect(page.getByTestId("task-panel")).toBeVisible();
  await expect(page.getByTestId("recording-banner")).toHaveCount(0);
  await page.waitForTimeout(2500); // several chunks upload while the participant works

  await page.getByTestId("exit-session").click();
  await page.getByTestId("exit-confirm").click();
  await expect(page.getByTestId("session-exited")).toBeVisible();

  await expect.poll(() => readLog("P18").some((e) => e.event === "recording_stop"), { timeout: 10_000 }).toBe(true);
  const start = readLog("P18").find((e) => e.event === "recording_start")!;
  expect(start.data).toMatchObject({ microphone: true });
  const id = start.data.recordingId as string;
  expect(readLog("P18").find((e) => e.event === "recording_stop")!.data).toMatchObject({ recordingId: id, reason: "exit" });
  const video = path.join(LOG_DIR, "recordings", id, `${id}.webm`);
  await expect.poll(() => fs.existsSync(video), { timeout: 10_000 }).toBe(true);
  expect(fs.statSync(video).size).toBeGreaterThan(1000);
  expect(JSON.parse(fs.readFileSync(path.join(LOG_DIR, "recordings", id, "finished.json"), "utf-8"))).toMatchObject({ reason: "exit", missingChunks: [] });
});

test("a participant can continue without recording, and that is logged", async ({ page }) => {
  clearLog("P20");
  await page.goto("/");
  await enterCode(page, "P20");
  await page.getByTestId("consent-continue").click();
  await page.getByTestId("recording-skip").click();
  await expect(page.getByTestId("questionnaire-background")).toBeVisible();
  await expect(page.getByTestId("recording-banner")).toHaveCount(0);
  await expect.poll(() => readLog("P20").some((e) => e.event === "recording_skip"), { timeout: 10_000 }).toBe(true);
});

test("if sharing stops mid-session a banner asks to restart it", async ({ page }) => {
  test.setTimeout(60_000);
  clearLog("P22");
  await fakeScreenAndMicrophone(page);
  await page.goto("/");
  await enterCode(page, "P22");
  await page.getByTestId("consent-continue").click();
  await page.getByTestId("recording-start").click();
  await expect(page.getByTestId("questionnaire-background")).toBeVisible();
  await page.reload(); // browsers end screen sharing on reload
  await expect(page.getByTestId("recording-banner")).toBeVisible();
  await page.getByTestId("recording-restart").click();
  await expect(page.getByTestId("recording-banner")).toHaveCount(0);
  await expect.poll(() => readLog("P22").filter((e) => e.event === "recording_start").length, { timeout: 10_000 }).toBe(2);
});
