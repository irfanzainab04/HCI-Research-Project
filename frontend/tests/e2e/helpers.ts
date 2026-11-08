import { expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import type { DashboardConfig, Task } from "../../src/types/study";
import type { LogEvent } from "../../src/types/log";

const ROOT = path.resolve(process.cwd(), "..");
export const LOG_DIR = path.join(ROOT, "logs", "e2e");

export const loadConfig = (id: string): DashboardConfig =>
  JSON.parse(fs.readFileSync(path.join(ROOT, "study/dashboards", `${id}.config.json`), "utf-8"));
export const loadTasks = (id: string): Task[] =>
  JSON.parse(fs.readFileSync(path.join(ROOT, "study/tasks", `${id}.tasks.json`), "utf-8"));

export function readLog(code: string, dir = LOG_DIR): LogEvent[] {
  const file = path.join(dir, `${code}.jsonl`);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf-8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

export function clearLog(code: string, dir = LOG_DIR) {
  fs.rmSync(path.join(dir, `${code}.jsonl`), { force: true });
}

export async function startSession(page: Page, code: string) {
  await page.goto("/");
  await page.getByTestId("participant-code").fill(code);
  await page.getByTestId("start-session").click();
  await page.getByTestId("consent-continue").click();
  await expect(page.getByTestId("task-panel")).toBeVisible();
}

export async function clickMark(page: Page, chartId: string, dataIndex = 0) {
  await page.waitForTimeout(500);
  const p = await page.evaluate(([c, d]) => window.__study!.markPoint(c as string, d as number, 0), [chartId, dataIndex]);
  expect(p, `mark ${dataIndex} of ${chartId}`).not.toBeNull();
  await page.mouse.click(p!.x, p!.y);
}

export async function hoverMark(page: Page, chartId: string) {
  await page.waitForTimeout(500);
  const p = await page.evaluate((c) => window.__study!.markPoint(c, 0, 0), chartId);
  await page.mouse.move(p!.x, p!.y);
  await page.waitForTimeout(150);
  await page.mouse.move(2, 2);
}

/** Answers the task on screen with a syntactically valid (not necessarily correct) answer. */
export async function answerCurrentTask(page: Page, task: Task) {
  await expect(page.getByTestId("task-prompt")).toHaveText(task.prompt);
  if (task.answerType === "number") await page.getByTestId("answer").fill("1");
  if (task.answerType === "text") await page.getByTestId("answer").fill("someone");
  if (task.answerType === "choice") await page.getByTestId("answer").selectOption(task.options![0]);
  await page.getByTestId("submit-task").click();
  await answerSeq(page);
}

export async function answerSeq(page: Page) {
  await page.getByTestId("questionnaire-SEQ").getByRole("radio").nth(3).check();
  await page.getByTestId("questionnaire-submit").click();
}

export async function finishDashboard(page: Page, id: string, from = 0) {
  for (const task of loadTasks(id).slice(from)) await answerCurrentTask(page, task);
}

/** Answers every item of the instrument on screen, then continues. */
export async function fillInstrument(page: Page, id: string) {
  const form = page.getByTestId(`questionnaire-${id}`);
  await expect(form).toBeVisible();
  for (const item of await form.locator(".q-item").all()) {
    const slider = item.locator("input[type=range]");
    const radio = item.getByRole("radio");
    const text = item.locator("textarea");
    if (await slider.count()) await slider.fill("40");
    else if (await radio.count()) await radio.nth(1).check();
    else if (await text.count()) await text.fill("A comment");
  }
  await page.getByTestId("questionnaire-submit").click();
}

export async function fillPostDashboard(page: Page) {
  for (const id of ["SUS", "difficulty", "NASA-TLX", "help"]) await fillInstrument(page, id);
}
