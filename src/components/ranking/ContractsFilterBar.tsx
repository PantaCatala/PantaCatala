"use client";

import { useRouter, useSearchParams } from "next/navigation";

interface FilterOption {
  value: string;
  label: string;
  count: number;
}

interface ContractsFilterBarProps {
  organs: FilterOption[];
  procedures: FilterOption[];
}

export function ContractsFilterBar({ organs, procedures }: ContractsFilterBarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const activeOrgan = searchParams.get("organ") ?? "";
  const activeProcedure = searchParams.get("procedure") ?? "";
  const hasFilters = !!(activeOrgan || activeProcedure);

  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    params.set("page", "1");
    router.push(`/contractes?${params.toString()}`);
  }

  function clearFilter(key: string) {
    updateParam(key, "");
  }

  return (
    <div className="glass-subtle p-4 mb-4 glass-in">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="filter-organ" className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">
            Organ
          </label>
          <select
            id="filter-organ"
            value={activeOrgan}
            onChange={(e) => updateParam("organ", e.target.value)}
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

        <div className="flex items-center gap-2">
          <label htmlFor="filter-procedure" className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">
            Procediment
          </label>
          <select
            id="filter-procedure"
            value={activeProcedure}
            onChange={(e) => updateParam("procedure", e.target.value)}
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
      </div>

      {/* Active filter chips */}
      {hasFilters && (
        <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-white/20">
          <span className="text-xs text-foreground-subtle">Filtrant per:</span>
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
        </div>
      )}
    </div>
  );
}
