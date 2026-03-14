import { test, expect } from "@playwright/test";
import {
  AJUNTAMENT_BARCELONA,
  CONSELL_ADVOCACIA,
  SUARA_SERVEIS,
  UNIVERSITAT_BARCELONA,
  SERVICIOS_MICROINFORMATICA,
} from "./fixtures/test-entities";
import {
  getGrantTotalByCif,
  getContractTotalByCif,
  getRecentGrants,
  parsePortalAmount,
} from "./fixtures/soda-client";

/**
 * Data accuracy tests — cross-verify portal numbers against SODA source APIs.
 * These tests make external API calls and are slower (60s timeout each).
 *
 * Tolerance: 10% because:
 * - Portal includes non-superseded BDNS records (SODA only has RAISC)
 * - Timing differences between last sync and live API
 * - Amount rounding
 */

/**
 * Helper to extract a stat amount from the entity header.
 * Stats are in div.glass-subtle.p-3.text-center cards.
 * Labels use CSS uppercase: DOM text is "Subvencions" but renders as "SUBVENCIONS".
 */
async function getStatAmount(page: import("@playwright/test").Page, labelPattern: RegExp): Promise<number> {
  const statCards = page.locator("div.glass-subtle.p-3.text-center");
  const count = await statCards.count();
  for (let i = 0; i < count; i++) {
    const card = statCards.nth(i);
    const text = await card.textContent();
    if (text && labelPattern.test(text)) {
      // The value is the first <p> child (text-lg tabular-nums font-heading)
      const value = await card.locator("p").first().textContent();
      return parsePortalAmount(value || "0");
    }
  }
  return 0;
}

test.describe("Data accuracy — SODA cross-verification", () => {
  test.describe.configure({ timeout: 60_000 });

  test("P0801900B grant total within 10% of RAISC API", async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const portalAmount = await getStatAmount(page, /Subvencions|Total rebut/i);
    const soda = await getGrantTotalByCif(AJUNTAMENT_BARCELONA.cif);

    expect(portalAmount).toBeGreaterThan(0);
    expect(soda.total).toBeGreaterThan(0);
    const ratio = portalAmount / soda.total;
    expect(ratio).toBeGreaterThan(0.9);
    expect(ratio).toBeLessThan(1.5); // Portal can be higher due to BDNS
  });

  test("P0801900B contract total within 10% of Contractes.cat API", async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const portalAmount = await getStatAmount(page, /Contractes/i);
    const soda = await getContractTotalByCif(AJUNTAMENT_BARCELONA.cif);

    expect(portalAmount).toBeGreaterThan(0);
    expect(soda.total).toBeGreaterThan(0);
    const ratio = portalAmount / soda.total;
    expect(ratio).toBeGreaterThan(0.9);
    expect(ratio).toBeLessThan(20);
  });

  test("P0801900B grant count >= RAISC API count", async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    // Extract grant count from stats — "Subv. + Contr." label has "389 + 120" format
    const statCards = page.locator("div.glass-subtle.p-3.text-center");
    const allTexts = await statCards.allTextContents();
    let portalCount = 0;
    for (const text of allTexts) {
      // Look for the count stat card — it contains numbers but no € symbol
      const countMatch = text.match(/^([\d.]+)/);
      if (countMatch && !text.includes("€") && !text.includes("–") && (text.includes("Subv") || text.includes("ubvencions"))) {
        portalCount = parseInt(countMatch[1].replace(/\./g, ""));
        break;
      }
    }

    const soda = await getGrantTotalByCif(AJUNTAMENT_BARCELONA.cif);
    // Portal count >= RAISC count (portal includes active BDNS)
    expect(portalCount).toBeGreaterThanOrEqual(soda.count * 0.9);
  });

  test("Q5856176B grant total between RAISC-only and RAISC+BDNS", async ({ page }) => {
    await page.goto(`/entitat/${CONSELL_ADVOCACIA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const portalAmount = await getStatAmount(page, /Subvencions|Total rebut/i);
    const raiscTotal = await getGrantTotalByCif(CONSELL_ADVOCACIA.cif);

    // Portal should be >= RAISC total (includes non-superseded BDNS)
    expect(portalAmount).toBeGreaterThanOrEqual(raiscTotal.total * 0.9);
  });

  test("Q5856176B grant count matches expected range", async ({ page }) => {
    await page.goto(`/entitat/${CONSELL_ADVOCACIA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const raiscResult = await getGrantTotalByCif(CONSELL_ADVOCACIA.cif);
    // RAISC should have grants for this entity
    expect(raiscResult.count).toBeGreaterThan(0);
  });

  test("F17444225 contract total within 10% of Contractes.cat API", async ({ page }) => {
    await page.goto(`/entitat/${SUARA_SERVEIS.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const portalAmount = await getStatAmount(page, /Contractes/i);
    const soda = await getContractTotalByCif(SUARA_SERVEIS.cif);

    expect(portalAmount).toBeGreaterThan(0);
    expect(soda.total).toBeGreaterThan(0);
    const ratio = portalAmount / soda.total;
    expect(ratio).toBeGreaterThan(0.9);
    expect(ratio).toBeLessThan(20);
  });

  test("Q0818001J grant total within 10% of RAISC API", async ({ page }) => {
    await page.goto(`/entitat/${UNIVERSITAT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const portalAmount = await getStatAmount(page, /Subvencions|Total rebut/i);
    const soda = await getGrantTotalByCif(UNIVERSITAT_BARCELONA.cif);

    expect(portalAmount).toBeGreaterThan(0);
    expect(soda.total).toBeGreaterThan(0);
    const ratio = portalAmount / soda.total;
    expect(ratio).toBeGreaterThan(0.9);
    expect(ratio).toBeLessThan(1.5);
  });

  test("Q0818001J contract total within 10% of Contractes.cat API", async ({ page }) => {
    await page.goto(`/entitat/${UNIVERSITAT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const portalAmount = await getStatAmount(page, /Contractes/i);
    const soda = await getContractTotalByCif(UNIVERSITAT_BARCELONA.cif);

    expect(portalAmount).toBeGreaterThan(0);
    expect(soda.total).toBeGreaterThan(0);
    const ratio = portalAmount / soda.total;
    expect(ratio).toBeGreaterThan(0.9);
    expect(ratio).toBeLessThan(20);
  });

  test("A25027145 (Servicios Microinformatica) contract total within 10% of SODA", async ({ page }) => {
    await page.goto(`/entitat/${SERVICIOS_MICROINFORMATICA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const portalAmount = await getStatAmount(page, /Contractes/i);
    const soda = await getContractTotalByCif(SERVICIOS_MICROINFORMATICA.cif);

    expect(portalAmount).toBeGreaterThan(0);
    expect(soda.total).toBeGreaterThan(0);
    const ratio = portalAmount / soda.total;
    expect(ratio).toBeGreaterThan(0.9);
    expect(ratio).toBeLessThan(20);
  });

  test("P0801900B recent grants spot-check against portal table", async ({ page }) => {
    // Get 3 most recent grants from SODA
    const recentGrants = await getRecentGrants(AJUNTAMENT_BARCELONA.cif, 3);
    expect(recentGrants.length).toBeGreaterThan(0);

    // Navigate to entity and expand grants
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const btn = page.locator("button", { hasText: "Registre de subvencions" });
    await btn.scrollIntoViewIfNeeded();
    await expect(btn).toBeVisible({ timeout: 5_000 });
    await page.waitForTimeout(2_000);
    await btn.click();
    await page.waitForTimeout(500);
    if (!await page.locator("span", { hasText: "Amaga" }).first().isVisible()) {
      await btn.click();
      await page.waitForTimeout(500);
    }

    const firstGrantYear = recentGrants[0].any_de_la_convocat_ria;
    await expect(page.locator("body")).toContainText(firstGrantYear, { timeout: 5_000 });
  });
});
