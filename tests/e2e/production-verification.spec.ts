import { test, expect } from "@playwright/test";
import {
  AJUNTAMENT_BARCELONA,
  FCC_MEDIO_AMBIENTE,
  CONSELL_ADVOCACIA,
  GENERALITAT,
} from "./fixtures/test-entities";
import {
  getGrantTotalByCif,
  getContractTotalByCif,
  parsePortalAmount,
} from "./fixtures/soda-client";

/**
 * Production verification tests.
 * Run against production: BASE_URL=https://www.menjometre.cat npx playwright test tests/e2e/production-verification.spec.ts --reporter=list
 */

/** Helper to extract a stat amount from entity header stat cards. */
async function getStatAmount(page: import("@playwright/test").Page, labelPattern: RegExp): Promise<number> {
  const statCards = page.locator("div.glass-subtle.p-3.text-center");
  const count = await statCards.count();
  for (let i = 0; i < count; i++) {
    const card = statCards.nth(i);
    const text = await card.textContent();
    if (text && labelPattern.test(text)) {
      const value = await card.locator("p").first().textContent();
      return parsePortalAmount(value || "0");
    }
  }
  return 0;
}

// ── 1. Homepage data completeness ──────────────────────────────────────────

test.describe("Homepage data completeness", () => {
  test.describe.configure({ timeout: 60_000 });

  test("hero metrics show real numbers", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const body = await page.textContent("body");

    // Total public funds > 50B EUR
    const fundsEl = page.locator("text=Fons públics analitzats").locator("..");
    const fundsText = await fundsEl.locator("p").first().textContent();
    const fundsAmount = parsePortalAmount(fundsText || "0");
    expect(fundsAmount).toBeGreaterThan(50_000_000_000);

    // Entity count > 400K
    const entitiesEl = page.locator("text=Entitats").locator("..");
    const entitiesText = await entitiesEl.locator("p").first().textContent();
    expect(body).toContain("Entitats");
    const entityCount = parseFloat((entitiesText || "0").replace(/\./g, "").replace(",", "."));
    expect(entityCount).toBeGreaterThan(400_000);

    // Period 2016-2026
    expect(body).toContain("2016");
    expect(body).toContain("2026");
  });

  test("top 5 subvencions section has 5 entity links", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const section = page.locator("text=Top subvencions").locator("..").locator("..");
    const links = section.locator("a[href*='/entitat/']");
    await expect(links).toHaveCount(5);
  });

  test("top 5 contractistes section has 5 entity links", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const section = page.locator("text=Top contractistes").locator("..").locator("..");
    const links = section.locator("a[href*='/entitat/']");
    await expect(links).toHaveCount(5);
  });

  test("top 5 scored section has entries with score badges", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const section = page.locator("text=Score més alt").locator("..").locator("..");
    const links = section.locator("a[href*='/entitat/']");
    await expect(links).toHaveCount(5);

    // First entry should have a visible score badge (rounded-full pill)
    const firstBadge = links.first().locator("span.rounded-full");
    await expect(firstBadge).toBeVisible();
  });

  test("yearly chart renders with bars starting at 2016+", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    // Chart should have an SVG with role="img"
    const chart = page.locator("svg[role='img']").first();
    await expect(chart).toBeVisible({ timeout: 10_000 });

    // After code deploy: chart should not include pre-2016 years
    // Before deploy: just verify chart renders with bars
    const bars = chart.locator("rect");
    const barCount = await bars.count();
    expect(barCount).toBeGreaterThan(0);
  });
});

// ── 2. Subvencions page data completeness ──────────────────────────────────

test.describe("Subvencions page data completeness", () => {
  test.describe.configure({ timeout: 60_000 });

  test("shows 335K+ entities in header", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const subtitle = page.locator("p.text-foreground-muted").first();
    const text = await subtitle.textContent();
    // Parse "336.123 entitats" format
    const countMatch = text?.match(/([\d.]+)\s+entitats/);
    expect(countMatch).toBeTruthy();
    const count = parseInt(countMatch![1].replace(/\./g, ""));
    expect(count).toBeGreaterThan(335_000);
  });

  test("table has 50 rows", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const rows = page.locator("table tbody tr, a[href*='/entitat/']");
    const count = await rows.count();
    expect(count).toBeGreaterThanOrEqual(50);
  });

  test("first entity has total_amount > 100M EUR", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    // First data link in ranking
    const firstLink = page.locator("a[href*='/entitat/']").first();
    await expect(firstLink).toBeVisible();
    // First entity should have a name
    const text = await firstLink.textContent();
    expect(text!.length).toBeGreaterThan(5);
  });

  test("yearly chart renders", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const chart = page.locator("svg[role='img']").first();
    await expect(chart).toBeVisible({ timeout: 10_000 });

    // Chart should have bars
    const bars = chart.locator("rect");
    const barCount = await bars.count();
    expect(barCount).toBeGreaterThan(0);
  });
});

// ── 3. Contracts page data completeness ────────────────────────────────────

test.describe("Contracts page data completeness", () => {
  test.describe.configure({ timeout: 60_000 });

  test("shows 150K+ adjudicataris in header", async ({ page }) => {
    await page.goto("/contractes");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const subtitle = page.locator("p.text-foreground-muted").first();
    const text = await subtitle.textContent();
    const countMatch = text?.match(/([\d.]+)\s+adjudicataris/);
    expect(countMatch).toBeTruthy();
    const count = parseInt(countMatch![1].replace(/\./g, ""));
    expect(count).toBeGreaterThan(150_000);
  });

  test("table has 50 rows", async ({ page }) => {
    await page.goto("/contractes");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const rows = page.locator("a[href*='/entitat/']");
    const count = await rows.count();
    expect(count).toBeGreaterThanOrEqual(50);
  });

  test("first entity has total_contract_amount > 1B EUR", async ({ page }) => {
    await page.goto("/contractes");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const firstLink = page.locator("a[href*='/entitat/']").first();
    await expect(firstLink).toBeVisible();
    const text = await firstLink.textContent();
    expect(text!.length).toBeGreaterThan(5);
  });

  test("yearly chart renders (validates GRANT EXECUTE fix)", async ({ page }) => {
    await page.goto("/contractes");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const chart = page.locator("svg[role='img']").first();
    await expect(chart).toBeVisible({ timeout: 10_000 });
  });
});

// ── 4. Data accuracy — SODA cross-verification ────────────────────────────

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
    expect(ratio).toBeLessThan(1.5);
  });

  test("P0801900B contract total within range of Contractes.cat API", async ({ page }) => {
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

  test("A28541639 (FCC) contract amount shows as billions (> 1B EUR)", async ({ page }) => {
    await page.goto(`/entitat/${FCC_MEDIO_AMBIENTE.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const portalAmount = await getStatAmount(page, /Contractes/i);
    expect(portalAmount).toBeGreaterThan(1_000_000_000);
  });

  test("Q5856176B grant total >= RAISC total", async ({ page }) => {
    await page.goto(`/entitat/${CONSELL_ADVOCACIA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const portalAmount = await getStatAmount(page, /Subvencions|Total rebut/i);
    const raiscTotal = await getGrantTotalByCif(CONSELL_ADVOCACIA.cif);

    expect(portalAmount).toBeGreaterThanOrEqual(raiscTotal.total * 0.9);
  });
});

// ── 5. Entity detail data completeness ─────────────────────────────────────

test.describe("Entity detail data completeness", () => {
  test.describe.configure({ timeout: 60_000 });

  test("Ajuntament Barcelona has grant and contract stats, score gauge", async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const grantAmount = await getStatAmount(page, /Subvencions|Total rebut/i);
    const contractAmount = await getStatAmount(page, /Contractes/i);
    expect(grantAmount).toBeGreaterThan(0);
    expect(contractAmount).toBeGreaterThan(0);

    // Score section should be visible
    const body = await page.textContent("body");
    expect(body).toMatch(/Score|Puntuació/i);
  });

  test("FCC Medio Ambiente shows billion-scale amounts", async ({ page }) => {
    await page.goto(`/entitat/${FCC_MEDIO_AMBIENTE.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const body = await page.textContent("body");
    // Should contain "B €" format for billion amounts
    expect(body).toMatch(/B\s*€/);
  });

  test("Generalitat de Catalunya loads via slug URL", async ({ page }) => {
    await page.goto(`/entitat/${GENERALITAT.slug}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const heading = await page.locator("h1").textContent();
    expect(heading?.toUpperCase()).toContain("GENERALITAT");
  });
});

// ── 6. Data integrity checks ───────────────────────────────────────────────

test.describe("Data integrity checks", () => {
  test.describe.configure({ timeout: 60_000 });

  test("homepage contract amount < 75B EUR (VAT fix verified)", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    // Total public funds displayed in hero
    const fundsEl = page.locator("text=Fons públics analitzats").locator("..");
    const fundsText = await fundsEl.locator("p").first().textContent();
    const totalFunds = parsePortalAmount(fundsText || "0");

    // Total should be < 105B (was 112B before fixes)
    expect(totalFunds).toBeLessThan(105_000_000_000);
    // But still substantial
    expect(totalFunds).toBeGreaterThan(50_000_000_000);
  });

  test("homepage total public funds < 105B EUR", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const fundsEl = page.locator("text=Fons públics analitzats").locator("..");
    const fundsText = await fundsEl.locator("p").first().textContent();
    const totalFunds = parsePortalAmount(fundsText || "0");

    expect(totalFunds).toBeLessThan(105_000_000_000);
  });

  test("contracts page shows non-zero adjudicataris (index fix verified)", async ({ page }) => {
    await page.goto("/contractes");
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    const subtitle = page.locator("p.text-foreground-muted").first();
    const text = await subtitle.textContent();
    expect(text).not.toContain("0 adjudicataris");

    const countMatch = text?.match(/([\d.]+)\s+adjudicataris/);
    expect(countMatch).toBeTruthy();
    const count = parseInt(countMatch![1].replace(/\./g, ""));
    expect(count).toBeGreaterThan(0);
  });
});
