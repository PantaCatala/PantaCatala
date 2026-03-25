import { chromium } from "@playwright/test";
import path from "path";

// playwright-core is bundled with @playwright/test
const BASE = "http://localhost:3099";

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

async function main() {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 375, height: 667 },
    deviceScaleFactor: 2,
  });

  for (const p of pages) {
    console.log(`Capturing ${p.name}...`);
    const page = await context.newPage();
    try {
      await page.goto(BASE + p.url, { waitUntil: "networkidle", timeout: 30000 });
      await page.waitForTimeout(2000);
      await page.screenshot({ path: `/tmp/mobile-${p.name}-top.png`, fullPage: false });
      await page.screenshot({ path: `/tmp/mobile-${p.name}-full.png`, fullPage: true });
      console.log(`  Done: ${p.name}`);
    } catch (e) {
      console.log(`  Error on ${p.name}: ${e.message}`);
    }
    await page.close();
  }

  // Hamburger menu
  console.log("Capturing hamburger menu...");
  const menuPage = await context.newPage();
  await menuPage.goto(BASE + "/", { waitUntil: "networkidle", timeout: 30000 });
  await menuPage.waitForTimeout(1000);
  const hamburger = menuPage.getByLabel("Obrir menu");
  if (await hamburger.isVisible()) {
    await hamburger.click();
    await menuPage.waitForTimeout(800);
  }
  await menuPage.screenshot({ path: "/tmp/mobile-hamburger-menu.png", fullPage: false });
  await menuPage.close();

  // Entity grants section
  console.log("Capturing entity grants...");
  const grantsPage = await context.newPage();
  await grantsPage.goto(BASE + "/entitat/P0801900J", { waitUntil: "networkidle", timeout: 30000 });
  await grantsPage.waitForTimeout(2000);
  const section = grantsPage.locator("#subvencions");
  if (await section.isVisible()) {
    await section.scrollIntoViewIfNeeded();
    await grantsPage.waitForTimeout(500);
  }
  await grantsPage.screenshot({ path: "/tmp/mobile-entity-grants.png", fullPage: false });
  await grantsPage.close();

  // Horizontal overflow check
  console.log("\n--- Horizontal Overflow Check ---");
  for (const p of pages) {
    const page = await context.newPage();
    try {
      await page.goto(BASE + p.url, { waitUntil: "networkidle", timeout: 30000 });
      await page.waitForTimeout(2000);
      const scrollWidth = await page.evaluate(() => document.body.scrollWidth);
      const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
      const overflow = scrollWidth > clientWidth;
      console.log(`  ${p.name}: scrollWidth=${scrollWidth}, clientWidth=${clientWidth} ${overflow ? "OVERFLOW" : "OK"}`);
    } catch (e) {
      console.log(`  ${p.name}: Error - ${e.message}`);
    }
    await page.close();
  }

  // Touch target sizes on ranking page
  console.log("\n--- Touch Target Size Check (subvencions) ---");
  const touchPage = await context.newPage();
  await touchPage.goto(BASE + "/subvencions", { waitUntil: "networkidle", timeout: 30000 });
  await touchPage.waitForTimeout(2000);
  const smallButtons = await touchPage.evaluate(() => {
    const buttons = document.querySelectorAll("button, a");
    const small = [];
    buttons.forEach((btn) => {
      const rect = btn.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && (rect.height < 44 || rect.width < 44)) {
        const text = btn.innerText?.trim().slice(0, 30) || btn.getAttribute("aria-label") || "unknown";
        small.push(`${text} (${Math.round(rect.width)}x${Math.round(rect.height)})`);
      }
    });
    return small.slice(0, 20);
  });
  console.log("  Small touch targets:", JSON.stringify(smallButtons, null, 2));
  await touchPage.close();

  // Font sizes check
  console.log("\n--- Font Size Check (homepage) ---");
  const fontPage = await context.newPage();
  await fontPage.goto(BASE + "/", { waitUntil: "networkidle", timeout: 30000 });
  await fontPage.waitForTimeout(2000);
  const smallText = await fontPage.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const small = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const el = node.parentElement;
      if (!el) continue;
      const style = window.getComputedStyle(el);
      const fontSize = parseFloat(style.fontSize);
      if (fontSize < 12 && node.textContent?.trim()) {
        small.push(`"${node.textContent.trim().slice(0, 40)}" -> ${fontSize}px`);
      }
    }
    return [...new Set(small)].slice(0, 15);
  });
  console.log("  Text below 12px on homepage:", JSON.stringify(smallText, null, 2));
  await fontPage.close();

  // Font sizes on entity page
  console.log("\n--- Font Size Check (entity) ---");
  const fontPage2 = await context.newPage();
  await fontPage2.goto(BASE + "/entitat/P0801900J", { waitUntil: "networkidle", timeout: 30000 });
  await fontPage2.waitForTimeout(2000);
  const smallText2 = await fontPage2.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const small = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const el = node.parentElement;
      if (!el) continue;
      const style = window.getComputedStyle(el);
      const fontSize = parseFloat(style.fontSize);
      if (fontSize < 12 && node.textContent?.trim()) {
        small.push(`"${node.textContent.trim().slice(0, 40)}" -> ${fontSize}px`);
      }
    }
    return [...new Set(small)].slice(0, 20);
  });
  console.log("  Text below 12px on entity:", JSON.stringify(smallText2, null, 2));
  await fontPage2.close();

  // Touch targets on entity page
  console.log("\n--- Touch Target Size Check (entity) ---");
  const touchPage2 = await context.newPage();
  await touchPage2.goto(BASE + "/entitat/P0801900J", { waitUntil: "networkidle", timeout: 30000 });
  await touchPage2.waitForTimeout(2000);
  const smallButtons2 = await touchPage2.evaluate(() => {
    const buttons = document.querySelectorAll("button, a");
    const small = [];
    buttons.forEach((btn) => {
      const rect = btn.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && (rect.height < 44 || rect.width < 44)) {
        const text = btn.innerText?.trim().slice(0, 30) || btn.getAttribute("aria-label") || "unknown";
        small.push(`${text} (${Math.round(rect.width)}x${Math.round(rect.height)})`);
      }
    });
    return small.slice(0, 20);
  });
  console.log("  Small touch targets:", JSON.stringify(smallButtons2, null, 2));
  await touchPage2.close();

  await browser.close();
  console.log("\nDone! Screenshots saved to /tmp/mobile-*.png");
}

main().catch(console.error);
