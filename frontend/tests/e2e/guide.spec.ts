// Plan acceptance: guide text equals the description file; open, scroll and tab switches are logged.
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import type { DashboardDescription } from "../../src/types/study";
import { answerSeq, clearLog, reachTraining, readLog, skipTraining, startSession } from "./helpers";

const description = (id: string): DashboardDescription =>
  JSON.parse(fs.readFileSync(path.resolve(process.cwd(), `../study/descriptions/${id}.description.json`), "utf-8"));

for (const id of ["practice", "low_a", "low_b", "med_a", "med_b", "high_a", "high_b"]) {
  test(`guide for ${id} shows exactly its description`, async ({ page }) => {
    await page.goto(`/guide/${id}`);
    const d = description(id);
    await expect(page.getByTestId("guide-overview").locator("p")).toHaveText(d.overview);
    await expect(page.locator("[data-section]")).toHaveCount(d.elements.length + 3); // overview, interactions, tips
    await expect(page.getByTestId("guide-interactions").locator("li").first()).toBeVisible();
    await expect(page.getByTestId("guide-tips").locator("li").first()).toBeVisible();
    for (const e of d.elements) {
      const section = page.getByTestId(`guide-section-${e.elementId}`);
      await expect(section.locator("h2")).toHaveText(e.title);
      await expect(section.locator("p")).toHaveText([e.shows, e.howToUse]);
      await expect(page.getByTestId(`guide-figure-${e.elementId}`).locator("svg")).toBeVisible();
    }
  });
}

test("the guide is behind a button, and nothing is logged until it is opened", async ({ page, context }) => {
  clearLog("P44"); // P44 is in the guide condition
  await reachTraining(page, "P44");
  await expect(page.getByTestId("open-guide")).toBeVisible(); // introduced before the first task
  await skipTraining(page);
  await expect(page.getByTestId("task-panel").getByTestId("open-guide")).toHaveText("User guide");

  await page.getByTestId("skip-task").click();
  await answerSeq(page);
  await expect.poll(() => readLog("P44").filter((e) => e.event === "task_skip").length, { timeout: 10_000 }).toBe(1);
  expect(readLog("P44").some((e) => e.event.startsWith("guide_"))).toBe(false);

  await Promise.all([context.waitForEvent("page"), page.getByTestId("open-guide").click()]);
  await expect.poll(() => readLog("P44").filter((e) => e.event === "guide_open").length, { timeout: 10_000 }).toBe(1);
  expect(readLog("P44").find((e) => e.event === "guide_open")!.taskId).toBe("practice_t2");
});

test("guide participants get the same hands-on training as assistant participants", async ({ page, context }) => {
  clearLog("P42"); // P42 is in the guide condition
  await reachTraining(page, "P42");
  const d = description("practice");
  const start = page.getByTestId("training-continue");
  await expect(start).toBeDisabled();

  const [guide] = await Promise.all([context.waitForEvent("page"), page.getByTestId("open-guide").click()]);
  await expect(page.getByTestId("training-open")).toHaveAttribute("data-done", "true");
  const contents = guide.locator(".guide-toc");
  await guide.getByTestId("guide-overview").waitFor();
  await contents.getByRole("link", { name: d.elements.find((e) => e.kind === "chart")!.title }).click();
  await expect(page.getByTestId("training-chart")).toHaveAttribute("data-done", "true");
  await contents.getByRole("link", { name: d.elements.find((e) => e.kind === "filter")!.title }).click();
  await expect(page.getByTestId("training-filter")).toHaveAttribute("data-done", "true");
  await expect(start).toBeDisabled();

  await page.evaluate(() => window.dispatchEvent(new Event("focus"))); // returning to this tab
  await expect(page.getByTestId("training-back")).toHaveAttribute("data-done", "true");
  await start.click();
  await expect(page.getByTestId("task-panel")).toBeVisible();

  await expect.poll(() => readLog("P42").some((e) => e.event === "training_end"), { timeout: 10_000 }).toBe(true);
  const end = readLog("P42").find((e) => e.event === "training_end")!;
  expect(end.data).toMatchObject({ override: false });
  expect((end.data.tried as string[]).sort()).toEqual(["back", "chart", "filter", "open"]);
});

test("the guide opens in a new tab and logs open, sections and tab switches", async ({ page, context }) => {
  clearLog("P14"); // P14 is in the guide condition
  await startSession(page, "P14");
  const [guide] = await Promise.all([context.waitForEvent("page"), page.getByTestId("open-guide").click()]);
  await expect(guide).toHaveURL(/\/guide\/practice\?participant=P14&condition=guide/);
  const last = description("practice").elements.at(-1)!;
  await guide.getByTestId(`guide-section-${last.elementId}`).scrollIntoViewIfNeeded();

  await guide.evaluate(() => {
    const set = (value: string) => {
      Object.defineProperty(document, "visibilityState", { value, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    set("hidden");
    set("visible");
  });

  await expect.poll(() => readLog("P14").filter((e) => e.event === "guide_tab_blur").length, { timeout: 10_000 }).toBe(1);
  const log = readLog("P14");
  const open = log.find((e) => e.event === "guide_open")!;
  expect(open).toMatchObject({ dashboardId: "practice", taskId: "practice_t1", condition: "guide" });
  expect(log.filter((e) => e.event === "guide_tab_focus").length).toBeGreaterThanOrEqual(2);
  expect(log.filter((e) => e.event === "guide_section_view").map((e) => e.data.elementId)).toContain(last.elementId);
});
