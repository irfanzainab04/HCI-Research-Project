import { describe, expect, it } from "vitest";
import answerKeyCsv from "../../../study/answer_key/answer_key.csv?raw";
import answerSpecs from "../../../study/answer_key/answer_specs.json";
import type { Row } from "../types/study";
import { aggregate, recordsBehind } from "./aggregate";
import { DASHBOARD_IDS, getConfig, getDescription, getTasks, loadData } from "./studyFiles";

describe("study files (frontend view)", () => {
  it("finds practice plus six study dashboards", () => {
    expect(DASHBOARD_IDS).toEqual(["practice", "low_a", "low_b", "med_a", "med_b", "high_a", "high_b"]);
  });

  it.each(DASHBOARD_IDS)("%s: every field used by the config exists in its data", async (id) => {
    const config = getConfig(id)!;
    const { rows } = await loadData(id);
    const fields = new Set(Object.keys(rows[0]));
    const used = [
      ...config.filters.map((f) => f.field),
      ...config.charts.flatMap((c) => [
        c.x, c.series, c.groupBy, c.y?.field,
        ...(c.metrics ?? []).map((m) => m.field),
        ...(typeof c.interactions.tooltip === "object" ? c.interactions.tooltip.extra.map((m) => m.field) : []),
        ...(c.interactions.drilldown?.levels.map((l) => l.field) ?? []),
        ...(c.interactions.drilldown?.recordColumns.map((col) => col.field) ?? []),
      ]),
    ].filter((f): f is string => !!f);
    expect(used.filter((f) => !fields.has(f))).toEqual([]);
  });

  it.each(DASHBOARD_IDS)("%s: description covers every chart, filter and the Reset button", (id) => {
    const config = getConfig(id)!;
    const ids = getDescription(id)!.elements.map((e) => e.elementId).sort();
    const expected = [...config.charts.map((c) => c.id), ...config.filters.map((f) => f.id), "btn_reset"].sort();
    expect(ids).toEqual(expected);
    expect(getTasks(id).length).toBeGreaterThan(0);
  });

  it("TypeScript aggregation reproduces every 'count' answer in the Python answer key", async () => {
    const key = Object.fromEntries(
      answerKeyCsv.trim().split("\n").slice(1).map((line) => [line.split(",")[0], line.split(",")[1]]),
    );
    const specs = answerSpecs as unknown as Record<string, { op: string; where?: Record<string, string | string[]> }>;
    let checked = 0;
    for (const [taskId, spec] of Object.entries(specs)) {
      if (spec.op !== "count") continue;
      const dashboardId = taskId.replace(/_t\d+$/, "");
      const { rows } = await loadData(dashboardId);
      const matching = rows.filter((r: Row) => Object.entries(spec.where ?? {}).every(([f, v]) => (Array.isArray(v) ? v.includes(String(r[f])) : String(r[f]) === v)));
      expect(String(aggregate(matching, "count")), taskId).toBe(key[taskId]);
      checked++;
    }
    expect(checked).toBe(7); // 4 low/medium find_value tasks + 2 exact-value tasks + 1 practice
  });

  it("the right-click record list gives the answer to each record-lookup task", async () => {
    const key = Object.fromEntries(answerKeyCsv.trim().split("\n").slice(1).map((line) => [line.split(",")[0], line.split(",")[1]]));
    const cases = [
      { taskId: "high_a_t1", department: "Engineering", status: "Rejected", field: "cost" },
      { taskId: "high_b_t1", department: "Finance", status: "In progress", field: "time_spent_hours" },
    ];
    for (const c of cases) {
      const dashboardId = c.taskId.replace(/_t\d+$/, "");
      const chart = getConfig(dashboardId)!.charts.find((ch) => ch.type === "stackedBar" && ch.interactions.showRecords)!;
      const { rows } = await loadData(dashboardId);
      const listed = recordsBehind(chart, rows, c.department, c.status);
      expect(Math.max(...listed.map((r) => Number(r[c.field]))), c.taskId).toBe(Number(key[c.taskId]));
    }
  });
});
