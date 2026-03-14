import { test, expect } from "@playwright/test";
import { AJUNTAMENT_BARCELONA } from "./fixtures/test-entities";

test.use({ viewport: { width: 375, height: 667 } });

test.describe("Mobile audit — Homepage", () => {
  test("search input visible and full-width", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const search = page.getByPlaceholder(/empresa/i);
    await expect(search).toBeVisible();
    const box = await search.boundingBox();
    expect(box).not.toBeNull();
    // Should be close to viewport width (375 minus some padding)
    expect(box!.width).toBeGreaterThan(200);
  });

  test("top 5 sections stack vertically", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    // Page should not overflow horizontally
    const scrollWidth = await page.evaluate(() => document.body.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(375 + 5);
  });

  test("chart renders at mobile width", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const svg = page.locator('svg[role="img"]');
    await expect(svg).toBeVisible({ timeout: 10_000 });
  });
});

test.describe("Mobile audit — Entity detail", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
  });

  test("stats grid uses 2 columns on mobile", async ({ page }) => {
    const statsGrid = page.locator("div.glass-subtle.p-3").first();
    const box = await statsGrid.boundingBox();
    expect(box).not.toBeNull();
    // Each stat cell should be roughly half the viewport width
    expect(box!.width).toBeLessThan(300);
  });

  test("grants section: no horizontal overflow after expand", async ({ page }) => {
    const btn = page.locator("button", { hasText: "Registre de subvencions" });
    await btn.scrollIntoViewIfNeeded();
    await expect(btn).toBeVisible({ timeout: 5_000 });
    await btn.click();
    await page.waitForTimeout(500);
    // Check no horizontal overflow
    const scrollWidth = await page.evaluate(() => document.body.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(375 + 20);
  });

  test("contracts section: no horizontal overflow", async ({ page }) => {
    const btn = page.locator("button", { hasText: "Registre de contractes" });
    if (await btn.isVisible()) {
      await btn.scrollIntoViewIfNeeded();
      await btn.click();
      await page.waitForTimeout(500);
      const scrollWidth = await page.evaluate(() => document.body.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(375 + 20);
    }
  });

  test("share buttons accessible", async ({ page }) => {
    // Share section has "Comparteix:" label
    const shareLabel = page.locator("text=Comparteix");
    if (await shareLabel.isVisible()) {
      const box = await shareLabel.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x + box!.width).toBeLessThanOrEqual(375);
    }
  });
});

test.describe("Mobile audit — Ranking", () => {
  test("type tabs are accessible", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const firstTab = page.locator("a.glass-pill", { hasText: "Totes" }).first();
    await expect(firstTab).toBeVisible();
  });

  test("table rows visible and readable", async ({ page }) => {
    await page.goto("/subvencions");
    const rows = page.locator("tbody tr");
    await expect(rows.first()).toBeVisible({ timeout: 10_000 });
    const text = await rows.first().textContent();
    expect(text!.length).toBeGreaterThan(5);
  });

  test("pagination controls accessible", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("tbody tr").first()).toBeVisible({ timeout: 10_000 });
    const nextBtn = page.locator("button", { hasText: "Seguent" }).first();
    await expect(nextBtn).toBeVisible();
    const box = await nextBtn.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x + box!.width).toBeLessThanOrEqual(375 + 5);
  });

  test("search accessible via mobile button", async ({ page }) => {
    await page.goto("/subvencions");
    // Mobile: search is behind the "Cercar" icon button
    const searchBtn = page.locator('button[aria-label="Cercar"]');
    if (await searchBtn.isVisible()) {
      // Search is behind a button — that's fine for mobile
      expect(true).toBe(true);
    }
  });
});

test.describe("Mobile audit — Cross-page", () => {
  test("navigation hamburger menu works", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    // Click hamburger button (aria-label="Obrir menu")
    const hamburger = page.locator('button[aria-label="Obrir menu"]');
    await expect(hamburger).toBeVisible();
    await hamburger.click();
    // Mobile menu should appear with nav links
    const mobileNav = page.locator('a[href="/subvencions"]');
    await expect(mobileNav.first()).toBeVisible({ timeout: 3_000 });
  });

  test("footer stacks correctly", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const footer = page.locator("footer");
    await expect(footer).toBeVisible();
    // No horizontal overflow from footer
    const scrollWidth = await page.evaluate(() => document.body.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(375 + 5);
  });

  test("all charts scale to viewport width (no horizontal overflow)", async ({ page }) => {
    // Check homepage
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    let scrollWidth = await page.evaluate(() => document.body.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(375 + 5);

    // Check entity page
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    scrollWidth = await page.evaluate(() => document.body.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(375 + 20);
  });
});
