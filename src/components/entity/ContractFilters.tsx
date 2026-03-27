"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

interface ContractFiltersProps {
  entityIdentifier: string;
  firstYear: number;
  lastYear: number;
}

export function ContractFilters({ entityIdentifier, firstYear, lastYear }: ContractFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentYear = searchParams.get("cy") || "";
  const currentType = searchParams.get("ct") || "";
  const currentSearch = searchParams.get("cq") || "";
  const currentSort = searchParams.get("cs") || "date_desc";
  const [localSearch, setLocalSearch] = useState(currentSearch);

  // Sync local state when URL param changes externally (e.g. Neteja clears it)
  useEffect(() => {
    setLocalSearch(currentSearch);
  }, [currentSearch]);

  const updateParams = useCallback((updates: Record<string, string>) => {
    const params = new URLSearchParams(searchParams.toString());
    // Reset contract page when filters change
    params.delete("cp");
    for (const [key, value] of Object.entries(updates)) {
      if (value) {
        params.set(key, value);
      } else {
        params.delete(key);
      }
    }
    const qs = params.toString();
    router.replace(`/entitat/${entityIdentifier}${qs ? `?${qs}` : ""}`, { scroll: false });
  }, [router, searchParams, entityIdentifier]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleSearch = useCallback((value: string) => {
    setLocalSearch(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      updateParams({ cq: value });
    }, 500);
  }, [updateParams]);

  const years = [];
  for (let y = lastYear; y >= firstYear; y--) {
    years.push(y);
  }

  const hasFilters = currentYear || currentType || currentSearch || currentSort !== "date_desc";

  return (
    <div className="flex flex-wrap gap-2 items-center">
      <select
        value={currentYear}
        onChange={(e) => updateParams({ cy: e.target.value })}
        className="glass-pill px-2 py-1.5 text-xs bg-transparent text-foreground cursor-pointer"
      >
        <option value="">Tots els anys</option>
        {years.map((y) => (
          <option key={y} value={String(y)}>{y}</option>
        ))}
      </select>

      <select
        value={currentType}
        onChange={(e) => updateParams({ ct: e.target.value })}
        className="glass-pill px-2 py-1.5 text-xs bg-transparent text-foreground cursor-pointer"
      >
        <option value="">Tots els tipus</option>
        <option value="Serveis">Serveis</option>
        <option value="Obres">Obres</option>
        <option value="Subministraments">Subministraments</option>
      </select>

      <select
        value={currentSort}
        onChange={(e) => updateParams({ cs: e.target.value })}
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
        onChange={(e) => handleSearch(e.target.value)}
        className="glass-pill px-3 py-1.5 text-xs bg-transparent text-foreground placeholder:text-foreground-subtle/50 min-w-40 flex-1 sm:flex-none sm:w-48"
      />

      {hasFilters && (
        <button
          onClick={() => {
            const params = new URLSearchParams(searchParams.toString());
            params.delete("cy");
            params.delete("ct");
            params.delete("cq");
            params.delete("cs");
            params.delete("cp");
            const qs = params.toString();
            router.replace(`/entitat/${entityIdentifier}${qs ? `?${qs}` : ""}`, { scroll: false });
          }}
          className="text-[11px] text-primary hover:text-primary-light"
        >
          Neteja
        </button>
      )}
    </div>
  );
}
