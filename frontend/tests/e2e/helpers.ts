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

export function taskOrderOf(code: string): number[] {
  const [header, ...rows] = fs.readFileSync(path.join(ROOT, "study/assignment/assignment.csv"), "utf-8").trim().split("\n").map((l) => l.trim().split(","));
  const row = rows.find((r) => r[0] === code)!;
  return row[header.indexOf("taskOrder")].split("-").map(Number);
}

export function firstDashboardOf(code: string): string {
  const [header, ...rows] = fs.readFileSync(path.join(ROOT, "study/assignment/assignment.csv"), "utf-8").trim().split("\n").map((l) => l.trim().split(","));
  const row = rows.find((r) => r[0] === code)!;
  const column = { low: "lowVersion", med: "medVersion", high: "highVersion" }[row[header.indexOf("order")].split("-")[0]]!;
  return row[header.indexOf(column)];
}

export function readLog(code: string, dir = LOG_DIR): LogEvent[] {
  const file = path.join(dir, `${code}.jsonl`);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf-8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

export function clearLog(code: string, dir = LOG_DIR) {
  fs.rmSync(path.join(dir, `${code}.jsonl`), { force: true });
}

/** Types a code into the experimenter entry on the first screen and starts. */
export async function enterCode(page: Page, code: string) {
  const entry = page.getByTestId("experimenter-entry");
  if (!(await entry.evaluate((el) => (el as HTMLDetailsElement).open))) await entry.locator("summary").click();
  await page.getByTestId("participant-code").fill(code);
  await page.getByTestId("start-session").click();
}

/** Ticks every consent statement and continues. */
export async function acceptConsent(page: Page) {
  const form = page.getByTestId("consent-step");
  await expect(page.getByTestId("consent-continue")).toBeDisabled();
  for (const box of await form.locator("input[type=checkbox]").all()) await box.check();
  await page.getByTestId("consent-continue").click();
}

/** Consent and the background questionnaire, stopping on the training screen. */
export async function reachTraining(page: Page, code: string, url = "/") {
  await page.goto(url);
  await enterCode(page, code);
  await acceptConsent(page);
  await page.getByTestId("recording-skip").click(); // recording has its own test
  await fillInstrument(page, "background");
  await expect(page.getByTestId("training-panel")).toBeVisible();
}

export async function skipTraining(page: Page) {
  const override = page.getByTestId("training-override");
  if (await override.count()) await override.click();
  else await page.getByTestId("training-continue").click();
}

export async function startSession(page: Page, code: string, url = "/") {
  await reachTraining(page, code, url);
  await skipTraining(page);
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
  for (const item of await page.getByTestId("questionnaire-SEQ").locator(".q-item").all()) await item.getByRole("radio").nth(3).check();
  await page.getByTestId("questionnaire-submit").click();
}

/** Answers the remaining tasks in whatever order the participant's assignment shows them. */
export async function finishDashboard(page: Page, id: string, from = 0) {
  const tasks = loadTasks(id);
  for (let i = from; i < tasks.length; i++) {
    await expect(page.getByTestId("task-prompt")).toBeVisible();
    const prompt = await page.getByTestId("task-prompt").textContent();
    await answerCurrentTask(page, tasks.find((t) => t.prompt === prompt)!);
  }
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

/** The awareness check: one page, a column per dashboard. Answers No everywhere. */
export async function fillAwareness(page: Page, ids: string[]) {
  const form = page.getByTestId("questionnaire-awareness");
  for (const id of ids) await expect(form).toContainText(loadConfig(id).title);
  for (const select of await form.locator("select").all()) await select.selectOption("No");
  await page.getByTestId("questionnaire-submit").click();
}

export async function fillPostDashboard(page: Page) {
  await fillInstrument(page, "after_dashboard");
}
