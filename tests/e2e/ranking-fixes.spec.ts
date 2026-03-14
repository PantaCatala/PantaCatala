import { test, expect } from "@playwright/test";

test.describe("Ranking page fixes", () => {
  test("premsa tab has no premsa-specific columns", async ({ page }) => {
    await page.goto("/subvencions?type=premsa");
    await page.waitForSelector("table");
    const headers = await page.locator("thead th").allTextContents();
    const headerText = headers.join(" ").toLowerCase();
    expect(headerText).not.toContain("premsa total");
    expect(headerText).not.toContain("premsa %");
  });

  test("persones tab shows no obvious companies", async ({ page }) => {
    await page.goto("/subvencions?type=persones");
    await page.waitForSelector("table");
    const entityNames = await page.locator("tbody td a").allTextContents();
    // None of the visible entity names should contain obvious company suffixes
    for (const name of entityNames) {
      expect(name).not.toMatch(/\bS\.?L\.?\b/i);
      expect(name).not.toMatch(/\bS\.?A\.?\b/i);
      expect(name).not.toMatch(/\bSCCL\b/i);
    }
  });

  test("tax impact cards render with period label", async ({ page }) => {
    await page.goto("/subvencions");
    // The tax impact section should show a year range like "2016–2026"
    const taxSection = page.locator("text=Impacte al contribuent");
    await expect(taxSection).toBeVisible({ timeout: 10000 });
    // Should contain a period range with an en-dash
    const cardText = await page.locator(".glass-subtle").filter({ hasText: "per contribuent" }).textContent();
    expect(cardText).toMatch(/\d{4}[–-]\d{4}/);
  });

  test("entity page has no tax impact cards", async ({ page }) => {
    await page.goto("/subvencions");
    await page.waitForSelector("table");
    const link = page.locator("tbody td a").first();
    if (await link.count() > 0) {
      await link.click();
      await page.waitForLoadState("networkidle");
      expect(await page.locator("text=Impacte al contribuent").count()).toBe(0);
      expect(await page.locator("text=L'impacte al teu butxaca").count()).toBe(0);
    }
  });

  test("period toggle is near the ranking table", async ({ page }) => {
    await page.goto("/subvencions");
    await page.waitForSelector("table");
    const toggle = page.locator("a", { hasText: "Acumulat" }).first();
    const table = page.locator("table").first();
    const toggleBox = await toggle.boundingBox();
    const tableBox = await table.boundingBox();
    if (toggleBox && tableBox) {
      const gap = tableBox.y - (toggleBox.y + toggleBox.height);
      expect(gap).toBeLessThan(200);
    }
  });
});
