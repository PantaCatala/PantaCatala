import { test, expect } from "@playwright/test";

const BASE = "http://localhost:3000";

test("no persons with *** in name appear on subvencions ranking", async ({ page }) => {
  await page.goto(`${BASE}/subvencions?sort=total_amount&order=asc&page=1`);
  await page.waitForSelector("table");
  const content = await page.textContent("table");
  expect(content).not.toContain("***");
});

test("no persons with *** in name appear on subvencions last page", async ({ page }) => {
  // Check last pages where small amounts would appear
  await page.goto(`${BASE}/subvencions?sort=total_amount&order=asc&page=2`);
  await page.waitForSelector("table");
  const content = await page.textContent("table");
  expect(content).not.toContain("***");
});

test("no persons with *** in name appear on contractes ranking", async ({ page }) => {
  await page.goto(`${BASE}/contractes?sort=total_contract_amount&order=asc&page=1`);
  await page.waitForSelector("table");
  const content = await page.textContent("table");
  expect(content).not.toContain("***");
});

test("search does not return anonymized persons", async ({ page }) => {
  await page.goto(`${BASE}/subvencions?q=MERINO+BLAZQUEZ`);
  await page.waitForTimeout(1000);
  const tableContent = await page.textContent("table") ?? "";
  expect(tableContent).not.toContain("***");
  // "Cap resultat" confirms the person was filtered out
  expect(tableContent).toContain("Cap resultat");
});

test("subvencions page loads and shows entities", async ({ page }) => {
  await page.goto(`${BASE}/subvencions`);
  await page.waitForSelector("table");
  const rows = await page.locator("table tbody tr").count();
  expect(rows).toBeGreaterThan(0);
  // Take screenshot for visual verification
  await page.screenshot({ path: "/tmp/subvencions-ranking.png", fullPage: false });
});

test("contractes page loads and shows entities", async ({ page }) => {
  await page.goto(`${BASE}/contractes`);
  await page.waitForSelector("table");
  const rows = await page.locator("table tbody tr").count();
  expect(rows).toBeGreaterThan(0);
  await page.screenshot({ path: "/tmp/contractes-ranking.png", fullPage: false });
});
