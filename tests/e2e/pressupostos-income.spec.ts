import { test, expect } from "@playwright/test";

test.describe("Pressupostos — Income section (desktop)", () => {
  test("income section loads with donut and legend", async ({ page }) => {
    await page.goto("/pressupostos?year=2024");
    await expect(page.locator("h1")).toContainText(/pressupostos/i, { timeout: 15_000 });

    // Income section visible
    const incomeSection = page.getByText("D'on venen els diners");
    await incomeSection.scrollIntoViewIfNeeded();
    await expect(incomeSection).toBeVisible({ timeout: 10_000 });

    // Legend items (use exact to avoid matching footnotes)
    await expect(page.getByText("Impostos propis", { exact: true })).toBeVisible();
    await expect(page.getByText("Transferències de l'Estat", { exact: true })).toBeVisible();
    await expect(page.getByText("Deute i actius financers", { exact: true })).toBeVisible();

    // Budget ratio
    await expect(page.getByText(/De cada 100.*€.*ingressos/)).toBeVisible();
  });

  test("income evolution tab shows stacked bars", async ({ page }) => {
    await page.goto("/pressupostos?year=2024");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    // The income section uses a glass card — find by heading text
    const incomeHeading = page.getByText("D'on venen els diners");
    await incomeHeading.scrollIntoViewIfNeeded();

    // Click the Evolució button (second one on page — first is in BudgetCharts)
    const evolButtons = page.getByRole("button", { name: "Evolució" });
    await evolButtons.nth(1).click();

    // Should show "Evolució del finançament" heading
    await expect(page.getByText("Evolució del finançament")).toBeVisible({ timeout: 5_000 });
  });

  test("hero stats show % del pressupost (not €/contribuent)", async ({ page }) => {
    await page.goto("/pressupostos?year=2024");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    // Should have "Del pressupost" in hero stats
    await expect(page.getByText("Del pressupost", { exact: true })).toBeVisible();

    // Should NOT have "Per contribuent IRPF" in the hero stats
    const heroStats = page.locator(".glass-subtle").first();
    await expect(page.locator("text=Per contribuent IRPF")).not.toBeVisible();
  });

  test("fiscal deficit section shows per capita", async ({ page }) => {
    await page.goto("/pressupostos?year=2024");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const deficitSection = page.getByText("Dèficit fiscal per persona");
    await deficitSection.scrollIntoViewIfNeeded();
    await expect(deficitSection).toBeVisible({ timeout: 10_000 });

    // Per capita accumulated number visible
    await expect(page.getByText(/18\.\d{3}.*€/)).toBeVisible();

    // "acumulat en 8 anys" text
    await expect(page.getByText(/acumulat en 8 anys/)).toBeVisible();

    // Methodology footnote
    await expect(page.getByText(/flux monetari/)).toBeVisible();
  });

  test("year selector changes income data", async ({ page }) => {
    await page.goto("/pressupostos?year=2024");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    // Check 2024 data loads
    await expect(page.getByText("D'on venen els diners (2024)")).toBeVisible({ timeout: 10_000 });

    // Navigate to 2020
    await page.click('a[href*="year=2020"]');
    await expect(page.getByText("D'on venen els diners (2020)")).toBeVisible({ timeout: 10_000 });
  });
});

test.describe("Pressupostos — Income section (mobile)", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("no horizontal overflow with income section", async ({ page }) => {
    await page.goto("/pressupostos?year=2024");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    const scrollWidth = await page.evaluate(() => document.body.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(400);
  });

  test("income donut renders at mobile width", async ({ page }) => {
    await page.goto("/pressupostos?year=2024");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const incomeTitle = page.getByText("D'on venen els diners");
    await incomeTitle.scrollIntoViewIfNeeded();
    await expect(incomeTitle).toBeVisible({ timeout: 10_000 });

    // SVG donut visible
    const donut = page.locator("svg[viewBox='0 0 260 260']");
    await expect(donut).toBeVisible({ timeout: 5_000 });
    const box = await donut.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(375);
  });

  test("deficit per capita section readable on mobile", async ({ page }) => {
    await page.goto("/pressupostos?year=2024");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const deficitSection = page.getByText("Dèficit fiscal per persona");
    await deficitSection.scrollIntoViewIfNeeded();
    await expect(deficitSection).toBeVisible({ timeout: 10_000 });

    // The big number should be visible and not overflowing
    const bigNumber = page.getByText(/18\.\d{3}.*€/);
    await expect(bigNumber).toBeVisible();
    const box = await bigNumber.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(375);
  });
});
