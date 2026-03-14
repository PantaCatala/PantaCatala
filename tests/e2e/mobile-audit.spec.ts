import { test, expect } from "@playwright/test";
import { AJUNTAMENT_BARCELONA } from "./fixtures/test-entities";

test.use({ viewport: { width: 375, height: 667 } });

test.describe("Mobile audit — Homepage", () => {
  test("search input visible and usable", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    const search = page.getByPlaceholder(/empresa/i);
    await expect(search).toBeVisible();
    const box = await search.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(200);
  });

  test("no horizontal overflow on homepage", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    const scrollWidth = await page.evaluate(() => document.body.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(400);
  });

  test("chart renders at mobile width", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    const svg = page.locator('svg[role="img"]');
    await expect(svg).toBeVisible({ timeout: 10_000 });
  });
});

test.describe("Mobile audit — Entity detail", () => {
  test("entity page renders on mobile with score", async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("h1")).toContainText("BARCELONA");
  });

  test("stats grid renders on mobile", async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 20_000 });
    const statsGrid = page.locator("div.glass-subtle.p-3").first();
    await expect(statsGrid).toBeVisible();
    const box = await statsGrid.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThan(300);
  });

  test("grants section expands on mobile", async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 20_000 });
    const btn = page.locator("button", { hasText: "Registre de subvencions" });
    await btn.scrollIntoViewIfNeeded();
    await expect(btn).toBeVisible({ timeout: 5_000 });
    await page.waitForTimeout(1_500);
    await btn.click();
    await page.waitForTimeout(500);
    await expect(page.locator("body")).toContainText(/20[12]\d/);
  });

  test("contracts section available on mobile", async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 20_000 });
    const btn = page.locator("button", { hasText: "Registre de contractes" });
    if (await btn.isVisible()) {
      await btn.scrollIntoViewIfNeeded();
      await page.waitForTimeout(1_500);
      await btn.click();
      await page.waitForTimeout(500);
      await expect(page.locator("body")).toContainText(/20[12]\d/);
    }
  });
});

test.describe("Mobile audit — Ranking", () => {
  test("type tabs are accessible", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    const firstTab = page.locator("a.glass-pill", { hasText: "Totes" }).first();
    await expect(firstTab).toBeVisible();
  });

  test("ranking uses mobile card layout", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(500);
    const entityLinks = page.locator('a[href*="/entitat/"]');
    const count = await entityLinks.count();
    expect(count).toBeGreaterThan(0);
  });

  test("pagination controls reachable after scroll", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    const nextBtn = page.locator("button", { hasText: "Seguent" }).first();
    await nextBtn.scrollIntoViewIfNeeded();
    await expect(nextBtn).toBeVisible({ timeout: 10_000 });
  });
});

test.describe("Mobile audit — Cross-page", () => {
  test("navigation hamburger menu opens", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    const hamburger = page.getByLabel("Obrir menu");
    await expect(hamburger).toBeVisible({ timeout: 5_000 });
    await hamburger.click();
    await page.waitForTimeout(800);
    await expect(page.getByLabel("Tancar menu")).toBeVisible({ timeout: 5_000 });
  });

  test("footer renders on mobile", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const footer = page.locator("footer");
    await expect(footer).toBeVisible();
  });
});
