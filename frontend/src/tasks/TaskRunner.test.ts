import { expect, it } from "vitest";
import { TASK_LIMIT_SECONDS, formatCountdown } from "./TaskRunner";

it("limits each task to 180 seconds", () => expect(TASK_LIMIT_SECONDS).toBe(180));

it.each([[180, "03:00"], [65, "01:05"], [9, "00:09"], [0, "00:00"], [-2, "00:00"]])("formats %d s as %s", (s, text) => {
  expect(formatCountdown(s)).toBe(text);
});
