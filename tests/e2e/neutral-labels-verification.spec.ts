import { test, expect } from "@playwright/test";

// Politician with high score + years >= 8 (Polític de carrera)
const CAREER_POLITICIAN_ID = "75de2f0d-cb1e-4a38-9b6f-9cb80c531139"; // Albert Batet, 10.36 yrs
// Politician with years < 5 (no Polític de carrera tag)
const SHORT_CAREER_POLITICIAN_ID = "e02fac91-7e79-45e5-bb55-bc363eaf3d19"; // Mireia Borrell Porta, 1.67 yrs
// Politician with high opacity score
const HIGH_OPACITY_POLITICIAN_ID = "55e87e48-40b1-49dd-8ff7-27be599ce6d3"; // Ana Balsera, opacity 100

// ============================================================
// A — Politician detail: neutral label renames
// ============================================================
test.describe("A — Neutral label renames on politician page", () => {
  test("A1: Hero metrics use new labels", async ({ page }) => {
    await page.goto(`/politica/representant/${CAREER_POLITICIAN_ID}`);
    const body = await page.textContent("body");

    // New labels present
    expect(body).toContain("Var. Patrimonial");
    expect(body).toContain("Vincles Empr.");
    expect(body).toContain("Compl. Decl.");

    // Old labels absent from body
    expect(body).not.toContain("Efecte Càrrec");
    expect(body).not.toContain("Xarxa de Control");
  });

  test("A2: Score breakdown uses new labels", async ({ page }) => {
    await page.goto(`/politica/representant/${CAREER_POLITICIAN_ID}`);
    const body = await page.textContent("body");

    expect(body).toContain("Variació Patrimonial");
    expect(body).toContain("Vincles Empresarials");
    expect(body).toContain("Completesa Declarativa");

    expect(body).not.toContain("Xarxa d'Influència");
  });

  test("A3: Share card has data sources footer", async ({ page }) => {
    await page.goto(`/politica/representant/${CAREER_POLITICIAN_ID}`);
    const body = await page.textContent("body");

    expect(body).toContain("Dades públiques oficials");
    expect(body).toContain("BORME");
    expect(body).toContain("Portal de Transparència");
    // Old share card footer gone
    expect(body).not.toContain("Fitxa pública de càrrec electe");
    // Old abbreviated component labels gone from share card
    expect(body).not.toContain("Ef.Càrr.");
  });

  test("A4: Polític de carrera tag appears for >= 8 years", async ({ page }) => {
    await page.goto(`/politica/representant/${CAREER_POLITICIAN_ID}`);
    await expect(page.locator("text=Polític de carrera")).toBeVisible();
  });

  test("A5: Polític de carrera tag absent for < 8 years", async ({ page }) => {
    await page.goto(`/politica/representant/${SHORT_CAREER_POLITICIAN_ID}`);
    await expect(page.locator("text=Polític de carrera")).not.toBeVisible();
  });
});

// ============================================================
// B — Party page: neutral labels
// ============================================================
test.describe("B — Neutral labels on party page", () => {
  test("B1: Party detail uses new dimension labels", async ({ page }) => {
    await page.goto("/politica/partit/PSC");
    const body = await page.textContent("body");

    expect(body).toContain("Permanència");
    expect(body).toContain("Variació Patrimonial");
    expect(body).toContain("Completesa Declarativa");

    expect(body).not.toContain("Professionalització");
    expect(body).not.toContain("Efecte Càrrec");
  });

  test("B2: Party detail short labels are new", async ({ page }) => {
    await page.goto("/politica/partit/PSC");
    const body = await page.textContent("body");

    expect(body).toContain("Perm.");
    expect(body).toContain("Var.Pat.");
    // "Compl." appears in "Completesa" too, so just check the short label context
    expect(body).not.toContain("Ef.Càr.");
    expect(body).not.toContain("Incomp.");
  });
});

// ============================================================
// C — Party ranking: neutral short labels
// ============================================================
test.describe("C — Neutral labels on party ranking", () => {
  test("C1: Expanded party card has new short labels", async ({ page }) => {
    await page.goto("/politica");
    // Wait for client hydration
    await page.waitForTimeout(1000);
    // Click the first party card (which has cursor-pointer)
    const cards = page.locator("div.cursor-pointer");
    const cardCount = await cards.count();
    expect(cardCount).toBeGreaterThan(0);
    await cards.first().click();
    await page.waitForTimeout(500);
    const body = await page.textContent("body");

    expect(body).toContain("Perm.");
    expect(body).toContain("Var.Pat.");
    expect(body).not.toContain("Ef.Càr.");
    expect(body).not.toContain("Incomp.");
  });
});

// ============================================================
// D — Trace text improvements
// ============================================================
test.describe("D — Trace text context", () => {
  test("D1: No-vincles trace text mentions BORME + Registre Mercantil", async ({ page }) => {
    await page.goto(`/politica/representant/${SHORT_CAREER_POLITICIAN_ID}`);
    // Open all trace details
    const veureLinks = page.locator("text=Veure dades ▸");
    const count = await veureLinks.count();
    for (let i = 0; i < count; i++) {
      await veureLinks.nth(i).click();
    }
    const body = await page.textContent("body");
    if (body?.includes("Cap vincle privat")) {
      expect(body).toContain("BORME (Registre Mercantil)");
      expect(body).toContain("coincidència de nom complet");
    }
  });
});

// ============================================================
// E — Narrative text neutrality
// ============================================================
test.describe("E — Narrative neutrality", () => {
  test("E1: High opacity narrative says 'poques categories' not 'incompleta'", async ({ page }) => {
    await page.goto(`/politica/representant/${HIGH_OPACITY_POLITICIAN_ID}`);
    const body = await page.textContent("body");
    if (body?.includes("categories informades") || body?.includes("incompleta")) {
      expect(body).toContain("poques categories informades");
      expect(body).not.toContain("Declaració patrimonial incompleta");
    }
  });
});

// ============================================================
// F — Banned strings check (comprehensive)
// ============================================================
test.describe("F — No old labels anywhere", () => {
  test("F1: Politician page has no banned old labels", async ({ page }) => {
    await page.goto(`/politica/representant/${CAREER_POLITICIAN_ID}`);
    const body = await page.textContent("body");
    // These specific scoring component names should NOT appear
    expect(body).not.toContain("Efecte Càrrec");
    expect(body).not.toContain("Xarxa de Control");
    expect(body).not.toContain("Xarxa d'Influència");
    expect(body).not.toContain("Ef.Càrr.");
    expect(body).not.toContain("Ef.Carr.");
  });

  test("F2: Party page has no banned old labels", async ({ page }) => {
    await page.goto("/politica/partit/PSC");
    const body = await page.textContent("body");
    expect(body).not.toContain("Professionalització");
    expect(body).not.toContain("Efecte Càrrec");
    expect(body).not.toContain("Incompletesa");
    expect(body).not.toContain("Ef.Càr.");
  });
});
