"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";

interface GrantFiltersProps {
  entityIdentifier: string;
  firstYear: number;
  lastYear: number;
}

export function GrantFilters({ entityIdentifier, firstYear, lastYear }: GrantFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentYear = searchParams.get("gy") || "";
  const currentSearch = searchParams.get("gq") || "";
  const currentSort = searchParams.get("gs") || "year_desc";

  const updateParams = useCallback((updates: Record<string, string>) => {
    const params = new URLSearchParams(searchParams.toString());
    // Reset grant page when filters change
    params.delete("gp");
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
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      updateParams({ gq: value });
    }, 300);
  }, [updateParams]);

  const years = [];
  for (let y = lastYear; y >= firstYear; y--) {
    years.push(y);
  }

  const hasFilters = currentYear || currentSearch || currentSort !== "year_desc";

  return (
    <div className="flex flex-wrap gap-2 items-center">
      <select
        value={currentYear}
        onChange={(e) => updateParams({ gy: e.target.value })}
        className="glass-pill px-2 py-1.5 text-xs bg-transparent text-foreground cursor-pointer"
      >
        <option value="">Tots els anys</option>
        {years.map((y) => (
          <option key={y} value={String(y)}>{y}</option>
        ))}
      </select>

      <select
        value={currentSort}
        onChange={(e) => updateParams({ gs: e.target.value })}
        className="glass-pill px-2 py-1.5 text-xs bg-transparent text-foreground cursor-pointer"
      >
        <option value="year_desc">Any (recent)</option>
        <option value="year_asc">Any (antic)</option>
        <option value="amount_desc">Import (major)</option>
        <option value="amount_asc">Import (menor)</option>
      </select>

      <input
        key={currentSearch}
        type="text"
        placeholder="Cerca departament o finalitat..."
        defaultValue={currentSearch}
        onChange={(e) => handleSearch(e.target.value)}
        className="glass-pill px-3 py-1.5 text-xs bg-transparent text-foreground placeholder:text-foreground-subtle/50 min-w-40 flex-1 sm:flex-none sm:w-48"
      />

      {hasFilters && (
        <button
          onClick={() => {
            const params = new URLSearchParams(searchParams.toString());
            params.delete("gy");
            params.delete("gq");
            params.delete("gs");
            params.delete("gp");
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
