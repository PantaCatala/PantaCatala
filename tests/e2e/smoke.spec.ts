import { test, expect } from "@playwright/test";

test.describe("Homepage", () => {
  test("loads and shows key elements", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/menjometre/i);
    // Header nav should be visible
    await expect(page.getByRole("navigation")).toBeVisible();
    // Should show stats (total amount, entities, grants)
    await expect(page.locator("body")).toContainText(/€/);
  });

  test("search autocomplete is present", async ({ page }) => {
    await page.goto("/");
    const search = page.getByPlaceholder(/empresa|fundacio|associacio/i);
    await expect(search).toBeVisible();
  });

  test("top entities table loads", async ({ page }) => {
    await page.goto("/");
    // Should have at least one entity link in the top list
    const entityLinks = page.locator('a[href*="/entity/"]');
    await expect(entityLinks.first()).toBeVisible({ timeout: 10_000 });
  });
});

test.describe("Ranking page", () => {
  test("loads entity list", async ({ page }) => {
    await page.goto("/ranking");
    await expect(page.locator("body")).toContainText(/menjometre/i);
    const rows = page.locator('a[href*="/entity/"]');
    await expect(rows.first()).toBeVisible({ timeout: 10_000 });
  });
});

test.describe("Entity detail page", () => {
  test("loads an entity via ranking link", async ({ page }) => {
    await page.goto("/ranking");
    const firstEntity = page.locator('a[href*="/entity/"]').first();
    await expect(firstEntity).toBeVisible({ timeout: 10_000 });
    await firstEntity.click();
    await expect(page).toHaveURL(/\/entity\//);
    // Should show grant data
    await expect(page.locator("body")).toContainText(/€/);
  });
});

test.describe("Methodology page", () => {
  test("loads", async ({ page }) => {
    await page.goto("/methodology");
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

test.describe("Navigation", () => {
  test("header links work", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation");
    // Check ranking link
    const rankingLink = nav.locator('a[href*="ranking"]').first();
    if (await rankingLink.isVisible()) {
      await rankingLink.click();
      await expect(page).toHaveURL(/ranking/);
    }
  });
});
