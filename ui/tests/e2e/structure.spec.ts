import { expect, test } from "@playwright/test";

test.describe("MarmotGraph Suite Structure", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("has no title of its own - it is named after the tenant once logged in", async ({ page }) => {
    await expect(page).toHaveTitle("");
  });
});
