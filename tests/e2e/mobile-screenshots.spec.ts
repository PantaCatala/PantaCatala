import { test } from "@playwright/test";

test.use({ viewport: { width: 375, height: 667 } });

const pages = [
  { name: "homepage", url: "/" },
  { name: "subvencions", url: "/subvencions" },
  { name: "contractes", url: "/contractes" },
  { name: "entity-ajuntament", url: "/entitat/P0801900J" },
  { name: "metodologia", url: "/metodologia" },
  { name: "suggeriments", url: "/suggeriments" },
  { name: "xarxa", url: "/xarxa" },
  { name: "avis-legal", url: "/avis-legal" },
];

for (const p of pages) {
  test(`screenshot ${p.name} - top`, async ({ page }) => {
    await page.goto(p.url, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `/tmp/mobile-${p.name}-top.png`, fullPage: false });
  });

  test(`screenshot ${p.name} - full`, async ({ page }) => {
    await page.goto(p.url, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `/tmp/mobile-${p.name}-full.png`, fullPage: true });
  });
}

test("screenshot hamburger menu open", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle", timeout: 30000 });
  await page.waitForTimeout(1000);
  const hamburger = page.getByLabel("Obrir menu");
  if (await hamburger.isVisible()) {
    await hamburger.click();
    await page.waitForTimeout(800);
  }
  await page.screenshot({ path: "/tmp/mobile-hamburger-menu.png", fullPage: false });
});

test("screenshot entity grants section", async ({ page }) => {
  await page.goto("/entitat/P0801900J", { waitUntil: "networkidle", timeout: 30000 });
  await page.waitForTimeout(2000);
  const section = page.locator("#subvencions");
  if (await section.isVisible()) {
    await section.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
  }
  await page.screenshot({ path: "/tmp/mobile-entity-grants.png", fullPage: false });
});

test("screenshot entity contracts section", async ({ page }) => {
  await page.goto("/entitat/P0801900J", { waitUntil: "networkidle", timeout: 30000 });
  await page.waitForTimeout(2000);
  const btn = page.locator("button", { hasText: "Registre de contractes" });
  if (await btn.isVisible()) {
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await page.waitForTimeout(1500);
  }
  await page.screenshot({ path: "/tmp/mobile-entity-contracts.png", fullPage: false });
});
