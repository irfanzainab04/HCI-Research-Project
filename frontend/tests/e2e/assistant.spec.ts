// Assistant interface on every dashboard. Voice uses a scripted SpeechRecognition,
// because a real microphone cannot be tested automatically (see the Phase 7 manual check).
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import type { DashboardDescription } from "../../src/types/study";
import { clearLog, loadConfig, readLog, startSession } from "./helpers";

const IDS = ["practice", "low_a", "low_b", "med_a", "med_b", "high_a", "high_b"];
const description = (id: string): DashboardDescription =>
  JSON.parse(fs.readFileSync(path.resolve(process.cwd(), `../study/descriptions/${id}.description.json`), "utf-8"));

/** Puts one dashboard first in the session, so each test reaches it directly. */
async function onlyDashboard(page: Page, id: string) {
  await page.route("**/api/session", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, sequence: [id] } });
  });
}

async function scriptVoice(page: Page) {
  await page.addInitScript(() => {
    class FakeRecognition {
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onerror = null;
      start() {}
      stop() {
        this.onresult?.({ results: [[{ transcript: (window as unknown as { __spoken: string }).__spoken }]] });
        this.onend?.();
      }
    }
    for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) {
      Object.defineProperty(window, name, { value: FakeRecognition, configurable: true });
    }
  });
}

const flushed = (code: string, event: string, n = 1) =>
  expect.poll(() => readLog(code).filter((e) => e.event === event).length, { timeout: 10_000 }).toBeGreaterThanOrEqual(n);

IDS.forEach((id, i) => {
  const code = `P${21 + i * 2}`; // odd codes are in the assistant condition

  test(`${id}: chat, lasso and voice each answer and highlight the right element`, async ({ page }) => {
    test.setTimeout(60_000);
    clearLog(code);
    await scriptVoice(page);
    await onlyDashboard(page, id);
    await startSession(page, code);
    const config = loadConfig(id);
    const element = description(id).elements.find((e) => e.kind === "chart")!;
    await expect(page.locator(".chart-card")).toHaveCount(config.charts.length);
    await expect(page.getByTestId("assistant-placeholder")).toBeVisible();

    // Chat, naming the chart.
    await page.getByTestId("chat-input").fill(`Tell me about ${element.title}`);
    await page.getByTestId("chat-send").click();
    await expect(page.getByTestId("message-assistant")).toContainText(element.shows);
    await expect(page.getByTestId(`highlight-${element.elementId}`)).toBeVisible();

    // Lasso around one chart, then a chat question.
    const box = (await page.locator(`[data-element-id="${element.elementId}"]`).boundingBox())!;
    await page.getByTestId("lasso-toggle").click();
    await page.mouse.move(box.x + 20, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 30, { steps: 4 });
    await page.mouse.move(box.x + box.width - 20, box.y + 40, { steps: 4 });
    await page.mouse.up();
    await expect(page.getByTestId(`selection-${element.elementId}`)).toBeVisible();
    await expect(page.getByTestId("lasso-overlay")).toHaveCount(0);
    await page.getByTestId("chat-input").fill("what is this?");
    await page.getByTestId("chat-send").click();
    await expect(page.getByTestId("message-assistant")).toHaveCount(2);
    await expect(page.getByTestId(`selection-${element.elementId}`)).toHaveCount(0);

    // Voice, holding the button.
    await page.evaluate((t) => { (window as unknown as { __spoken: string }).__spoken = t; }, `Tell me about ${element.title}`);
    const voice = page.getByTestId("voice-button");
    await voice.hover();
    await page.mouse.down();
    await expect(page.getByTestId("voice-transcript")).toBeVisible();
    await page.mouse.up();
    await expect(page.getByTestId("message-assistant")).toHaveCount(3);
    await expect(page.getByTestId(`highlight-${element.elementId}`)).toBeVisible({ timeout: 3000 });

    await flushed(code, "assist_response", 3);
    await flushed(code, "voice_end");
    const log = readLog(code);
    const requests = log.filter((e) => e.event === "assist_request");
    expect(requests.map((e) => e.data.modality)).toEqual(["chat", "lasso_chat", "voice"]);
    expect(requests[1].data.selectedElementIds).toEqual([element.elementId]);
    for (const r of log.filter((e) => e.event === "assist_response")) {
      expect(r.data).toMatchObject({ status: "ok", provider: "stub", promptVersion: "stub" });
      expect(r.data.latencyMs).toEqual(expect.any(Number));
    }
    expect(log.some((e) => e.event === "lasso_select")).toBe(true);
    expect(log.some((e) => e.event === "highlight_shown")).toBe(true);
    expect(log[0].data.assistantBackend).toBe("stub");
  });
}
);

test("guide participants never see the assistant", async ({ page }) => {
  clearLog("P16");
  await startSession(page, "P16");
  await expect(page.getByTestId("open-guide")).toBeVisible();
  await expect(page.locator(".chart-card").first()).toBeVisible();
  await expect(page.getByTestId("assistant-panel")).toHaveCount(0);
  await expect(page.getByTestId("lasso-toggle")).toHaveCount(0);
  await expect(page.getByTestId("chat-input")).toHaveCount(0);
});

test("assistant participants also have the guide", async ({ page }) => {
  clearLog("P35");
  await startSession(page, "P35");
  await expect(page.getByTestId("open-guide")).toBeVisible();
  await expect(page.getByTestId("assistant-panel")).toBeVisible();
});

test("Space is push-to-talk only outside text fields", async ({ page }) => {
  clearLog("P37");
  await scriptVoice(page);
  await startSession(page, "P37");
  await page.evaluate(() => { (window as unknown as { __spoken: string }).__spoken = "hello"; });
  await page.getByTestId("chat-input").focus();
  await page.keyboard.down("Space");
  await expect(page.getByTestId("voice-transcript")).toHaveCount(0);
  await page.keyboard.up("Space");
  await page.getByTestId("chat-input").evaluate((e: HTMLElement) => e.blur());
  await page.keyboard.down("Space");
  await expect(page.getByTestId("voice-transcript")).toBeVisible();
  await page.keyboard.up("Space");
  await expect(page.getByTestId("voice-transcript")).toHaveCount(0);
});

test("Escape cancels a lasso selection", async ({ page }) => {
  clearLog("P39");
  await startSession(page, "P39");
  await page.getByTestId("lasso-toggle").click();
  await expect(page.getByTestId("lasso-overlay")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("lasso-overlay")).toHaveCount(0);
});

test("without speech recognition the voice button is hidden and that is logged", async ({ page }) => {
  clearLog("P41");
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: undefined });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined });
  });
  await startSession(page, "P41");
  await expect(page.getByTestId("assistant-panel")).toBeVisible();
  await expect(page.getByTestId("voice-button")).toHaveCount(0);
  await flushed("P41", "assist_error");
  expect(readLog("P41").find((e) => e.event === "assist_error")!.data.message).toBe("speech_recognition_unavailable");
});

test("a failed request is logged and the participant is told", async ({ page }) => {
  clearLog("P43");
  await page.route("**/api/assist", (route) => route.fulfill({ status: 500, body: "boom" }));
  await startSession(page, "P43");
  await page.getByTestId("chat-input").fill("hello there");
  await page.getByTestId("chat-send").click();
  await expect(page.getByRole("alert")).toContainText("could not answer");
  await flushed("P43", "assist_error");
});
