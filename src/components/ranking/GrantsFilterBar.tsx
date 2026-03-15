"use client";

import { useRouter, useSearchParams } from "next/navigation";

interface FilterOption {
  value: string;
  label: string;
  count: number;
}

interface GrantsFilterBarProps {
  finalitats: FilterOption[];
  departments: FilterOption[];
}

export function GrantsFilterBar({ finalitats, departments }: GrantsFilterBarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const activeFinalitat = searchParams.get("finalitat") ?? "";
  const activeDepartment = searchParams.get("department") ?? "";
  const hasFilters = !!(activeFinalitat || activeDepartment);

  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    params.set("page", "1");
    router.push(`/subvencions?${params.toString()}`);
  }

  function clearFilter(key: string) {
    updateParam(key, "");
  }

  return (
    <div className="glass-subtle p-4 mb-4 glass-in">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="filter-finalitat" className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">
            Finalitat
          </label>
          <select
            id="filter-finalitat"
            value={activeFinalitat}
            onChange={(e) => updateParam("finalitat", e.target.value)}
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

        <div className="flex items-center gap-2">
          <label htmlFor="filter-department" className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">
            Departament
          </label>
          <select
            id="filter-department"
            value={activeDepartment}
            onChange={(e) => updateParam("department", e.target.value)}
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
      </div>

      {/* Active filter chips */}
      {hasFilters && (
        <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-white/20">
          <span className="text-xs text-foreground-subtle">Filtrant per:</span>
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
        </div>
      )}
    </div>
  );
}
