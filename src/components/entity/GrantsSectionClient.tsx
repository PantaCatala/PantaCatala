"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { formatEurosExact } from "@/lib/utils";
import type { Grant } from "@/types";

interface GrantFilters {
  year: string;
  department: string;
  search: string;
  sort: string;
}

interface Props {
  entityIdentifier: string;
  initialGrants: Grant[];
  initialCount: number;
  initialTotalPages: number;
  firstYear: number;
  lastYear: number;
  departments: string[];
}

const GENERIC_REGULATORY_URL = "economia.gencat.cat/ca/ambits-actuacio/ajuts-subvencions/plans-estrategics";

function hasSpecificRegulatoryUrl(g: Grant): boolean {
  return !!g.regulatory_url_ca && !g.regulatory_url_ca.includes(GENERIC_REGULATORY_URL);
}

function getExternalUrl(g: Grant): string | null {
  if (hasSpecificRegulatoryUrl(g)) return g.regulatory_url_ca!;
  if (g.raisc_clau) return `https://analisi.transparenciacatalunya.cat/resource/s9xt-n979.json?clau=${g.raisc_clau}`;
  if (g.bdns_code) return `https://www.pap.hacienda.gob.es/bdnstrans/GE/es/convocatoria/${g.bdns_code}`;
  return null;
}

function getExternalTitle(g: Grant): string {
  if (hasSpecificRegulatoryUrl(g)) return "Veure la convocatòria al DOGC";
  if (g.raisc_clau) return "Veure al RAISC";
  if (g.bdns_code) return "Veure la convocatòria al BDNS";
  return "";
}

function getExternalLabel(g: Grant): string {
  if (hasSpecificRegulatoryUrl(g)) return "DOGC";
  if (g.raisc_clau) return "RAISC";
  if (g.bdns_code) return "BDNS";
  return "";
}

function getSourceLine(g: Grant): string | null {
  if (g.source_dataset === "raisc_concessions") {
    return g.raisc_clau ? `RAISC · ${g.raisc_clau}` : "RAISC";
  }
  if (g.source_dataset === "bdns_concesiones") {
    return g.bdns_code ? `BDNS · ${g.bdns_code}` : "BDNS";
  }
  return null;
}

function SortTh({ label, sortKey, currentSort, onSort, className, title }: {
  label: string;
  sortKey: string;
  currentSort: string;
  onSort: (key: string) => void;
  className?: string;
  title?: string;
}) {
  const isDesc = currentSort === `${sortKey}_desc`;
  const isAsc = currentSort === `${sortKey}_asc`;
  return (
    <th
      className={`pb-2 pr-4 cursor-pointer select-none hover:text-foreground transition-colors ${className ?? ""}`}
      onClick={() => onSort(sortKey)}
      title={title}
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

export function GrantsSectionClient({
  entityIdentifier,
  initialGrants,
  initialCount,
  initialTotalPages,
  firstYear,
  lastYear,
  departments,
}: Props) {
  const searchParams = useSearchParams();

  const [filters, setFilters] = useState<GrantFilters>({
    year: searchParams.get("gy") || "",
    department: searchParams.get("gd") || "",
    search: searchParams.get("gq") || "",
    sort: searchParams.get("gs") || "year_desc",
  });
  const [page, setPage] = useState(Math.max(1, parseInt(searchParams.get("gp") || "1") || 1));
  const [grants, setGrants] = useState<Grant[]>(initialGrants);
  const [count, setCount] = useState(initialCount);
  const [totalPages, setTotalPages] = useState(initialTotalPages);
  const [isLoading, setIsLoading] = useState(false);
  const isFirstRender = useRef(true);
  const [localSearch, setLocalSearch] = useState(filters.search);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchGrants = useCallback(async (f: GrantFilters, p: number) => {
    setIsLoading(true);

    // Update URL silently — no Next.js navigation, no scroll
    const urlParams = new URLSearchParams();
    if (f.year) urlParams.set("gy", f.year);
    if (f.department) urlParams.set("gd", f.department);
    if (f.search) urlParams.set("gq", f.search);
    if (f.sort !== "year_desc") urlParams.set("gs", f.sort);
    if (p > 1) urlParams.set("gp", String(p));
    const qs = urlParams.toString();
    window.history.replaceState({}, "", `/entitat/${entityIdentifier}${qs ? `?${qs}` : ""}`);

    const apiParams = new URLSearchParams();
    if (f.year) apiParams.set("gy", f.year);
    if (f.department) apiParams.set("gd", f.department);
    if (f.search) apiParams.set("gq", f.search);
    if (f.sort) apiParams.set("gs", f.sort);
    if (p > 1) apiParams.set("gp", String(p));

    try {
      const res = await fetch(`/api/entity/${entityIdentifier}/grants?${apiParams}`);
      const data = await res.json();
      setGrants(data.grants ?? []);
      setCount(data.count ?? 0);
      setTotalPages(data.totalPages ?? 1);
    } finally {
      setIsLoading(false);
    }
  }, [entityIdentifier]);

  // On filter or page change, fetch (skip first render — server data is already correct)
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    fetchGrants(filters, page);
  }, [filters, page, fetchGrants]);

  const updateFilter = useCallback((updates: Partial<GrantFilters>) => {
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
    setFilters({ year: "", department: "", search: "", sort: "year_desc" });
    setPage(1);
  }, []);

  const hasFilters = !!(filters.year || filters.department || filters.search || filters.sort !== "year_desc");

  const years: number[] = [];
  for (let y = lastYear; y >= firstYear; y--) years.push(y);

  return (
    <div className="glass p-6 glass-in" id="subvencions">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-heading">
          Registre de subvencions
          <span className="text-xs text-foreground-subtle ml-2 font-normal">
            ({count.toLocaleString("ca-ES")} total)
          </span>
        </h3>
        <a
          href={`/api/export/entity?id=${entityIdentifier}&type=grants&format=csv`}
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

        {departments.length > 0 && (
          <select
            value={filters.department}
            onChange={(e) => updateFilter({ department: e.target.value })}
            className="glass-pill px-2 py-1.5 text-xs bg-transparent text-foreground cursor-pointer max-w-52"
          >
            <option value="">Tots els organs</option>
            {departments.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        )}

        <select
          value={filters.sort}
          onChange={(e) => updateFilter({ sort: e.target.value })}
          className="glass-pill px-2 py-1.5 text-xs bg-transparent text-foreground cursor-pointer"
        >
          <option value="year_desc">Any (recent)</option>
          <option value="year_asc">Any (antic)</option>
          <option value="amount_desc">Import (major)</option>
          <option value="amount_asc">Import (menor)</option>
        </select>

        <input
          type="text"
          placeholder="Cerca departament o finalitat..."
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

      {grants.length === 0 && !isLoading ? (
        <p className="text-xs text-foreground-subtle mt-4 py-8 text-center">
          Cap subvenció trobada amb aquests filtres
        </p>
      ) : (
        <div className={isLoading ? "opacity-50 pointer-events-none transition-opacity" : "transition-opacity"}>
          {/* Desktop table */}
          <div className="hidden sm:block overflow-x-auto mt-4">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-foreground-subtle uppercase tracking-[0.1em] border-b border-white/30">
                  <SortTh
                    label="Data"
                    sortKey="year"
                    currentSort={filters.sort}
                    onSort={handleSort}
                    title="Quan es va concedir oficialment, no quan es van rebre els fons"
                  />
                  <SortTh label="Import" sortKey="amount" currentSort={filters.sort} onSort={handleSort} />
                  <th className="pb-2 pr-4">Organ concedent</th>
                  <th className="pb-2 pr-4">Convocatòria</th>
                  <th className="pb-2 w-8" title="Link a la convocatòria oficial (DOGC o BDNS)">Font</th>
                </tr>
              </thead>
              <tbody>
                {grants.map((g) => {
                  const url = getExternalUrl(g);
                  const title = getExternalTitle(g);
                  const label = getExternalLabel(g);
                  const sourceLine = getSourceLine(g);
                  return (
                    <tr key={g.id} className="border-b border-white/20 last:border-0">
                      <td className="py-2.5 pr-4 text-foreground-muted tabular-nums whitespace-nowrap">
                        {g.grant_date
                          ? new Date(g.grant_date).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" })
                          : g.grant_year ?? "-"}
                      </td>
                      <td className="py-2.5 pr-4 tabular-nums whitespace-nowrap">
                        {formatEurosExact(g.amount)}
                      </td>
                      <td className="py-2.5 pr-4 text-foreground-muted max-w-48">
                        <span className="truncate block">{g.department}</span>
                        {sourceLine && <span className="block text-[9px] text-foreground-subtle/50 tabular-nums">{sourceLine}</span>}
                      </td>
                      <td className="py-2.5 pr-4 text-foreground-muted max-w-72">
                        {g.convocatoria ? (
                          <>
                            <span className="block text-xs leading-snug line-clamp-2">{g.convocatoria}</span>
                            {g.raisc_clau && <span className="block text-[9px] text-foreground-subtle/50 tabular-nums mt-0.5">{g.raisc_clau}</span>}
                          </>
                        ) : (
                          <span className="truncate block">{g.purpose ?? g.sub_purpose ?? "-"}</span>
                        )}
                      </td>
                      <td className="py-2.5 text-center whitespace-nowrap">
                        {url && (
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary hover:text-primary-light text-[10px] uppercase tracking-wide"
                            title={title}
                          >
                            {label} ↗
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked cards */}
          <div className="sm:hidden space-y-3 mt-4">
            {grants.map((g) => {
              const url = getExternalUrl(g);
              const title = getExternalTitle(g);
              const label = getExternalLabel(g);
              const sourceLine = getSourceLine(g);
              return (
                <div key={g.id} className="glass-subtle p-3 space-y-1.5">
                  {g.convocatoria ? (
                    <p className="text-xs font-medium line-clamp-2 leading-snug">{g.convocatoria}</p>
                  ) : (g.purpose || g.sub_purpose) ? (
                    <p className="text-xs font-medium truncate">{g.purpose ?? g.sub_purpose}</p>
                  ) : null}
                  <div className="flex justify-between items-baseline">
                    <span className="text-xs text-foreground-muted tabular-nums">
                      {g.grant_date
                        ? new Date(g.grant_date).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" })
                        : g.grant_year ?? "-"}
                    </span>
                    <span className="flex items-baseline gap-2">
                      <span className="text-sm tabular-nums font-medium">{formatEurosExact(g.amount)}</span>
                      {url && (
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary text-[10px] uppercase tracking-wide"
                          title={title}
                        >
                          {label} ↗
                        </a>
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-foreground-muted truncate">{g.department}</p>
                  {sourceLine && <p className="text-[9px] text-foreground-subtle/50 tabular-nums">{sourceLine}</p>}
                </div>
              );
            })}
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
