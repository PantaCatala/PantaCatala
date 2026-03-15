import { test, expect } from "@playwright/test";

test.describe("Search autocomplete dropdown visibility", () => {
  test("hero search shows autocomplete dropdown", async ({ page }) => {
    await page.goto("/");

    // Type in the hero search input
    const heroSearch = page.locator(
      'input[placeholder*="empresa"]'
    );
    await expect(heroSearch).toBeVisible({ timeout: 10_000 });
    await heroSearch.fill("novartis");

    // Wait for autocomplete dropdown to appear
    const dropdown = page.locator("#search-results");
    await expect(dropdown).toBeVisible({ timeout: 10_000 });

    // Verify dropdown is not clipped — check it has visible height
    const box = await dropdown.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThan(50);

    // Verify results are clickable (at least one result item)
    const firstResult = dropdown.locator("li").first();
    await expect(firstResult).toBeVisible();
  });

  test("header search shows autocomplete dropdown", async ({ page }) => {
    // Use a wider viewport to ensure header search is visible (hidden on mobile)
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");

    // Type in the header search input
    const headerSearch = page.locator(
      'input[placeholder*="entitat"]'
    );
    await expect(headerSearch).toBeVisible({ timeout: 10_000 });
    await headerSearch.fill("novartis");

    // Wait for autocomplete dropdown to appear
    const dropdown = page.locator("#search-results");
    await expect(dropdown).toBeVisible({ timeout: 10_000 });

    // Verify dropdown is not clipped
    const box = await dropdown.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThan(50);
  });
});
