import { test } from "@playwright/test";

test("politica carrecs - verify anys-carrec metric", async ({ page }) => {
  await page.goto("/politica?vista=carrecs");
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: "internal/screenshots/politica-carrecs.png", fullPage: true });
  
  const headers = await page.locator("thead th").allTextContents();
  console.log("HEADERS:", JSON.stringify(headers));
  
  const rows = await page.locator("tbody tr").all();
  for (const row of rows.slice(0, 8)) {
    console.log("ROW:", (await row.textContent())?.trim().replace(/\s+/g, " ").slice(0, 180));
  }
});
