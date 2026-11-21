import { describe, expect, it } from "vitest";
import type { DashboardConfig } from "../types/study";
import { initialState, reducer, snapshot } from "./state";

const config = {
  id: "demo",
  title: "Demo",
  level: "low",
  dataFile: "demo.json",
  filters: [
    { id: "f_a", type: "dropdown", field: "a", label: "A" },
    { id: "f_d", type: "dateRange", field: "d", label: "D" },
  ],
  charts: [],
} satisfies DashboardConfig;

describe("dashboard state", () => {
  it("starts with every filter cleared", () => {
    expect(initialState(config)).toEqual({ filters: { f_a: null, f_d: null }, crossFilters: [], drill: {}, records: {} });
  });

  it("treats an empty date range as no filter", () => {
    const s = reducer(initialState(config), { type: "setFilter", filterId: "f_d", value: [null, null] });
    expect(s.filters.f_d).toBeNull();
  });

  it("toggles a cross-filter: add, replace, remove", () => {
    let s = initialState(config);
    s = reducer(s, { type: "toggleCrossFilter", chartId: "c1", field: "status", value: "Open" });
    expect(s.crossFilters).toEqual([{ chartId: "c1", field: "status", values: ["Open"] }]);
    s = reducer(s, { type: "toggleCrossFilter", chartId: "c1", field: "status", value: "Closed" });
    expect(s.crossFilters).toEqual([{ chartId: "c1", field: "status", values: ["Closed"] }]);
    s = reducer(s, { type: "toggleCrossFilter", chartId: "c1", field: "status", value: "Closed" });
    expect(s.crossFilters).toEqual([]);
  });

  it("Ctrl+click adds and removes values; a plain click narrows back to one", () => {
    const click = (value: string, additive = false) => ({ type: "toggleCrossFilter" as const, chartId: "c1", field: "status", value, additive });
    let s = reducer(initialState(config), click("Open"));
    s = reducer(s, click("Closed", true));
    expect(s.crossFilters[0].values).toEqual(["Open", "Closed"]);
    s = reducer(s, click("Open", true));
    expect(s.crossFilters[0].values).toEqual(["Closed"]);
    s = reducer(s, click("Pending", true));
    s = reducer(s, click("Closed"));
    expect(s.crossFilters[0].values).toEqual(["Closed"]);
    s = reducer(s, click("Closed", true));
    expect(s.crossFilters).toEqual([]);
  });

  it("keeps one cross-filter per chart and allows several charts", () => {
    let s = initialState(config);
    s = reducer(s, { type: "toggleCrossFilter", chartId: "c1", field: "status", value: "Open" });
    s = reducer(s, { type: "toggleCrossFilter", chartId: "c2", field: "dept", value: "A" });
    expect(s.crossFilters).toHaveLength(2);
    s = reducer(s, { type: "removeCrossFilter", chartId: "c1" });
    expect(s.crossFilters).toEqual([{ chartId: "c2", field: "dept", values: ["A"] }]);
  });

  it("drills down and back", () => {
    let s = initialState(config);
    s = reducer(s, { type: "drillDown", chartId: "c3", value: "Laptop" });
    s = reducer(s, { type: "drillDown", chartId: "c3", value: "ProBook 14" });
    expect(s.drill.c3).toEqual(["Laptop", "ProBook 14"]);
    s = reducer(s, { type: "drillBack", chartId: "c3" });
    s = reducer(s, { type: "drillBack", chartId: "c3" });
    expect(snapshot("demo", s).drill).toEqual({});
  });

  it("reset clears everything", () => {
    let s = reducer(initialState(config), { type: "setFilter", filterId: "f_a", value: "x" });
    s = reducer(s, { type: "drillDown", chartId: "c3", value: "Laptop" });
    s = reducer(s, { type: "reset", config });
    expect(s).toEqual(initialState(config));
  });
});
