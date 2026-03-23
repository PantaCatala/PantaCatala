import { chromium } from "@playwright/test";

async function main() {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  
  const pages = [
    { url: "http://localhost:3001/politics", name: "politics-main" },
    { url: "http://localhost:3001/politics/partit/PSC", name: "politics-psc" },
    { url: "http://localhost:3001/politics/partit/ERC", name: "politics-erc" },
    { url: "http://localhost:3001/politics/representant/949e89a9-21a1-4e0a-ada0-11b2e696951c", name: "politics-aragones" },
  ];

  for (const p of pages) {
    console.log(`Screenshotting ${p.name}...`);
    const page = await context.newPage();
    await page.goto(p.url, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `/tmp/${p.name}.png`, fullPage: true });
    console.log(`Done: /tmp/${p.name}.png`);
    await page.close();
  }

  await browser.close();
}

main().catch(console.error);
