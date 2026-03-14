import { test, expect } from "@playwright/test";
import { AJUNTAMENT_BARCELONA } from "./fixtures/test-entities";

test.describe("Navigation audit", () => {
  test("/ranking redirects to /subvencions", async ({ page }) => {
    await page.goto("/ranking");
    await page.waitForURL("**/subvencions**", { timeout: 10_000 });
    expect(page.url()).toContain("/subvencions");
  });

  test("/entity/CIF redirects to /entitat/CIF", async ({ page }) => {
    await page.goto(`/entity/${AJUNTAMENT_BARCELONA.cif}`);
    await page.waitForURL("**/entitat/**", { timeout: 10_000 });
    expect(page.url()).toContain("/entitat/");
  });

  test("/methodology redirects to /metodologia", async ({ page }) => {
    await page.goto("/methodology");
    await page.waitForURL("**/metodologia**", { timeout: 10_000 });
    expect(page.url()).toContain("/metodologia");
  });

  test("/feedback redirects to /suggeriments", async ({ page }) => {
    await page.goto("/feedback");
    await page.waitForURL("**/suggeriments**", { timeout: 10_000 });
    expect(page.url()).toContain("/suggeriments");
  });

  test("header nav links work", async ({ page }) => {
    await page.goto("/");
    // Desktop nav has direct links
    const subvLink = page.locator('nav a[href="/subvencions"]').first();
    if (await subvLink.isVisible()) {
      await subvLink.click();
      await expect(page).toHaveURL(/subvencions/);
    }
  });

  test("404 page for nonexistent route", async ({ page }) => {
    const response = await page.goto("/nonexistent-page-xyz");
    // Should return 404 status or show "not found" content
    if (response?.status() === 404) {
      expect(response.status()).toBe(404);
    } else {
      await expect(page.locator("body")).toContainText(/no s'ha trobat|not found|404/i);
    }
  });

  test("entity slug redirects to CIF", async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.slug}`);
    await page.waitForURL(`**/entitat/${AJUNTAMENT_BARCELONA.cif}**`, { timeout: 10_000 });
    expect(page.url()).toContain(AJUNTAMENT_BARCELONA.cif);
  });

  test("back button returns to previous page", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("tbody tr").first()).toBeVisible({ timeout: 10_000 });
    // Click first entity
    const firstLink = page.locator("tbody td a").first();
    await firstLink.click();
    await expect(page).toHaveURL(/\/entitat\//);
    // Go back
    await page.goBack();
    await expect(page).toHaveURL(/subvencions/);
  });
});
