/**
 * Generate web assets (favicon, apple-touch-icon, logo SVGs) using Playwright.
 * These go into public/ and src/app/ for the website.
 *
 * Usage: npx tsx scripts/generate-web-assets.ts
 */

import { chromium } from "playwright";
import path from "path";
import fs from "fs";

const PUBLIC_DIR = path.join(process.cwd(), "public");
const APP_DIR = path.join(process.cwd(), "src", "app");

const C = {
  red: "#E8342E",
  dark: "#0C0F14",
};

const FONTS_LINK = `<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,900&display=swap" rel="stylesheet">`;

// Generate the M mark at various sizes via screenshot
async function generatePNGMark(page: any, size: number, outPath: string, opts: { bg?: string; padding?: number } = {}) {
  const bg = opts.bg ?? "transparent";
  const padding = opts.padding ?? 0;
  const innerSize = size - padding * 2;
  const borderRadius = Math.round(innerSize * 0.2);
  const fontSize = Math.round(innerSize * 0.65);

  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<!DOCTYPE html>
<html><head><meta charset="utf-8">${FONTS_LINK}
<style>
* { margin:0; padding:0; box-sizing:border-box; }
body { width:${size}px; height:${size}px; display:flex; align-items:center; justify-content:center; background:${bg}; }
.mark { width:${innerSize}px; height:${innerSize}px; background:${C.red}; border-radius:${borderRadius}px; display:flex; align-items:center; justify-content:center; }
.letter { font-family:'Fraunces',Georgia,serif; font-weight:900; font-size:${fontSize}px; color:white; line-height:1; padding-top:${Math.round(innerSize * 0.03)}px; }
</style></head>
<body><div class="mark"><span class="letter">M</span></div></body></html>`, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  await page.screenshot({ path: outPath, type: "png", omitBackground: bg === "transparent" });
  console.log(`  ✓ ${path.basename(outPath)} (${size}×${size})`);
}

async function main() {
  const browser = await chromium.launch();
  const context = await browser.newContext({ deviceScaleFactor: 1 }); // 1x for exact pixel sizes
  const page = await context.newPage();

  // ── 1. Favicon PNGs (for ICO conversion) ──
  console.log("Generating favicon PNGs...");
  const tmpDir = path.join(process.cwd(), "output", ".tmp-favicons");
  fs.mkdirSync(tmpDir, { recursive: true });

  await generatePNGMark(page, 16, path.join(tmpDir, "favicon-16.png"), { bg: "white", padding: 1 });
  await generatePNGMark(page, 32, path.join(tmpDir, "favicon-32.png"), { bg: "white", padding: 2 });
  await generatePNGMark(page, 48, path.join(tmpDir, "favicon-48.png"), { bg: "white", padding: 3 });

  // ── 2. Apple Touch Icon (180x180, needs solid bg) ──
  console.log("Generating apple-touch-icon...");
  await generatePNGMark(page, 180, path.join(PUBLIC_DIR, "apple-touch-icon.png"), { bg: "white", padding: 16 });

  // ── 3. Web manifest icons (192, 512) ──
  console.log("Generating PWA icons...");
  await generatePNGMark(page, 192, path.join(PUBLIC_DIR, "icon-192.png"), { bg: "white", padding: 16 });
  await generatePNGMark(page, 512, path.join(PUBLIC_DIR, "icon-512.png"), { bg: "white", padding: 40 });

  // ── 4. OG default image (1200x630) for homepage sharing ──
  console.log("Generating default OG image...");
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(`<!DOCTYPE html>
<html><head><meta charset="utf-8">${FONTS_LINK}
<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400&display=swap" rel="stylesheet">
<style>
* { margin:0; padding:0; box-sizing:border-box; }
body { width:1200px; height:630px; background:${C.dark}; color:#E8E4DE; font-family:'Outfit',sans-serif; position:relative; overflow:hidden; }
.glow { position:absolute; top:-80px; right:-40px; width:500px; height:500px; background:radial-gradient(circle, ${C.red}12, transparent 70%); }
.border { position:absolute; top:40px; left:40px; right:40px; bottom:40px; border:1px solid rgba(255,255,255,0.08); border-radius:24px; }
.border-top { position:absolute; top:40px; left:40px; right:40px; height:1px; background:linear-gradient(90deg, transparent 10%, rgba(255,255,255,0.15) 50%, transparent 90%); }
.content { position:absolute; top:0; left:0; right:0; bottom:0; display:flex; flex-direction:column; justify-content:center; padding:60px 80px; }
.brand { display:flex; align-items:center; gap:16px; margin-bottom:40px; }
.m-mark { width:48px; height:48px; background:${C.red}; border-radius:10px; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
.m-letter { font-family:'Fraunces',Georgia,serif; font-weight:900; font-size:31px; color:white; line-height:1; padding-top:2px; }
.brand-text { display:flex; flex-direction:column; }
.brand-name { font-family:'Fraunces',Georgia,serif; font-size:28px; color:${C.red}; letter-spacing:0.12em; font-weight:900; text-transform:uppercase; }
.brand-sub { font-size:13px; color:#8A8580; letter-spacing:0.2em; text-transform:uppercase; margin-top:4px; }
.title { font-family:'Fraunces',Georgia,serif; font-size:52px; font-weight:900; line-height:1.15; max-width:700px; margin-bottom:16px; }
.subtitle { font-size:20px; color:#94949E; max-width:600px; line-height:1.5; }
.bottom { position:absolute; bottom:60px; left:80px; right:80px; display:flex; justify-content:space-between; border-top:1px solid rgba(255,255,255,0.08); padding-top:16px; }
.tag { font-size:13px; color:#8A8580; letter-spacing:0.15em; text-transform:uppercase; }
</style></head>
<body>
<div class="glow"></div>
<div class="border"></div>
<div class="border-top"></div>
<div class="content">
  <div class="brand">
    <div class="m-mark"><span class="m-letter">M</span></div>
    <div class="brand-text">
      <div class="brand-name">Menjòmetre</div>
      <div class="brand-sub">Observatori de subvencions públiques</div>
    </div>
  </div>
  <div class="title">On van els teus impostos?</div>
  <div class="subtitle">Observatori independent de subvencions públiques a Catalunya. 336.000 entitats i 19,5M de registres analitzats.</div>
</div>
<div class="bottom">
  <span class="tag">El caçador de menjadores</span>
  <span class="tag">menjometre.cat</span>
</div>
</body></html>`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(PUBLIC_DIR, "og-default.png"), type: "png" });
  console.log("  ✓ og-default.png (1200×630)");

  await page.close();
  await browser.close();

  // ── 5. SVG logo mark (scalable, for header/footer) ──
  console.log("Generating SVG logos...");
  const logoMarkSVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40">
  <rect width="40" height="40" rx="8" fill="${C.red}"/>
  <text x="20" y="31" text-anchor="middle" font-family="'Fraunces', Georgia, 'Times New Roman', serif" font-weight="900" font-size="28" fill="white">M</text>
</svg>`;
  fs.writeFileSync(path.join(PUBLIC_DIR, "logo-mark.svg"), logoMarkSVG);
  console.log("  ✓ logo-mark.svg");

  // Full logo (M mark + text) for wider contexts
  const logoFullSVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 40" width="240" height="40">
  <rect width="40" height="40" rx="8" fill="${C.red}"/>
  <text x="20" y="31" text-anchor="middle" font-family="'Fraunces', Georgia, 'Times New Roman', serif" font-weight="900" font-size="28" fill="white">M</text>
  <text x="52" y="29" font-family="'Fraunces', Georgia, 'Times New Roman', serif" font-weight="700" font-size="20" letter-spacing="2" fill="${C.red}">MENJÒMETRE</text>
</svg>`;
  fs.writeFileSync(path.join(PUBLIC_DIR, "logo-full.svg"), logoFullSVG);
  console.log("  ✓ logo-full.svg");

  // Logo for dark backgrounds
  const logoFullDarkSVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 40" width="240" height="40">
  <rect width="40" height="40" rx="8" fill="${C.red}"/>
  <text x="20" y="31" text-anchor="middle" font-family="'Fraunces', Georgia, 'Times New Roman', serif" font-weight="900" font-size="28" fill="white">M</text>
  <text x="52" y="29" font-family="'Fraunces', Georgia, 'Times New Roman', serif" font-weight="700" font-size="20" letter-spacing="2" fill="${C.red}">MENJÒMETRE</text>
</svg>`;
  fs.writeFileSync(path.join(PUBLIC_DIR, "logo-full-dark.svg"), logoFullDarkSVG);
  console.log("  ✓ logo-full-dark.svg");

  // ── 6. Convert PNGs to ICO favicon ──
  console.log("Converting to favicon.ico...");
  // Use sharp if available, otherwise just copy the 32px as favicon
  try {
    // Try using ImageMagick convert (common on macOS)
    const { execSync } = require("child_process");
    execSync(`convert ${tmpDir}/favicon-16.png ${tmpDir}/favicon-32.png ${tmpDir}/favicon-48.png ${APP_DIR}/favicon.ico`, { stdio: "pipe" });
    console.log("  ✓ favicon.ico (multi-size via ImageMagick)");
  } catch {
    // Fallback: copy 32px PNG as the source and use png-to-ico approach
    console.log("  ⚠ ImageMagick not found, using PNG favicon fallback");
    fs.copyFileSync(path.join(tmpDir, "favicon-32.png"), path.join(PUBLIC_DIR, "favicon-32.png"));
    console.log("  ✓ favicon-32.png (use as fallback)");
  }

  // Clean up tmp
  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log("\nDone! Web assets saved to public/ and src/app/");
  console.log("Files:");
  console.log("  public/logo-mark.svg       — Icon mark (40x40 SVG)");
  console.log("  public/logo-full.svg       — Full logo with text (240x40 SVG)");
  console.log("  public/logo-full-dark.svg  — Full logo for dark bg");
  console.log("  public/apple-touch-icon.png — iOS home screen (180x180)");
  console.log("  public/icon-192.png        — PWA icon (192x192)");
  console.log("  public/icon-512.png        — PWA icon (512x512)");
  console.log("  public/og-default.png      — Default OG share image (1200x630)");
  console.log("  src/app/favicon.ico        — Browser tab favicon");
}

main().catch(console.error);
