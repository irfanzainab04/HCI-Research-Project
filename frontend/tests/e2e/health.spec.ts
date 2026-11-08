import { expect, test } from "@playwright/test";

test("frontend shows backend OK", async ({ page }) => {
  await page.goto("/dev");
  await expect(page.getByTestId("backend-status")).toHaveText("backend OK");
});
