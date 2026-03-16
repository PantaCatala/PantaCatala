import { test, expect } from "@playwright/test";

test.describe("Unified search — entities + persons", () => {
  test("search returns both entity and person results for 'garcia'", async ({ page }) => {
    await page.goto("/");

    // Find the main (non-header) search input
    const searchInput = page.locator("input[role='combobox']").first();
    await expect(searchInput).toBeVisible();

    // Type a query that should match both entities and persons
    await searchInput.fill("garcia");

    // Wait for autocomplete dropdown
    const dropdown = page.locator("#search-results");
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    // Should have entity results (with EUR amounts)
    const entityResults = dropdown.locator("li").filter({ hasText: "€" });
    await expect(entityResults.first()).toBeVisible();

    // Should have person results (with "Xarxa" badge)
    const personResults = dropdown.locator("li").filter({ hasText: "Xarxa" });
    await expect(personResults.first()).toBeVisible();

    // Person results should show entity count
    await expect(personResults.first()).toContainText(/entitat/);

    await page.screenshot({ path: "test-results/search-unified-garcia.png", fullPage: false });
  });

  test("clicking a person result navigates to /xarxa/persona/", async ({ page }) => {
    await page.goto("/");

    const searchInput = page.locator("input[role='combobox']").first();
    await searchInput.fill("garcia");

    const dropdown = page.locator("#search-results");
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    // Click the first person result (has "Xarxa" badge)
    const personResult = dropdown.locator("li").filter({ hasText: "Xarxa" }).first();
    await personResult.click();

    // Should navigate to person profile
    await expect(page).toHaveURL(/\/xarxa\/persona\//);
  });

  test("clicking an entity result navigates to /entitat/", async ({ page }) => {
    await page.goto("/");

    const searchInput = page.locator("input[role='combobox']").first();
    await searchInput.fill("garcia");

    const dropdown = page.locator("#search-results");
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    // Click the first entity result (has € amount, no "Xarxa" badge)
    const entityResult = dropdown.locator("li").filter({ hasText: "€" }).first();
    await entityResult.click();

    // Should navigate to entity page
    await expect(page).toHaveURL(/\/entitat\//);
  });

  test("header search also shows persons", async ({ page }) => {
    await page.goto("/subvencions");

    // Header search input (smaller variant)
    const headerSearch = page.locator("header input[role='combobox']");
    await expect(headerSearch).toBeVisible();

    await headerSearch.fill("molins");

    const dropdown = page.locator("#search-results");
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    // Should show person results
    const personResults = dropdown.locator("li").filter({ hasText: "Xarxa" });
    await expect(personResults.first()).toBeVisible();

    await page.screenshot({ path: "test-results/search-unified-header.png", fullPage: false });
  });
});
