import { describe, expect, it } from "vitest";
import type { ChartConfig, FilterConfig, Row } from "../types/study";
import { applyCrossFilters, applyFilters, chartData } from "./aggregate";

const rows: Row[] = [
  { id: "1", d: "2026-01-10", month: "2026-01", dept: "A", status: "Open", cat: "X", item: "x1", cost: 10 },
  { id: "2", d: "2026-02-10", month: "2026-02", dept: "A", status: "Closed", cat: "X", item: "x2", cost: 30 },
  { id: "3", d: "2026-03-10", month: "2026-03", dept: "B", status: "Open", cat: "Y", item: "y1", cost: 50 },
  { id: "4", d: "2026-04-10", month: "2026-04", dept: "B", status: "Open", cat: "X", item: "x1", cost: 70 },
  { id: "5", d: "2026-05-10", month: "2026-05", dept: "C", status: "Closed", cat: "Y", item: "y1", cost: 90 },
];

const filters: FilterConfig[] = [
  { id: "f_dept", type: "dropdown", field: "dept", label: "Dept" },
  { id: "f_date", type: "dateRange", field: "d", label: "Date" },
];

const base = { grid: { col: 1, row: 1, w: 4, h: 3 } };
const noInteractions = { tooltip: true, crossFilter: null, drilldown: null };

describe("applyFilters", () => {
  it("returns all rows when no filter is set", () => {
    expect(applyFilters(rows, filters, { f_dept: null, f_date: null })).toHaveLength(5);
  });
  it("applies dropdown and inclusive date range together", () => {
    const out = applyFilters(rows, filters, { f_dept: "B", f_date: ["2026-03-10", "2026-04-10"] });
    expect(out.map((r) => r.id)).toEqual(["3", "4"]);
  });
  it("supports open-ended date ranges", () => {
    expect(applyFilters(rows, filters, { f_dept: null, f_date: [null, "2026-02-10"] })).toHaveLength(2);
  });
});

describe("applyCrossFilters", () => {
  const cf = [{ chartId: "c1", field: "status", values: ["Open"] }];
  it("filters other charts", () => {
    expect(applyCrossFilters(rows, cf, "c2")).toHaveLength(3);
  });
  it("does not filter the chart the selection came from", () => {
    expect(applyCrossFilters(rows, cf, "c1")).toHaveLength(5);
  });
});

describe("chartData", () => {
  it("computes a KPI sum", () => {
    const kpi: ChartConfig = { ...base, id: "k", type: "kpi", title: "T", y: { agg: "sum", field: "cost", label: "Cost" }, interactions: noInteractions };
    expect(chartData(kpi, rows)).toEqual({ kind: "kpi", value: 250 });
  });

  it("sorts bars by value, largest first, with tooltip extras", () => {
    const bar: ChartConfig = {
      ...base, id: "b", type: "bar", title: "T", x: "dept", sort: "valueDesc",
      y: { agg: "count", label: "N" },
      interactions: { tooltip: { extra: [{ label: "Avg", agg: "avg", field: "cost" }] }, crossFilter: null, drilldown: null },
    };
    const d = chartData(bar, rows);
    if (d.kind !== "category") throw new Error();
    expect(d.categories).toEqual(["A", "B", "C"]); // A=2, B=2 (tie -> alphabetical), C=1
    expect(d.series[0].values).toEqual([2, 2, 1]);
    expect(d.series[0].extras[0]).toEqual([20, 60, 90]);
  });

  it("uses fixed category order", () => {
    const bar: ChartConfig = { ...base, id: "b", type: "bar", title: "T", x: "status", sort: "fixed", categoryOrder: ["Closed", "Open"], y: { agg: "count", label: "N" }, interactions: noInteractions };
    const d = chartData(bar, rows);
    if (d.kind !== "category") throw new Error();
    expect(d.categories).toEqual(["Closed", "Open"]);
  });

  it("splits stacked bars by series in series order", () => {
    const st: ChartConfig = { ...base, id: "s", type: "stackedBar", title: "T", x: "dept", sort: "labelAsc", series: "status", seriesOrder: ["Open", "Closed"], y: { agg: "count", label: "N" }, interactions: noInteractions };
    const d = chartData(st, rows);
    if (d.kind !== "category") throw new Error();
    expect(d.series.map((s) => s.name)).toEqual(["Open", "Closed"]);
    expect(d.series[0].values).toEqual([1, 2, 0]); // A, B, C open
    expect(d.series[1].values).toEqual([1, 0, 1]);
  });

  it("drills category -> item -> records", () => {
    const dd: ChartConfig = {
      ...base, id: "d", type: "bar", title: "T", x: "cat", y: { agg: "count", label: "N" },
      interactions: {
        tooltip: true, crossFilter: null,
        drilldown: {
          levels: [{ field: "cat", label: "Category" }, { field: "item", label: "Item" }],
          recordColumns: [{ field: "id", label: "ID" }, { field: "cost", label: "Cost", format: "currency" }],
          recordSort: { field: "cost", dir: "desc" },
        },
      },
    };
    const l1 = chartData(dd, rows, ["X"]);
    if (l1.kind !== "category") throw new Error();
    expect(l1.xField).toBe("item");
    expect(l1.categories).toEqual(["x1", "x2"]);
    const l2 = chartData(dd, rows, ["X", "x1"]);
    if (l2.kind !== "records") throw new Error();
    expect(l2.rows.map((r) => r.id)).toEqual(["4", "1"]);
  });

  it("groups a table and sorts by the first metric", () => {
    const t: ChartConfig = { ...base, id: "t", type: "table", title: "T", groupBy: "cat", groupLabel: "Cat", metrics: [{ label: "N", agg: "count" }, { label: "Cost", agg: "sum", field: "cost" }], interactions: { tooltip: false } };
    const d = chartData(t, rows);
    if (d.kind !== "groupTable") throw new Error();
    expect(d.rows).toEqual([{ key: "X", values: [3, 110] }, { key: "Y", values: [2, 140] }]);
  });
});
