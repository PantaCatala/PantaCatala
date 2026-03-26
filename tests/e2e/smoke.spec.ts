import { test, expect } from "@playwright/test";

test.describe("Homepage", () => {
  test("loads and shows key elements", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/menj.metre/i);
    await expect(page.getByRole("navigation")).toBeVisible();
    await expect(page.locator("body")).toContainText(/€/, { timeout: 15_000 });
  });

  test("search autocomplete is present", async ({ page }) => {
    await page.goto("/");
    const search = page.locator('input[placeholder*="empresa"], input[placeholder*="entitat"]');
    await expect(search.first()).toBeVisible({ timeout: 10_000 });
  });

  test("top entities table loads", async ({ page }) => {
    await page.goto("/");
    const entityLinks = page.locator('a[href*="/entitat/"]');
    await expect(entityLinks.first()).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("Subvencions page", () => {
  test("loads entity list", async ({ page }) => {
    await page.goto("/subvencions");
    await expect(page.locator("body")).toContainText(/entitat/i, { timeout: 10_000 });
    const rows = page.locator('a[href*="/entitat/"]');
    await expect(rows.first()).toBeVisible({ timeout: 10_000 });
  });
});

test.describe("Contractes page", () => {
  test("loads contract ranking", async ({ page }) => {
    await page.goto("/contractes");
    await expect(page.locator("h1")).toContainText(/contractes/i, { timeout: 10_000 });
  });
});

test.describe("Pressupostos page", () => {
  test("loads budget ranking with data", async ({ page }) => {
    await page.goto("/pressupostos");
    await expect(page.locator("h1")).toContainText(/pressupostos/i, { timeout: 10_000 });
    await expect(page.locator("table tbody tr, .glass.p-4").first()).toBeVisible({ timeout: 10_000 });
  });
});

test.describe("Entity detail page", () => {
  test("loads an entity via subvencions link", async ({ page }) => {
    await page.goto("/subvencions");
    const firstEntity = page.locator('a[href*="/entitat/"]').first();
    await expect(firstEntity).toBeVisible({ timeout: 10_000 });
    await firstEntity.click();
    await expect(page).toHaveURL(/\/entitat\//, { timeout: 10_000 });
    await expect(page.locator("body")).toContainText(/€/);
  });
});

test.describe("Metodologia page", () => {
  test("loads", async ({ page }) => {
    await page.goto("/metodologia");
    await expect(page.locator("body")).toContainText(/metodologia|methodology|scoring/i);
  });
});

test.describe("Xarxa page", () => {
  test("loads", async ({ page }) => {
    await page.goto("/xarxa");
    await expect(page.locator("body")).toContainText(/xarxa|network/i);
  });
});

test.describe("404 page", () => {
  test("shows not found for invalid route", async ({ page }) => {
    await page.goto("/this-does-not-exist");
    await expect(page.locator("body")).toContainText(/no s'ha trobat|not found|404/i);
  });
});

test.describe("Redirects", () => {
  test("old /ranking redirects to /subvencions", async ({ page }) => {
    await page.goto("/ranking");
    await page.waitForURL("**/subvencions**", { timeout: 10_000 });
  });

  test("old /methodology redirects to /metodologia", async ({ page }) => {
    await page.goto("/methodology");
    await page.waitForURL("**/metodologia**", { timeout: 10_000 });
  });
});

test.describe("Navigation", () => {
  test("header links work", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation");
    const subvLink = nav.locator('a[href*="subvencions"]').first();
    if (await subvLink.isVisible()) {
      await subvLink.click();
      await expect(page).toHaveURL(/subvencions/);
    }
  });
});
