import { describe, expect, it } from "vitest";
import { POST_DASHBOARD, SUS, TLX, awarenessInstrument, finalInstruments, susScore } from "./instruments";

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
  expect(POST_DASHBOARD.map((i) => i.id)).toEqual(["SUS", "difficulty", "NASA-TLX", "help"]);
});

it("asks about modality only in the assistant condition", () => {
  expect(finalInstruments("assistant").map((i) => i.id)).toEqual(["modality_preference", "reflection", "comments"]);
  expect(finalInstruments("guide").map((i) => i.id)).toEqual(["reflection", "comments"]);
});

it("asks about every hidden interaction and two false statements, naming the dashboard", () => {
  const form = awarenessInstrument("Room Bookings");
  expect(form.title).toContain("Room Bookings");
  expect(form.items.map((i) => i.id).sort()).toEqual(["cross_filter", "double_click", "drilldown", "extra_tooltip", "right_click", "tooltip"]);
});
