import { chromium } from "playwright";
import { mkdirSync } from "fs";

const SECTIONS = [
  { testId: "budget-donut-chart", filename: "ss_donut" },
  { testId: "budget-ranking-table", filename: "ss_ranking" },
  { testId: "income-donut-chart", filename: "ss_ingressos" },
  { testId: "fiscal-deficit-chart", filename: "ss_deficit" },
];

const OUTPUT_DIR = "internal/marketing/promo-assets";

async function main() {
  mkdirSync(OUTPUT_DIR, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();

  console.log("Loading /pressupostos...");
  await page.goto("http://localhost:3000/pressupostos", {
    waitUntil: "networkidle",
    timeout: 30_000,
  });
  await page.waitForTimeout(3000); // Wait for chart animations

  for (const section of SECTIONS) {
    const el = page.getByTestId(section.testId);
    await el.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await el.screenshot({
      path: `${OUTPUT_DIR}/${section.filename}.png`,
      scale: "device",
    });
    console.log(`Captured: ${OUTPUT_DIR}/${section.filename}.png`);
  }

  await browser.close();
  console.log("\nDone! Copy screenshots to promo-video/public/screenshots/");
}

main().catch(console.error);
