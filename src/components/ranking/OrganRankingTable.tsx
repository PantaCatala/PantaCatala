"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Sparkline } from "@/components/shared/Sparkline";
import { ECSemaphore } from "@/components/shared/ECSemaphore";
import { formatEuros } from "@/lib/utils";

export interface OrganRow {
  organ: string;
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
  { key: "total_amount", label: "Volum", className: "text-right" },
  { key: "total_contracts", label: "Ctr.", className: "text-right" },
  { key: "pct_menor", label: "% Menor", className: "text-right" },
  { key: "pct_sole_bidder", label: "% Sol lic.", className: "text-right hidden sm:table-cell" },
  { key: "pct_competitive", label: "% Comp.", className: "text-right hidden sm:table-cell" },
  { key: "pct_top5", label: "% Top 5", className: "text-right hidden md:table-cell" },
];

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

  return (
    <div>
      {/* Results count */}
      <p className="text-xs text-foreground-subtle mb-2">
        {totalCount.toLocaleString("ca-ES")} organismes contractants
      </p>

      <div className="overflow-x-auto -mx-4 sm:mx-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-foreground/10">
              <th className="text-left text-[10px] uppercase tracking-[0.12em] text-foreground-subtle py-2 px-2 sm:px-3">
                EC
              </th>
              <th className="text-left text-[10px] uppercase tracking-[0.12em] text-foreground-subtle py-2 px-2 sm:px-3">
                Organisme
              </th>
              {SORTABLE_COLUMNS.map(col => (
                <th
                  key={col.key}
                  className={`${col.className} text-[10px] uppercase tracking-[0.12em] text-foreground-subtle py-2 px-2 sm:px-3 cursor-pointer hover:text-foreground transition-colors whitespace-nowrap`}
                  onClick={() => handleSort(col.key)}
                >
                  {col.label}
                  {currentSort === col.key && (
                    <span className="ml-0.5">{currentOrder === "desc" ? "↓" : "↑"}</span>
                  )}
                </th>
              ))}
              <th className="text-right text-[10px] uppercase tracking-[0.12em] text-foreground-subtle py-2 px-2 sm:px-3 hidden md:table-cell">
                Evolució
              </th>
            </tr>
          </thead>
          <tbody>
            {organs.map((o, i) => (
              <tr key={o.organ} className="border-t border-foreground/5 hover:bg-foreground/[0.02] transition-colors">
                <td className="py-2 px-2 sm:px-3">
                  <ECSemaphore value={o.ec_semaphore} />
                </td>
                <td className="py-2 px-2 sm:px-3 max-w-[200px] sm:max-w-[300px] truncate font-medium text-foreground">
                  {o.organ}
                </td>
                <td className="py-2 px-2 sm:px-3 text-right tabular-nums">
                  {formatEuros(o.total_amount)}
                </td>
                <td className="py-2 px-2 sm:px-3 text-right tabular-nums">
                  {o.total_contracts.toLocaleString("ca-ES")}
                </td>
                <td className="py-2 px-2 sm:px-3 text-right tabular-nums font-medium" style={{
                  color: (o.pct_menor ?? 0) > 50 ? "#E8342E" : (o.pct_menor ?? 0) > 20 ? "#D9A825" : "#2D9B52"
                }}>
                  {o.pct_menor?.toFixed(1) ?? "—"}%
                </td>
                <td className="py-2 px-2 sm:px-3 text-right tabular-nums hidden sm:table-cell">
                  {o.pct_sole_bidder?.toFixed(1) ?? "—"}%
                </td>
                <td className="py-2 px-2 sm:px-3 text-right tabular-nums hidden sm:table-cell">
                  {o.pct_competitive?.toFixed(1) ?? "—"}%
                </td>
                <td className="py-2 px-2 sm:px-3 text-right tabular-nums hidden md:table-cell">
                  {o.pct_top5?.toFixed(1) ?? "—"}%
                </td>
                <td className="py-2 px-2 sm:px-3 text-right hidden md:table-cell">
                  {o.yearly_data && o.yearly_data.length >= 2 ? (() => {
                    const last = o.yearly_data![o.yearly_data!.length - 1].v;
                    const first = o.yearly_data![0].v;
                    const delta = last - first;
                    const arrow = delta > 5 ? "↑" : delta < -5 ? "↓" : "→";
                    return (
                      <div className="flex items-center justify-end gap-1.5">
                        <Sparkline data={o.yearly_data!} />
                        <span className="text-[10px] tabular-nums whitespace-nowrap" style={{
                          color: last > 50 ? "#E8342E" : last > 20 ? "#D9A825" : "#2D9B52"
                        }}>
                          {last.toFixed(0)}% {arrow}
                        </span>
                      </div>
                    );
                  })() : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex justify-center gap-2 mt-4">
          {currentPage > 1 && (
            <button onClick={() => handlePage(currentPage - 1)} className="glass-pill px-3 py-1.5 text-xs">
              ← Anterior
            </button>
          )}
          <span className="text-xs text-foreground-subtle py-1.5">
            Pàgina {currentPage} de {totalPages}
          </span>
          {currentPage < totalPages && (
            <button onClick={() => handlePage(currentPage + 1)} className="glass-pill px-3 py-1.5 text-xs">
              Següent →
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
              <li><strong className="text-foreground">% Menor</strong> &mdash; Percentatge d&apos;import adjudicat via contracte menor (adjudicaci&oacute; directa, sense compet&egrave;ncia)</li>
              <li><strong className="text-foreground">% Sol lic.</strong> &mdash; Contractes amb un sol licitador (compet&egrave;ncia formal per&ograve; sense competidors reals)</li>
              <li><strong className="text-foreground">% Comp.</strong> &mdash; Procediment obert amb 2+ licitadors (compet&egrave;ncia real de mercat)</li>
              <li><strong className="text-foreground">% Top 5</strong> &mdash; Concentraci&oacute; del volum en els 5 principals adjudicataris</li>
              <li><strong className="text-foreground">Evoluci&oacute;</strong> &mdash; Tend&egrave;ncia anual del % contracte menor (2018&ndash;2025)</li>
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
              <a href="/metodologia#algorisme"
                className="text-primary hover:text-primary-light underline underline-offset-2">
                Metodologia completa &rarr;
              </a>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
