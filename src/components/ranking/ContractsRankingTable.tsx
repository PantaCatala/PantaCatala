"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { formatEuros, getScoreCategory } from "@/lib/utils";
import type { Entity } from "@/types";

interface ContractsRankingTableProps {
  entities: Entity[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
  currentSort: string;
  currentOrder: "asc" | "desc";
  currentQuery: string;
}

const SORTABLE_COLUMNS = [
  { key: "menjometre_score", label: "Score", center: true },
  { key: "total_contract_amount", label: "Import" },
  { key: "total_contracts", label: "Contractes" },
  { key: "name", label: "Entitat" },
] as const;

const PAGE_SIZE = 50;

export function ContractsRankingTable({
  entities,
  totalCount,
  currentPage,
  totalPages,
  currentSort,
  currentOrder,
  currentQuery,
}: ContractsRankingTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function updateParams(updates: Record<string, string>) {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([k, v]) => {
      if (v) params.set(k, v);
      else params.delete(k);
    });
    router.push(`/contractes?${params.toString()}`);
  }

  function handleSort(column: string) {
    const newOrder =
      currentSort === column && currentOrder === "desc" ? "asc" : "desc";
    updateParams({ sort: column, order: newOrder, page: "1" });
  }

  const startRank = (currentPage - 1) * PAGE_SIZE;

  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function shareEntity(entity: Entity) {
    const url = `https://menjometre.cat/entitat/${entity.slug}`;
    const text = `${entity.name} ha rebut ${formatEuros(entity.total_contract_amount)} en contractes públics. ${entity.sole_source_pct > 0 ? `${entity.sole_source_pct.toFixed(0)}% sense competència.` : ""} → ${url}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(entity.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // fallback
    }
  }

  return (
    <div>
      {/* Desktop Table */}
      <div className="hidden sm:block glass overflow-hidden">
        <table className="w-full text-xs">
          <thead className="glass-subtle">
            <tr>
              <th className="px-3 py-2.5 text-left text-foreground-subtle uppercase tracking-[0.1em] w-10">
                #
              </th>
              {SORTABLE_COLUMNS.map((col) => (
                <th
                  key={col.key}
                  className="px-3 py-2.5 text-left text-foreground-subtle uppercase tracking-[0.1em] cursor-pointer hover:text-foreground transition-colors"
                  onClick={() => handleSort(col.key)}
                >
                  <span className="inline-flex items-center gap-1">
                    {col.label}
                    {currentSort === col.key && (
                      <span className="text-primary">
                        {currentOrder === "desc" ? "\u2193" : "\u2191"}
                      </span>
                    )}
                  </span>
                </th>
              ))}
              <th className="px-3 py-2.5 text-left text-foreground-subtle uppercase tracking-[0.1em]">
                Tipus
              </th>
              <th className="px-2 py-2.5 w-8" />
            </tr>
          </thead>
          <tbody>
            {entities.map((entity, index) => (
              <tr
                key={entity.id}
                className="border-t border-white/20 hover:bg-white/30 transition-colors group"
              >
                <td className="px-3 py-2.5 text-foreground-subtle tabular-nums">
                  {startRank + index + 1}
                </td>
                <td className="px-2 py-2.5 text-center">
                  {entity.menjometre_score > 0 ? (() => {
                    const cat = getScoreCategory(entity.menjometre_score);
                    const colorMap: Record<string, string> = {
                      baix: "bg-green-500/15 text-green-700",
                      moderat: "bg-yellow-500/15 text-yellow-700",
                      alt: "bg-orange-500/15 text-orange-700",
                      "molt-alt": "bg-red-500/15 text-red-700",
                    };
                    return (
                      <span
                        className={`inline-block text-[10px] font-semibold tabular-nums px-2 py-0.5 rounded-full ${colorMap[cat.key] ?? ""}`}
                        title={cat.labelCa}
                      >
                        {entity.menjometre_score.toFixed(0)}
                      </span>
                    );
                  })() : (
                    <span className="text-foreground-subtle text-[10px]">—</span>
                  )}
                </td>
                <td className="px-3 py-2.5 tabular-nums">
                  {formatEuros(entity.total_contract_amount)}
                </td>
                <td className="px-3 py-2.5 text-foreground-muted tabular-nums">
                  {entity.total_contracts.toLocaleString("ca-ES")}
                </td>
                <td className="px-3 py-2.5">
                  <Link
                    href={`/entitat/${entity.slug.toLowerCase()}`}
                    className="text-primary hover:text-primary-light"
                  >
                    {entity.name}
                  </Link>
                  {entity.municipality && (
                    <span className="text-foreground-subtle text-[10px] ml-2">
                      {entity.municipality}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-foreground-subtle text-[11px]">
                  {entity.primary_contract_type ?? "—"}
                </td>
                <td className="px-2 py-2.5 text-center">
                  <button
                    onClick={(e) => { e.stopPropagation(); shareEntity(entity); }}
                    className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-white/50"
                    title="Comparteix"
                  >
                    {copiedId === entity.id ? (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-green-600">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-foreground-subtle">
                        <circle cx="18" cy="5" r="3" />
                        <circle cx="6" cy="12" r="3" />
                        <circle cx="18" cy="19" r="3" />
                        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                        <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                      </svg>
                    )}
                  </button>
                </td>
              </tr>
            ))}

            {entities.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-12 text-center text-foreground-muted">
                  {currentQuery
                    ? `Cap resultat per "${currentQuery}"`
                    : "No hi ha dades disponibles"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="sm:hidden space-y-2">
        {entities.map((entity, index) => (
          <Link
            key={entity.id}
            href={`/entitat/${entity.slug.toLowerCase()}`}
            className="glass glass-hover block p-4"
          >
            <div className="flex items-start gap-3">
              <span className="text-lg text-foreground-subtle tabular-nums font-heading w-8 text-right flex-shrink-0">
                {startRank + index + 1}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium truncate text-primary flex-1">
                    {entity.name}
                  </p>
                </div>
                <div className="flex items-center gap-3 mt-1">
                  <span className="text-xs tabular-nums font-medium">
                    {formatEuros(entity.total_contract_amount)}
                  </span>
                  <span className="text-[11px] text-foreground-subtle">
                    {entity.total_contracts} contr.
                  </span>
                  {entity.primary_contract_type && (
                    <span className="text-[11px] text-foreground-subtle">
                      {entity.primary_contract_type}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </Link>
        ))}

        {entities.length === 0 && (
          <div className="glass text-center py-12 text-foreground-muted">
            {currentQuery
              ? `Cap resultat per "${currentQuery}"`
              : "No hi ha dades disponibles"}
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex flex-col sm:flex-row items-center sm:justify-between gap-2 mt-6">
          <p className="text-xs text-foreground-subtle uppercase tracking-[0.1em]">
            {startRank + 1}–{Math.min(startRank + PAGE_SIZE, totalCount)} de{" "}
            {totalCount}
          </p>
          <div className="flex gap-1">
            <button
              onClick={() => updateParams({ page: String(currentPage - 1) })}
              disabled={currentPage <= 1}
              className="glass-pill px-3 py-1.5 text-xs disabled:opacity-20"
            >
              Anterior
            </button>
            <span className="px-3 py-1.5 text-xs text-foreground-muted tabular-nums">
              {currentPage}/{totalPages}
            </span>
            <button
              onClick={() => updateParams({ page: String(currentPage + 1) })}
              disabled={currentPage >= totalPages}
              className="glass-pill px-3 py-1.5 text-xs disabled:opacity-20"
            >
              Seguent
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
