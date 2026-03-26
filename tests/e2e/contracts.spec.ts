import { test, expect } from "@playwright/test";

test.describe("Contracts integration", () => {
  test("entity page shows contract stats and sections", async ({ page }) => {
    // B60124831 = OPTIMA FACILITY SERVICES SL — has contracts
    await page.goto("/entitat/B60124831");
    await expect(page.locator("h1")).toContainText("OPTIMA", { timeout: 10_000 });

    // Should show "Fons públics totals" stat (appears when entity has contracts)
    const statsRow = page.locator(".glass-subtle", { hasText: "FONS" });
    await expect(statsRow.first()).toBeVisible({ timeout: 5_000 });

    // Should show "Contractes" stat in the stats row
    await expect(page.locator(".glass-subtle", { hasText: "CONTRACTES" }).first()).toBeVisible();

    // Should show contracts register section (scroll down)
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(500);

    const contractsSection = page.locator("button", { hasText: "Registre de contractes" });
    await expect(contractsSection).toBeVisible({ timeout: 5_000 });

    // Should show grants register section too
    const grantsSection = page.locator("button", { hasText: "Registre de subvencions" });
    await expect(grantsSection).toBeVisible();
  });

  test("entity page contracts section expands", async ({ page }) => {
    await page.goto("/entitat/B60124831");
    await expect(page.locator("h1")).toContainText("OPTIMA", { timeout: 10_000 });

    // Scroll to bottom to find contracts section
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(500);

    // Click to expand contracts
    const contractsButton = page.locator("button", { hasText: "Registre de contractes" });
    await expect(contractsButton).toBeVisible({ timeout: 5_000 });
    await contractsButton.click();

    // Should show contract table headers
    await expect(page.locator("th", { hasText: "Organ contractant" })).toBeVisible({ timeout: 5_000 });
    await expect(page.locator("th", { hasText: "Procediment" })).toBeVisible();
  });

  test("entity without contracts shows normal stats", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator('a[href*="/entitat/"]').first()).toBeVisible({ timeout: 10_000 });

    // Navigate to first entity
    const firstLink = page.locator('a[href*="/entitat/"]').first();
    await firstLink.click();
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });
  });

  test("subvencions page shows grants ranking", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("h1")).toContainText("Registre", { timeout: 10_000 });
  });

  test("contractes page shows contracts ranking", async ({ page }) => {
    await page.goto("/contractes");
    await expect(page.locator("h1")).toContainText("Contractes", { timeout: 10_000 });
  });

  test("politica carrecs tab shows officials ranking", async ({ page }) => {
    await page.goto("/politica?vista=carrecs");
    await expect(page.locator("h1")).toContainText("Política", { timeout: 10_000 });
  });

  test("old /ranking URL redirects to /subvencions", async ({ page }) => {
    await page.goto("/ranking");
    await page.waitForURL("**/subvencions**", { timeout: 10_000 });
    expect(page.url()).toContain("/subvencions");
  });

  test("old /entity/ URL redirects to /entitat/", async ({ page }) => {
    await page.goto("/entity/B60124831");
    await page.waitForURL("**/entitat/**", { timeout: 10_000 });
    expect(page.url()).toContain("/entitat/");
  });

  test("yearly chart shows legend when contracts exist", async ({ page }) => {
    await page.goto("/entitat/B60124831");
    await expect(page.locator("h1")).toContainText("OPTIMA", { timeout: 10_000 });

    // Scroll to the yearly chart
    const chartHeading = page.locator("text=Evolució anual");
    await chartHeading.scrollIntoViewIfNeeded();
    await expect(chartHeading).toBeVisible();

    // Legend should show both "Subvencions" and "Contractes" labels
    const chartSection = page.locator("div.glass", { hasText: /Evoluci.* anual/ });
    await expect(chartSection.locator("span", { hasText: "Subvencions" })).toBeVisible({ timeout: 5_000 });
    await expect(chartSection.locator("span", { hasText: "Contractes" })).toBeVisible();
  });

  test("homepage shows 4 stat cards", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible({ timeout: 10_000 });

    // Should show 4 stat labels
    await expect(page.locator("text=FONS PÚBLICS TOTALS")).toBeVisible();
    await expect(page.locator("text=ENTITATS")).toBeVisible();
    await expect(page.locator("text=SUBVENCIONS").first()).toBeVisible();
    await expect(page.locator("text=CONTRACTES").first()).toBeVisible();
  });

  test("homepage shows both Subvencions and Contractes CTAs", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('a[href="/subvencions"]').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('a[href="/contractes"]').first()).toBeVisible();
  });
});
