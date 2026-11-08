// Scripted full session: the JSONL file must contain every event type triggered.
import { expect, test } from "@playwright/test";
import { clearLog, clickMark, finishDashboard, hoverMark, loadConfig, readLog, startSession } from "./helpers";

test("full session writes every triggered event to the log", async ({ page }) => {
  test.setTimeout(120_000);
  clearLog("P02"); // P02: guide, low_a, med_a, high_a
  await startSession(page, "P02");
  await finishDashboard(page, "practice");

  // Low: dropdown filter and Reset.
  const low = loadConfig("low_a");
  await page.getByTestId(`filter-${low.filters[0].id}`).selectOption({ index: 1 });
  await page.getByTestId("reset").click();
  await finishDashboard(page, "low_a");
  await page.getByTestId("questionnaires-continue").click();

  // Medium: cross-filter and tooltip.
  const med = loadConfig("med_a");
  await expect(page.locator(".chart-card")).toHaveCount(med.charts.length);
  const cf = med.charts.find((c) => c.interactions.crossFilter)!;
  await clickMark(page, cf.id);
  await hoverMark(page, med.charts.find((c) => c.type === "bar")!.id);
  await finishDashboard(page, "med_a");
  await page.getByTestId("questionnaires-continue").click();

  // High: drill down and back, then skip one task.
  const high = loadConfig("high_a");
  await expect(page.locator(".chart-card")).toHaveCount(high.charts.length);
  const dd = high.charts.find((c) => c.interactions.drilldown)!;
  await clickMark(page, dd.id);
  await page.getByTestId(`chart-${dd.id}`).getByRole("button", { name: "← Back" }).click();
  await page.getByTestId("skip-task").click();
  await finishDashboard(page, "high_a", 1);
  await page.getByTestId("questionnaires-continue").click();
  await page.getByTestId("final-continue").click();
  await expect(page.getByTestId("session-end")).toBeVisible();

  await expect.poll(() => readLog("P02").some((e) => e.event === "session_end"), { timeout: 10_000 }).toBe(true);
  const log = readLog("P02");
  expect(log[0].event).toBe("session_start");
  expect(log[0].data).toMatchObject({ assignment: { participantCode: "P02" }, dataSeed: 42 });
  const types = new Set(log.map((e) => e.event));
  for (const t of ["session_start", "session_end", "dashboard_start", "dashboard_end", "task_start", "task_submit", "task_skip",
    "filter_change", "cross_filter", "tooltip_show", "drilldown", "drill_back", "reset", "chart_click"] as const) {
    expect(types, t).toContain(t);
  }
  expect(log.filter((e) => e.event === "dashboard_start").map((e) => e.dashboardId)).toEqual(["practice", "low_a", "med_a", "high_a"]);
  expect(log.filter((e) => e.event === "task_start")).toHaveLength(14);
  expect(log.find((e) => e.event === "cross_filter")!.taskId).toBe("med_a_t1");
  const submit = log.find((e) => e.event === "task_submit" && e.taskId === "low_a_t1")!;
  expect(submit.data).toMatchObject({ answer: "1", state: { dashboardId: "low_a" } });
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
  await expect(page.getByTestId("task-prompt")).not.toHaveText(before!);
  const current = await page.getByTestId("task-prompt").textContent();
  await page.reload();
  await expect(page.getByTestId("task-prompt")).toHaveText(current!);
});
