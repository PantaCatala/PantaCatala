"use client";

import { useState } from "react";
import Link from "next/link";
import { formatEuros } from "@/lib/utils";
import { IRPF_DECLARANTS } from "@/lib/constants";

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

interface Props {
  entities: RankingEntity[];
  selectedYear: number;
  prevYear: number;
}

const BATCH = 50;

function fmtPerCapita(n: number): string {
  return n.toLocaleString("ca-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " \u20AC";
}

export function BudgetRankingTable({ entities, selectedYear, prevYear }: Props) {
  const [visible, setVisible] = useState(BATCH);

  const shown = entities.slice(0, visible);
  const hasMore = visible < entities.length;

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
              <th className="pb-3 pr-3 text-right">
                <div className="font-semibold text-foreground">Executat {selectedYear}</div>
                <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                  Import obligacions reconegudes
                </div>
              </th>
              <th className="pb-3 pr-3 text-right">
                <div className="font-semibold text-foreground">&euro;/Contribuent</div>
                <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                  Per declarant IRPF
                </div>
              </th>
              <th className="pb-3 pr-3 text-right">
                <div className="font-semibold text-foreground">vs {prevYear}</div>
                <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                  Variació anual
                </div>
              </th>
              <th className="pb-3 text-right">
                <div className="font-semibold text-foreground flex items-center justify-end gap-1">
                  Acumulat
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
                        {entity.entity_name}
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
                  <td className="py-3.5 pr-3 text-foreground-muted text-xs">{entity.department}</td>
                  <td className="py-3.5 pr-3 text-right tabular-nums font-semibold">{formatEuros(executed)}</td>
                  <td className="py-3.5 pr-3 text-right tabular-nums text-foreground-muted">{fmtPerCapita(perCapita)}</td>
                  <td className="py-3.5 pr-3 text-right tabular-nums text-xs">
                    {isNew ? (
                      <span className="text-foreground-subtle">—</span>
                    ) : yoyPct !== null ? (
                      <span className={yoyPct > 5 ? "text-emerald-600 font-medium" : yoyPct < -5 ? "text-primary font-medium" : "text-foreground-muted"}>
                        {yoyPct > 0 ? "+" : ""}{yoyPct.toFixed(1)}%
                      </span>
                    ) : (
                      <span className="text-foreground-subtle">—</span>
                    )}
                  </td>
                  <td className="py-3.5 text-right tabular-nums text-xs" title={entity.firstDataYear ? `Des de ${entity.firstDataYear}` : undefined}>
                    {entity.decadePct !== null ? (
                      <span className={entity.decadePct > 20 ? "text-emerald-600 font-medium" : entity.decadePct < -20 ? "text-primary font-medium" : "text-foreground-muted"}>
                        {entity.decadePct > 0 ? "+" : ""}{entity.decadePct.toFixed(0)}%
                        {entity.firstDataYear && <span className="text-foreground-subtle/60 ml-0.5 text-[9px]">({entity.firstDataYear})</span>}
                      </span>
                    ) : (
                      <span className="text-foreground-subtle">—</span>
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
                <span className="text-sm font-medium flex-1 truncate">{entity.entity_name}</span>
                <span className="text-sm font-heading text-primary tabular-nums whitespace-nowrap">{formatEuros(executed)}</span>
              </div>
              <div className="flex items-center justify-between text-xs text-foreground-muted mt-1">
                <span className="truncate">{entity.department}</span>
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
            Carregar més ({entities.length - visible} restants)
          </button>
        </div>
      )}
      {!hasMore && entities.length > BATCH && (
        <p className="text-center text-xs text-foreground-subtle mt-4">
          Mostrant tots els {entities.length} ens receptors
        </p>
      )}
    </>
  );
}
