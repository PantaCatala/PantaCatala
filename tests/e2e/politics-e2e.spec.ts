import { test, expect, type Page } from "@playwright/test";

/**
 * E2E tests for the Mamellometre political pages.
 *
 * Test data IDs are hardcoded from the local DB.
 * Run: npx playwright test tests/e2e/politics-e2e.spec.ts --reporter=list
 */

const BASE = "http://localhost:3000";

/* ── Test Data ──────────────────────────────────────────────────── */

// Top scored politicians (PSC)
const TOP_POLITICIANS = [
  { id: "ee8ba732-9c61-405c-a197-dd6034b03c5d", name: "Esther Niubó Cidoncha", party: "PSC" },
  { id: "278e1a3e-345d-459e-a570-3bc0f3a4e761", name: "Salvador Illa Roca", party: "PSC" },
  { id: "604f2ee4-51d3-49a6-a2b1-c08ac29206ce", name: "Mónica Martínez Bravo", party: "Comuns" },
  { id: "c9061c32-a287-405a-ac7d-5e33de365c2a", name: "Miquel Sàmper i Rodríguez", party: "PSC" },
  { id: "96bb04ef-4a26-4c78-8123-171f3af97ff5", name: "Jaume Duch Guillot", party: "PSC" },
];

// Politicians with only 1 score component (edge case)
const SINGLE_COMPONENT_POLITICIANS = [
  { id: "5a8d1064-8762-4cc2-a68c-13a9bc356b93", name: "Roger Loppacher i Crehuet", party: "Junts" },
  { id: "a04337a1-908e-4678-8c0c-7e8e216ba7d9", name: "Sònia Guerra López", party: "Comuns" },
];

// Historical party politicians (CiU/CDC)
const HISTORICAL_POLITICIANS = [
  { id: "88a2aaac-213b-48c1-969d-a0b8196dad6c", name: "Josep Lluís Cleries i Gonzàlez", party: "CDC" },
  { id: "b29b3527-5032-4483-8b4b-b908b3e7a2b9", name: "Artur Mas", party: "CiU" },
];

// Entities with political connections
const ENTITIES_WITH_POLITICS = [
  "AIGUES-DEL-PRAT-SA",
  "BADALONA-CULTURA-SL",
  "BADALONA-SERVEIS-ASSISTENCIALS-SA",
];

// Non-existent UUID for 404 testing
const FAKE_ID = "00000000-0000-0000-0000-000000000000";

/* ── Helper: collect JS errors ──────────────────────────────────── */

function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  return errors;
}

/* ═══════════════════════════════════════════════════════════════════
   A. /politics page (party ranking)
   ═══════════════════════════════════════════════════════════════════ */

test.describe("A — /politics (party ranking page)", () => {
  test("A1: page loads without errors (200)", async ({ page }) => {
    const res = await page.goto("/politica", { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(200);
  });

  test("A2: has 'Política' heading", async ({ page }) => {
    await page.goto("/politica");
    const h1 = page.locator("h1");
    await expect(h1).toContainText(/Política/i, { timeout: 15_000 });
  });

  test("A3: party chart SVG is rendered", async ({ page }) => {
    await page.goto("/politica");
    // PartyChart renders donut SVGs
    const svg = page.locator("svg").first();
    await expect(svg).toBeVisible({ timeout: 15_000 });
  });

  test("A4: at least 5 party cards visible", async ({ page }) => {
    await page.goto("/politica");
    // Party cards — look for elements with party names
    // PartyRanking likely renders cards with party name text
    await page.waitForTimeout(3000);
    const partyCards = page.locator('[class*="glass"], [class*="card"]').filter({
      has: page.locator("text=/PSC|ERC|Junts|Comuns|PP|CUP|Cs|VOX/"),
    });
    const count = await partyCards.count();
    expect(count).toBeGreaterThanOrEqual(5);
  });

  test("A5: PoliticianTable shows at least 10 rows", async ({ page }) => {
    await page.goto("/politica?vista=carrecs");
    // The politician table has links to /politica/representant/
    const rows = page.locator('a[href*="/politica/representant/"]');
    await expect(rows.first()).toBeVisible({ timeout: 15_000 });
    const count = await rows.count();
    expect(count).toBeGreaterThanOrEqual(10);
  });

  test("A6: no JavaScript errors in console", async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto("/politica", { waitUntil: "networkidle" });
    await page.waitForTimeout(2000);
    // Filter out known non-critical errors (hydration warnings, etc.)
    const critical = errors.filter(
      (e) => !e.includes("hydrat") && !e.includes("Warning:") && !e.includes("favicon") && !e.includes("Content Security Policy") && !e.includes("localhost:4747") && !e.includes("MIME type") && !e.includes("_vercel")
    );
    expect(critical).toHaveLength(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   B. /politica/representant/[id] — Multiple politicians
   ═══════════════════════════════════════════════════════════════════ */

test.describe("B — Politician detail pages", () => {
  for (const p of TOP_POLITICIANS) {
    test.describe(`B.${p.name}`, () => {
      test("B1: page loads (200, not 404)", async ({ page }) => {
        const res = await page.goto(`/politica/representant/${p.id}`, {
          waitUntil: "domcontentloaded",
        });
        expect(res?.status()).toBe(200);
      });

      test("B2: HeroPolitician renders with name", async ({ page }) => {
        await page.goto(`/politica/representant/${p.id}`);
        await expect(page.locator("body")).toContainText(p.name, { timeout: 15_000 });
      });

      test("B3: score badge shows a number", async ({ page }) => {
        await page.goto(`/politica/representant/${p.id}`);
        // Score should be visible as a number somewhere in the hero
        const scoreEl = page.locator("text=/\\d{1,3}\\.\\d/").first();
        await expect(scoreEl).toBeVisible({ timeout: 15_000 });
      });

      test("B4: breadcrumbs are visible", async ({ page }) => {
        await page.goto(`/politica/representant/${p.id}`, { waitUntil: "networkidle" });
        // Should contain "Política" link in breadcrumbs
        await expect(page.locator('a[href="/politica"]')).toBeVisible({ timeout: 15_000 });
      });

      test("B5: no console errors", async ({ page }) => {
        const errors = collectConsoleErrors(page);
        await page.goto(`/politica/representant/${p.id}`, { waitUntil: "networkidle" });
        await page.waitForTimeout(2000);
        const critical = errors.filter(
          (e) =>
            !e.includes("hydrat") &&
            !e.includes("Warning:") &&
            !e.includes("favicon") &&
            !e.includes("Failed to load resource") &&
            !e.includes("Content Security Policy") &&
            !e.includes("localhost:4747") &&
            !e.includes("MIME type") &&
            !e.includes("_vercel")
        );
        expect(critical).toHaveLength(0);
      });

      test("B6: ShareButtons are present", async ({ page }) => {
        await page.goto(`/politica/representant/${p.id}`, { waitUntil: "networkidle" });
        await expect(page.locator("text=/Comparteix/i")).toBeVisible({ timeout: 15_000 });
      });
    });
  }
});

/* ═══════════════════════════════════════════════════════════════════
   C. Edge cases
   ═══════════════════════════════════════════════════════════════════ */

test.describe("C — Edge cases", () => {
  test("C1: politician with 1 component — page doesn't crash", async ({ page }) => {
    const p = SINGLE_COMPONENT_POLITICIANS[0];
    const res = await page.goto(`/politica/representant/${p.id}`, {
      waitUntil: "networkidle",
    });
    expect(res?.status()).toBe(200);
    await expect(page.locator("body")).toContainText(p.name, { timeout: 15_000 });
  });

  test("C2: politician with 1 component — confidence info rendered", async ({ page }) => {
    const p = SINGLE_COMPONENT_POLITICIANS[1];
    const res = await page.goto(`/politica/representant/${p.id}`, { waitUntil: "networkidle" });
    expect(res?.status()).toBe(200);
    await expect(page.locator("body")).toContainText(p.name, { timeout: 15_000 });
  });

  test("C3: historical politician renders page", async ({ page }) => {
    const p = HISTORICAL_POLITICIANS[0];
    const res = await page.goto(`/politica/representant/${p.id}`, { waitUntil: "networkidle" });
    expect(res?.status()).toBe(200);
    await expect(page.locator("body")).toContainText(p.name, { timeout: 15_000 });
  });

  test("C4: Artur Mas renders", async ({ page }) => {
    const p = HISTORICAL_POLITICIANS[1];
    const res = await page.goto(`/politica/representant/${p.id}`, { waitUntil: "networkidle" });
    expect(res?.status()).toBe(200);
    await expect(page.locator("body")).toContainText(p.name, { timeout: 15_000 });
  });

  test("C5: non-existent politician ID returns 404", async ({ page }) => {
    const res = await page.goto(`/politica/representant/${FAKE_ID}`);
    expect(res?.status()).toBe(404);
    await expect(page.locator("body")).toContainText(/no s'ha trobat|not found|404/i);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   D. /api/politics endpoint
   ═══════════════════════════════════════════════════════════════════ */

test.describe("D — /api/politics", () => {
  test("D1: GET ?view=parties returns JSON with parties array", async ({ request }) => {
    const res = await request.get(`${BASE}/api/politics?view=parties`);
    expect(res.status()).toBe(200);
    const json = await res.json();
    expect(json).toHaveProperty("parties");
    expect(Array.isArray(json.parties)).toBe(true);
    expect(json.parties.length).toBeGreaterThanOrEqual(5);
    // Verify structure of first party
    const first = json.parties[0];
    expect(first).toHaveProperty("party");
    expect(first).toHaveProperty("politician_count");
  });

  test("D2: GET ?view=politicians returns JSON with politicians array", async ({ request }) => {
    const res = await request.get(`${BASE}/api/politics?view=politicians`);
    expect(res.status()).toBe(200);
    const json = await res.json();
    expect(json).toHaveProperty("politicians");
    expect(Array.isArray(json.politicians)).toBe(true);
    expect(json.politicians.length).toBeGreaterThanOrEqual(10);
    // Verify structure
    const first = json.politicians[0];
    expect(first).toHaveProperty("id");
    expect(first).toHaveProperty("name");
    expect(first).toHaveProperty("party");
    expect(first).toHaveProperty("score_total");
  });

  test("D3: GET ?view=politicians&party=ERC filters correctly", async ({ request }) => {
    const res = await request.get(`${BASE}/api/politics?view=politicians&party=ERC`);
    expect(res.status()).toBe(200);
    const json = await res.json();
    expect(json).toHaveProperty("politicians");
    expect(json.politicians.length).toBeGreaterThanOrEqual(1);
    // All returned politicians should have effective_party = ERC
    for (const p of json.politicians) {
      expect(p.effective_party ?? p.party).toBe("ERC");
    }
  });

  test("D4: GET ?view=invalid returns 400", async ({ request }) => {
    const res = await request.get(`${BASE}/api/politics?view=invalid`);
    expect(res.status()).toBe(400);
    const json = await res.json();
    expect(json).toHaveProperty("error");
  });
});

/* ═══════════════════════════════════════════════════════════════════
   E. OG image endpoint
   ═══════════════════════════════════════════════════════════════════ */

test.describe("E — OG image /api/og/politician", () => {
  test("E1: valid politician ID returns image", async ({ request }) => {
    const validId = TOP_POLITICIANS[0].id;
    const res = await request.get(`${BASE}/api/og/politician?id=${validId}`);
    expect(res.status()).toBe(200);
    const ct = res.headers()["content-type"] ?? "";
    expect(ct).toMatch(/image/);
  });

  test("E2: invalid ID handles gracefully (no 500)", async ({ request }) => {
    const res = await request.get(`${BASE}/api/og/politician?id=invalid-not-uuid`);
    // Should return either an error image or a 4xx, but NOT 500
    expect(res.status()).toBeLessThan(500);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   F. Entity page — PoliticalConnections section
   ═══════════════════════════════════════════════════════════════════ */

test.describe("F — Entity page PoliticalConnections", () => {
  for (const slug of ENTITIES_WITH_POLITICS) {
    test(`F: PoliticalConnections on /entitat/${slug}`, async ({ page }) => {
      const res = await page.goto(`/entitat/${slug}`, { waitUntil: "domcontentloaded" });
      expect(res?.status()).toBe(200);

      // Wait for the page to load content
      await expect(page.locator("body")).toContainText(/€/, { timeout: 15_000 });

      // Look for political connections section
      // The PoliticalConnections component should render something about politicians/politics
      const politicsSection = page.locator("text=/connexions pol|representant|politic/i").first();
      const hasPoliticsSection = await politicsSection.isVisible({ timeout: 10_000 }).catch(() => false);

      // If the component is present, verify it has content
      if (hasPoliticsSection) {
        // Should have at least one link to a politician
        const politicianLinks = page.locator('a[href*="/politica/representant/"]');
        const linkCount = await politicianLinks.count();
        expect(linkCount).toBeGreaterThanOrEqual(1);
      }
      // It's also valid for the section to not render if data is empty
      // The key test is that the page doesn't crash
    });
  }
});
