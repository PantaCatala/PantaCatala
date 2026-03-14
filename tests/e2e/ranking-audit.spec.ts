import { test, expect } from "@playwright/test";

test.describe("Subvencions ranking audit", () => {
  test("default: h1 visible, entity count, 50 table rows", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const rows = page.locator("tbody tr");
    await expect(rows.first()).toBeVisible({ timeout: 10_000 });
    const count = await rows.count();
    expect(count).toBe(50);
  });

  test("fundacions tab filters correctly", async ({ page }) => {
    await page.goto("/subvencions?type=fundacions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const rows = page.locator("tbody tr");
    await expect(rows.first()).toBeVisible({ timeout: 10_000 });
    expect(page.url()).toContain("type=fundacions");
  });

  test("tercer-sector tab filters", async ({ page }) => {
    await page.goto("/subvencions?type=tercer-sector");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const rows = page.locator("tbody tr");
    await expect(rows.first()).toBeVisible({ timeout: 10_000 });
  });

  test("persones tab shows person entities", async ({ page }) => {
    await page.goto("/subvencions?type=persones");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const rows = page.locator("tbody tr");
    await expect(rows.first()).toBeVisible({ timeout: 10_000 });
    // h1 should mention "Persones Fisiques" via typeLabel
    await expect(page.locator("h1")).toContainText(/Persones/i);
  });

  test("period Ultim any toggle", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    // Period toggle: <a> with text "Últim any"
    const recentLink = page.locator("a", { hasText: /ltim any/i }).first();
    await expect(recentLink).toBeVisible();
    await recentLink.click();
    await page.waitForURL("**/period=recent**", { timeout: 5_000 });
  });

  test("sort by score column changes URL", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("tbody tr").first()).toBeVisible({ timeout: 10_000 });
    // Click on "Score" header to sort — uses client-side router.push
    const scoreHeader = page.locator("th", { hasText: "Score" }).first();
    await scoreHeader.click();
    // URL should change to include sort param
    await page.waitForURL("**/sort=**", { timeout: 5_000 });
  });

  test("pagination: next page", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("tbody tr").first()).toBeVisible({ timeout: 10_000 });
    // Pagination uses <button> elements
    const nextBtn = page.locator("button", { hasText: "Seguent" }).first();
    await expect(nextBtn).toBeVisible();
    await nextBtn.click();
    await page.waitForURL("**/page=2**", { timeout: 5_000 });
  });

  test("tax impact cards visible with equivalencies", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    // TaxImpactCards shows "per contribuent" text
    await expect(page.locator("text=/contribuent/i")).toBeVisible({ timeout: 10_000 });
  });

  test("aggregate yearly chart visible", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const svg = page.locator('svg[role="img"]');
    await expect(svg).toBeVisible({ timeout: 10_000 });
    const rects = svg.locator("rect");
    const count = await rects.count();
    expect(count).toBeGreaterThan(3);
  });
});

test.describe("Contractes ranking audit", () => {
  test("default: h1 Contractes, table with 50 rows", async ({ page }) => {
    await page.goto("/contractes");
    await expect(page.locator("h1")).toContainText(/contractes/i, { timeout: 10_000 });
    const rows = page.locator("tbody tr");
    await expect(rows.first()).toBeVisible({ timeout: 10_000 });
    const count = await rows.count();
    expect(count).toBe(50);
  });

  test("serveis tab filters", async ({ page }) => {
    await page.goto("/contractes?type=serveis");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const rows = page.locator("tbody tr");
    await expect(rows.first()).toBeVisible({ timeout: 10_000 });
    expect(page.url()).toContain("type=serveis");
  });

  test("sort by contract amount", async ({ page }) => {
    await page.goto("/contractes");
    await expect(page.locator("tbody tr").first()).toBeVisible({ timeout: 10_000 });
    const importHeader = page.locator("th", { hasText: "Import" }).first();
    await importHeader.click();
    // Client-side navigation — URL should change
    await page.waitForURL("**/sort=**", { timeout: 5_000 });
  });

  test("pagination works", async ({ page }) => {
    await page.goto("/contractes");
    await expect(page.locator("tbody tr").first()).toBeVisible({ timeout: 10_000 });
    const nextBtn = page.locator("button", { hasText: "Seguent" }).first();
    await expect(nextBtn).toBeVisible();
    await nextBtn.click();
    await page.waitForURL("**/page=2**", { timeout: 5_000 });
  });

  test("entity link navigates to /entitat/", async ({ page }) => {
    await page.goto("/contractes");
    const firstLink = page.locator("tbody td a").first();
    await expect(firstLink).toBeVisible({ timeout: 10_000 });
    await firstLink.click();
    await expect(page).toHaveURL(/\/entitat\//);
  });

  test("yearly chart visible", async ({ page }) => {
    await page.goto("/contractes");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const svg = page.locator('svg[role="img"]');
    await expect(svg).toBeVisible({ timeout: 10_000 });
  });

  test("cross-link to subvencions present", async ({ page }) => {
    await page.goto("/contractes");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const subvLink = page.locator('a[href*="/subvencions"]').first();
    await expect(subvLink).toBeVisible();
  });

  test("search by CIF", async ({ page }) => {
    await page.goto("/contractes?q=P0801900B");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const rows = page.locator("tbody tr");
    await expect(rows.first()).toBeVisible({ timeout: 10_000 });
    const text = await rows.first().textContent();
    expect(text).toContain("BARCELONA");
  });
});
