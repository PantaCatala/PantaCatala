/**
 * Generate all social media visual assets using HTML/CSS + Playwright screenshots.
 * Pixel-perfect, real fonts, zero AI text errors.
 *
 * Usage: npx tsx scripts/generate-social-assets.ts
 */

import { chromium } from "playwright";
import path from "path";
import fs from "fs";

const OUTPUT_DIR = path.join(process.cwd(), "output");

// Brand tokens
const C = {
  red: "#E8342E",
  redLight: "#F04842",
  gold: "#D9A825",
  green: "#2D9B52",
  orange: "#E05A00",
  dark: "#0C0F14",
  darkCard: "#15181F",
  grey: "#94949E",
  greyDark: "#8A8580",
  white: "#E8E4DE",
  borderSubtle: "rgba(255,255,255,0.08)",
  borderGlow: "rgba(255,255,255,0.15)",
};

const FONTS_LINK = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,700;9..144,900&family=Outfit:wght@300;400;500;600&display=swap" rel="stylesheet">`;

const BASE_STYLE = `
* { margin: 0; padding: 0; box-sizing: border-box; }
body { background: ${C.dark}; font-family: 'Outfit', sans-serif; color: ${C.white}; }
.heading { font-family: 'Fraunces', Georgia, serif; }
`;

// ── Logo M mark (inline SVG) ──
const logoMark = (size: number) => `
<div style="width:${size}px;height:${size}px;background:${C.red};border-radius:${size * 0.2}px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
  <span style="font-family:'Fraunces',Georgia,serif;font-weight:900;font-size:${size * 0.65}px;color:white;line-height:1;padding-top:${size * 0.05}px;">M</span>
</div>`;

// ── Asset definitions ──

interface Asset {
  name: string;
  width: number;
  height: number;
  html: string;
}

const assets: Asset[] = [
  // 1. Avatar 400x400
  {
    name: "social-avatar-400x400",
    width: 400,
    height: 400,
    html: `
    <style>
      ${BASE_STYLE}
      body { width:400px; height:400px; display:flex; align-items:center; justify-content:center; background:white; }
    </style>
    <div style="width:320px;height:320px;background:${C.red};border-radius:64px;display:flex;align-items:center;justify-content:center;">
      <span class="heading" style="font-weight:900;font-size:210px;color:white;line-height:1;padding-top:12px;">M</span>
    </div>`,
  },

  // 2. X/Twitter banner 1500x500
  {
    name: "social-banner-x-1500x500",
    width: 1500,
    height: 500,
    html: `
    <style>
      ${BASE_STYLE}
      body { width:1500px; height:500px; position:relative; overflow:hidden; }
      .glow { position:absolute; top:-100px; right:-50px; width:500px; height:500px; background:radial-gradient(circle, ${C.red}12, transparent 70%); }
      .border-panel { position:absolute; top:30px; left:30px; right:30px; bottom:30px; border:1px solid ${C.borderSubtle}; border-radius:20px; }
      .border-top { position:absolute; top:30px; left:30px; right:30px; height:1px; background:linear-gradient(90deg, transparent 10%, ${C.borderGlow} 50%, transparent 90%); border-radius:20px 20px 0 0; }
      .content { position:absolute; top:0; left:0; right:0; bottom:0; display:flex; align-items:center; justify-content:space-between; padding:0 80px; z-index:1; }
      .left { display:flex; flex-direction:column; gap:16px; }
      .brand { display:flex; align-items:center; gap:16px; }
      .brand-name { font-size:38px; color:${C.red}; letter-spacing:0.12em; font-weight:700; text-transform:uppercase; }
      .subtitle { font-size:13px; color:${C.greyDark}; letter-spacing:0.2em; text-transform:uppercase; }
      .divider { width:2px; height:80px; background:linear-gradient(to bottom, transparent, ${C.red}40, transparent); margin:0 50px; }
      .right { display:flex; flex-direction:column; align-items:flex-end; gap:12px; }
      .tagline { font-size:32px; color:${C.white}; text-align:right; line-height:1.2; }
      .url { font-size:12px; color:${C.greyDark}; letter-spacing:0.15em; }
    </style>
    <div class="glow"></div>
    <div class="border-panel"></div>
    <div class="border-top"></div>
    <div class="content">
      <div class="left">
        <div class="brand">
          ${logoMark(48)}
          <div>
            <div class="brand-name heading">Menjòmetre</div>
            <div class="subtitle">Observatori de subvencions públiques</div>
          </div>
        </div>
      </div>
      <div class="divider"></div>
      <div class="right">
        <div class="tagline heading">On van els teus impostos?</div>
        <div class="url">menjometre.cat</div>
      </div>
    </div>`,
  },

  // 3. LinkedIn banner 1584x396
  {
    name: "social-banner-linkedin-1584x396",
    width: 1584,
    height: 396,
    html: `
    <style>
      ${BASE_STYLE}
      body { width:1584px; height:396px; position:relative; overflow:hidden; }
      .glow { position:absolute; top:-80px; right:100px; width:400px; height:400px; background:radial-gradient(circle, ${C.red}10, transparent 70%); }
      .border-panel { position:absolute; top:24px; left:24px; right:24px; bottom:24px; border:1px solid ${C.borderSubtle}; border-radius:16px; }
      .border-top { position:absolute; top:24px; left:24px; right:24px; height:1px; background:linear-gradient(90deg, transparent 10%, ${C.borderGlow} 50%, transparent 90%); }
      .content { position:absolute; top:0; left:0; right:0; bottom:0; display:flex; align-items:center; justify-content:space-between; padding:0 80px; z-index:1; }
      .left { display:flex; align-items:center; gap:20px; }
      .text { display:flex; flex-direction:column; gap:8px; }
      .brand-name { font-size:36px; color:${C.red}; letter-spacing:0.12em; font-weight:700; text-transform:uppercase; }
      .subtitle { font-size:14px; color:${C.grey}; letter-spacing:0.05em; max-width:500px; }
      .right { display:flex; gap:6px; align-items:flex-end; padding-right:40px; }
      .bar { width:18px; border-radius:3px 3px 0 0; background:linear-gradient(to top, ${C.red}30, ${C.red}60); }
    </style>
    <div class="glow"></div>
    <div class="border-panel"></div>
    <div class="border-top"></div>
    <div class="content">
      <div class="left">
        ${logoMark(44)}
        <div class="text">
          <div class="brand-name heading">Menjòmetre</div>
          <div class="subtitle">Observatori independent de subvencions públiques de Catalunya</div>
        </div>
      </div>
      <div class="right">
        <div class="bar" style="height:40px;"></div>
        <div class="bar" style="height:70px;"></div>
        <div class="bar" style="height:55px;"></div>
        <div class="bar" style="height:90px;"></div>
        <div class="bar" style="height:65px;background:linear-gradient(to top, ${C.gold}30, ${C.gold}60);"></div>
        <div class="bar" style="height:110px;"></div>
        <div class="bar" style="height:80px;background:linear-gradient(to top, ${C.gold}30, ${C.gold}60);"></div>
      </div>
    </div>`,
  },

  // 4. Square post 1080x1080
  {
    name: "social-post-square-1080x1080",
    width: 1080,
    height: 1080,
    html: `
    <style>
      ${BASE_STYLE}
      body { width:1080px; height:1080px; position:relative; overflow:hidden; }
      .glow { position:absolute; top:-60px; right:-60px; width:400px; height:400px; background:radial-gradient(circle, ${C.red}10, transparent 70%); }
      .glass { position:absolute; top:40px; left:40px; right:40px; bottom:40px; border:1px solid ${C.borderSubtle}; border-radius:24px; }
      .glass-top { position:absolute; top:40px; left:40px; right:40px; height:1px; background:linear-gradient(90deg, transparent 10%, ${C.borderGlow} 50%, transparent 90%); }
      .wrapper { position:absolute; top:0; left:0; right:0; bottom:0; display:flex; flex-direction:column; padding:60px; }
      .brand { display:flex; align-items:center; gap:14px; z-index:1; }
      .brand-name { font-size:18px; color:${C.red}; letter-spacing:0.15em; font-weight:700; text-transform:uppercase; }
      .center { display:flex; flex-direction:column; align-items:center; justify-content:center; flex:1; z-index:1; text-align:center; gap:20px; }
      .stat-main { font-size:96px; font-weight:700; line-height:1; }
      .stat-sub { font-size:42px; font-weight:700; color:${C.gold}; line-height:1.2; }
      .stat-note { font-size:16px; color:${C.grey}; letter-spacing:0.15em; text-transform:uppercase; }
      .footer { display:flex; justify-content:space-between; align-items:center; border-top:1px solid ${C.borderSubtle}; padding-top:20px; z-index:1; }
      .tagline { font-size:13px; color:${C.grey}; letter-spacing:0.12em; text-transform:uppercase; }
      .url { font-size:13px; color:${C.greyDark}; }
    </style>
    <div class="glow"></div>
    <div class="glass"></div>
    <div class="glass-top"></div>
    <div class="wrapper">
      <div class="brand">
        ${logoMark(32)}
        <span class="brand-name heading">Menjòmetre</span>
      </div>
      <div class="center">
        <div class="stat-main heading">336.000 entitats</div>
        <div class="stat-sub heading">28.200M EUR en subvencions</div>
        <div class="stat-note">analitzades des de 2016</div>
      </div>
      <div class="footer">
        <span class="tagline">On van els teus impostos?</span>
        <span class="url">menjometre.cat</span>
      </div>
    </div>`,
  },

  // 5. Instagram Story 1080x1920
  {
    name: "social-story-template-1080x1920",
    width: 1080,
    height: 1920,
    html: `
    <style>
      ${BASE_STYLE}
      body { width:1080px; height:1920px; position:relative; overflow:hidden; }
      .glow { position:absolute; top:400px; left:50%; transform:translateX(-50%); width:800px; height:800px; background:radial-gradient(circle, ${C.red}08, transparent 70%); }
      .glass { position:absolute; top:40px; left:40px; right:40px; bottom:40px; border:1px solid ${C.borderSubtle}; border-radius:24px; }
      .glass-top { position:absolute; top:40px; left:40px; right:40px; height:1px; background:linear-gradient(90deg, transparent 10%, ${C.borderGlow} 50%, transparent 90%); }
      .wrapper { position:absolute; top:0; left:0; right:0; bottom:0; display:flex; flex-direction:column; padding:80px 60px; }
      .brand { display:flex; align-items:center; gap:14px; z-index:1; }
      .brand-name { font-size:24px; color:${C.red}; letter-spacing:0.15em; font-weight:700; text-transform:uppercase; }
      .center { display:flex; flex-direction:column; align-items:center; justify-content:center; flex:1; z-index:1; text-align:center; gap:50px; }
      .tagline { font-size:86px; font-weight:700; line-height:1.1; max-width:900px; }
      .stat { font-size:26px; color:${C.gold}; letter-spacing:0.05em; }
      .footer { text-align:center; z-index:1; padding-bottom:20px; }
      .url { font-size:18px; color:${C.greyDark}; letter-spacing:0.1em; }
    </style>
    <div class="glow"></div>
    <div class="glass"></div>
    <div class="glass-top"></div>
    <div class="wrapper">
      <div class="brand">
        ${logoMark(40)}
        <span class="brand-name heading">Menjòmetre</span>
      </div>
      <div class="center">
        <div class="tagline heading">On van els teus impostos?</div>
        <div class="stat">19,5 milions de subvencions analitzades</div>
      </div>
      <div class="footer">
        <div class="url">menjometre.cat</div>
      </div>
    </div>`,
  },

  // 6-10. Instagram Highlight Covers
  ...generateHighlightCovers(),
];

function highlightCover(name: string, icon: string, color: string): Asset {
  return {
    name: `social-highlight-${name}`,
    width: 400,
    height: 400,
    html: `
    <style>
      ${BASE_STYLE}
      body { display:flex; align-items:center; justify-content:center; background:${C.dark}; }
      .circle { width:340px; height:340px; border-radius:50%; background:${C.darkCard}; display:flex; align-items:center; justify-content:center; border:1px solid ${C.borderSubtle}; }
      .icon { font-size:100px; line-height:1; }
    </style>
    <div class="circle">
      <div class="icon">${icon}</div>
    </div>`,
  };
}

function highlightCoverSVG(name: string, svgContent: string, color: string): Asset {
  return {
    name: `social-highlight-${name}`,
    width: 400,
    height: 400,
    html: `
    <style>
      ${BASE_STYLE}
      body { display:flex; align-items:center; justify-content:center; background:${C.dark}; }
      .circle { width:340px; height:340px; border-radius:50%; background:${C.darkCard}; display:flex; align-items:center; justify-content:center; border:1px solid ${C.borderSubtle}; }
    </style>
    <div class="circle">
      ${svgContent}
    </div>`,
  };
}

function generateHighlightCovers(): Asset[] {
  return [
    // Dades - bar chart
    highlightCoverSVG("dades", `
      <svg width="100" height="100" viewBox="0 0 100 100" fill="none">
        <rect x="10" y="50" width="16" height="40" rx="3" fill="${C.red}"/>
        <rect x="32" y="30" width="16" height="60" rx="3" fill="${C.red}"/>
        <rect x="54" y="40" width="16" height="50" rx="3" fill="${C.red}"/>
        <rect x="76" y="15" width="16" height="75" rx="3" fill="${C.red}"/>
      </svg>`, C.red),

    // Entitats - building
    highlightCoverSVG("entitats", `
      <svg width="100" height="100" viewBox="0 0 100 100" fill="none">
        <polygon points="50,10 90,35 10,35" fill="${C.gold}"/>
        <rect x="15" y="37" width="70" height="5" rx="2" fill="${C.gold}"/>
        <rect x="22" y="45" width="10" height="35" rx="2" fill="${C.gold}"/>
        <rect x="38" y="45" width="10" height="35" rx="2" fill="${C.gold}"/>
        <rect x="54" y="45" width="10" height="35" rx="2" fill="${C.gold}"/>
        <rect x="70" y="45" width="10" height="35" rx="2" fill="${C.gold}"/>
        <rect x="15" y="82" width="70" height="5" rx="2" fill="${C.gold}"/>
      </svg>`, C.gold),

    // Metodologia - magnifying glass + gear
    highlightCoverSVG("metodologia", `
      <svg width="100" height="100" viewBox="0 0 100 100" fill="none" stroke="${C.green}" stroke-width="5" stroke-linecap="round">
        <circle cx="42" cy="42" r="25" fill="none"/>
        <line x1="60" y1="60" x2="85" y2="85"/>
        <circle cx="42" cy="42" r="10" fill="none" stroke-width="3"/>
      </svg>`, C.green),

    // Alertes - megaphone
    highlightCoverSVG("alertes", `
      <svg width="100" height="100" viewBox="0 0 100 100" fill="${C.red}">
        <path d="M25,40 L40,35 L40,65 L25,60 Z"/>
        <path d="M40,32 L75,15 L75,85 L40,68 Z"/>
        <rect x="15" y="40" width="12" height="20" rx="4"/>
        <path d="M75,42 Q90,50 75,58" fill="none" stroke="${C.red}" stroke-width="4" stroke-linecap="round"/>
        <path d="M78,32 Q98,50 78,68" fill="none" stroke="${C.red}" stroke-width="3" stroke-linecap="round"/>
      </svg>`, C.red),

    // Sobre - M logo mark
    {
      name: "social-highlight-sobre",
      width: 400,
      height: 400,
      html: `
      <style>
        ${BASE_STYLE}
        body { display:flex; align-items:center; justify-content:center; background:${C.dark}; }
        .circle { width:340px; height:340px; border-radius:50%; background:${C.darkCard}; display:flex; align-items:center; justify-content:center; border:1px solid ${C.borderSubtle}; }
        .m-mark { width:100px; height:100px; background:${C.red}; border-radius:20px; display:flex; align-items:center; justify-content:center; }
        .m-letter { font-family:'Fraunces',Georgia,serif; font-weight:900; font-size:65px; color:white; line-height:1; padding-top:4px; }
      </style>
      <div class="circle">
        <div class="m-mark"><span class="m-letter">M</span></div>
      </div>`,
    },
  ];
}

// ── Main ──

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({ deviceScaleFactor: 2 }); // 2x for retina

  for (const asset of assets) {
    const page = await context.newPage();
    await page.setViewportSize({ width: asset.width, height: asset.height });

    const fullHtml = `<!DOCTYPE html>
<html><head>
<meta charset="utf-8">
${FONTS_LINK}
<style>${BASE_STYLE}</style>
</head><body>${asset.html}</body></html>`;

    await page.setContent(fullHtml, { waitUntil: "networkidle" });
    // Extra wait for font loading
    await page.waitForTimeout(1000);

    const outPath = path.join(OUTPUT_DIR, `${asset.name}.png`);
    await page.screenshot({ path: outPath, type: "png" });
    console.log(`✓ ${asset.name} (${asset.width}×${asset.height}) → ${outPath}`);
    await page.close();
  }

  await browser.close();
  console.log(`\nDone! ${assets.length} assets saved to ${OUTPUT_DIR}/`);
}

main().catch(console.error);
