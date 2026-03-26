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

interface GrantsFilterBarProps {
  finalitats: FilterOption[];
  departments: FilterOption[];
  typeOptions: TypeOption[];
}

export function GrantsFilterBar({ finalitats, departments, typeOptions }: GrantsFilterBarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const activeType = searchParams.get("type") ?? "";
  const activeFinalitat = searchParams.get("finalitat") ?? "";
  const activeDepartment = searchParams.get("department") ?? "";
  const activeQuery = searchParams.get("q") ?? "";
  const showAccountability = searchParams.get("accountability") === "1";
  const hasKeywordFilters = !!(activeFinalitat || activeDepartment);
  const hasFilters = !!(activeType || hasKeywordFilters || showAccountability || activeQuery);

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
    router.push(`/subvencions?${params.toString()}`, { scroll: false });
  }

  function handleTypeChange(value: string) {
    // Mutual exclusivity: selecting type clears keyword filters
    setParams({
      type: value || null,
      finalitat: null,
      department: null,
    });
  }

  function handleKeywordChange(key: string, value: string) {
    // Mutual exclusivity: selecting keyword filter clears type
    setParams({
      [key]: value || null,
      type: null,
    });
  }

  function handleAccountabilityToggle() {
    setParams({
      accountability: showAccountability ? null : "1",
    });
  }

  function clearFilter(key: string) {
    setParams({ [key]: null });
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setParams({ q: searchInput.trim() || null });
  }

  return (
    <div className="glass-subtle p-4 mb-4 glass-in">
      <div className="flex flex-wrap items-center gap-3">
        {/* Search input */}
        <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
          <label htmlFor="filter-search-grants" className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">
            Cerca
          </label>
          <input
            id="filter-search-grants"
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
          <label htmlFor="filter-type" className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">
            Tipus
          </label>
          <select
            id="filter-type"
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

        {/* Finalitat dropdown */}
        <div className="flex items-center gap-2">
          <label htmlFor="filter-finalitat" className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">
            Finalitat
          </label>
          <select
            id="filter-finalitat"
            value={activeFinalitat}
            onChange={(e) => handleKeywordChange("finalitat", e.target.value)}
            className="glass-pill px-3 py-1.5 text-xs bg-transparent cursor-pointer max-w-[200px] sm:max-w-[280px] truncate"
          >
            <option value="">Totes</option>
            {finalitats.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label} ({f.count.toLocaleString("ca-ES")})
              </option>
            ))}
          </select>
        </div>

        {/* Department dropdown */}
        <div className="flex items-center gap-2">
          <label htmlFor="filter-department" className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">
            Departament
          </label>
          <select
            id="filter-department"
            value={activeDepartment}
            onChange={(e) => handleKeywordChange("department", e.target.value)}
            className="glass-pill px-3 py-1.5 text-xs bg-transparent cursor-pointer max-w-[200px] sm:max-w-[280px] truncate"
          >
            <option value="">Tots</option>
            {departments.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label} ({d.count.toLocaleString("ca-ES")})
              </option>
            ))}
          </select>
        </div>

        {/* Accountability checkbox */}
        <label className="flex items-center gap-1.5 cursor-pointer text-xs text-foreground-muted hover:text-foreground transition-colors">
          <input
            type="checkbox"
            checked={showAccountability}
            onChange={handleAccountabilityToggle}
            className="accent-primary w-3.5 h-3.5"
          />
          <span className="whitespace-nowrap">Amb transparència</span>
        </label>
      </div>

      {/* Active filter chips */}
      {hasFilters && (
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
          {activeFinalitat && (
            <button
              onClick={() => clearFilter("finalitat")}
              className="glass-pill px-2.5 py-1 text-xs text-primary inline-flex items-center gap-1.5 hover:bg-white/60 transition-colors"
            >
              {activeFinalitat}
              <span className="text-foreground-subtle hover:text-foreground">&times;</span>
            </button>
          )}
          {activeDepartment && (
            <button
              onClick={() => clearFilter("department")}
              className="glass-pill px-2.5 py-1 text-xs text-primary inline-flex items-center gap-1.5 hover:bg-white/60 transition-colors"
            >
              {activeDepartment}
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
          {showAccountability && (
            <button
              onClick={() => clearFilter("accountability")}
              className="glass-pill px-2.5 py-1 text-xs text-primary inline-flex items-center gap-1.5 hover:bg-white/60 transition-colors"
            >
              Transparència
              <span className="text-foreground-subtle hover:text-foreground">&times;</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
