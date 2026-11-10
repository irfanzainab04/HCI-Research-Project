import { describe, expect, it } from "vitest";
import { boundingBox, boxesIntersect, isTypingTarget, overlapShare, splitAnswer } from "./text";

describe("overlapShare", () => {
  const part = { left: 0, top: 0, right: 10, bottom: 10 };
  it.each([
    ["fully inside", { left: 1, top: 1, right: 5, bottom: 5 }, 1],
    ["half inside", { left: 5, top: 0, right: 15, bottom: 10 }, 0.5],
    ["outside", { left: 20, top: 0, right: 30, bottom: 10 }, 0],
    ["empty box", { left: 2, top: 2, right: 2, bottom: 2 }, 0],
  ])("%s", (_name, box, expected) => expect(overlapShare(box, part)).toBe(expected));
});

describe("boundingBox and boxesIntersect", () => {
  it("wraps a freeform path", () => {
    expect(boundingBox([{ x: 5, y: 9 }, { x: 1, y: 20 }, { x: 8, y: 2 }])).toEqual({ left: 1, top: 2, right: 8, bottom: 20 });
  });
  const box = { left: 0, top: 0, right: 10, bottom: 10 };
  it.each([
    [{ left: 5, top: 5, right: 15, bottom: 15 }, true],
    [{ left: 2, top: 2, right: 3, bottom: 3 }, true],
    [{ left: 11, top: 0, right: 20, bottom: 10 }, false],
    [{ left: 10, top: 0, right: 20, bottom: 10 }, false],
  ])("box %o intersects: %s", (other, expected) => {
    expect(boxesIntersect(box, other)).toBe(expected);
  });
});

describe("splitAnswer", () => {
  const titles = [{ title: "Status", elementId: "a" }, { title: "Requests by Status", elementId: "b" }];
  it("prefers the longest matching title", () => {
    expect(splitAnswer("Open Requests by Status now", titles)).toEqual([
      { text: "Open " }, { text: "Requests by Status", elementId: "b" }, { text: " now" },
    ]);
  });
  it("matches regardless of case and keeps the spoken text", () => {
    expect(splitAnswer("see status", titles)[1]).toEqual({ text: "status", elementId: "a" });
  });
  it("handles special characters in titles", () => {
    expect(splitAnswer("Cost (avg) here", [{ title: "Cost (avg)", elementId: "c" }])[0]).toEqual({ text: "Cost (avg)", elementId: "c" });
  });
  it("returns plain text when nothing matches", () => {
    expect(splitAnswer("nothing", titles)).toEqual([{ text: "nothing" }]);
  });
});

describe("isTypingTarget", () => {
  it.each([["input", true], ["textarea", true], ["select", true], ["button", false], ["div", false]])("%s: %s", (tag, expected) => {
    expect(isTypingTarget(document.createElement(tag))).toBe(expected);
  });
  it("is false with no focus", () => expect(isTypingTarget(null)).toBe(false));
});
