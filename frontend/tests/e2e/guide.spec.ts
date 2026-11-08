// Plan acceptance: guide text equals the description file; open, scroll and tab switches are logged.
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import type { DashboardDescription } from "../../src/types/study";
import { clearLog, readLog, startSession } from "./helpers";

const description = (id: string): DashboardDescription =>
  JSON.parse(fs.readFileSync(path.resolve(process.cwd(), `../study/descriptions/${id}.description.json`), "utf-8"));

for (const id of ["practice", "low_a", "low_b", "med_a", "med_b", "high_a", "high_b"]) {
  test(`guide for ${id} shows exactly its description`, async ({ page }) => {
    await page.goto(`/guide/${id}`);
    const d = description(id);
    await expect(page.getByTestId("guide-overview").locator("p")).toHaveText(d.overview);
    await expect(page.locator("[data-section]")).toHaveCount(d.elements.length + 1);
    for (const e of d.elements) {
      const section = page.getByTestId(`guide-section-${e.elementId}`);
      await expect(section.locator("h2")).toHaveText(e.title);
      await expect(section.locator("p")).toHaveText([e.shows, e.howToUse]);
    }
  });
}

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
