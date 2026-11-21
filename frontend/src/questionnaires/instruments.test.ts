import { describe, expect, it } from "vitest";
import { AWARENESS_STATEMENTS, POST_DASHBOARD, SUS, TLX, finalInstruments, susScore } from "./instruments";

const answers = (values: number[]) => Object.fromEntries(values.map((v, i) => [`sus${i + 1}`, v]));

describe("susScore", () => {
  it.each([
    ["best possible", [5, 1, 5, 1, 5, 1, 5, 1, 5, 1], 100],
    ["worst possible", [1, 5, 1, 5, 1, 5, 1, 5, 1, 5], 0],
    ["all neutral", [3, 3, 3, 3, 3, 3, 3, 3, 3, 3], 50],
    ["worked example", [4, 2, 4, 1, 3, 2, 5, 2, 4, 3], 75],
    ["all agree", [5, 5, 5, 5, 5, 5, 5, 5, 5, 5], 50],
  ])("%s", (_name, values, expected) => {
    expect(susScore(answers(values))).toBe(expected);
  });
});

it("defines the planned instruments", () => {
  expect(SUS.items).toHaveLength(10);
  expect(TLX.items).toHaveLength(6);
  expect(POST_DASHBOARD.map((i) => i.id)).toEqual(["after_dashboard"]);
  expect(POST_DASHBOARD[0].items).toHaveLength(9); // NASA-TLX and the help items on one page
});

it("asks SUS once at the end, and modality only in the assistant condition", () => {
  expect(finalInstruments("assistant").map((i) => i.id)).toEqual(["SUS", "modality_preference", "reflection"]);
  expect(finalInstruments("guide").map((i) => i.id)).toEqual(["SUS", "reflection"]);
});

it("asks about every kind of hidden interaction plus two false statements", () => {
  expect(AWARENESS_STATEMENTS.map((s) => s.id).sort()).toEqual(
    ["column_sort", "cross_filter", "double_click", "drilldown", "extra_tooltip", "legend_toggle", "multi_select", "show_records", "table_filter"]);
});
