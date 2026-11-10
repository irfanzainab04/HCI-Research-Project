import { expect, it } from "vitest";
import { buildSteps, orderTasks } from "./flow";

it("runs consent, background, training, practice, each dashboard with questionnaires, the awareness check, then the end", () => {
  const steps = buildSteps({ sequence: ["practice", "low_a", "high_b", "med_a"] });
  expect(steps.map((s) => s.kind + ("dashboardId" in s ? `:${s.dashboardId}` : ""))).toEqual([
    "consent", "background", "training", "dashboard:practice",
    "dashboard:low_a", "questionnaires:low_a",
    "dashboard:high_b", "questionnaires:high_b",
    "dashboard:med_a", "questionnaires:med_a",
    "awareness:low_a", "awareness:high_b", "awareness:med_a",
    "final", "end",
  ]);
});

it("applies the participant's task order and leaves practice alone", () => {
  expect(orderTasks(["a", "b", "c", "d"], "3-4-2-1")).toEqual(["c", "d", "b", "a"]);
  expect(orderTasks(["a", "b"], "3-4-2-1")).toEqual(["a", "b"]);
});
