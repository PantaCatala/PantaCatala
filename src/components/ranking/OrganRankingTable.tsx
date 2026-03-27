"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Sparkline } from "@/components/shared/Sparkline";
import { ECSemaphore } from "@/components/shared/ECSemaphore";
import { Tooltip } from "@/components/ui/Tooltip";
import { formatEuros } from "@/lib/utils";

export interface OrganRow {
  organ: string;
  organ_slug: string | null;
  total_contracts: number;
  total_amount: number;
  entity_count: number;
  pct_menor: number | null;
  pct_sole_bidder: number | null;
  pct_competitive: number | null;
  pct_top5: number | null;
  ec_semaphore: string;
  yearly_data: { y: number; v: number }[] | null;
  total_count: number;
}

interface Props {
  organs: OrganRow[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
  currentSort: string;
  currentOrder: string;
}

const SORTABLE_COLUMNS = [
  { key: "total_amount", label: "Import", tip: "Volum total adjudicat per aquest organisme (EUR, sense IVA)", hideOnMobile: false },
  { key: "total_contracts", label: "Contractes", tip: "Nombre total de contractes adjudicats", hideOnMobile: true },
  { key: "pct_menor", label: "Adj. directa", tip: "% d'import adjudicat via contracte menor — sense cap procés competitiu (llindar CE: >20% = vermell)", hideOnMobile: false },
  { key: "pct_sole_bidder", label: "Sol licitador", tip: "% de contractes on només s'ha presentat 1 licitador — competència formal sense competidors reals (llindar CE: >20% = vermell)", hideOnMobile: true },
  { key: "pct_competitive", label: "Competitiu", tip: "% de contractes amb procediment obert i 2+ licitadors — competència real de mercat", hideOnMobile: true },
  { key: "pct_top5", label: "Concentraci\u00f3", tip: "% del volum total adjudicat als 5 principals beneficiaris. Alt = pocs beneficiaris reben la majoria dels diners", hideOnMobile: true },
];

const PAGE_SIZE = 50;

export function OrganRankingTable({ organs, totalCount, currentPage, totalPages, currentSort, currentOrder }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function handleSort(key: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (currentSort === key) {
      params.set("order", currentOrder === "desc" ? "asc" : "desc");
    } else {
      params.set("sort", key);
      params.set("order", "desc");
    }
    params.set("page", "1");
    router.push(`/contractes?${params.toString()}`, { scroll: false });
  }

  function handlePage(page: number) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(page));
    router.push(`/contractes?${params.toString()}`, { scroll: false });
  }

  const startRank = (currentPage - 1) * PAGE_SIZE;

  return (
    <div>
      {/* Desktop Table — matches ContractsRankingTable glass styling */}
      <div className="hidden sm:block glass overflow-hidden">
        <table className="w-full text-xs">
          <thead className="glass-subtle">
            <tr>
              <th className="px-3 py-2.5 text-left text-foreground-subtle uppercase tracking-[0.1em] w-10">
                #
              </th>
              <th className="px-3 py-2.5 text-left text-foreground-subtle uppercase tracking-[0.1em] w-8">
                <Tooltip label="EC" description="Semàfor de la Comissió Europea (EC Single Market Scoreboard). Vermell: >20% adj. directa o sol licitador. Taronja: 10-20%. Verd: <10%." />
              </th>
              <th className="px-3 py-2.5 text-left text-foreground-subtle uppercase tracking-[0.1em]">
                Organisme
              </th>
              {SORTABLE_COLUMNS.map(col => (
                <th
                  key={col.key}
                  className={`px-3 py-2.5 text-right text-foreground-subtle uppercase tracking-[0.1em] cursor-pointer hover:text-foreground transition-colors whitespace-nowrap ${col.hideOnMobile ? "hidden lg:table-cell" : ""}`}
                  onClick={() => handleSort(col.key)}
                >
                  <span className="inline-flex items-center gap-1 justify-end">
                    <Tooltip label={col.label} description={col.tip} />
                    {currentSort === col.key && (
                      <span className="text-primary">
                        {currentOrder === "desc" ? "\u2193" : "\u2191"}
                      </span>
                    )}
                  </span>
                </th>
              ))}
              <th className="px-3 py-2.5 text-right text-foreground-subtle uppercase tracking-[0.1em] hidden xl:table-cell">
                <Tooltip label="Evoluci&oacute;" description="Tendència anual del % d'adjudicació directa (2018–2025). Vermell = empitjora, verd = millora. El valor indica el % actual." />
              </th>
            </tr>
          </thead>
          <tbody>
            {organs.map((o, i) => (
              <tr key={o.organ} className="border-t border-white/20 hover:bg-white/30 transition-colors">
                <td className="px-3 py-2.5 text-foreground-subtle tabular-nums">
                  {startRank + i + 1}
                </td>
                <td className="px-3 py-2.5">
                  <ECSemaphore value={o.ec_semaphore} />
                </td>
                <td className="px-3 py-2.5 font-medium max-w-[250px] truncate">
                  {o.organ_slug ? (
                    <Link
                      href={`/contractes/organ/${o.organ_slug}`}
                      className="text-primary hover:text-primary-light"
                    >
                      {o.organ}
                    </Link>
                  ) : (
                    <span className="text-foreground">{o.organ}</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {formatEuros(o.total_amount)}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-foreground-muted hidden lg:table-cell">
                  {o.total_contracts.toLocaleString("ca-ES")}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums font-medium" style={{
                  color: (o.pct_menor ?? 0) > 50 ? "#E8342E" : (o.pct_menor ?? 0) > 20 ? "#D9A825" : "#2D9B52"
                }}>
                  {o.pct_menor?.toFixed(1) ?? "\u2014"}%
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-foreground-muted hidden lg:table-cell">
                  {o.pct_sole_bidder?.toFixed(1) ?? "\u2014"}%
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-foreground-muted hidden lg:table-cell">
                  {o.pct_competitive?.toFixed(1) ?? "\u2014"}%
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-foreground-muted hidden lg:table-cell">
                  {o.pct_top5?.toFixed(1) ?? "\u2014"}%
                </td>
                <td className="px-3 py-2.5 text-right hidden xl:table-cell">
                  {o.yearly_data && o.yearly_data.length >= 2 ? (() => {
                    // Filter out current incomplete year (2026) — distorts trend
                    const currentYear = new Date().getFullYear();
                    const filtered = o.yearly_data!.filter(d => d.y < currentYear);
                    if (filtered.length < 2) return "\u2014";
                    const last = filtered[filtered.length - 1].v;
                    const first = filtered[0].v;
                    const delta = last - first;
                    const arrow = delta > 5 ? "\u2191" : delta < -5 ? "\u2193" : "\u2192";
                    return (
                      <div className="flex items-center justify-end gap-1.5">
                        <Sparkline data={filtered} />
                        <span className="text-[10px] tabular-nums whitespace-nowrap" style={{
                          color: last > 50 ? "#E8342E" : last > 20 ? "#D9A825" : "#2D9B52"
                        }}>
                          {last.toFixed(0)}% {arrow}
                        </span>
                      </div>
                    );
                  })() : "\u2014"}
                </td>
              </tr>
            ))}

            {organs.length === 0 && (
              <tr>
                <td colSpan={10} className="px-3 py-8 text-center text-foreground-subtle">
                  Cap organisme trobat
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards — matches ContractsRankingTable mobile pattern */}
      <div className="sm:hidden space-y-2">
        {organs.map((o, i) => {
          const CardWrapper = o.organ_slug
            ? ({ children }: { children: React.ReactNode }) => (
                <Link href={`/contractes/organ/${o.organ_slug}`} className="glass p-3 space-y-1.5 block">
                  {children}
                </Link>
              )
            : ({ children }: { children: React.ReactNode }) => (
                <div className="glass p-3 space-y-1.5">{children}</div>
              );
          return (
          <CardWrapper key={o.organ}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-foreground-subtle text-xs tabular-nums">{startRank + i + 1}</span>
                <ECSemaphore value={o.ec_semaphore} />
              </div>
              <span className="text-xs tabular-nums font-medium">{formatEuros(o.total_amount)}</span>
            </div>
            <p className="font-medium text-foreground text-sm truncate">{o.organ}</p>
            <div className="flex items-center gap-3 text-xs text-foreground-muted">
              <span>
                <span className="font-medium" style={{
                  color: (o.pct_menor ?? 0) > 50 ? "#E8342E" : (o.pct_menor ?? 0) > 20 ? "#D9A825" : "#2D9B52"
                }}>
                  {o.pct_menor?.toFixed(0) ?? "\u2014"}%
                </span>
                {" "}adj. directa
              </span>
              <span>{o.total_contracts.toLocaleString("ca-ES")} ctr.</span>
              {o.yearly_data && o.yearly_data.length >= 2 && (
                <Sparkline data={o.yearly_data} width={48} height={18} />
              )}
            </div>
          </CardWrapper>
          );
        })}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex justify-center gap-2 mt-4">
          {currentPage > 1 && (
            <button onClick={() => handlePage(currentPage - 1)} className="glass-pill px-3 py-1.5 text-xs">
              &larr; Anterior
            </button>
          )}
          <span className="text-xs text-foreground-subtle py-1.5">
            P&agrave;gina {currentPage} de {totalPages}
          </span>
          {currentPage < totalPages && (
            <button onClick={() => handlePage(currentPage + 1)} className="glass-pill px-3 py-1.5 text-xs">
              Seg&uuml;ent &rarr;
            </button>
          )}
        </div>
      )}

      {/* Legend and methodology context */}
      <div className="glass-subtle p-4 mt-4 rounded-xl space-y-3 text-xs text-foreground-muted leading-relaxed">
        <div>
          <p className="font-medium text-foreground text-sm mb-2">Metodologia</p>
          <p>
            Classificaci&oacute; basada en l&apos;<strong className="text-foreground">EC Single Market Scoreboard</strong> de
            la Comissi&oacute; Europea, el marc de refer&egrave;ncia internacional per avaluar la
            competitivitat en contractaci&oacute; p&uacute;blica.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <p className="font-medium text-foreground mb-1">Columnes</p>
            <ul className="space-y-0.5">
              <li><strong className="text-foreground">Adj. directa</strong> &mdash; % d&apos;import adjudicat via contracte menor (sense competici&oacute;, adjudicaci&oacute; directa)</li>
              <li><strong className="text-foreground">Sol licitador</strong> &mdash; % de contractes amb un &uacute;nic licitador (compet&egrave;ncia formal sense competidors reals)</li>
              <li><strong className="text-foreground">Competitiu</strong> &mdash; % de contractes amb procediment obert i 2+ licitadors (compet&egrave;ncia real de mercat)</li>
              <li><strong className="text-foreground">Concentraci&oacute;</strong> &mdash; % del volum adjudicat als 5 principals beneficiaris</li>
              <li><strong className="text-foreground">Evoluci&oacute;</strong> &mdash; Tend&egrave;ncia anual del % d&apos;adjudicaci&oacute; directa (2018&ndash;2025)</li>
            </ul>
          </div>
          <div>
            <p className="font-medium text-foreground mb-1">Sem&agrave;for EC (Comissi&oacute; Europea)</p>
            <ul className="space-y-0.5">
              <li>🟢 <strong className="text-green-700">Verd</strong> &mdash; &lt;10% adjudicaci&oacute; directa i &lt;10% sol licitador (dins l&apos;est&agrave;ndard europeu)</li>
              <li>🟡 <strong className="text-amber-600">Taronja</strong> &mdash; 10&ndash;20% (per sobre de la mitjana europea)</li>
              <li>🔴 <strong className="text-red-600">Vermell</strong> &mdash; &gt;20% (supera el llindar cr&iacute;tic de la CE)</li>
            </ul>
            <p className="mt-1.5 text-[10px]">
              Font:{" "}
              <a href="https://single-market-scoreboard.ec.europa.eu/business-framework-conditions/public-procurement_en"
                target="_blank" rel="noopener noreferrer"
                className="text-primary hover:text-primary-light underline underline-offset-2">
                EC Single Market Scoreboard &mdash; Public Procurement
              </a>
              {" "}&middot;{" "}
              <Link href="/metodologia#algorisme"
                className="text-primary hover:text-primary-light underline underline-offset-2">
                Metodologia completa &rarr;
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
