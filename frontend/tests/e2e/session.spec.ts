// Scripted full session: the JSONL file must contain every event type triggered.
import { expect, test } from "@playwright/test";
import { answerSeq, clearLog, clickMark, enterCode, fillAwareness, fillInstrument, fillPostDashboard, finishDashboard, firstDashboardOf, hoverMark, loadConfig, loadTasks, readLog, startSession, taskOrderOf } from "./helpers";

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
  await fillAwareness(page, ["low_a", "med_a", "high_a"]);
  await fillInstrument(page, "SUS");
  await fillInstrument(page, "reflection");
  await expect(page.getByTestId("session-end")).toBeVisible();

  await expect.poll(() => readLog("P02").some((e) => e.event === "session_end"), { timeout: 10_000 }).toBe(true);
  const log = readLog("P02");
  expect(log[0].event).toBe("session_start");
  expect(log[0].data).toMatchObject({ assignment: { participantCode: "P02" }, dataSeed: 42 });
  const types = new Set(log.map((e) => e.event));
  for (const t of ["session_start", "session_end", "training_start", "training_end", "dashboard_start", "dashboard_end", "task_start", "task_submit", "task_skip",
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
  expect(Object.keys(q.find((e) => e.data.instrument === "SEQ")!.data.responses as object).sort()).toEqual(["seq"]);
  expect(Object.keys(q.find((e) => e.data.instrument === "background")!.data.responses as object)).toHaveLength(7);
  const consent = q.find((e) => e.data.instrument === "consent")!;
  expect(Object.values(consent.data.responses as object)).toEqual(Array(7).fill(true));
  expect(q.find((e) => e.data.instrument === "reflection")!.data.responses).toEqual({ vs_usual: "A comment", comment: "A comment" });
  const sus = q.filter((e) => e.data.instrument === "SUS");
  expect(sus.map((e) => e.dashboardId)).toEqual([null]); // once, about the whole system
  expect(Object.keys(sus[0].data.responses as object)).toHaveLength(10);
  expect(sus[0].data.score).toBe(50); // all items answered 2
  const after = q.filter((e) => e.data.instrument === "after_dashboard");
  expect(after.map((e) => e.dashboardId)).toEqual(["low_a", "med_a", "high_a"]);
  expect(after[0].data.responses).toMatchObject({ tlx_mental: 40, tlx_frustration: 40, help_trust: 2 });
  expect(q.some((e) => ["difficulty", "NASA-TLX", "help", "comments"].includes(e.data.instrument as string))).toBe(false);
  expect(q.some((e) => e.data.instrument === "modality_preference")).toBe(false);

  // The awareness check comes only after every dashboard, on one page, logged per dashboard.
  const awareness = log.filter((e) => e.event === "questionnaire_submit" && e.data.instrument === "awareness");
  expect(awareness.map((e) => e.dashboardId)).toEqual(["low_a", "med_a", "high_a"]);
  expect(Object.keys(awareness[0].data.responses as object)).toHaveLength(9);
  expect(awareness[0].ts > log.filter((e) => e.event === "dashboard_end").at(-1)!.ts).toBe(true);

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
  await fillAwareness(page, ["low_a", "med_a", "high_a"]);
  await fillInstrument(page, "SUS");
  await fillInstrument(page, "modality_preference");
  await fillInstrument(page, "reflection");
  await expect(page.getByTestId("session-end")).toBeVisible();

  await expect.poll(() => readLog("P01").some((e) => e.event === "session_end"), { timeout: 10_000 }).toBe(true);
  const log = readLog("P01");
  expect(log[0].condition).toBe("assistant");
  expect(log.filter((e) => e.event === "assist_response")).toHaveLength(3);
  expect(log.filter((e) => e.event === "questionnaire_submit" && e.data.instrument === "modality_preference")).toHaveLength(1);
});

test("unknown participant code is refused", async ({ page }) => {
  await page.goto("/");
  await enterCode(page, "P999");
  await expect(page.getByRole("alert")).toContainText("not in the assignment table");
});

test("Start the study assigns a code, shows it, then continues to consent", async ({ page }) => {
  // The real endpoint would claim a code other tests use, so its answer is stubbed here;
  // the backend tests cover how codes are chosen.
  await page.route("/api/session/next", async (route) => {
    const res = await page.request.post("/api/session", { data: { participantCode: "P31" } });
    await route.fulfill({ json: { ...(await res.json()), alreadyStarted: false } });
  });
  clearLog("P31");
  await page.goto("/");
  await page.getByTestId("start-study").click();
  await expect(page.getByTestId("assigned-code")).toHaveText("P31");
  await page.getByTestId("assigned-continue").click();
  await expect(page.getByTestId("consent-continue")).toBeVisible();
  clearLog("P31");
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

test("tasks have no time limit, no clock is shown and the time taken is recorded", async ({ page }) => {
  clearLog("P08");
  await page.clock.install();
  await startSession(page, "P08");
  await expect(page.getByTestId("task-panel")).not.toContainText(/\d\d:\d\d/);
  await page.getByTestId("answer").fill("12");
  await page.clock.fastForward("10:00");
  await expect(page.getByTestId("task-panel")).toBeVisible();
  await expect(page.getByTestId("answer")).toHaveValue("12");
  await page.getByTestId("submit-task").click();
  await expect(page.getByTestId("questionnaire-SEQ")).toBeVisible();
  await page.clock.runFor(3000); // the logger flushes on a timer, which the fake clock controls
  await expect.poll(() => readLog("P08").filter((e) => e.event === "task_submit").length, { timeout: 15_000 }).toBe(1);
  const e = readLog("P08").find((x) => x.event === "task_submit")!;
  expect(e.taskId).toBe("practice_t1");
  expect(e.data.elapsedMs as number).toBeGreaterThanOrEqual(600_000);
});

test("tasks appear in the order set for the participant and the position is logged", async ({ page }) => {
  test.setTimeout(60_000);
  clearLog("P07");
  await startSession(page, "P07");
  await finishDashboard(page, "practice");
  const dashboard = firstDashboardOf("P07");
  const expected = taskOrderOf("P07").map((n) => loadTasks(dashboard)[n - 1]);
  await expect(page.getByTestId("task-prompt")).toHaveText(expected[0].prompt);
  await expect.poll(() => readLog("P07").filter((e) => e.event === "task_start" && e.dashboardId === dashboard).length, { timeout: 10_000 }).toBe(1);
  expect(readLog("P07").find((e) => e.event === "task_start" && e.dashboardId === dashboard)).toMatchObject({ taskId: expected[0].taskId, data: { position: 1 } });
});

test("the participant can exit at any point and the exit is logged", async ({ page }) => {
  clearLog("P46"); // P46: guide
  await startSession(page, "P46");
  await page.getByTestId("exit-session").click();
  await page.getByTestId("exit-cancel").click();
  await expect(page.getByTestId("task-panel")).toBeVisible();

  await page.getByTestId(`filter-${loadConfig("practice").filters[0].id}`).selectOption({ index: 1 });
  await page.getByTestId("exit-session").click();
  await page.getByTestId("exit-confirm").click();
  await expect(page.getByTestId("session-exited")).toBeVisible();

  await expect.poll(() => readLog("P46").some((e) => e.event === "session_exit"), { timeout: 10_000 }).toBe(true);
  const e = readLog("P46").find((x) => x.event === "session_exit")!;
  expect(e).toMatchObject({ taskId: "practice_t1", data: { step: "dashboard", state: { dashboardId: "practice" } } });
  expect(e.data.elapsedMs).toEqual(expect.any(Number));

  await page.reload();
  await expect(page.getByTestId("start-study")).toBeVisible(); // an exited session cannot resume
});

test("the exit button works on questionnaire screens and over the task question", async ({ page }) => {
  clearLog("P48"); // P48: guide
  await startSession(page, "P48");
  await page.getByTestId("skip-task").click();
  await expect(page.getByTestId("questionnaire-SEQ")).toBeVisible();
  await page.getByTestId("exit-session").click();
  await page.getByTestId("exit-confirm").click();
  await expect(page.getByTestId("session-exited")).toBeVisible();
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
