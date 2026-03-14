import { test, expect } from "@playwright/test";

test.describe("Search audit", () => {
  test("type 2+ chars shows autocomplete dropdown", async ({ page }) => {
    await page.goto("/");
    const search = page.getByPlaceholder(/empresa/i);
    await expect(search).toBeVisible({ timeout: 10_000 });
    await search.fill("Barcelona");
    // Wait for autocomplete dropdown — uses role="listbox"
    const dropdown = page.locator('ul[role="listbox"]');
    await expect(dropdown).toBeVisible({ timeout: 5_000 });
  });

  test("results show entity name and EUR amount", async ({ page }) => {
    await page.goto("/");
    const search = page.getByPlaceholder(/empresa/i);
    await search.fill("Barcelona");
    const dropdown = page.locator('ul[role="listbox"]');
    await expect(dropdown).toBeVisible({ timeout: 5_000 });
    // Results are <li role="option"> elements with entity name + EUR amount
    const firstResult = dropdown.locator('li[role="option"]').first();
    await expect(firstResult).toBeVisible();
    const text = await firstResult.textContent();
    expect(text).toMatch(/€/);
  });

  test("click result navigates to /entitat/", async ({ page }) => {
    await page.goto("/");
    const search = page.getByPlaceholder(/empresa/i);
    await search.fill("Barcelona");
    const dropdown = page.locator('ul[role="listbox"]');
    await expect(dropdown).toBeVisible({ timeout: 5_000 });
    const firstResult = dropdown.locator('li[role="option"]').first();
    await firstResult.click();
    await expect(page).toHaveURL(/\/entitat\//, { timeout: 10_000 });
  });

  test("CIF search: type P0801900B shows Ajuntament Barcelona", async ({ page }) => {
    await page.goto("/");
    const search = page.getByPlaceholder(/empresa/i);
    await search.fill("P0801900B");
    const dropdown = page.locator('ul[role="listbox"]');
    await expect(dropdown).toBeVisible({ timeout: 5_000 });
    const text = await dropdown.textContent();
    expect(text).toContain("BARCELONA");
  });

  test("clear input hides dropdown", async ({ page }) => {
    await page.goto("/");
    const search = page.getByPlaceholder(/empresa/i);
    await search.fill("Barcelona");
    const dropdown = page.locator('ul[role="listbox"]');
    await expect(dropdown).toBeVisible({ timeout: 5_000 });
    await search.fill("");
    await expect(dropdown).toBeHidden({ timeout: 3_000 });
  });

  test("header search on ranking page works", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    // Desktop header search — variant="header" with placeholder "Cerca entitat..."
    const headerSearch = page.getByPlaceholder(/Cerca entitat/i);
    if (await headerSearch.isVisible()) {
      await headerSearch.fill("Suara");
      const dropdown = page.locator('ul[role="listbox"]');
      await expect(dropdown).toBeVisible({ timeout: 5_000 });
    }
  });
});
