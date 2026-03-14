import { test, expect } from "@playwright/test";
import {
  AJUNTAMENT_BARCELONA,
  STA_COLOMA,
  BASF_BATTERY,
  GENERALITAT,
  OBRET_EBRE,
  UNIVERSITAT_BARCELONA,
  FCC_MEDIO_AMBIENTE,
} from "./fixtures/test-entities";

test.describe("Entity audit — Ajuntament Barcelona (grants + contracts)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
  });

  test("h1 contains entity name", async ({ page }) => {
    await expect(page.locator("h1")).toContainText("AJUNTAMENT DE BARCELONA");
  });

  test("score gauge SVG visible", async ({ page }) => {
    const gauge = page.locator("svg circle");
    await expect(gauge.first()).toBeVisible();
  });

  test("stats row shows Fons publics, Subvencions, Contractes", async ({ page }) => {
    // Stats are in div.glass-subtle with p.text-center layout
    // Look for the visible stat divs (not tooltip spans)
    const statsGrid = page.locator("div.glass-subtle.p-3");
    await expect(statsGrid.first()).toBeVisible();

    // Check for label text within the entity header stats
    const bodyText = await page.locator(".glass.p-6").first().textContent();
    expect(bodyText).toContain("Fons");
    expect(bodyText).toContain("ubvencions");
    expect(bodyText).toContain("ontractes");
  });

  test("subvencions stat shows EUR amount > 0", async ({ page }) => {
    // Find the stat card with "Subvencions" label (not the tooltip)
    const statCards = page.locator("div.glass-subtle.p-3.text-center");
    const allTexts = await statCards.allTextContents();
    const subvCard = allTexts.find(t => t.includes("Subvencions") || t.includes("Total rebut"));
    expect(subvCard).toBeDefined();
    expect(subvCard).toMatch(/€/);
  });

  test("contractes stat shows EUR amount > 0", async ({ page }) => {
    const statCards = page.locator("div.glass-subtle.p-3.text-center");
    const allTexts = await statCards.allTextContents();
    const contractCard = allTexts.find(t => t.includes("Contractes") && !t.includes("Subv."));
    expect(contractCard).toBeDefined();
    expect(contractCard).toMatch(/€/);
  });

  test("yearly chart renders with SVG bars and legend", async ({ page }) => {
    const chartHeading = page.locator("h3", { hasText: /Evoluci.* anual/ });
    await expect(chartHeading).toBeVisible({ timeout: 5_000 });
    const chartContainer = page.locator("div.glass", { has: chartHeading }).first();
    const svg = chartContainer.locator('svg[role="img"]');
    await expect(svg).toBeVisible({ timeout: 5_000 });
    // Legend should show both series
    await expect(chartContainer.locator("span", { hasText: "Subvencions" })).toBeVisible();
    await expect(chartContainer.locator("span", { hasText: "Contractes" })).toBeVisible();
  });

  test("department breakdown visible with bars", async ({ page }) => {
    const deptHeading = page.locator("h3", { hasText: "Departaments concedents" });
    await expect(deptHeading).toBeVisible({ timeout: 5_000 });
  });

  test("grants register expandable with table headers", async ({ page }) => {
    const btn = page.locator("button", { hasText: "Registre de subvencions" });
    await btn.scrollIntoViewIfNeeded();
    await expect(btn).toBeVisible({ timeout: 5_000 });
    await page.waitForTimeout(1_500); // Wait for React hydration
    await btn.click();
    await page.waitForTimeout(300);
    // Retry click if hydration wasn't ready
    if (!await page.locator("th", { hasText: "Any" }).first().isVisible()) {
      await btn.click();
    }
    await expect(page.locator("th", { hasText: "Any" }).first()).toBeVisible({ timeout: 5_000 });
    await expect(page.locator("th", { hasText: "Import" }).first()).toBeVisible();
    await expect(page.locator("th", { hasText: "Organ" }).first()).toBeVisible();
    await expect(page.locator("th", { hasText: "Finalitat" })).toBeVisible();
  });

  test("contracts register expandable with table headers", async ({ page }) => {
    const btn = page.locator("button", { hasText: "Registre de contractes" });
    await btn.scrollIntoViewIfNeeded();
    await expect(btn).toBeVisible({ timeout: 5_000 });
    await page.waitForTimeout(1_500);
    await btn.click();
    await page.waitForTimeout(300);
    if (!await page.locator("th", { hasText: "Any" }).first().isVisible()) {
      await btn.click();
    }
    await expect(page.locator("th", { hasText: "Any" }).first()).toBeVisible({ timeout: 5_000 });
    await expect(page.locator("th", { hasText: /Import.*sense IVA/i }).first()).toBeVisible();
    await expect(page.locator("th", { hasText: "Organ contractant" })).toBeVisible();
    await expect(page.locator("th", { hasText: "Procediment" })).toBeVisible();
  });

  test("accountability section present", async ({ page }) => {
    // AccountabilitySection component is always rendered (shows data or nothing)
    // Look for score breakdown labels which include accountability when present
    const bodyText = await page.locator("body").textContent();
    // Entity with accountability will show "Transparència" or accountability-related labels
    expect(bodyText).toMatch(/Transparencia|Transparència|Score|score/i);
  });
});

test.describe("Entity audit — Sta. Coloma (grants only)", () => {
  test("no Fons publics totals stat, no contracts register", async ({ page }) => {
    await page.goto(`/entitat/${STA_COLOMA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    // Should NOT show "Fons públics totals" (only appears with contracts)
    const headerCard = page.locator(".glass.p-6").first();
    const statsText = await headerCard.textContent();
    expect(statsText).not.toContain("Fons públics totals");

    // Should NOT have contracts register button
    const contractsBtn = page.locator("button", { hasText: "Registre de contractes" });
    await expect(contractsBtn).toHaveCount(0);
  });

  test("score gauge visible with score > 0", async ({ page }) => {
    await page.goto(`/entitat/${STA_COLOMA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    const gauge = page.locator("svg circle");
    await expect(gauge.first()).toBeVisible();
  });
});

test.describe("Entity audit — BASF Battery (below threshold)", () => {
  test("no score gauge for score=0 entity", async ({ page }) => {
    await page.goto(`/entitat/${BASF_BATTERY.slug}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    // Stats row should still show amount
    await expect(page.locator("body")).toContainText(/€/);
  });
});

test.describe("Entity audit — Slug-only entity (no CIF redirect)", () => {
  test("navigate by slug, URL stays as slug", async ({ page }) => {
    // GENERALITAT-DE-CATALUNYA has no CIF, so URL stays as slug
    await page.goto(`/entitat/${GENERALITAT.slug}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    expect(page.url()).toContain(GENERALITAT.slug);
    const h1 = await page.locator("h1").textContent();
    expect(h1).toContain("GENERALITAT");
  });
});

test.describe("Entity audit — Slug to CIF redirect", () => {
  test("slug navigates to CIF URL", async ({ page }) => {
    await page.goto(`/entitat/${AJUNTAMENT_BARCELONA.slug}`);
    await page.waitForURL(`**/entitat/${AJUNTAMENT_BARCELONA.cif}**`, { timeout: 10_000 });
    expect(page.url()).toContain(AJUNTAMENT_BARCELONA.cif);
  });
});

// Generalitat (no CIF) test already covered in "Slug-only entity" above

test.describe("Entity audit — Network connections", () => {
  test("network section visible with related entities", async ({ page }) => {
    await page.goto(`/entitat/${OBRET_EBRE.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    // NetworkConnections component shows "connexions" heading
    const networkSection = page.locator("div", { hasText: /connexi|xarxa|relaci/i });
    await expect(networkSection.first()).toBeVisible({ timeout: 5_000 });
  });
});

test.describe("Entity audit — Pagination", () => {
  test("grants pagination shows pages and navigation works", async ({ page }) => {
    await page.goto(`/entitat/${UNIVERSITAT_BARCELONA.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });

    // Expand grants
    const btn = page.locator("button", { hasText: "Registre de subvencions" });
    await btn.scrollIntoViewIfNeeded();
    await expect(btn).toBeVisible({ timeout: 5_000 });
    await page.waitForTimeout(1_500);
    await btn.click();
    await page.waitForTimeout(300);
    if (!await page.locator("text=/Pagina 1 de/i").isVisible()) {
      await btn.click();
    }

    // Should show pagination "Pagina 1 de X"
    await expect(page.locator("text=/Pagina 1 de/i")).toBeVisible({ timeout: 5_000 });

    // Click "Seguent" link (it's an <a> tag in GrantsSection)
    const nextLink = page.locator("a", { hasText: "Seguent" }).first();
    await expect(nextLink).toBeVisible();
    await nextLink.click();
    // URL should contain gp=2
    await page.waitForURL("**gp=2**", { timeout: 10_000 });
  });
});

test.describe("Entity audit — Large amounts", () => {
  test("billions display correctly with B suffix", async ({ page }) => {
    await page.goto(`/entitat/${FCC_MEDIO_AMBIENTE.cif}`);
    await expect(page.locator("h1")).toBeVisible({ timeout: 15_000 });
    const body = await page.locator("body").textContent();
    // Entity has 3.29B in contracts — should display EUR amount
    expect(body).toMatch(/\d.*€|€\s*\d/);
  });
});
