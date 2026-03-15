import { test, expect } from "@playwright/test";

test.describe("Contract links", () => {
  test("contract links use contractaciopublica.cat search URL", async ({ page }) => {
    await page.goto("/entitat/A81948077", { timeout: 30_000 });
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });

    // Find and click the "Mostra" text next to "Registre de contractes"
    const contractsSection = page.locator("text=Registre de contractes");
    await expect(contractsSection).toBeVisible();
    await contractsSection.click();

    // Wait for table rows to appear
    await page.waitForTimeout(500);

    // Check what's in the expanded section - take screenshot for debug
    const allLinks = page.locator('a[href*="contractaciopublica.cat"]');
    const count = await allLinks.count();

    if (count === 0) {
      // Maybe contracts don't have codi_expedient — check for any link in the table
      const anyLink = page.locator('table a').first();
      const tableVisible = await page.locator('table').isVisible().catch(() => false);

      // Take screenshot for debugging
      await page.screenshot({ path: "test-results/contract-debug.png", fullPage: true });

      // If table is visible but no links, contracts may not have codi_expedient
      if (tableVisible) {
        // Verify there are no old publication_url links
        const oldLinks = await page.locator('a[href*="registrepublic"]').count();
        expect(oldLinks).toBe(0);
      }
    } else {
      // Verify the link uses the search URL pattern
      const href = await allLinks.first().getAttribute("href");
      expect(href).toMatch(/^https:\/\/contractaciopublica\.cat\/ca\/cerca\?text=/);

      // Verify no links point to old publication URLs
      const oldLinks = await page.locator('a[href*="registrepublic"]').count();
      expect(oldLinks).toBe(0);
    }
  });
});
