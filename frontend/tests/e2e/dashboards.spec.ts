// Clicks every interaction on every dashboard and checks that
// getDashboardState() matches what is on screen.
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import type { DashboardConfig, DashboardStateSnapshot } from "../../src/types/study";

const STUDY = path.resolve(process.cwd(), "../study/dashboards");
const IDS = ["practice", "low_a", "low_b", "med_a", "med_b", "high_a", "high_b"];
const loadConfig = (id: string): DashboardConfig =>
  JSON.parse(fs.readFileSync(path.join(STUDY, `${id}.config.json`), "utf-8"));

const state = (page: Page) => page.evaluate(() => window.__study!.getDashboardState()) as Promise<DashboardStateSnapshot>;

/** Wait for chart animations, then return the on-screen centre of a mark. */
async function mark(page: Page, chartId: string, dataIndex = 0, seriesIndex = 0) {
  await page.waitForTimeout(450);
  const p = await page.evaluate(([c, d, s]) => window.__study!.markPoint(c as string, d as number, s as number), [chartId, dataIndex, seriesIndex]);
  expect(p, `mark ${dataIndex} of ${chartId}`).not.toBeNull();
  return p!;
}

async function clickMark(page: Page, chartId: string, dataIndex = 0) {
  const p = await mark(page, chartId, dataIndex);
  await page.mouse.click(p.x, p.y);
}

/** On-screen controls must agree with getDashboardState(). */
async function expectScreenMatchesState(page: Page, config: DashboardConfig) {
  const s = await state(page);
  for (const f of config.filters) {
    const v = s.filters[f.id];
    if (f.type === "dropdown") {
      await expect(page.getByTestId(`filter-${f.id}`)).toHaveValue(typeof v === "string" ? v : "");
    } else {
      const [from, to] = Array.isArray(v) ? v : [null, null];
      await expect(page.getByTestId(`filter-${f.id}-from`)).toHaveValue(from ?? "");
      await expect(page.getByTestId(`filter-${f.id}-to`)).toHaveValue(to ?? "");
    }
  }
  await expect(page.locator(".chip")).toHaveCount(s.crossFilters.length);
  for (const c of config.charts.filter((ch) => ch.interactions.drilldown)) {
    const p = s.drill[c.id];
    if (p) await expect(page.getByTestId(`drill-path-${c.id}`)).toHaveText(["All", ...p].join(" › "));
    else await expect(page.getByTestId(`drill-path-${c.id}`)).toHaveCount(0);
  }
}

for (const id of IDS) {
  test.describe(id, () => {
    const config = loadConfig(id);

    test.beforeEach(async ({ page }) => {
      await page.goto(`/dashboard/${id}`);
      await expect(page.locator(".chart-card")).toHaveCount(config.charts.length);
      for (const c of config.charts) {
        await expect(page.locator(`[data-element-id="${c.id}"]`)).toBeVisible();
      }
      for (const f of config.filters) {
        await expect(page.locator(`[data-element-id="${f.id}"]`)).toBeVisible();
      }
    });

    test("filters", async ({ page }) => {
      for (const f of config.filters) {
        if (f.type === "dropdown") {
          const select = page.getByTestId(`filter-${f.id}`);
          const value = await select.locator("option").nth(1).getAttribute("value");
          await select.selectOption(value!);
          expect((await state(page)).filters[f.id]).toBe(value);
          await expectScreenMatchesState(page, config);
          await select.selectOption("");
          expect((await state(page)).filters[f.id]).toBeNull();
        } else {
          await page.getByTestId(`filter-${f.id}-from`).fill("2026-04-01");
          await page.getByTestId(`filter-${f.id}-to`).fill("2026-06-30");
          expect((await state(page)).filters[f.id]).toEqual(["2026-04-01", "2026-06-30"]);
          await expectScreenMatchesState(page, config);
        }
      }
    });

    test("tooltips", async ({ page }) => {
      const charts = config.charts.filter((c) => c.interactions.tooltip !== false && ["bar", "stackedBar", "line", "pie"].includes(c.type));
      for (const c of charts) {
        const p = await mark(page, c.id);
        await page.mouse.move(p.x, p.y);
        const tip = page.locator(".study-tooltip").filter({ hasText: c.y!.label }).filter({ visible: true });
        await expect(tip.first(), `tooltip on ${c.id}`).toBeVisible();
        if (typeof c.interactions.tooltip === "object") {
          for (const extra of c.interactions.tooltip.extra) await expect(tip.first()).toContainText(extra.label);
        }
        await page.mouse.move(2, 2);
      }
    });

    test("cross-filter", async ({ page }) => {
      const charts = config.charts.filter((c) => c.interactions.crossFilter && c.type !== "table"); // tables have their own test
      for (const c of charts) {
        await clickMark(page, c.id, 0);
        let s = await state(page);
        expect(s.crossFilters.map((x) => x.chartId)).toEqual([c.id]);
        await expect(page.getByTestId(`chip-${c.id}`)).toBeVisible();
        await expectScreenMatchesState(page, config);
        await clickMark(page, c.id, 0); // same mark again clears it
        s = await state(page);
        expect(s.crossFilters).toEqual([]);
      }
      if (charts.length) {
        await clickMark(page, charts[0].id, 0);
        await page.getByTestId(`chip-${charts[0].id}`).getByRole("button").click();
        expect((await state(page)).crossFilters).toEqual([]);
      }
    });

    test("Ctrl+click selects more than one mark", async ({ page }) => {
      const c = config.charts.find((ch) => ch.interactions.crossFilter?.multiSelect && ch.type !== "table");
      test.skip(!c, "no multi-select chart on this dashboard");
      await clickMark(page, c!.id, 0);
      await page.keyboard.down("Control");
      await clickMark(page, c!.id, 1);
      await page.keyboard.up("Control");
      expect((await state(page)).crossFilters[0].values).toHaveLength(2);
      await expect(page.locator(".chip")).toHaveCount(1);
      await clickMark(page, c!.id, 1); // a plain click narrows back to that one mark
      expect((await state(page)).crossFilters[0].values).toHaveLength(1);
    });

    test("Ctrl+click does not add marks where multi-select is off", async ({ page }) => {
      const c = config.charts.find((ch) => ch.interactions.crossFilter && !ch.interactions.crossFilter.multiSelect);
      test.skip(!c, "every filtering chart here allows multi-select");
      await clickMark(page, c!.id, 0);
      await page.keyboard.down("Control");
      await clickMark(page, c!.id, 1);
      await page.keyboard.up("Control");
      expect((await state(page)).crossFilters[0].values).toHaveLength(1);
    });

    test("clicking a table row filters the other charts", async ({ page }) => {
      const t = config.charts.find((ch) => ch.type === "table" && ch.interactions.crossFilter);
      test.skip(!t, "no filtering table on this dashboard");
      await page.locator(`[data-testid^="row-${t!.id}-"]`).first().click();
      expect((await state(page)).crossFilters.map((x) => x.chartId)).toEqual([t!.id]);
      await expect(page.getByTestId(`chip-${t!.id}`)).toBeVisible();
      await expect(page.locator(`[data-testid^="row-${t!.id}-"].dimmed`).first()).toBeVisible();
    });

    test("right-clicking a mark lists its records, Back and Reset close the list", async ({ page }) => {
      const charts = config.charts.filter((ch) => ch.interactions.showRecords);
      test.skip(!charts.length, "no right-click record lists on this dashboard");
      for (const c of charts) {
        const p = await mark(page, c.id);
        await page.mouse.click(p.x, p.y, { button: "right" });
        const list = page.getByTestId(`records-${c.id}`);
        await expect(list).toBeVisible();
        for (const col of c.interactions.showRecords!.recordColumns) await expect(list.locator("thead")).toContainText(col.label);
        await expect(page.getByTestId("event-list")).toContainText('"action":"show_records"');
        expect((await state(page)).crossFilters, "a right-click does not filter").toEqual([]);
        await list.getByRole("button", { name: c.interactions.showRecords!.recordColumns.at(-1)!.label }).click();
        await expect(page.getByTestId("event-list")).toContainText('"action":"sort"');
        await page.getByTestId(`records-back-${c.id}`).click();
        await expect(list).toHaveCount(0);
      }
      const p = await mark(page, charts[0].id);
      await page.mouse.click(p.x, p.y, { button: "right" });
      await expect(page.getByTestId(`records-${charts[0].id}`)).toBeVisible();
      await page.getByTestId("reset").click();
      await expect(page.getByTestId(`records-${charts[0].id}`)).toHaveCount(0);
    });

    test("a right-click does nothing on charts without a record list", async ({ page }) => {
      const c = config.charts.find((ch) => !ch.interactions.showRecords && !ch.interactions.drilldown && ["bar", "stackedBar", "line", "pie"].includes(ch.type));
      test.skip(!c, "no such chart");
      const p = await mark(page, c!.id);
      await page.mouse.click(p.x, p.y, { button: "right" });
      await page.keyboard.press("Escape");
      await expect(page.getByTestId(`records-${c!.id}`)).toHaveCount(0);
      await expect(page.getByTestId("event-list")).not.toContainText("show_records");
    });

    test("no visible cue gives away a hidden interaction", async ({ page }) => {
      await expect(page.getByText("Click a bar to drill down")).toHaveCount(0);
      for (const c of config.charts.filter((ch) => ["bar", "stackedBar", "line", "pie"].includes(ch.type))) {
        const p = await mark(page, c.id);
        await page.mouse.move(p.x, p.y);
        await page.waitForTimeout(100);
        const cursor = await page.locator(`[data-element-id="${c.id}"] .echarts-for-react > div`).first().evaluate((e) => (e as HTMLElement).style.cursor);
        expect(cursor, c.id).toBe("default");
        await page.mouse.move(2, 2);
      }
    });

    test("drill-down", async ({ page }) => {
      for (const c of config.charts.filter((ch) => ch.interactions.drilldown)) {
        await clickMark(page, c.id, 0);
        expect((await state(page)).drill[c.id]).toHaveLength(1);
        await expectScreenMatchesState(page, config);
        await clickMark(page, c.id, 0);
        expect((await state(page)).drill[c.id]).toHaveLength(2);
        await expect(page.getByTestId(`records-${c.id}`)).toBeVisible();
        await expectScreenMatchesState(page, config);
        const card = page.getByTestId(`chart-${c.id}`);
        await card.getByRole("button", { name: "← Back" }).click();
        await card.getByRole("button", { name: "← Back" }).click();
        expect((await state(page)).drill[c.id]).toBeUndefined();
      }
    });

    test("reset", async ({ page }) => {
      const initial = await state(page);
      const dropdown = config.filters.find((f) => f.type === "dropdown")!;
      const select = page.getByTestId(`filter-${dropdown.id}`);
      await select.selectOption((await select.locator("option").nth(1).getAttribute("value"))!);
      const cf = config.charts.find((c) => c.interactions.crossFilter);
      if (cf) await clickMark(page, cf.id, 0);
      const dd = config.charts.find((c) => c.interactions.drilldown);
      if (dd) await clickMark(page, dd.id, 0);
      expect(await state(page)).not.toEqual(initial);
      await page.getByTestId("reset").click();
      expect(await state(page)).toEqual(initial);
      await expectScreenMatchesState(page, config);
    });
  });
}
