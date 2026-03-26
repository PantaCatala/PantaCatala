"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

interface FilterOption {
  value: string;
  label: string;
  count: number;
}

interface TypeOption {
  key: string;
  label: string;
}

interface ContractsFilterBarProps {
  organs: FilterOption[];
  procedures: FilterOption[];
  typeOptions: TypeOption[];
  vista?: string;
}

export function ContractsFilterBar({ organs, procedures, typeOptions, vista }: ContractsFilterBarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const activeVista = vista ?? "beneficiaris";
  const activeType = searchParams.get("type") ?? "";
  const activeOrgan = searchParams.get("organ") ?? "";
  const activeProcedure = searchParams.get("procedure") ?? "";
  const activeQuery = searchParams.get("q") ?? "";
  const hasKeywordFilters = !!(activeOrgan || activeProcedure);
  const hasFilters = !!(activeType || hasKeywordFilters || activeQuery);

  const [searchInput, setSearchInput] = useState(activeQuery);

  function setParams(updates: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value) {
        params.set(key, value);
      } else {
        params.delete(key);
      }
    }
    params.set("page", "1");
    router.push(`/contractes?${params.toString()}`, { scroll: false });
  }

  function handleTypeChange(value: string) {
    // Mutual exclusivity: selecting type clears keyword filters
    setParams({
      type: value || null,
      organ: null,
      procedure: null,
    });
  }

  function handleKeywordChange(key: string, value: string) {
    // Mutual exclusivity: selecting keyword filter clears type
    setParams({
      [key]: value || null,
      type: null,
    });
  }

  function clearFilter(key: string) {
    setParams({ [key]: null });
  }

  function handleVistaChange(newVista: string) {
    const params = new URLSearchParams();
    if (newVista !== "beneficiaris") params.set("vista", newVista);
    params.set("page", "1");
    router.push(`/contractes?${params.toString()}`, { scroll: false });
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setParams({ q: searchInput.trim() || null });
  }

  return (
    <div className="glass-subtle p-4 mb-4 glass-in">
      <div className="flex flex-wrap items-center gap-3">
        {/* Vista toggle: Qui rep / Qui atorga */}
        <div className="flex gap-0.5 p-0.5 bg-black/5 rounded-lg mr-2">
          <button
            onClick={() => handleVistaChange("beneficiaris")}
            className={`px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer ${
              activeVista === "beneficiaris"
                ? "bg-white shadow-sm font-medium text-foreground"
                : "text-foreground-muted hover:text-foreground"
            }`}
          >
            Qui rep
          </button>
          <button
            onClick={() => handleVistaChange("atorgants")}
            className={`px-3 py-1.5 text-xs rounded-md transition-colors cursor-pointer ${
              activeVista === "atorgants"
                ? "bg-white shadow-sm font-medium text-foreground"
                : "text-foreground-muted hover:text-foreground"
            }`}
          >
            Qui atorga
          </button>
        </div>

        {/* Entity-specific filters: only shown in "Qui rep" vista */}
        {activeVista === "beneficiaris" && (<>
        {/* Search input */}
        <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
          <label htmlFor="filter-search-contracts" className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">
            Cerca
          </label>
          <input
            id="filter-search-contracts"
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onBlur={() => {
              if (searchInput.trim() !== activeQuery) {
                setParams({ q: searchInput.trim() || null });
              }
            }}
            placeholder="Nom o CIF..."
            className="glass-pill px-3 py-1.5 text-xs bg-transparent placeholder:text-foreground-subtle w-40 sm:w-52"
          />
        </form>

        {/* Type dropdown */}
        <div className="flex items-center gap-2">
          <label htmlFor="filter-contract-type" className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">
            Tipus
          </label>
          <select
            id="filter-contract-type"
            value={activeType}
            onChange={(e) => handleTypeChange(e.target.value)}
            className="glass-pill px-3 py-1.5 text-xs bg-transparent cursor-pointer"
          >
            {typeOptions.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        {/* Organ dropdown */}
        <div className="flex items-center gap-2">
          <label htmlFor="filter-organ" className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">
            Organ
          </label>
          <select
            id="filter-organ"
            value={activeOrgan}
            onChange={(e) => handleKeywordChange("organ", e.target.value)}
            className="glass-pill px-3 py-1.5 text-xs bg-transparent cursor-pointer max-w-[200px] sm:max-w-[280px] truncate"
          >
            <option value="">Tots</option>
            {organs.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label} ({o.count.toLocaleString("ca-ES")})
              </option>
            ))}
          </select>
        </div>

        {/* Procedure dropdown */}
        <div className="flex items-center gap-2">
          <label htmlFor="filter-procedure" className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">
            Procediment
          </label>
          <select
            id="filter-procedure"
            value={activeProcedure}
            onChange={(e) => handleKeywordChange("procedure", e.target.value)}
            className="glass-pill px-3 py-1.5 text-xs bg-transparent cursor-pointer max-w-[200px] sm:max-w-[280px] truncate"
          >
            <option value="">Tots</option>
            {procedures.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label} ({p.count.toLocaleString("ca-ES")})
              </option>
            ))}
          </select>
        </div>
        </>)}

        {/* Atorgants-specific filters */}
        {activeVista === "atorgants" && (
          <div className="flex items-center gap-2">
            <label htmlFor="filter-semaphore" className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">
              EC
            </label>
            <select
              id="filter-semaphore"
              value={searchParams.get("semaphore") ?? ""}
              onChange={(e) => setParams({ semaphore: e.target.value || null })}
              className="glass-pill px-3 py-1.5 text-xs bg-transparent cursor-pointer"
            >
              <option value="">Tots</option>
              <option value="RED">🔴 Vermell (&gt;20%)</option>
              <option value="AMBER">🟡 Taronja (10-20%)</option>
              <option value="GREEN">🟢 Verd (&lt;10%)</option>
            </select>
          </div>
        )}
      </div>

      {/* Active filter chips — only for beneficiaris vista */}
      {activeVista === "beneficiaris" && hasFilters && (
        <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-white/20">
          <span className="text-xs text-foreground-subtle">Filtrant per:</span>
          {activeType && (
            <button
              onClick={() => clearFilter("type")}
              className="glass-pill px-2.5 py-1 text-xs text-primary inline-flex items-center gap-1.5 hover:bg-white/60 transition-colors"
            >
              {typeOptions.find((t) => t.key === activeType)?.label ?? activeType}
              <span className="text-foreground-subtle hover:text-foreground">&times;</span>
            </button>
          )}
          {activeOrgan && (
            <button
              onClick={() => clearFilter("organ")}
              className="glass-pill px-2.5 py-1 text-xs text-primary inline-flex items-center gap-1.5 hover:bg-white/60 transition-colors"
            >
              {activeOrgan}
              <span className="text-foreground-subtle hover:text-foreground">&times;</span>
            </button>
          )}
          {activeProcedure && (
            <button
              onClick={() => clearFilter("procedure")}
              className="glass-pill px-2.5 py-1 text-xs text-primary inline-flex items-center gap-1.5 hover:bg-white/60 transition-colors"
            >
              {activeProcedure}
              <span className="text-foreground-subtle hover:text-foreground">&times;</span>
            </button>
          )}
          {activeQuery && (
            <button
              onClick={() => { setSearchInput(""); clearFilter("q"); }}
              className="glass-pill px-2.5 py-1 text-xs text-primary inline-flex items-center gap-1.5 hover:bg-white/60 transition-colors"
            >
              &ldquo;{activeQuery}&rdquo;
              <span className="text-foreground-subtle hover:text-foreground">&times;</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
