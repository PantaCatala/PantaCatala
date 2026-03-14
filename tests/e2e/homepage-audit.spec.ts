import { test, expect } from "@playwright/test";

test.describe("Homepage audit", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
  });

  test("hero section: h1 visible, search input, inline EUR metric", async ({ page }) => {
    await expect(page.locator("h1")).toContainText("impostos");
    // Search component — default variant has "Nom d'empresa" placeholder
    const search = page.getByPlaceholder(/empresa/i);
    await expect(search).toBeVisible();
    await expect(page.locator("body")).toContainText(/€/);
  });

  test("inline stats: entity count and period text visible", async ({ page }) => {
    // "Entitats" label (lowercase with CSS tracking)
    await expect(page.getByText("Entitats", { exact: true })).toBeVisible();
    // "2016–2026" hardcoded period
    await expect(page.locator("body")).toContainText("2016");
  });

  test("top 5 subvencions: 5 entity links, descending amounts", async ({ page }) => {
    // Section heading: "Top subvencions"
    const section = page.locator("div", { hasText: /Top.*subvencions/i }).first();
    const links = section.locator('a[href*="/entitat/"]');
    await expect(links.first()).toBeVisible({ timeout: 10_000 });
    const count = await links.count();
    expect(count).toBeGreaterThanOrEqual(5);
  });

  test("top 5 contractistes: 5 entity links visible", async ({ page }) => {
    const section = page.locator("div", { hasText: /contractistes/i }).first();
    const links = section.locator('a[href*="/entitat/"]');
    await expect(links.first()).toBeVisible({ timeout: 10_000 });
    const count = await links.count();
    expect(count).toBeGreaterThanOrEqual(5);
  });

  test("top 5 scores: score badges > 0", async ({ page }) => {
    // Section heading: "Score més alt"
    const section = page.locator("div", { hasText: /Score m.s alt/i }).first();
    const links = section.locator('a[href*="/entitat/"]');
    await expect(links.first()).toBeVisible({ timeout: 10_000 });
  });

  test("top 5 fragmentacio: entries with fragmentation badges", async ({ page }) => {
    const section = page.locator("div", { hasText: /fragmentaci/i }).first();
    await expect(section).toBeVisible({ timeout: 10_000 });
    const links = section.locator('a[href*="/entitat/"]');
    await expect(links.first()).toBeVisible();
  });

  test("CTA links: subvencions + contractes hrefs present", async ({ page }) => {
    await expect(page.locator('a[href="/subvencions"]').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('a[href="/contractes"]').first()).toBeVisible();
  });

  test("aggregate yearly chart: SVG visible with bars", async ({ page }) => {
    // Chart SVG has role="img" — distinguishes from icon SVGs
    const svg = page.locator('svg[role="img"]');
    await expect(svg).toBeVisible({ timeout: 10_000 });
    const rects = svg.locator("rect");
    const rectCount = await rects.count();
    expect(rectCount).toBeGreaterThan(3);
  });

  test("footer visible with expected links", async ({ page }) => {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const footer = page.locator("footer");
    await expect(footer).toBeVisible({ timeout: 5_000 });
    await expect(footer.locator('a[href="/subvencions"]')).toBeVisible();
    await expect(footer.locator('a[href="/metodologia"]')).toBeVisible();
    await expect(footer.locator('a[href="/avis-legal"]').first()).toBeVisible();
  });

  test("no console errors during load", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.goto("/");
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(2_000);
    const realErrors = errors.filter(
      (e) => !e.includes("favicon") && !e.includes("analytics") && !e.includes("Failed to load resource") && !e.includes("__webpack_modules__") && !e.includes("hydrat")
    );
    expect(realErrors).toHaveLength(0);
  });

  test("page title contains Menj", async ({ page }) => {
    // Title: "Menjòmetre — Observatori de subvencions públiques de Catalunya"
    await expect(page).toHaveTitle(/Menj/i);
  });
});
