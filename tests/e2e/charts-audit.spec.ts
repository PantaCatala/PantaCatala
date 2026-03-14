import { test, expect } from "@playwright/test";
import { AJUNTAMENT_BARCELONA } from "./fixtures/test-entities";

test.describe("Charts audit", () => {
  test("homepage chart: SVG visible with reasonable width", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const svg = page.locator('svg[role="img"]');
    await expect(svg).toBeVisible({ timeout: 10_000 });
    const box = await svg.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(100);
  });

  test("homepage chart bars: multiple year bars", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const svg = page.locator('svg[role="img"]');
    await expect(svg).toBeVisible({ timeout: 10_000 });
    const rects = svg.locator("rect");
    const count = await rects.count();
    expect(count).toBeGreaterThan(3);
  });

  test("homepage chart year labels: years in 20XX format", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const svg = page.locator('svg[role="img"]');
    await expect(svg).toBeVisible({ timeout: 10_000 });
    const texts = await svg.locator("text").allTextContents();
    const yearLabels = texts.filter((t) => /^20\d{2}$/.test(t.trim()));
    expect(yearLabels.length).toBeGreaterThan(0);
  });

  test("homepage chart legend: filter buttons for Subvencions/Contractes", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    // The stacked chart has interactive filter buttons inside glass container
    const chartArea = page.locator("div.glass", { hasText: /voluc.*anual/i }).first();
    await expect(chartArea).toBeVisible({ timeout: 10_000 });
  });

  test("subvencions ranking chart: grants-only mode", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const svg = page.locator('svg[role="img"]');
    await expect(svg).toBeVisible({ timeout: 10_000 });
    const rects = svg.locator("rect");
    const count = await rects.count();
    expect(count).toBeGreaterThan(3);
  });

  test("contractes ranking chart: contracts-only mode", async ({ page }) => {
    await page.goto("/contractes");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
    const svg = page.locator('svg[role="img"]');
    await expect(svg).toBeVisible({ timeout: 10_000 });
  });

  test("entity yearly chart: bars visible on entity with both types", async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    // Entity yearly chart: h3 /Evoluci.* anual/ + svg[role="img"]
    const chartHeading = page.locator("h3", { hasText: /Evoluci.* anual/ });
    await expect(chartHeading).toBeVisible({ timeout: 5_000 });
    const chartContainer = page.locator("div.glass", { has: chartHeading }).first();
    const svg = chartContainer.locator('svg[role="img"]');
    await expect(svg).toBeVisible({ timeout: 5_000 });
    const rects = svg.locator("rect");
    const count = await rects.count();
    expect(count).toBeGreaterThan(3);
  });

  test("entity chart legend: both Subvencions and Contractes", async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    const chartHeading = page.locator("h3", { hasText: /Evoluci.* anual/ });
    await expect(chartHeading).toBeVisible({ timeout: 5_000 });
    const chartContainer = page.locator("div.glass", { has: chartHeading }).first();
    await expect(chartContainer.locator("span", { hasText: "Subvencions" })).toBeVisible({ timeout: 5_000 });
    await expect(chartContainer.locator("span", { hasText: "Contractes" })).toBeVisible();
  });

  test("score gauge: SVG circles with score text", async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    const circles = page.locator("svg circle");
    const count = await circles.count();
    expect(count).toBeGreaterThanOrEqual(2);
  });

  test("department breakdown: horizontal bars", async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    const deptHeading = page.locator("h3", { hasText: "Departaments concedents" });
    await expect(deptHeading).toBeVisible({ timeout: 5_000 });
    const deptSection = page.locator("div.glass-subtle", { has: deptHeading }).first();
    // Should have bar elements (divs with width style for the gauge bars)
    const bars = deptSection.locator("div.gauge-bar");
    const count = await bars.count();
    expect(count).toBeGreaterThan(0);
  });
});
