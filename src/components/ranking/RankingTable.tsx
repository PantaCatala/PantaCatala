"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { formatEuros, getScoreCategory } from "@/lib/utils";
import type { Entity } from "@/types";

const BENEFICIARY_LABELS: Record<string, string> = {
  FSA: "Persona fisica",
  JSA: "Entitat sense act. economica",
  PFA: "PIME / Persona amb act. economica",
  GRA: "Gran empresa",
};

interface RankingTableProps {
  entities: Entity[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
  currentSort: string;
  currentOrder: "asc" | "desc";
  currentQuery: string;
  departments: string[];
  years: number[];
  showAccountability?: boolean;
  showCompensation?: boolean;
}

const SORTABLE_COLUMNS = [
  { key: "total_amount", label: "Subvencions" },
  { key: "total_public_funds", label: "Fons públics" },
  { key: "total_grants", label: "Subv." },
  { key: "name", label: "Entitat" },
] as const;

const ACCOUNTABILITY_COLUMNS = [
  { key: "accountability_ratio", label: "Transp." },
  { key: "grant_dependency_pct", label: "Dep. subv." },
] as const;

const COMPENSATION_COLUMNS = [
  { key: "avg_personnel_cost_pct", label: "Cost personal %" },
  { key: "exec_compensation_total", label: "Retrib. directius" },
  { key: "exec_comp_to_grants_pct", label: "Retrib./subv. %" },
] as const;

export function RankingTable({
  entities,
  totalCount,
  currentPage,
  totalPages,
  currentSort,
  currentOrder,
  currentQuery,
  showAccountability = false,
  showCompensation = false,
}: RankingTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function updateParams(updates: Record<string, string>) {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([k, v]) => {
      if (v) params.set(k, v);
      else params.delete(k);
    });
    router.push(`/subvencions?${params.toString()}`);
  }

  function handleSort(column: string) {
    const newOrder =
      currentSort === column && currentOrder === "desc" ? "asc" : "desc";
    updateParams({ sort: column, order: newOrder, page: "1" });
  }

  function handleSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const q = formData.get("q") as string;
    updateParams({ q, page: "1" });
  }

  const PAGE_SIZE = 50;
  const startRank = (currentPage - 1) * PAGE_SIZE;

  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function shareEntity(entity: Entity) {
    const url = `https://menjometre.cat/entitat/${entity.cif || entity.slug}`;
    const score = entity.menjometre_score > 0 ? ` Menjòmetre score: ${entity.menjometre_score.toFixed(1)}` : "";
    const text = `${entity.name} ha rebut ${formatEuros(entity.total_amount)} en subvencions (${entity.first_grant_year ?? ""}–${entity.last_grant_year ?? ""}).${score} → ${url}`;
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
      {/* Export */}
      <div className="flex justify-end gap-1 mb-4">
        <Link
          href="/api/export?format=csv"
          className="glass-pill px-3 py-2 text-foreground-muted hover:text-foreground text-xs"
        >
          CSV
        </Link>
        <Link
          href="/api/export?format=json"
          className="glass-pill px-3 py-2 text-foreground-muted hover:text-foreground text-xs"
        >
          JSON
        </Link>
      </div>

      {/* Desktop Table */}
      <div className="hidden sm:block glass overflow-hidden">
        <table className="w-full text-xs">
          <thead className="glass-subtle">
            <tr>
              <th className="px-3 py-2.5 text-left text-foreground-subtle uppercase tracking-[0.1em] w-10">
                #
              </th>
              {!showCompensation && (
                <th
                  className="px-3 py-2.5 text-center text-foreground-subtle uppercase tracking-[0.1em] w-20 cursor-pointer hover:text-foreground transition-colors"
                  onClick={() => handleSort("menjometre_score")}
                >
                  <span className="inline-flex items-center gap-1">
                    Score
                    {currentSort === "menjometre_score" && (
                      <span className="text-primary">
                        {currentOrder === "desc" ? "\u2193" : "\u2191"}
                      </span>
                    )}
                  </span>
                </th>
              )}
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
              {showCompensation ? (
                <>
                  {COMPENSATION_COLUMNS.map((col) => (
                    <th
                      key={col.key}
                      className="px-3 py-2.5 text-center text-foreground-subtle uppercase tracking-[0.1em] w-24 cursor-pointer hover:text-foreground transition-colors"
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
                </>
              ) : showAccountability ? (
                <>
                  <th className="px-3 py-2.5 text-center text-foreground-subtle uppercase tracking-[0.1em] w-16">
                    Registre
                  </th>
                  <th className="px-3 py-2.5 text-center text-foreground-subtle uppercase tracking-[0.1em] w-16">
                    Comptes
                  </th>
                  {ACCOUNTABILITY_COLUMNS.map((col) => (
                    <th
                      key={col.key}
                      className="px-3 py-2.5 text-center text-foreground-subtle uppercase tracking-[0.1em] w-16 cursor-pointer hover:text-foreground transition-colors"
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
                </>
              ) : (
                <th className="px-3 py-2.5 text-center text-foreground-subtle uppercase tracking-[0.1em] w-16">
                  Transp.
                </th>
              )}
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
                {!showCompensation && <td className="px-3 py-2.5 text-center">
                  {entity.menjometre_score > 0 ? (() => {
                    const cat = getScoreCategory(entity.menjometre_score);
                    const colorMap: Record<string, string> = {
                      baix: "bg-green-500/15 text-green-700 border-green-500/20",
                      moderat: "bg-yellow-500/15 text-yellow-700 border-yellow-500/20",
                      alt: "bg-orange-500/15 text-orange-700 border-orange-500/20",
                      "molt-alt": "bg-red-500/15 text-red-700 border-red-500/20",
                    };
                    return (
                      <span className={`inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.05em] px-2 py-0.5 rounded-full border ${colorMap[cat.key] ?? ""}`}>
                        {entity.menjometre_score.toFixed(0)}
                        <span className="text-[10px] font-normal opacity-70">{cat.labelCa}</span>
                      </span>
                    );
                  })() : (
                    <span className="text-foreground-subtle text-[10px]">—</span>
                  )}
                </td>}
                <td className="px-3 py-2.5 tabular-nums">
                  {formatEuros(entity.total_amount)}
                </td>
                <td className="px-3 py-2.5 tabular-nums text-foreground-muted">
                  {entity.total_public_funds > entity.total_amount
                    ? formatEuros(entity.total_public_funds)
                    : <span className="text-foreground-subtle">—</span>}
                </td>
                <td className="px-3 py-2.5 text-foreground-muted tabular-nums">
                  {entity.total_grants}
                </td>
                <td className="px-3 py-2.5">
                  <Link
                    href={`/entitat/${entity.cif || entity.slug}`}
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
                <td className="px-3 py-2.5 text-foreground-subtle">
                  {entity.beneficiary_type
                    ? BENEFICIARY_LABELS[entity.beneficiary_type] ?? entity.beneficiary_type
                    : "-"}
                </td>
                {showCompensation ? (
                  <>
                    <td className="px-3 py-2.5 text-center">
                      {entity.avg_personnel_cost_pct != null ? (
                        <span
                          className={`inline-block text-[10px] tabular-nums px-1.5 py-0.5 rounded-full font-medium ${
                            entity.avg_personnel_cost_pct >= 70
                              ? "bg-red-500/10 text-red-700"
                              : entity.avg_personnel_cost_pct >= 40
                                ? "bg-yellow-500/10 text-yellow-700"
                                : "bg-green-500/10 text-green-700"
                          }`}
                        >
                          {entity.avg_personnel_cost_pct.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="text-foreground-subtle text-[10px]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center tabular-nums text-[11px]">
                      {entity.exec_compensation_total != null ? (
                        formatEuros(entity.exec_compensation_total)
                      ) : (
                        <span className="text-foreground-subtle text-[10px]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {entity.exec_comp_to_grants_pct != null ? (
                        <span
                          className={`inline-block text-[10px] tabular-nums px-1.5 py-0.5 rounded-full font-medium ${
                            entity.exec_comp_to_grants_pct >= 25
                              ? "bg-red-500/10 text-red-700"
                              : entity.exec_comp_to_grants_pct >= 10
                                ? "bg-yellow-500/10 text-yellow-700"
                                : "bg-green-500/10 text-green-700"
                          }`}
                        >
                          {entity.exec_comp_to_grants_pct.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="text-foreground-subtle text-[10px]">—</span>
                      )}
                    </td>
                  </>
                ) : showAccountability ? (
                  <>
                    <td className="px-3 py-2.5 text-center">
                      {entity.in_official_registry != null ? (
                        <span className={entity.in_official_registry ? "text-green-600" : "text-red-500"}>
                          {entity.in_official_registry ? "✓" : "✗"}
                        </span>
                      ) : (
                        <span className="text-foreground-subtle text-[10px]">-</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {entity.files_accounts != null ? (
                        entity.files_accounts ? (
                          <span className="text-green-600">✓</span>
                        ) : (
                          <span className="text-foreground-subtle">—</span>
                        )
                      ) : (
                        <span className="text-foreground-subtle text-[10px]">-</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {entity.accountability_ratio != null ? (
                        <span
                          className={`inline-block text-[10px] tabular-nums px-1.5 py-0.5 rounded-full font-medium ${
                            entity.accountability_ratio >= 70
                              ? "bg-green-500/10 text-green-700"
                              : entity.accountability_ratio >= 40
                                ? "bg-yellow-500/10 text-yellow-700"
                                : "bg-red-500/10 text-red-700"
                          }`}
                        >
                          {entity.accountability_ratio.toFixed(0)}
                        </span>
                      ) : (
                        <span className="text-foreground-subtle text-[10px]">-</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {entity.grant_dependency_pct != null ? (
                        <span
                          className={`inline-block text-[10px] tabular-nums px-1.5 py-0.5 rounded-full font-medium ${
                            entity.grant_dependency_pct >= 70
                              ? "bg-red-500/10 text-red-700"
                              : entity.grant_dependency_pct >= 40
                                ? "bg-yellow-500/10 text-yellow-700"
                                : "bg-green-500/10 text-green-700"
                          }`}
                        >
                          {entity.grant_dependency_pct.toFixed(0)}%
                        </span>
                      ) : (
                        <span className="text-foreground-subtle text-[10px]">-</span>
                      )}
                    </td>
                  </>
                ) : (
                  <td className="px-3 py-2.5 text-center">
                    {entity.accountability_ratio != null ? (
                      <span
                        className={`inline-block text-[10px] tabular-nums px-1.5 py-0.5 rounded-full font-medium ${
                          entity.accountability_ratio >= 70
                            ? "bg-green-500/10 text-green-700"
                            : entity.accountability_ratio >= 40
                              ? "bg-yellow-500/10 text-yellow-700"
                              : "bg-red-500/10 text-red-700"
                        }`}
                      >
                        {entity.accountability_ratio.toFixed(0)}
                      </span>
                    ) : (
                      <span className="text-foreground-subtle text-[10px]">-</span>
                    )}
                  </td>
                )}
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
                <td
                  colSpan={showCompensation ? 9 : showAccountability ? 11 : 8}
                  className="px-3 py-12 text-center text-foreground-muted"
                >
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
            href={`/entitat/${entity.cif || entity.slug}`}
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
                  {entity.menjometre_score > 0 && (() => {
                    const cat = getScoreCategory(entity.menjometre_score);
                    const colorMap: Record<string, string> = {
                      baix: "bg-green-500/15 text-green-700",
                      moderat: "bg-yellow-500/15 text-yellow-700",
                      alt: "bg-orange-500/15 text-orange-700",
                      "molt-alt": "bg-red-500/15 text-red-700",
                    };
                    return (
                      <span className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded-full flex-shrink-0 ${colorMap[cat.key] ?? ""}`}>
                        {entity.menjometre_score.toFixed(0)}
                      </span>
                    );
                  })()}
                </div>
                <div className="flex items-center gap-3 mt-1">
                  <span className="text-xs tabular-nums font-medium">
                    {formatEuros(entity.total_amount)}
                  </span>
                  <span className="text-[10px] text-foreground-subtle">
                    {entity.total_grants} subv.
                  </span>
                  {entity.municipality && (
                    <span className="text-[10px] text-foreground-subtle truncate">
                      {entity.municipality}
                    </span>
                  )}
                </div>
                {showCompensation && (
                  <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                    {entity.avg_personnel_cost_pct != null && (
                      <span
                        className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded-full font-medium ${
                          entity.avg_personnel_cost_pct >= 70
                            ? "bg-red-500/10 text-red-700"
                            : entity.avg_personnel_cost_pct >= 40
                              ? "bg-yellow-500/10 text-yellow-700"
                              : "bg-green-500/10 text-green-700"
                        }`}
                      >
                        Personal {entity.avg_personnel_cost_pct.toFixed(1)}%
                      </span>
                    )}
                    {entity.exec_compensation_total != null && (
                      <span className="text-[10px] text-foreground-subtle tabular-nums">
                        Retrib. {formatEuros(entity.exec_compensation_total)}
                      </span>
                    )}
                    {entity.exec_comp_to_grants_pct != null && (
                      <span
                        className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded-full font-medium ${
                          entity.exec_comp_to_grants_pct >= 25
                            ? "bg-red-500/10 text-red-700"
                            : entity.exec_comp_to_grants_pct >= 10
                              ? "bg-yellow-500/10 text-yellow-700"
                              : "bg-green-500/10 text-green-700"
                        }`}
                      >
                        Retrib./subv. {entity.exec_comp_to_grants_pct.toFixed(1)}%
                      </span>
                    )}
                  </div>
                )}
                {showAccountability && (
                  <div className="flex flex-col items-end gap-0.5 flex-shrink-0">
                    {entity.in_official_registry != null && (
                      <span className={`text-[10px] ${entity.in_official_registry ? "text-green-600" : "text-red-500"}`}>
                        {entity.in_official_registry ? "✓ Reg." : "✗ Reg."}
                      </span>
                    )}
                    {entity.files_accounts != null && (
                      entity.files_accounts ? (
                        <span className="text-[10px] text-green-600">✓ Comp.</span>
                      ) : (
                        <span className="text-[10px] text-foreground-subtle">— Comp.</span>
                      )
                    )}
                    {entity.grant_dependency_pct != null && (
                      <span className="text-[10px] text-foreground-subtle tabular-nums">
                        Dep. {entity.grant_dependency_pct.toFixed(0)}%
                      </span>
                    )}
                  </div>
                )}
              </div>
              {entity.accountability_ratio != null && (
                <span
                  className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded-full font-medium flex-shrink-0 ${
                    entity.accountability_ratio >= 70
                      ? "bg-green-500/10 text-green-700"
                      : entity.accountability_ratio >= 40
                        ? "bg-yellow-500/10 text-yellow-700"
                        : "bg-red-500/10 text-red-700"
                  }`}
                >
                  {entity.accountability_ratio.toFixed(0)}
                </span>
              )}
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
        <div className="flex items-center justify-between mt-6">
          <p className="text-xs text-foreground-subtle uppercase tracking-[0.1em]">
            {startRank + 1}–{Math.min(startRank + PAGE_SIZE, totalCount)} de{" "}
            {totalCount}
          </p>
          <div className="flex gap-1">
            <button
              onClick={() =>
                updateParams({ page: String(currentPage - 1) })
              }
              disabled={currentPage <= 1}
              className="glass-pill px-3 py-1.5 text-xs disabled:opacity-20"
            >
              Anterior
            </button>
            <span className="px-3 py-1.5 text-xs text-foreground-muted tabular-nums">
              {currentPage}/{totalPages}
            </span>
            <button
              onClick={() =>
                updateParams({ page: String(currentPage + 1) })
              }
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
