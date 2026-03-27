"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { formatEuros } from "@/lib/utils";
import { IRPF_DECLARANTS } from "@/lib/constants";
import { getAppointingParty } from "@/lib/political/govern-department-party-history";
import { PARTY_COLORS } from "@/lib/political/party-colors";

/** Convert ALL-CAPS names to Title Case, preserving acronyms and Catalan articles */
function toTitleCase(name: string): string {
  const lowercaseWords = new Set(['de', 'del', 'dels', 'la', 'les', 'el', 'els', 'i', 'a', 'en', 'per']);
  const uppercaseWords = new Set(['SA', 'SL', 'SLU', 'SLP', 'SAU', 'SCCL', 'SCP', 'CCMA', 'TV3', 'UPC', 'UAB', 'UB', 'UPF', 'URV', 'UDG', 'UDL', 'ICIQ', 'IMIM', 'ATM', 'AMB', 'FGC']);

  return name.split(' ').map((word, i) => {
    const upper = word.toUpperCase();
    if (uppercaseWords.has(upper)) return upper;
    if (i > 0 && lowercaseWords.has(word.toLowerCase())) return word.toLowerCase();
    // Handle d' and l' prefixes
    if (word.includes("'")) {
      const parts = word.split("'");
      return parts.map((p, j) => j === 0 ? p.toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join("'");
    }
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }).join(' ');
}

/** Common Catalan accent corrections for names stored without diacritics */
const ACCENT_FIXES: [RegExp, string][] = [
  [/\bAgencia\b/g, "Agència"],
  [/\bFundacio\b/g, "Fundació"],
  [/\bAssociacio\b/g, "Associació"],
  [/\bCorporacio\b/g, "Corporació"],
  [/\bInstitucio\b/g, "Institució"],
  [/\bAdministracio\b/g, "Administració"],
  [/\bInvestigacio\b/g, "Investigació"],
  [/\bInformacio\b/g, "Informació"],
  [/\bNormalitzacio\b/g, "Normalització"],
  [/\bOrganitzacio\b/g, "Organització"],
  [/\bDiputacio\b/g, "Diputació"],
  [/\bFederacio\b/g, "Federació"],
  [/\bPromocio\b/g, "Promoció"],
  [/\bGestio\b/g, "Gestió"],
  [/\bPrevencio\b/g, "Prevenció"],
  [/\bProteccio\b/g, "Protecció"],
  [/\bProduccio\b/g, "Producció"],
  [/\bEducacio\b/g, "Educació"],
  [/\bFormacio\b/g, "Formació"],
  [/\bMetropolita\b/g, "Metropolità"],
  [/\bCatala\b/g, "Català"],
  [/\bPublica\b/g, "Pública"],
  [/\bTecnica\b/g, "Tècnica"],
  [/\bCientifica\b/g, "Científica"],
  [/\bAutonoma\b/g, "Autònoma"],
  [/\bPolitecnica\b/g, "Politècnica"],
  [/\bSanitaria\b/g, "Sanitària"],
  [/\bTributaria\b/g, "Tributària"],
  [/\bBiomedica\b/g, "Biomèdica"],
  [/\bLinguistica\b/g, "Lingüística"],
  [/\bQuimica\b/g, "Química"],
  [/\bMusica\b/g, "Música"],
  [/\bHistoria\b/g, "Història"],
  [/\bEconomia\b/g, "Economia"],
  [/\bEcologia\b/g, "Ecologia"],
  [/\bTecnologia\b/g, "Tecnologia"],
];

/** Fix known encoding/language errors in entity names from the source dataset */
function fixEntityName(name: string): string {
  let result = name
    .replace(/CATALUÑA/gi, "CATALUNYA")
    .replace(/Cataluña/gi, "Catalunya")
    .replace(/CATALUñA/g, "CATALUNYA");

  // Convert ALL-CAPS names to Title Case (>80% uppercase alpha chars)
  const alphaChars = result.replace(/[^a-zA-Z\u00C0-\u00FF]/g, '');
  const upperCount = (result.match(/[A-Z\u00C0-\u00DD]/g) || []).length;
  if (alphaChars.length > 3 && upperCount / alphaChars.length > 0.8) {
    result = toTitleCase(result);
  }

  // Apply Catalan accent corrections
  for (const [pattern, replacement] of ACCENT_FIXES) {
    result = result.replace(pattern, replacement);
  }

  return result;
}

interface RankingEntity {
  entity_slug: string;
  entity_name: string;
  entity_cif: string | null;
  total_executed: number;
  total_approved: number;
  department: string;
  yoyPct: number | null;
  decadePct: number | null;
  firstDataYear: number | null;
  isNew: boolean;
  isTopGrowth: boolean;
  isTopCut: boolean;
}

type SortKey = "total_executed" | "perCapita" | "yoyPct" | "decadePct";
type SortDir = "asc" | "desc";

interface Props {
  entities: RankingEntity[];
  selectedYear: number;
  prevYear: number;
}

const BATCH = 50;

function fmtPerCapita(n: number): string {
  return n.toLocaleString("ca-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " \u20AC";
}

function SortArrow({ column, sortKey, sortDir }: { column: SortKey; sortKey: SortKey; sortDir: SortDir }) {
  if (column !== sortKey) return <span className="text-foreground-subtle/40 ml-0.5 text-[10px]">{"\u25BC"}</span>;
  return <span className="text-primary ml-0.5 text-[10px]">{sortDir === "asc" ? "\u25B2" : "\u25BC"}</span>;
}

export function BudgetRankingTable({ entities, selectedYear, prevYear }: Props) {
  const [visible, setVisible] = useState(BATCH);
  const [sortKey, setSortKey] = useState<SortKey>("total_executed");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(d => d === "desc" ? "asc" : "desc");
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
    setVisible(BATCH);
  };

  // Reset visible count when dataset changes (year switch)
  useEffect(() => { setVisible(BATCH); }, [entities]);

  const sorted = useMemo(() => {
    const arr = [...entities];
    const dir = sortDir === "desc" ? -1 : 1;
    arr.sort((a, b) => {
      let va: number;
      let vb: number;
      switch (sortKey) {
        case "total_executed":
          va = Number(a.total_executed);
          vb = Number(b.total_executed);
          break;
        case "perCapita":
          va = Number(a.total_executed) / IRPF_DECLARANTS;
          vb = Number(b.total_executed) / IRPF_DECLARANTS;
          break;
        case "yoyPct": {
          // Sort by absolute EUR variation, not by %
          const aExec = Number(a.total_executed);
          const bExec = Number(b.total_executed);
          va = a.yoyPct !== null ? aExec - aExec / (1 + a.yoyPct / 100) : -Infinity;
          vb = b.yoyPct !== null ? bExec - bExec / (1 + b.yoyPct / 100) : -Infinity;
          break;
        }
        case "decadePct": {
          const aExec2 = Number(a.total_executed);
          const bExec2 = Number(b.total_executed);
          va = a.decadePct !== null ? aExec2 - aExec2 / (1 + a.decadePct / 100) : -Infinity;
          vb = b.decadePct !== null ? bExec2 - bExec2 / (1 + b.decadePct / 100) : -Infinity;
          break;
        }
      }
      return (va - vb) * dir;
    });
    return arr;
  }, [entities, sortKey, sortDir]);

  const shown = sorted.slice(0, visible);
  const hasMore = visible < sorted.length;

  const thSortable = "cursor-pointer select-none hover:text-foreground transition-colors";

  return (
    <>
      {/* Desktop table */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-foreground-muted uppercase tracking-[0.1em] text-xs border-b border-black/10">
              <th className="pb-3 pr-3 w-8">#</th>
              <th className="pb-3 pr-3">
                <div className="font-semibold text-foreground">Entitat</div>
                <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                  Organisme receptor
                </div>
              </th>
              <th className="pb-3 pr-3">
                <div className="font-semibold text-foreground">Departament</div>
                <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                  Organ que transfereix
                </div>
              </th>
              <th className={`pb-3 pr-3 text-right ${thSortable}`} onClick={() => handleSort("total_executed")}>
                <div className="font-semibold text-foreground flex items-center justify-end">
                  Executat {selectedYear}
                  <SortArrow column="total_executed" sortKey={sortKey} sortDir={sortDir} />
                </div>
                <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                  Import obligacions reconegudes
                </div>
              </th>
              <th className={`pb-3 pr-3 text-right ${thSortable}`} onClick={() => handleSort("perCapita")}>
                <div className="font-semibold text-foreground flex items-center justify-end">
                  &euro;/Contribuent
                  <SortArrow column="perCapita" sortKey={sortKey} sortDir={sortDir} />
                </div>
                <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                  Per declarant IRPF / Any
                </div>
              </th>
              <th className={`pb-3 pr-3 text-right ${thSortable}`} onClick={() => handleSort("yoyPct")}>
                <div className="font-semibold text-foreground flex items-center justify-end">
                  vs {prevYear}
                  <SortArrow column="yoyPct" sortKey={sortKey} sortDir={sortDir} />
                </div>
                <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                  Variació anual
                </div>
              </th>
              <th className={`pb-3 text-right ${thSortable}`} onClick={() => handleSort("decadePct")}>
                <div className="font-semibold text-foreground flex items-center justify-end gap-1">
                  Acumulat
                  <SortArrow column="decadePct" sortKey={sortKey} sortDir={sortDir} />
                  <span className="relative group cursor-help">
                    <svg className="w-3.5 h-3.5 text-foreground-muted/60" viewBox="0 0 20 20" fill="currentColor"><circle cx="10" cy="10" r="9" fill="none" stroke="currentColor" strokeWidth="1.5"/><text x="10" y="14.5" textAnchor="middle" fontSize="11" fill="currentColor" fontWeight="600">i</text></svg>
                    <span className="absolute right-0 top-5 z-50 hidden group-hover:block w-64 p-3 text-[10px] normal-case tracking-normal font-normal leading-relaxed text-foreground-muted bg-white border border-black/10 rounded-lg shadow-lg">
                      Compara l&apos;import executat de l&apos;any seleccionat amb el primer any amb dades comparables (&gt;10% del valor actual). Quan un ens canvia de model de finançament, la comparació es fa des del primer any amb dades equivalents.
                    </span>
                  </span>
                </div>
                <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                  Variació des del primer any amb dades
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((entity, i) => {
              const executed = Number(entity.total_executed);
              const approved = Number(entity.total_approved);
              const execPct = approved > 0 ? Math.round((executed / approved) * 100) : null;
              const perCapita = executed / IRPF_DECLARANTS;
              const { yoyPct, isNew, isTopGrowth, isTopCut } = entity;
              return (
                <tr key={entity.entity_slug} className="border-b border-black/5 hover:bg-black/[0.02] transition-colors">
                  <td className="py-3.5 pr-3 text-foreground-muted tabular-nums text-xs">{i + 1}</td>
                  <td className="py-3.5 pr-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link href={`/entitat/${entity.entity_slug}`} className="text-foreground hover:text-primary transition-colors font-medium">
                        {fixEntityName(entity.entity_name)}
                      </Link>
                      {entity.entity_cif && (
                        <span className="text-[10px] text-foreground-subtle tabular-nums">{entity.entity_cif}</span>
                      )}
                      {isNew && (
                        <span className="text-[9px] uppercase tracking-wider font-semibold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">Nou</span>
                      )}
                      {isTopGrowth && (
                        <span className="text-[9px] uppercase tracking-wider font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded whitespace-nowrap">Més creix</span>
                      )}
                      {isTopCut && (
                        <span className="text-[9px] uppercase tracking-wider font-semibold text-red-700 bg-red-50 px-1.5 py-0.5 rounded whitespace-nowrap">Més retallat</span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 pr-3 text-foreground-muted text-xs">
                    {(() => {
                      const party = getAppointingParty(entity.department, `${selectedYear}-12-31`);
                      return (
                        <div className="flex flex-col gap-0.5">
                          <span>{entity.department}</span>
                          {party && (
                            <span className="inline-flex items-center gap-1">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: PARTY_COLORS[party] ?? "#6B7280" }}
                              />
                              <span className="text-[9px] text-foreground-subtle tracking-wide">{party}</span>
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="py-3.5 pr-3 text-right tabular-nums font-semibold">{formatEuros(executed)}</td>
                  <td className="py-3.5 pr-3 text-right tabular-nums text-foreground-muted">{fmtPerCapita(perCapita)}</td>
                  <td className="py-3.5 pr-3 text-right tabular-nums text-xs">
                    {isNew ? (
                      <span className="text-foreground-subtle">{"\u2014"}</span>
                    ) : yoyPct !== null ? (() => {
                      const prevExec = executed / (1 + yoyPct / 100);
                      const yoyAbs = Math.round(executed - prevExec);
                      return (
                        <span className={yoyPct > 0 ? "text-emerald-600" : yoyPct < 0 ? "text-primary" : "text-foreground-muted"}>
                          <span>{yoyAbs >= 0 ? "+" : ""}{formatEuros(yoyAbs)}</span>
                          <br />
                          <span className="opacity-60 text-[10px]">{yoyPct > 0 ? "+" : ""}{yoyPct.toFixed(1)}%</span>
                        </span>
                      );
                    })() : (
                      <span className="text-foreground-subtle">{"\u2014"}</span>
                    )}
                  </td>
                  <td className="py-3.5 text-right tabular-nums text-xs" title={entity.firstDataYear ? `Des de ${entity.firstDataYear}` : undefined}>
                    {entity.decadePct !== null ? (() => {
                      const firstExec = executed / (1 + entity.decadePct / 100);
                      const decadeAbs = Math.round(executed - firstExec);
                      return (
                        <span className={entity.decadePct > 0 ? "text-emerald-600" : entity.decadePct < 0 ? "text-primary" : "text-foreground-muted"}>
                          <span>{decadeAbs >= 0 ? "+" : ""}{formatEuros(decadeAbs)}</span>
                          <br />
                          <span className="opacity-60 text-[10px]">{entity.decadePct > 0 ? "+" : ""}{entity.decadePct.toFixed(0)}%{entity.firstDataYear && ` (${entity.firstDataYear})`}</span>
                        </span>
                      );
                    })() : (
                      <span className="text-foreground-subtle">{"\u2014"}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="sm:hidden space-y-2">
        {shown.map((entity, i) => {
          const executed = Number(entity.total_executed);
          const approved = Number(entity.total_approved);
          const execPct = approved > 0 ? Math.round((executed / approved) * 100) : null;
          const { yoyPct, isNew } = entity;
          return (
            <Link key={entity.entity_slug} href={`/entitat/${entity.entity_slug}`} className="block glass p-4 hover:bg-white/5 transition-colors">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-foreground-muted tabular-nums">{i + 1}</span>
                <span className="text-sm font-medium flex-1 truncate">{fixEntityName(entity.entity_name)}</span>
                <span className="text-sm font-heading text-primary tabular-nums whitespace-nowrap">{formatEuros(executed)}</span>
              </div>
              <div className="flex items-center justify-between text-xs text-foreground-muted mt-1">
                <span className="truncate flex items-center gap-1.5">
                  <span>{entity.department}</span>
                  {(() => {
                    const party = getAppointingParty(entity.department, `${selectedYear}-12-31`);
                    return party ? (
                      <span className="inline-flex items-center gap-0.5 shrink-0">
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: PARTY_COLORS[party] ?? "#6B7280" }}
                        />
                        <span className="text-[9px] text-foreground-subtle">{party}</span>
                      </span>
                    ) : null;
                  })()}
                </span>
                <span className="tabular-nums whitespace-nowrap ml-2">
                  {fmtPerCapita(executed / IRPF_DECLARANTS)}/contribuent
                  {execPct !== null && <span className="ml-2">{execPct}% exec.</span>}
                  {!isNew && yoyPct !== null && (
                    <span className={`ml-2 ${yoyPct > 5 ? "text-emerald-600" : yoyPct < -5 ? "text-primary" : ""}`}>
                      {yoyPct > 0 ? "+" : ""}{yoyPct.toFixed(1)}%
                    </span>
                  )}
                </span>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Load more */}
      {hasMore && (
        <div className="flex justify-center mt-6">
          <button
            onClick={() => setVisible((v) => v + BATCH)}
            className="glass-pill px-6 py-2.5 text-sm text-primary font-medium hover:bg-primary/5 transition-colors"
          >
            Carregar més ({sorted.length - visible} restants)
          </button>
        </div>
      )}
      {!hasMore && sorted.length > BATCH && (
        <p className="text-center text-xs text-foreground-subtle mt-4">
          Mostrant tots els {sorted.length} ens receptors
        </p>
      )}
    </>
  );
}
