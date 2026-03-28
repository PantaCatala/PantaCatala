"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { formatEurosExact } from "@/lib/utils";
import type { Contract } from "@/types";

interface ContractFilters {
  year: string;
  type: string;
  organ: string;
  search: string;
  sort: string;
}

interface Props {
  entityIdentifier: string;
  initialContracts: Contract[];
  initialCount: number;
  initialTotalPages: number;
  firstYear: number;
  lastYear: number;
  organs: string[];
}

const PAGE_SIZE = 20;

function SortTh({ label, sortKey, currentSort, onSort, className }: {
  label: string;
  sortKey: string;
  currentSort: string;
  onSort: (key: string) => void;
  className?: string;
}) {
  const isDesc = currentSort === `${sortKey}_desc`;
  const isAsc = currentSort === `${sortKey}_asc`;
  return (
    <th
      className={`pb-2 pr-4 cursor-pointer select-none hover:text-foreground transition-colors ${className ?? ""}`}
      onClick={() => onSort(sortKey)}
    >
      <span className="inline-flex items-center gap-0.5">
        {label}
        {isDesc ? <span className="text-primary">↓</span>
          : isAsc ? <span className="text-primary">↑</span>
          : <span className="text-foreground-subtle/30">↕</span>}
      </span>
    </th>
  );
}

export function ContractsSectionClient({
  entityIdentifier,
  initialContracts,
  initialCount,
  initialTotalPages,
  firstYear,
  lastYear,
  organs,
}: Props) {
  const searchParams = useSearchParams();

  const [filters, setFilters] = useState<ContractFilters>({
    year: searchParams.get("cy") || "",
    type: searchParams.get("ct") || "",
    organ: searchParams.get("co") || "",
    search: searchParams.get("cq") || "",
    sort: searchParams.get("cs") || "date_desc",
  });
  const [page, setPage] = useState(Math.max(1, parseInt(searchParams.get("cp") || "1") || 1));
  const [contracts, setContracts] = useState<Contract[]>(initialContracts);
  const [count, setCount] = useState(initialCount);
  const [totalPages, setTotalPages] = useState(initialTotalPages);
  const [isLoading, setIsLoading] = useState(false);
  const isFirstRender = useRef(true);
  const [localSearch, setLocalSearch] = useState(filters.search);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Build URL params for silent history update
  const buildUrlParams = useCallback((f: ContractFilters, p: number) => {
    const params = new URLSearchParams();
    if (f.year) params.set("cy", f.year);
    if (f.type) params.set("ct", f.type);
    if (f.organ) params.set("co", f.organ);
    if (f.search) params.set("cq", f.search);
    if (f.sort !== "date_desc") params.set("cs", f.sort);
    if (p > 1) params.set("cp", String(p));
    return params;
  }, []);

  // Fetch data from API
  const fetchContracts = useCallback(async (f: ContractFilters, p: number) => {
    setIsLoading(true);

    // Update URL silently — no Next.js navigation, no scroll
    const urlParams = buildUrlParams(f, p);
    const qs = urlParams.toString();
    window.history.replaceState({}, "", `/entitat/${entityIdentifier}${qs ? `?${qs}` : ""}`);

    const apiParams = new URLSearchParams();
    if (f.year) apiParams.set("cy", f.year);
    if (f.type) apiParams.set("ct", f.type);
    if (f.organ) apiParams.set("co", f.organ);
    if (f.search) apiParams.set("cq", f.search);
    if (f.sort) apiParams.set("cs", f.sort);
    if (p > 1) apiParams.set("cp", String(p));

    try {
      const res = await fetch(`/api/entity/${entityIdentifier}/contracts?${apiParams}`);
      const data = await res.json();
      setContracts(data.contracts ?? []);
      setCount(data.count ?? 0);
      setTotalPages(data.totalPages ?? 1);
    } finally {
      setIsLoading(false);
    }
  }, [entityIdentifier, buildUrlParams]);

  // On filter or page change, fetch (skip first render — server data is already correct)
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    fetchContracts(filters, page);
  }, [filters, page, fetchContracts]);

  const updateFilter = useCallback((updates: Partial<ContractFilters>) => {
    setFilters(prev => ({ ...prev, ...updates }));
    setPage(1);
  }, []);

  const handleSearchChange = useCallback((value: string) => {
    setLocalSearch(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => updateFilter({ search: value }), 400);
  }, [updateFilter]);

  const handleSort = useCallback((key: string) => {
    const current = filters.sort;
    const next = current === `${key}_desc` ? `${key}_asc` : `${key}_desc`;
    updateFilter({ sort: next });
  }, [filters.sort, updateFilter]);

  const clearFilters = useCallback(() => {
    setLocalSearch("");
    setFilters({ year: "", type: "", organ: "", search: "", sort: "date_desc" });
    setPage(1);
  }, []);

  const hasFilters = !!(filters.year || filters.type || filters.organ || filters.search || filters.sort !== "date_desc");

  const years: number[] = [];
  for (let y = lastYear; y >= firstYear; y--) years.push(y);

  return (
    <div className="glass p-6 glass-in" id="contractes">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-heading">
          Registre de contractes
          <span className="text-xs text-foreground-subtle ml-2 font-normal">
            ({count.toLocaleString("ca-ES")} total)
          </span>
        </h3>
        <a
          href={`/api/export/entity?id=${entityIdentifier}&type=contracts&format=csv`}
          className="glass-pill px-2 py-1 text-foreground-muted hover:text-foreground text-[11px]"
          download
        >
          CSV
        </a>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap gap-2 items-center">
        <select
          value={filters.year}
          onChange={(e) => updateFilter({ year: e.target.value })}
          className="glass-pill px-2 py-1.5 text-xs bg-transparent text-foreground cursor-pointer"
        >
          <option value="">Tots els anys</option>
          {years.map((y) => <option key={y} value={String(y)}>{y}</option>)}
        </select>

        <select
          value={filters.type}
          onChange={(e) => updateFilter({ type: e.target.value })}
          className="glass-pill px-2 py-1.5 text-xs bg-transparent text-foreground cursor-pointer"
        >
          <option value="">Tots els tipus</option>
          <option value="Serveis">Serveis</option>
          <option value="Obres">Obres</option>
          <option value="Subministraments">Subministraments</option>
        </select>

        {organs.length > 0 && (
          <select
            value={filters.organ}
            onChange={(e) => updateFilter({ organ: e.target.value })}
            className="glass-pill px-2 py-1.5 text-xs bg-transparent text-foreground cursor-pointer max-w-48"
          >
            <option value="">Tots els organs</option>
            {organs.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        )}

        <select
          value={filters.sort}
          onChange={(e) => updateFilter({ sort: e.target.value })}
          className="glass-pill px-2 py-1.5 text-xs bg-transparent text-foreground cursor-pointer"
        >
          <option value="date_desc">Data (recent)</option>
          <option value="date_asc">Data (antic)</option>
          <option value="amount_desc">Import (major)</option>
          <option value="amount_asc">Import (menor)</option>
        </select>

        <input
          type="text"
          placeholder="Cerca descripció o organ..."
          value={localSearch}
          onChange={(e) => handleSearchChange(e.target.value)}
          className="glass-pill px-3 py-1.5 text-xs bg-transparent text-foreground placeholder:text-foreground-subtle/50 min-w-40 flex-1 sm:flex-none sm:w-48"
        />

        {hasFilters && (
          <button
            onClick={clearFilters}
            className="text-[11px] text-primary hover:text-primary-light"
          >
            Neteja
          </button>
        )}

        {isLoading && (
          <span className="text-[11px] text-foreground-subtle animate-pulse">Carregant…</span>
        )}
      </div>

      {contracts.length === 0 && !isLoading ? (
        <p className="text-xs text-foreground-subtle mt-4 py-8 text-center">
          Cap contracte trobat amb aquests filtres
        </p>
      ) : (
        <div className={isLoading ? "opacity-50 pointer-events-none transition-opacity" : "transition-opacity"}>
          {/* Desktop table */}
          <div className="hidden sm:block overflow-x-auto mt-4">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-foreground-subtle uppercase tracking-[0.1em] border-b border-white/30">
                  <th className="pb-2 pr-4">Descripció</th>
                  <SortTh label="Data" sortKey="date" currentSort={filters.sort} onSort={handleSort} />
                  <SortTh label="Import (sense IVA)" sortKey="amount" currentSort={filters.sort} onSort={handleSort} />
                  <th className="pb-2 pr-4">Organ contractant</th>
                  <th className="pb-2 pr-4">Tipus</th>
                  <th className="pb-2 w-8"></th>
                </tr>
              </thead>
              <tbody>
                {contracts.map((c) => (
                  <tr key={c.id} className="border-b border-white/20 last:border-0">
                    <td className="py-2.5 pr-4 text-foreground-muted max-w-56 truncate" title={c.description ?? undefined}>
                      {c.description ?? "-"}
                    </td>
                    <td className="py-2.5 pr-4 text-foreground-muted tabular-nums whitespace-nowrap">
                      {c.contract_date
                        ? new Date(c.contract_date).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" })
                        : c.contract_year ?? "-"}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums whitespace-nowrap">
                      {formatEurosExact(c.amount)}
                    </td>
                    <td className="py-2.5 pr-4 text-foreground-muted truncate max-w-40">
                      {c.organ ?? "-"}
                    </td>
                    <td className="py-2.5 pr-4 text-foreground-muted whitespace-nowrap">
                      {c.contract_type ?? "-"}
                    </td>
                    <td className="py-2.5 text-center">
                      {(c.publication_url || c.codi_expedient) && (
                        <a
                          href={c.publication_url || `https://contractaciopublica.cat/ca/cerca?text=${encodeURIComponent(c.codi_expedient!)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:text-primary-light text-[11px]"
                          title="Veure a contractaciopublica.cat"
                        >
                          ↗
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="sm:hidden space-y-3 mt-4">
            {contracts.map((c) => (
              <div key={c.id} className="glass-subtle p-3 space-y-1.5">
                {c.description && <p className="text-xs font-medium truncate">{c.description}</p>}
                <div className="flex justify-between items-baseline">
                  <span className="text-xs text-foreground-muted tabular-nums">
                    {c.contract_date
                      ? new Date(c.contract_date).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" })
                      : c.contract_year ?? "-"}
                  </span>
                  <span className="flex items-baseline gap-2">
                    <span className="text-sm tabular-nums font-medium">{formatEurosExact(c.amount)}</span>
                    {(c.publication_url || c.codi_expedient) && (
                      <a
                        href={c.publication_url || `https://contractaciopublica.cat/ca/cerca?text=${encodeURIComponent(c.codi_expedient!)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary text-[11px]"
                      >↗</a>
                    )}
                  </span>
                </div>
                <p className="text-xs text-foreground-muted truncate">{c.organ ?? "-"}</p>
                {c.contract_type && <p className="text-[11px] text-foreground-subtle">{c.contract_type}</p>}
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between mt-4 pt-4 border-t border-white/20">
              <p className="text-xs text-foreground-subtle uppercase tracking-[0.1em]">
                Pàgina {page} de {totalPages}
              </p>
              <div className="flex gap-2">
                {page > 1 && (
                  <button
                    onClick={() => setPage(p => p - 1)}
                    className="glass-pill text-xs text-primary px-3 py-1"
                  >
                    Anterior
                  </button>
                )}
                {page < totalPages && (
                  <button
                    onClick={() => setPage(p => p + 1)}
                    className="glass-pill text-xs text-primary px-3 py-1"
                  >
                    Següent
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
