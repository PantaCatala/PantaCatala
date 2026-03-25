/**
 * Unified pressupostos data pipeline.
 * Replaces: update-budget-sankey-data.ts, update-income-data.ts,
 *           fetch-efficiency-metrics.ts, calculate-efficiency-scores.ts
 *
 * All SODA queries use GROUP BY (server-side aggregation).
 * IPC fetched from INE API. CCMA data hardcoded.
 *
 * Output: src/lib/pressupostos-data.ts
 *
 * Usage: npx tsx scripts/update-pressupostos-data.ts [--dry-run]
 */

const SODA = "https://analisi.transparenciacatalunya.cat/resource";
const INE_IPC = "https://servicios.ine.es/wstempus/js/ES/DATOS_SERIE/IPC251852?nult=200";
const OUTPUT = "src/lib/pressupostos-data.ts";

// ── Constants ─────────────────────────────────────────────────────────

const CCMA_DATA = [
  { year: 2014, share: 14.2, budget: 250e6 },
  { year: 2015, share: 13.5, budget: 253e6 },
  { year: 2016, share: 12.8, budget: 258e6 },
  { year: 2017, share: 12.4, budget: 265e6 },
  { year: 2018, share: 12.6, budget: 272e6 },
  { year: 2019, share: 13.0, budget: 280e6 },
  { year: 2020, share: 15.5, budget: 288e6 },
  { year: 2021, share: 14.8, budget: 295e6 },
  { year: 2022, share: 14.0, budget: 310e6 },
  { year: 2023, share: 13.9, budget: 325e6 },
  { year: 2024, share: 14.1, budget: 335e6 },
];

const CH_GROUPS: Record<string, string> = {
  "1": "Personal", "2": "Béns i serveis", "3": "Interessos del deute",
  "4": "Transferències corrents", "5": "Fons de contingència",
  "6": "Inversions", "7": "Inversions", "8": "Actius financers",
  "9": "Amortització del deute",
};

const INC_GROUPS: Record<string, string> = {
  "1": "Impostos propis", "2": "Impostos propis", "3": "Impostos propis",
  "4": "Transferències de l'Estat", "7": "Transferències de l'Estat",
  "8": "Deute i actius financers", "9": "Deute i actius financers",
  "0": "Altres ingressos", "5": "Altres ingressos", "6": "Altres ingressos",
};

const INC_NAMES: Record<string, string> = {
  "1": "Impostos directes", "2": "Impostos indirectes",
  "3": "Taxes, venda de béns i serveis i altres ingressos",
  "4": "Transferències corrents", "5": "Ingressos patrimonials",
  "6": "Alienació d'inversions reals", "7": "Transferències de capital",
  "8": "Variació d'actius financers", "9": "Variació de passius financers",
};

function simplifyInterest(s: string): string {
  const l = s.toLowerCase();
  if (l.includes("sector públic") && l.includes("estat")) return "Sector públic Estat (FLA)";
  if (l.includes("deute públic") && l.includes("divises")) return "Deute públic (divises)";
  if (l.includes("deute públic")) return "Deute públic emès (bons)";
  if (l.includes("entitats de crèdit")) return "Entitats de crèdit (bancs)";
  if (l.includes("cash pooling")) return "Cash pooling (tresoreria)";
  if (l.includes("tresoreria") || l.includes("curt termini")) return "Tresoreria curt termini";
  if (l.includes("comissions") || l.includes("bancàries")) return "Comissions bancàries";
  if (l.includes("demora")) return "Interessos de demora";
  if (l.includes("generalitat")) return "Dins sector públic Generalitat";
  return s.substring(0, 60);
}

function simplifyDebt(s: string): string {
  const l = s.toLowerCase();
  if (l.includes("préstecs") && l.includes("llarg")) return "Préstecs sector públic Estat (llarg termini)";
  if (l.includes("entitats de crèdit")) return "Préstecs entitats de crèdit (llarg termini)";
  if (l.includes("cancel·lació")) return "Cancel·lació deute públic";
  return s.substring(0, 60);
}

// ── SODA fetch ────────────────────────────────────────────────────────

async function soda(base: string, q: string, label: string): Promise<any[]> {
  const query = q.includes("LIMIT") ? q : `${q} LIMIT 10000`;
  const url = `${base}?$query=${encodeURIComponent(query)}`;
  console.log(`  ${label}...`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${label}: HTTP ${res.status}`);
  const data = await res.json();
  console.log(`    → ${data.length} rows`);
  return data;
}

function geomean(v: number[]): number {
  if (!v.length) return 1;
  return Math.pow(v.reduce((p, x) => p * Math.max(x, 0.01), 1), 1 / v.length);
}

// ── Main ──────────────────────────────────────────────────────────────

async function main() {
  const dry = process.argv.includes("--dry-run");
  console.log("=== Unified Pressupostos Pipeline ===\n");

  // ── Fetch all in parallel ───────────────────────────────────────
  const [sankeyR, intR, debtR, incGrpR, incDetR, salutR, interiR, socialR, eduR, ipcRes] = await Promise.all([
    soda(`${SODA}/ajns-4mi7.json`,
      `SELECT exercici, cap_tol_codi, secci, SUM(obligacions_reconegudes) as total WHERE mes='12 Desembre' AND entitat_codi='1000' GROUP BY exercici, cap_tol_codi, secci ORDER BY exercici, total DESC`,
      "Sankey"),
    soda(`${SODA}/ajns-4mi7.json`,
      `SELECT exercici, aplicaci, SUM(obligacions_reconegudes) as total WHERE mes='12 Desembre' AND entitat_codi='1000' AND cap_tol_codi='3' GROUP BY exercici, aplicaci ORDER BY exercici, total DESC`,
      "Interest"),
    soda(`${SODA}/ajns-4mi7.json`,
      `SELECT exercici, concepte, SUM(obligacions_reconegudes) as total WHERE mes='12 Desembre' AND entitat_codi='1000' AND cap_tol_codi='9' GROUP BY exercici, concepte ORDER BY exercici, total DESC`,
      "Debt"),
    soda(`${SODA}/42am-vra2.json`,
      `SELECT exercici, cap_tol_codi, SUM(recaptaci_neta) as total WHERE mes='12 Desembre' AND entitat_codi='1000' AND exercici >= '2014' GROUP BY exercici, cap_tol_codi ORDER BY exercici`,
      "Income groups"),
    soda(`${SODA}/42am-vra2.json`,
      `SELECT exercici, cap_tol_codi, cap_tol, SUM(recaptaci_neta) as total_collected, SUM(previsions_finals) as total_forecast WHERE mes='12 Desembre' GROUP BY exercici, cap_tol_codi, cap_tol ORDER BY exercici, cap_tol_codi`,
      "Income detail"),
    soda(`${SODA}/ftq4-h9vk.json`,
      `SELECT any, SUM(poblacio_oficial) as total GROUP BY any ORDER BY any`, "Salut"),
    soda(`${SODA}/qnyt-emjc.json`,
      `SELECT any, SUM(coneguts) as coneguts, SUM(resolts) as resolts GROUP BY any ORDER BY any`, "Interior"),
    soda(`${SODA}/fvnd-jbxf.json`,
      `SELECT any, SUM(homes) as homes, SUM(dones) as dones GROUP BY any ORDER BY any`, "Drets Socials"),
    soda(`${SODA}/xvme-26kg.json`,
      `SELECT any, SUM(matr_cules_total) as total GROUP BY any ORDER BY any`, "Educació"),
    fetch(INE_IPC).then(r => r.json()).then(d => { const items = d.Data ?? d; console.log(`  IPC → ${items.length} months`); return items; }),
  ]);

  // ── Process ─────────────────────────────────────────────────────
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const R = (n: number) => Math.round(n * 100) / 100;

  // IPC
  const ipcByYear: Record<number, number> = {};
  for (const d of ipcRes) {
    if ((typeof d.FK_Periodo === "object" ? d.FK_Periodo.Id : d.FK_Periodo) === 12 && d.Anyo >= 2007)
      ipcByYear[d.Anyo] = d.Valor;
  }
  const base14 = ipcByYear[2014] ?? 93.65;
  const deflators: Record<number, number> = {};
  for (const [y, v] of Object.entries(ipcByYear)) deflators[parseInt(y)] = Math.round((v / base14) * 10000) / 10000;
  const deflate = (n: number, y: number) => n / (deflators[y] ?? deflators[2025] ?? 1.28);

  // Sankey
  const sAgg = new Map<string, { year: number; ch: string; dept: string; total: number }>();
  for (const r of sankeyR) {
    const y = parseInt(r.exercici); if (y < 2014) continue;
    const ch = CH_GROUPS[r.cap_tol_codi] ?? `Cap ${r.cap_tol_codi}`;
    const dept = (r.secci || "Sense classificar").trim();
    const k = `${y}|${ch}|${dept}`;
    const ex = sAgg.get(k);
    const t = parseFloat(r.total || "0");
    if (ex) ex.total += t; else sAgg.set(k, { year: y, ch, dept, total: t });
  }
  const sankey = [...sAgg.values()].filter(r => r.total > 0).sort((a, b) => a.year - b.year || b.total - a.total);

  // Interest
  const iAgg = new Map<string, { year: number; label: string; total: number }>();
  for (const r of intR) {
    const y = parseInt(r.exercici); const t = parseFloat(r.total || "0"); if (t <= 0) continue;
    const label = simplifyInterest(r.aplicaci || "Altres");
    const k = `${y}|${label}`; const ex = iAgg.get(k);
    if (ex) ex.total += t; else iAgg.set(k, { year: y, label, total: t });
  }
  const interest = [...iAgg.values()].sort((a, b) => a.year - b.year || b.total - a.total);

  // Debt
  const dAgg = new Map<string, { year: number; label: string; total: number }>();
  for (const r of debtR) {
    const y = parseInt(r.exercici); const t = parseFloat(r.total || "0"); if (t <= 0) continue;
    const label = simplifyDebt(r.concepte || "Altres");
    const k = `${y}|${label}`; const ex = dAgg.get(k);
    if (ex) ex.total += t; else dAgg.set(k, { year: y, label, total: t });
  }
  const debt = [...dAgg.values()].sort((a, b) => a.year - b.year || b.total - a.total);

  // Income groups
  const igAgg = new Map<string, { year: number; group: string; total: number }>();
  for (const r of incGrpR) {
    const y = parseInt(r.exercici); const t = parseFloat(r.total || "0"); if (t <= 0) continue;
    const g = INC_GROUPS[r.cap_tol_codi] ?? "Altres ingressos";
    const k = `${y}|${g}`; const ex = igAgg.get(k);
    if (ex) ex.total += t; else igAgg.set(k, { year: y, group: g, total: t });
  }
  const incGroups = [...igAgg.values()].sort((a, b) => a.year - b.year || b.total - a.total);

  // Income detail
  const idAgg = new Map<string, { fy: number; code: string; name: string; group: string; collected: number; forecast: number }>();
  for (const r of incDetR) {
    const fy = parseInt(r.exercici); const code = (r.cap_tol_codi ?? "0").trim();
    const k = `${fy}-${code}`; const ex = idAgg.get(k);
    const c = parseFloat(r.total_collected || "0"); const f = parseFloat(r.total_forecast || "0");
    if (ex) { ex.collected += c; ex.forecast += f; }
    else {
      const raw = (r.cap_tol ?? "").trim();
      const name = raw ? raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase() : (INC_NAMES[code] ?? `Capítol ${code}`);
      idAgg.set(k, { fy, code, name, group: INC_GROUPS[code] ?? "altres", collected: c, forecast: f });
    }
  }
  const incDetail = [...idAgg.values()].sort((a, b) => a.fy - b.fy || a.code.localeCompare(b.code));

  // Yearly totals (ch.1-7)
  const ytMap = new Map<number, number>();
  for (const f of sankey) {
    const chCode = Object.entries(CH_GROUPS).find(([, v]) => v === f.ch)?.[0];
    if (chCode && parseInt(chCode) <= 7) ytMap.set(f.year, (ytMap.get(f.year) ?? 0) + f.total);
  }
  const yearlyTotals = [...ytMap.entries()].sort((a, b) => a[0] - b[0]).map(([y, t]) => ({ year: y, total: R(t) }));

  // ── Efficiency ──────────────────────────────────────────────────
  interface M { dept: string; year: number; name: string; val: number; dir: "up_good" | "down_good" }
  const ms: M[] = [];
  for (const r of salutR) { const y = parseInt(r.any); if (y >= 2014) ms.push({ dept: "Salut", year: y, name: "Assegurats CatSalut", val: parseFloat(r.total), dir: "up_good" }); }
  for (const r of interiR) {
    const y = parseInt(r.any); if (y < 2014 || y > 2025) continue;
    const c = parseFloat(r.coneguts), s = parseFloat(r.resolts);
    ms.push({ dept: "Interior", year: y, name: "Fets penals resolts", val: s, dir: "up_good" });
    if (c > 0) ms.push({ dept: "Interior", year: y, name: "Taxa resolució (%)", val: R(s / c * 100), dir: "up_good" });
  }
  for (const r of socialR) { const y = parseInt(r.any); if (y >= 2014) ms.push({ dept: "Drets Socials", year: y, name: "Persones ateses SSBS", val: parseFloat(r.homes || "0") + parseFloat(r.dones || "0"), dir: "up_good" }); }
  for (const r of eduR) { const y = parseInt(r.any); if (y >= 2014) ms.push({ dept: "Educació", year: y, name: "Alumnes matriculats", val: parseFloat(r.total), dir: "up_good" }); }

  function deptBudget(match: string): Map<number, number> {
    const m = new Map<number, number>();
    for (const f of sankey) { if (f.dept.includes(match)) m.set(f.year, (m.get(f.year) ?? 0) + f.total); }
    return m;
  }

  interface Score { department: string; year_base: number; year_current: number; cost_nominal_base: number; cost_nominal_current: number; cost_real_base: number; cost_real_current: number; cost_ratio: number; improvement: number; inefficiency: number; score: number; metrics: { name: string; value_base: number; value_current: number; change_pct: number; direction: string; ratio: number }[]; summary: string; }

  function calc(dept: string, budgets: Map<number, number>, dms: { name: string; vals: Map<number, number>; dir: "up_good" | "down_good" }[]): Score | null {
    const allY = [...new Set([...budgets.keys(), ...dms.flatMap(m => [...m.vals.keys()])])].sort();
    let yb = 0, yc = 0;
    for (const y of allY) { if (budgets.has(y) && dms.some(m => m.vals.has(y))) { if (!yb) yb = y; yc = y; } }
    if (!yb || yb === yc) return null;
    const cnb = budgets.get(yb)!, cnc = budgets.get(yc)!;
    const crb = deflate(cnb, yb), crc = deflate(cnc, yc), cr = crc / crb;
    const mR: Score["metrics"] = []; const rats: number[] = [];
    for (const m of dms) {
      const vb = m.vals.get(yb), vc = m.vals.get(yc);
      if (!vb || !vc || vb === 0) continue;
      const ratio = m.dir === "up_good" ? vc / vb : vb / vc;
      mR.push({ name: m.name, value_base: R(vb), value_current: R(vc), change_pct: R((vc / vb - 1) * 100), direction: m.dir, ratio: R(ratio * 10) / 10 });
      rats.push(ratio);
    }
    if (!rats.length) return null;
    const imp = geomean(rats), ineff = cr / imp;
    const score = Math.max(0, Math.min(100, Math.round((ineff - 0.5) * 50)));
    const ec = Math.round((1 - 1 / ineff) * 100);
    const summary = ec > 0 ? `Cada euro compra un ${ec}% menys de servei que el ${yb}` : ec < 0 ? `Cada euro compra un ${Math.abs(ec)}% MÉS de servei que el ${yb}` : `Proporcional des del ${yb}`;
    return { department: dept, year_base: yb, year_current: yc, cost_nominal_base: Math.round(cnb), cost_nominal_current: Math.round(cnc), cost_real_base: Math.round(crb), cost_real_current: Math.round(crc), cost_ratio: R(cr * 10) / 10, improvement: R(imp * 10) / 10, inefficiency: R(ineff * 10) / 10, score, metrics: mR, summary };
  }

  const configs = [
    { dept: "Salut", match: "Salut", aliases: [] as string[], names: ["Assegurats CatSalut"] },
    { dept: "Interior", match: "Interior", aliases: [], names: ["Fets penals resolts", "Taxa resolució (%)"] },
    { dept: "Drets Socials", match: "Drets Socials", aliases: ["Benestar Social"], names: ["Persones ateses SSBS"] },
    { dept: "Educació", match: "Educació", aliases: ["Ensenyament"], names: ["Alumnes matriculats"] },
  ];

  const scores: Score[] = [];
  for (const cfg of configs) {
    const b = deptBudget(cfg.match);
    for (const a of cfg.aliases) for (const [y, v] of deptBudget(a)) if (!b.has(y)) b.set(y, v);
    const dm = cfg.names.map(n => ({ name: n, dir: ms.find(m => m.dept === cfg.dept && m.name === n)?.dir ?? "up_good" as const, vals: new Map(ms.filter(m => m.dept === cfg.dept && m.name === n).map(m => [m.year, m.val])) }));
    const s = calc(cfg.dept, b, dm); if (s) scores.push(s);
  }
  // CCMA
  const ccmaB = new Map(CCMA_DATA.map(d => [d.year, d.budget]));
  const ccmaM = [{ name: "Share TV3 (%)", dir: "up_good" as const, vals: new Map(CCMA_DATA.map(d => [d.year, d.share])) }];
  const ccmaS = calc("CCMA (TV3)", ccmaB, ccmaM); if (ccmaS) scores.push(ccmaS);
  scores.sort((a, b) => b.score - a.score);

  console.log("\nScores:");
  for (const s of scores) console.log(`  ${s.department.padEnd(20)} ${String(s.score).padStart(3)}/100  ${s.summary}`);

  // ── Generate output ─────────────────────────────────────────────
  const output = `/**
 * Unified pressupostos data. Generated: ${new Date().toISOString().split("T")[0]}
 * Source: SODA APIs + INE IPC. DO NOT EDIT — regenerate: npx tsx scripts/update-pressupostos-data.ts
 */

export interface SankeyFlowRow { year: number; chapter_group: string; department: string; total: number; }
export interface InterestRow { year: number; label: string; total: number; }
export interface DebtRow { year: number; label: string; total: number; }
export interface IncomeGroupRow { year: number; group: string; total: number; }
export interface BudgetYearTotal { year: number; total: number; }
export interface IncomeRow { fiscal_year: number; chapter_code: string; chapter_name: string; income_group: "impostos" | "estat" | "deute" | "altres"; total_collected: number; total_forecast: number; }
export interface DeptEfficiencyScore { department: string; year_base: number; year_current: number; cost_nominal_base: number; cost_nominal_current: number; cost_real_base: number; cost_real_current: number; cost_ratio: number; improvement: number; inefficiency: number; score: number; metrics: { name: string; value_base: number; value_current: number; change_pct: number; direction: string; ratio: number; }[]; summary: string; }

export const SANKEY_FLOWS: SankeyFlowRow[] = [
${sankey.map(f => `  { year: ${f.year}, chapter_group: "${esc(f.ch)}", department: "${esc(f.dept)}", total: ${R(f.total)} },`).join("\n")}
];

export const INTEREST_DATA: InterestRow[] = [
${interest.map(d => `  { year: ${d.year}, label: "${esc(d.label)}", total: ${R(d.total)} },`).join("\n")}
];

export const DEBT_DATA: DebtRow[] = [
${debt.map(d => `  { year: ${d.year}, label: "${esc(d.label)}", total: ${R(d.total)} },`).join("\n")}
];

export const INCOME_GROUPS: IncomeGroupRow[] = [
${incGroups.map(d => `  { year: ${d.year}, group: "${esc(d.group)}", total: ${R(d.total)} },`).join("\n")}
];

export const INCOME_DATA: IncomeRow[] = [
${incDetail.map(d => `  { fiscal_year: ${d.fy}, chapter_code: "${d.code}", chapter_name: "${esc(d.name)}", income_group: "${d.group}" as any, total_collected: ${R(d.collected)}, total_forecast: ${R(d.forecast)} },`).join("\n")}
];

export const BUDGET_YEARLY_TOTALS: BudgetYearTotal[] = [
${yearlyTotals.map(d => `  { year: ${d.year}, total: ${d.total} },`).join("\n")}
];

export const IPC_DEFLATORS: Record<number, number> = {
${Object.entries(deflators).sort(([a], [b]) => parseInt(a) - parseInt(b)).map(([y, v]) => `  ${y}: ${v},`).join("\n")}
};

export function deflate(nominal: number, year: number): number {
  return nominal / (IPC_DEFLATORS[year] ?? IPC_DEFLATORS[2025] ?? 1.28);
}

export const DEPT_SCORES: DeptEfficiencyScore[] = ${JSON.stringify(scores, null, 2)};
`;

  if (dry) {
    console.log(`\n--- DRY RUN (${output.length} chars, ${output.split("\n").length} lines) ---`);
  } else {
    const { writeFileSync } = await import("fs");
    writeFileSync(OUTPUT, output, "utf-8");
    console.log(`\nWritten ${OUTPUT} (${output.length} chars, ${output.split("\n").length} lines)`);
  }
}

main().catch(e => { console.error("ERROR:", e.message); process.exit(1); });
