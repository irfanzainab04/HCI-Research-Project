import { expect, it } from "vitest";
import { buildSteps } from "./flow";

it("runs consent, practice, each dashboard with questionnaires, then the end", () => {
  const steps = buildSteps({ sequence: ["practice", "low_a", "high_b", "med_a"] });
  expect(steps.map((s) => s.kind + ("dashboardId" in s ? `:${s.dashboardId}` : ""))).toEqual([
    "consent", "dashboard:practice",
    "dashboard:low_a", "questionnaires:low_a",
    "dashboard:high_b", "questionnaires:high_b",
    "dashboard:med_a", "questionnaires:med_a",
    "final", "end",
  ]);
});
