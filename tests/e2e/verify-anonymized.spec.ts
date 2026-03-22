import { test, expect } from "@playwright/test";

const BASE = process.env.BASE_URL || "http://localhost:3222";

// Known persons that MUST NOT appear
const PERSON_NAMES = [
  "CATHERINE ANDREA PIZARRO",
  "NEMESIO MARCELO HUERTA",
  "CAMILA ANDREA ALIAGA",
  "EVA MARIA GUERRA MUNOZ",
  "ELISA LAURA TORRES PASTOR",
  "CASTELLA MONRAS SANDRA",
  "DAVID PARCERISA UNGE",
  "MERINO BLAZQUEZ",
];

// Known companies that MUST appear
const COMPANY_NAMES = ["FCC", "ENDESA", "URBASER", "ALSTOM", "INDRA"];

test("subvencions: no entities under 1000€", async ({ page }) => {
  await page.goto(`${BASE}/subvencions?sort=total_amount&order=asc&page=1`);
  await page.waitForSelector("table");
  const content = await page.textContent("table") ?? "";
  expect(content).not.toContain("50.00");
  expect(content).not.toContain("49.88");
  expect(content).not.toContain("***");
});

test("subvencions: no known person names", async ({ page }) => {
  await page.goto(`${BASE}/subvencions?sort=total_amount&order=asc&page=1`);
  await page.waitForSelector("table");
  const content = await page.textContent("table") ?? "";
  for (const name of PERSON_NAMES) {
    expect(content).not.toContain(name);
  }
});

test("subvencions: search for person returns no results", async ({ page }) => {
  await page.goto(`${BASE}/subvencions?q=PIZARRO+VALENZUELA`);
  await page.waitForTimeout(1000);
  const content = await page.textContent("table") ?? "";
  expect(content).toContain("Cap resultat");
});

test("subvencions: top entities visible", async ({ page }) => {
  await page.goto(`${BASE}/subvencions`);
  await page.waitForSelector("table");
  const rows = await page.locator("table tbody tr").count();
  expect(rows).toBeGreaterThan(10);
});

test("contractes: no entities under 1000€", async ({ page }) => {
  await page.goto(`${BASE}/contractes?sort=total_contract_amount&order=asc&page=1`);
  await page.waitForSelector("table");
  const content = await page.textContent("table") ?? "";
  expect(content).not.toContain("0.01");
  expect(content).not.toContain("3.01");
  expect(content).not.toContain("***");
});

test("contractes: no known person names", async ({ page }) => {
  await page.goto(`${BASE}/contractes?sort=total_contract_amount&order=asc&page=1`);
  await page.waitForSelector("table");
  const content = await page.textContent("table") ?? "";
  for (const name of PERSON_NAMES) {
    expect(content).not.toContain(name);
  }
});

test("contractes: major companies visible", async ({ page }) => {
  await page.goto(`${BASE}/contractes`);
  await page.waitForSelector("table");
  const content = await page.textContent("table") ?? "";
  for (const company of COMPANY_NAMES) {
    expect(content.toUpperCase()).toContain(company);
  }
});

test("search: person returns no entity results", async ({ page }) => {
  const res = await page.request.get(`${BASE}/api/search?q=MERINO+BLAZQUEZ`);
  const results = await res.json();
  const entities = results.filter((r: { type: string }) => r.type === "entity");
  expect(entities.length).toBe(0);
});

test("search: company returns results", async ({ page }) => {
  const res = await page.request.get(`${BASE}/api/search?q=ALSTOM`);
  const results = await res.json();
  const entities = results.filter((r: { type: string }) => r.type === "entity");
  expect(entities.length).toBeGreaterThan(0);
});

test("entity page: ALSTOM accessible", async ({ page }) => {
  await page.goto(`${BASE}/entitat/alstom-transporte`);
  await page.waitForSelector("h1, h2");
  const content = await page.textContent("body") ?? "";
  expect(content).toContain("ALSTOM");
});
