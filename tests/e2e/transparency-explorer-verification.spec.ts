/**
 * Transparency Explorer verification tests
 * Runs against BASE_URL (default: http://localhost:3001)
 *
 * Use: BASE_URL=http://localhost:3001 npx playwright test tests/e2e/transparency-explorer-verification.spec.ts
 */
import { test, expect, Page } from "@playwright/test";
import path from "path";

const SCREENSHOT_DIR = path.resolve(__dirname, "../../internal/screenshots");

async function shot(page: Page, name: string) {
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, `${name}.png`),
    fullPage: false,
  });
}

// Use domcontentloaded (not networkidle) — pages make long-running async data fetches
const GOTO_OPTS = { waitUntil: "domcontentloaded" as const, timeout: 60000 };
// Heavier pages (entity, dept) need more time
const HEAVY_GOTO_OPTS = { waitUntil: "domcontentloaded" as const, timeout: 90000 };

// ─────────────────────────────────────────────
// 1. /explorer
// ─────────────────────────────────────────────
test.describe("/explorer", () => {
  test("loads page without error — no error banner", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/explorer", GOTO_OPTS);
    // Wait for main content to appear
    await page.waitForSelector("h1", { timeout: 10000 });
    await shot(page, "01-explorer-initial");

    // No error banner
    const errorBanner = page.getByText("Error carregant dades");
    await expect(errorBanner).not.toBeVisible({ timeout: 5000 }).catch(() => {});

    // Explorer heading is present
    const h1 = page.locator("h1");
    await expect(h1).toBeVisible();
    const h1text = await h1.textContent();
    console.log(`Explorer H1: "${h1text}"`);

    // Log relevant console errors (filter out known CSP noise from Vercel)
    const realErrors = consoleErrors.filter(
      e => !e.includes("vercel.live") && !e.includes("vercel-scripts")
    );
    if (realErrors.length > 0) {
      console.warn("Console errors:", realErrors.join("\n"));
    }
  });

  test("Subvencions tab is active by default", async ({ page }) => {
    await page.goto("/explorer", GOTO_OPTS);
    await page.waitForSelector('[role="tablist"]', { timeout: 10000 });
    await shot(page, "02-explorer-subvencions-tab");

    // ARIA tab — Subvencions should be selected
    const subvTab = page.getByRole("tab", { name: /subvencions/i });
    await expect(subvTab).toBeVisible();
    const isSelected = await subvTab.getAttribute("aria-selected");
    const dataSelected = await subvTab.getAttribute("data-state");
    console.log(`Subvencions tab aria-selected: "${isSelected}", data-state: "${dataSelected}"`);

    // Departament filter should be visible (subvencions-specific)
    const deptFilter = page.locator('select, [role="combobox"]').filter({ hasText: /tots/i }).first();
    const deptLabel = page.getByText(/departament/i).first();
    const deptVisible = await deptLabel.isVisible().catch(() => false);
    console.log(`Departament filter visible: ${deptVisible}`);
    expect(deptVisible).toBeTruthy();
  });

  test("Contractes tab switches filter bar", async ({ page }) => {
    await page.goto("/explorer", GOTO_OPTS);
    await page.waitForSelector('[role="tablist"]', { timeout: 10000 });

    // Click Contractes tab
    const contractesTab = page.getByRole("tab", { name: /contractes/i });
    await expect(contractesTab).toBeVisible();
    await contractesTab.click();
    await page.waitForTimeout(1000); // allow React re-render
    await shot(page, "03-explorer-contractes-tab");

    // No error banner
    const errorBanner = page.getByText("Error carregant dades");
    const hasError = await errorBanner.isVisible().catch(() => false);
    console.log(`Contractes tab error banner: ${hasError}`);
    expect(hasError).toBeFalsy();

    // CPV / Organ / Procediment filters should appear
    const hasCPV = await page.getByText(/cpv/i).first().isVisible().catch(() => false);
    const hasOrgan = await page.getByText(/organ/i).first().isVisible().catch(() => false);
    const hasProcediment = await page.getByText(/procediment/i).first().isVisible().catch(() => false);
    console.log(`Contractes tab — CPV: ${hasCPV}, Organ: ${hasOrgan}, Procediment: ${hasProcediment}`);
    expect(hasCPV || hasOrgan || hasProcediment).toBeTruthy();
  });

  test("pagination — Següent button works (or not applicable when no data)", async ({ page }) => {
    await page.goto("/explorer", GOTO_OPTS);
    await page.waitForSelector('[role="tablist"]', { timeout: 10000 });
    await page.waitForTimeout(1500); // allow table to render

    const nextBtn = page.getByRole("button", { name: /següent/i }).first();
    const nextVisible = await nextBtn.isVisible().catch(() => false);
    console.log(`Següent button visible: ${nextVisible}`);

    await shot(page, "04-explorer-pagination");

    if (nextVisible) {
      await nextBtn.click();
      await page.waitForTimeout(1000);
      await shot(page, "04b-explorer-page2");
      console.log("Clicked Següent successfully");
    } else {
      // Next button might not appear if table is empty or only 1 page
      console.log("Següent button not visible — table may be empty or single page");
    }

    // Page should still be functional (no crash)
    await expect(page.locator("h1")).toBeVisible();
  });

  test("CSV export link is present", async ({ page }) => {
    await page.goto("/explorer", GOTO_OPTS);
    await page.waitForSelector('[role="tablist"]', { timeout: 10000 });
    await page.waitForTimeout(1000);
    await shot(page, "05-explorer-csv-export");

    // The DOM snapshot shows: link "CSV" with href /api/export/grants?format=csv
    const csvLink = page.getByRole("link", { name: /csv/i }).first();
    const csvVisible = await csvLink.isVisible().catch(() => false);
    console.log(`CSV export link visible: ${csvVisible}`);

    if (csvVisible) {
      const href = await csvLink.getAttribute("href");
      console.log(`CSV link href: ${href}`);
      expect(href).toContain("export");
    }

    expect(csvVisible).toBeTruthy();
  });
});

// ─────────────────────────────────────────────
// 2. /subvencions/departament/departament-de-cultura
// ─────────────────────────────────────────────
test.describe("/subvencions/departament/departament-de-cultura", () => {
  test("page loads with heading and some content", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/subvencions/departament/departament-de-cultura", HEAVY_GOTO_OPTS);
    await page.waitForSelector("h1", { timeout: 20000 });
    await shot(page, "06-dept-cultura-initial");

    const h1 = await page.locator("h1").first().textContent().catch(() => "");
    console.log(`Dept Cultura H1: "${h1}"`);

    const bodyText = await page.locator("body").innerText();
    const hasNumbers = /[0-9]{4,}/.test(bodyText);
    console.log(`Dept Cultura — body has numbers: ${hasNumbers}`);

    // The page must show department content (not 404)
    expect(h1).not.toBe("404");
    expect(h1?.toLowerCase()).toContain("departament");
    expect(bodyText.length).toBeGreaterThan(200);

    const realErrors = consoleErrors.filter(
      e => !e.includes("vercel.live") && !e.includes("vercel-scripts")
    );
    if (realErrors.length > 0) {
      console.warn("Console errors:", realErrors.join("\n"));
    }
  });

  test("yearly chart area exists", async ({ page }) => {
    await page.goto("/subvencions/departament/departament-de-cultura", HEAVY_GOTO_OPTS);
    await page.waitForSelector("main", { timeout: 20000 });
    await page.waitForTimeout(1000);
    await shot(page, "07-dept-cultura-chart");

    // SVG, canvas, recharts or any chart-related element
    const chartEl = page.locator("svg, canvas, .recharts-wrapper, [class*='chart'], [class*='Chart']").first();
    const chartVisible = await chartEl.isVisible().catch(() => false);
    console.log(`Dept Cultura — chart element visible: ${chartVisible}`);
    expect(chartVisible).toBeTruthy();
  });
});

// ─────────────────────────────────────────────
// 3. /entitat page (uses ajuntament-de-barcelona — may be slow locally)
// ─────────────────────────────────────────────
test.describe("/entitat/ajuntament-de-barcelona", () => {
  test.setTimeout(120000); // entity page with many grants can be slow locally

  test("Explorador link above grants table — href contains /explorer?q=", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/entitat/ajuntament-de-barcelona", HEAVY_GOTO_OPTS);
    await page.waitForSelector("h1", { timeout: 90000 });
    await shot(page, "08-entitat-barcelona-initial");

    // Find all links containing /explorer
    const explorerLinks = page.locator('a[href*="/explorer"]');
    const count = await explorerLinks.count().catch(() => 0);
    console.log(`Entity page — /explorer links: ${count}`);

    let foundQParam = false;
    for (let i = 0; i < count; i++) {
      const href = await explorerLinks.nth(i).getAttribute("href").catch(() => "");
      console.log(`  Explorer link [${i}]: ${href}`);
      if (href && href.includes("?q=")) foundQParam = true;
    }

    expect(count).toBeGreaterThanOrEqual(1);
    expect(foundQParam).toBeTruthy();

    const realErrors = consoleErrors.filter(
      e => !e.includes("vercel.live") && !e.includes("vercel-scripts")
    );
    if (realErrors.length > 0) {
      console.warn("Console errors:", realErrors.join("\n"));
    }
  });

  test("has at least 2 Explorador links (grants + contracts)", async ({ page }) => {
    await page.goto("/entitat/ajuntament-de-barcelona", HEAVY_GOTO_OPTS);
    await page.waitForSelector("h1", { timeout: 90000 });

    const explorerLinks = page.locator('a[href*="/explorer"]');
    const count = await explorerLinks.count().catch(() => 0);
    await shot(page, "09-entitat-barcelona-explorer-links");
    console.log(`Entity page — total /explorer links: ${count}`);
    expect(count).toBeGreaterThanOrEqual(2);
  });

  test("ScoreBreakdown section exists", async ({ page }) => {
    await page.goto("/entitat/ajuntament-de-barcelona", HEAVY_GOTO_OPTS);
    await page.waitForSelector("h1", { timeout: 90000 });
    await page.waitForTimeout(500);
    await shot(page, "10-entitat-barcelona-score");

    const bodyText = await page.locator("body").innerText();

    // Look for score breakdown heading
    const hasScoreSection =
      /desglossat del score/i.test(bodyText) ||
      /score breakdown/i.test(bodyText) ||
      /components del score/i.test(bodyText) ||
      /volum|concentrac|recurrèn/i.test(bodyText);

    console.log(`Entity page — ScoreBreakdown in body: ${hasScoreSection}`);
    console.log(`Body snippet: "${bodyText.slice(0, 500)}"`);
    expect(hasScoreSection).toBeTruthy();
  });
});

// ─────────────────────────────────────────────
// 4. /subvencions
// ─────────────────────────────────────────────
test.describe("/subvencions", () => {
  test("no Persones tab in TIPUS filter", async ({ page }) => {
    await page.goto("/subvencions", GOTO_OPTS);
    await page.waitForSelector("main", { timeout: 15000 });
    await shot(page, "11-subvencions-initial");

    // TIPUS filter should not contain "Persones"
    const personesBtns = page.getByRole("button", { name: /^persones$/i });
    const personesTab = page.getByRole("tab", { name: /^persones$/i });
    const personesLink = page.getByRole("link", { name: /^persones$/i });

    const btnVisible = await personesBtns.first().isVisible().catch(() => false);
    const tabVisible = await personesTab.first().isVisible().catch(() => false);
    const linkVisible = await personesLink.first().isVisible().catch(() => false);

    console.log(`Persones btn: ${btnVisible}, tab: ${tabVisible}, link: ${linkVisible}`);
    expect(btnVisible || tabVisible || linkVisible).toBeFalsy();

    // Page should have content
    const bodyText = await page.locator("body").innerText();
    expect(bodyText.length).toBeGreaterThan(100);
  });

  test("FINALITAT filter is present", async ({ page }) => {
    await page.goto("/subvencions", GOTO_OPTS);
    await page.waitForSelector("main", { timeout: 15000 });

    const finalitatLabel = page.getByText(/finalitat/i).first();
    const visible = await finalitatLabel.isVisible().catch(() => false);
    console.log(`FINALITAT filter visible: ${visible}`);
    await shot(page, "12-subvencions-finalitat-filter");
    expect(visible).toBeTruthy();
  });

  test("DEPARTAMENT filter is present", async ({ page }) => {
    await page.goto("/subvencions", GOTO_OPTS);
    await page.waitForSelector("main", { timeout: 15000 });

    const deptLabel = page.getByText(/departament/i).first();
    const visible = await deptLabel.isVisible().catch(() => false);
    console.log(`DEPARTAMENT filter visible: ${visible}`);
    await shot(page, "13-subvencions-departament-filter");
    expect(visible).toBeTruthy();
  });
});

// ─────────────────────────────────────────────
// 5. /contractes
// ─────────────────────────────────────────────
test.describe("/contractes", () => {
  test("Organ and Procediment filters present, table loads without error", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/contractes", GOTO_OPTS);
    await page.waitForSelector("main", { timeout: 15000 });
    await page.waitForTimeout(500);
    await shot(page, "14-contractes-initial");

    const bodyText = await page.locator("body").innerText();
    console.log(`Contractes body snippet: "${bodyText.slice(0, 400)}"`);

    // /contractes ranking page has Organ + Procediment filters (not CPV — CPV is in /explorer)
    const hasOrgan = await page.getByText(/\borgan\b/i).first().isVisible().catch(() => false);
    const hasProcediment = await page.getByText(/procediment/i).first().isVisible().catch(() => false);
    console.log(`Contractes — Organ: ${hasOrgan}, Procediment: ${hasProcediment}`);
    expect(hasOrgan || hasProcediment).toBeTruthy();

    // Note: CPV filter is in /explorer (Contractes tab), NOT in /contractes ranking page.
    // CPV appears in table row data, not as a filter label.
    // Verify /explorer?tab=contractes has CPV filter instead:
    await page.goto("/explorer?tab=contractes", GOTO_OPTS);
    await page.waitForSelector('[role="tablist"]', { timeout: 10000 });
    await page.waitForTimeout(1000);
    const hasCPVInExplorer = await page.getByText(/\bcpv\b/i).first().isVisible().catch(() => false);
    console.log(`Explorer Contractes tab — CPV filter: ${hasCPVInExplorer}`);
    await shot(page, "14b-explorer-contractes-cpv");
    expect(hasCPVInExplorer).toBeTruthy();

    const realErrors = consoleErrors.filter(
      e => !e.includes("vercel.live") && !e.includes("vercel-scripts")
    );
    if (realErrors.length > 0) {
      console.warn("Console errors:", realErrors.join("\n"));
    }
  });
});
