// Scripted full session: the JSONL file must contain every event type triggered.
import { expect, test } from "@playwright/test";
import { answerSeq, clearLog, clickMark, fillInstrument, fillPostDashboard, finishDashboard, hoverMark, loadConfig, readLog, startSession } from "./helpers";

test("full session writes every triggered event to the log", async ({ page }) => {
  test.setTimeout(180_000);
  clearLog("P02"); // P02: guide, low_a, med_a, high_a
  await startSession(page, "P02");
  await finishDashboard(page, "practice");

  // Low: dropdown filter and Reset.
  const low = loadConfig("low_a");
  await page.getByTestId(`filter-${low.filters[0].id}`).selectOption({ index: 1 });
  await page.getByTestId("reset").click();
  await finishDashboard(page, "low_a");
  await fillPostDashboard(page);

  // Medium: cross-filter and tooltip.
  const med = loadConfig("med_a");
  await expect(page.locator(".chart-card")).toHaveCount(med.charts.length);
  const cf = med.charts.find((c) => c.interactions.crossFilter)!;
  await clickMark(page, cf.id);
  await hoverMark(page, med.charts.find((c) => c.type === "bar")!.id);
  await finishDashboard(page, "med_a");
  await fillPostDashboard(page);

  // High: drill down and back, then skip one task.
  const high = loadConfig("high_a");
  await expect(page.locator(".chart-card")).toHaveCount(high.charts.length);
  const dd = high.charts.find((c) => c.interactions.drilldown)!;
  await clickMark(page, dd.id);
  await page.getByTestId(`chart-${dd.id}`).getByRole("button", { name: "← Back" }).click();
  await page.getByTestId("skip-task").click();
  await answerSeq(page);
  await finishDashboard(page, "high_a", 1);
  await fillPostDashboard(page);
  await fillInstrument(page, "comments");
  await expect(page.getByTestId("session-end")).toBeVisible();

  await expect.poll(() => readLog("P02").some((e) => e.event === "session_end"), { timeout: 10_000 }).toBe(true);
  const log = readLog("P02");
  expect(log[0].event).toBe("session_start");
  expect(log[0].data).toMatchObject({ assignment: { participantCode: "P02" }, dataSeed: 42 });
  const types = new Set(log.map((e) => e.event));
  for (const t of ["session_start", "session_end", "dashboard_start", "dashboard_end", "task_start", "task_submit", "task_skip",
    "filter_change", "cross_filter", "tooltip_show", "drilldown", "drill_back", "reset", "chart_click", "questionnaire_submit"] as const) {
    expect(types, t).toContain(t);
  }
  expect(log.filter((e) => e.event === "dashboard_start").map((e) => e.dashboardId)).toEqual(["practice", "low_a", "med_a", "high_a"]);
  expect(log.filter((e) => e.event === "task_start")).toHaveLength(14);
  expect(log.find((e) => e.event === "cross_filter")!.taskId).toBe("med_a_t1");
  const submit = log.find((e) => e.event === "task_submit" && e.taskId === "low_a_t1")!;
  expect(submit.data).toMatchObject({ answer: "1", state: { dashboardId: "low_a" } });

  // Every questionnaire is in the log with item-level values.
  const q = log.filter((e) => e.event === "questionnaire_submit");
  expect(q.filter((e) => e.data.instrument === "SEQ")).toHaveLength(14);
  const sus = q.filter((e) => e.data.instrument === "SUS");
  expect(sus.map((e) => e.dashboardId)).toEqual(["low_a", "med_a", "high_a"]);
  expect(Object.keys(sus[0].data.responses as object)).toHaveLength(10);
  expect(sus[0].data.score).toBe(50); // all items answered 2
  expect(q.find((e) => e.data.instrument === "NASA-TLX")!.data.responses).toMatchObject({ tlx_mental: 40, tlx_frustration: 40 });
  expect(Object.keys(q.find((e) => e.data.instrument === "help")!.data.responses as object)).toHaveLength(3);
  expect(q.find((e) => e.data.instrument === "comments")!.data.responses).toEqual({ comment: "A comment" });
  expect(q.some((e) => e.data.instrument === "modality_preference")).toBe(false);

  // Automatic resets are marked, so analysis does not count them as participant actions.
  const resets = log.filter((e) => e.event === "reset").map((e) => e.data.source);
  expect(resets.filter((s) => s === "user")).toHaveLength(1);
  expect(resets.filter((s) => s === "task_start")).toHaveLength(14);
});

test("full session in the assistant condition", async ({ page }) => {
  test.setTimeout(180_000);
  clearLog("P01"); // P01: assistant, low_a, med_a, high_a
  await startSession(page, "P01");
  await finishDashboard(page, "practice");
  for (const id of ["low_a", "med_a", "high_a"]) {
    await page.getByTestId("chat-input").fill("How do I use the filters?");
    await page.getByTestId("chat-send").click();
    await expect(page.getByTestId("message-assistant")).toHaveCount(1);
    await finishDashboard(page, id);
    await fillPostDashboard(page);
  }
  await fillInstrument(page, "modality_preference");
  await fillInstrument(page, "comments");
  await expect(page.getByTestId("session-end")).toBeVisible();

  await expect.poll(() => readLog("P01").some((e) => e.event === "session_end"), { timeout: 10_000 }).toBe(true);
  const log = readLog("P01");
  expect(log[0].condition).toBe("assistant");
  expect(log.filter((e) => e.event === "assist_response")).toHaveLength(3);
  expect(log.filter((e) => e.event === "questionnaire_submit" && e.data.instrument === "modality_preference")).toHaveLength(1);
});

test("unknown participant code is refused", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("participant-code").fill("P999");
  await page.getByTestId("start-session").click();
  await expect(page.getByRole("alert")).toContainText("not in the assignment table");
});

test("a reload resumes the same task", async ({ page }) => {
  clearLog("P04"); // P04: guide
  await startSession(page, "P04");
  const before = await page.getByTestId("task-prompt").textContent();
  await page.getByTestId("skip-task").click();
  await answerSeq(page);
  await expect(page.getByTestId("task-prompt")).not.toHaveText(before!);
  const current = await page.getByTestId("task-prompt").textContent();
  await page.reload();
  await expect(page.getByTestId("task-prompt")).toHaveText(current!);
});

test("the task times out at 180 s, is logged and moves on", async ({ page }) => {
  clearLog("P08");
  await page.clock.install();
  await startSession(page, "P08");
  await expect(page.getByTestId("task-timer")).toContainText("0");
  await page.clock.fastForward("02:58");
  await expect(page.getByTestId("task-panel")).toBeVisible();
  await page.clock.fastForward("00:03");
  await expect(page.getByTestId("questionnaire-SEQ")).toBeVisible();
  await expect.poll(() => readLog("P08").filter((e) => e.event === "task_timeout").length, { timeout: 15_000 }).toBe(1);
  const e = readLog("P08").find((x) => x.event === "task_timeout")!;
  expect(e.taskId).toBe("practice_t1");
  expect(e.data.elapsedMs as number).toBeGreaterThanOrEqual(180_000);
});

test("each task starts from the initial dashboard state", async ({ page }) => {
  clearLog("P10");
  await startSession(page, "P10");
  const practice = loadConfig("practice");
  const filter = page.getByTestId(`filter-${practice.filters[0].id}`);
  await filter.selectOption({ index: 1 });
  await page.getByTestId("skip-task").click();
  await answerSeq(page);
  await expect(filter).toHaveValue("");
});

test("questionnaires cannot be submitted incomplete", async ({ page }) => {
  clearLog("P12");
  await startSession(page, "P12");
  await page.getByTestId("skip-task").click();
  await expect(page.getByTestId("questionnaire-submit")).toBeDisabled();
});
