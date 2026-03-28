"use client";

import { useState, useEffect, useTransition, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@/lib/supabase/client";
import { formatEuros } from "@/lib/utils";
import Link from "next/link";

// ─── Types ──────────────────────────────────────────────────────────────────

interface GrantRecord {
  id: string;
  entity_slug: string;
  entity_name: string;
  entity_cif: string | null;
  department: string;
  finalitat: string | null;
  grant_year: number;
  amount: number;
  raisc_clau: string | null;
}

interface ContractRecord {
  id: string;
  entity_slug: string;
  entity_name: string;
  entity_cif: string | null;
  organ: string | null;
  cpv_code: string | null;
  cpv_description: string | null;
  contract_type: string | null;
  procedure_type: string | null;
  num_bidders: number | null;
  contract_year: number;
  amount: number;
  publication_url: string | null;
}

interface ExplorerFilters {
  q: string;
  department: string;
  finalitat: string;
  year: string;
  min_amount: string;
  max_amount: string;
  organ: string;
  cpv: string;
  procedure: string;
  type: string;
}

interface Props {
  initialTab: "subvencions" | "contractes";
  initialFilters: ExplorerFilters;
  deptOptions: { department: string; grant_count: number; total_amount: number }[];
  finalitatsOptions: { finalitat: string; grant_count: number }[];
  cpvOptions: { cpv_code: string; cpv_description: string | null; contract_count: number }[];
  organOptions: { organ: string; contract_count: number }[];
  procedureOptions: { procedure_type: string; contract_count: number }[];
}

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 300;

// ─── Component ───────────────────────────────────────────────────────────────

export function ExplorerClient({
  initialTab,
  initialFilters,
  deptOptions,
  finalitatsOptions,
  cpvOptions,
  organOptions,
  procedureOptions,
}: Props) {
  const router = useRouter();
  const supabase = createBrowserClient();
  const [, startTransition] = useTransition();
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Generation counter: prevents stale responses from overwriting newer results
  const generationRef = useRef(0);

  const [tab, setTab] = useState<"subvencions" | "contractes">(initialTab);
  const [filters, setFilters] = useState<ExplorerFilters>(initialFilters);
  const [grants, setGrants] = useState<GrantRecord[]>([]);
  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Compound keyset cursors: { year, id } for previous page navigation
  const [cursorStack, setCursorStack] = useState<Array<{ year: number; id: string }>>([]);

  // ─── URL sync (side-effect only, NOT trigger) ────────────────────────────
  useEffect(() => {
    const params = new URLSearchParams();
    if (tab !== "subvencions") params.set("tab", tab);
    if (filters.q) params.set("q", filters.q);
    if (tab === "subvencions") {
      if (filters.department) params.set("department", filters.department);
      if (filters.finalitat) params.set("finalitat", filters.finalitat);
    } else {
      if (filters.organ) params.set("organ", filters.organ);
      if (filters.cpv) params.set("cpv", filters.cpv);
      if (filters.procedure) params.set("procedure", filters.procedure);
      if (filters.type) params.set("type", filters.type);
    }
    if (filters.year) params.set("year", filters.year);
    if (filters.min_amount) params.set("min_amount", filters.min_amount);
    if (filters.max_amount) params.set("max_amount", filters.max_amount);

    const qs = params.toString();
    startTransition(() => {
      router.replace(`/explorer${qs ? `?${qs}` : ""}`, { scroll: false });
    });
  }, [tab, filters, router]);

  // ─── Data fetching ───────────────────────────────────────────────────────
  const fetchGrants = useCallback(async (f: ExplorerFilters, cursor?: { year: number; id: string }) => {
    // Bump generation so any prior in-flight response is discarded on arrival
    const gen = ++generationRef.current;
    if (abortRef.current) abortRef.current.abort();
    const abort = new AbortController();
    abortRef.current = abort;

    setLoading(true);
    setError(null);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error: rpcError } = await (supabase as any).rpc("search_grants_records", {
      p_search: f.q || null,
      p_department: f.department || null,
      p_finalitat: f.finalitat || null,
      p_year: f.year ? parseInt(f.year) : null,
      p_min_amount: f.min_amount ? parseFloat(f.min_amount) : null,
      p_max_amount: f.max_amount ? parseFloat(f.max_amount) : null,
      p_cursor_year: cursor?.year ?? null,
      p_cursor_id: cursor?.id ?? null,
      p_limit: PAGE_SIZE,
    });

    // Discard stale responses that arrived after a newer fetch was started
    if (gen !== generationRef.current) return;

    if (rpcError) {
      setError("Error carregant dades. Torna-ho a provar.");
      setLoading(false);
      return;
    }

    setGrants((data ?? []) as GrantRecord[]);
    setLoading(false);
  }, [supabase]);

  const fetchContracts = useCallback(async (f: ExplorerFilters, cursor?: { year: number; id: string }) => {
    const gen = ++generationRef.current;
    if (abortRef.current) abortRef.current.abort();
    const abort = new AbortController();
    abortRef.current = abort;

    setLoading(true);
    setError(null);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error: rpcError } = await (supabase as any).rpc("search_contracts_records", {
      p_search: f.q || null,
      p_organ: f.organ || null,
      p_cpv: f.cpv || null,
      p_procedure: f.procedure || null,
      p_contract_type: f.type || null,
      p_year: f.year ? parseInt(f.year) : null,
      p_min_amount: f.min_amount ? parseFloat(f.min_amount) : null,
      p_max_amount: f.max_amount ? parseFloat(f.max_amount) : null,
      p_cursor_year: cursor?.year ?? null,
      p_cursor_id: cursor?.id ?? null,
      p_limit: PAGE_SIZE,
    });

    if (gen !== generationRef.current) return;

    if (rpcError) {
      setError("Error carregant dades. Torna-ho a provar.");
      setLoading(false);
      return;
    }

    setContracts((data ?? []) as ContractRecord[]);
    setLoading(false);
  }, [supabase]);

  // Initial load
  useEffect(() => {
    if (tab === "subvencions") {
      fetchGrants(filters);
    } else {
      fetchContracts(filters);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Filter change handlers ───────────────────────────────────────────────
  function handleFilterChange(key: keyof ExplorerFilters, value: string) {
    const newFilters = { ...filters, [key]: value };
    setFilters(newFilters);
    setCursorStack([]); // reset pagination on filter change
    if (tab === "subvencions") {
      fetchGrants(newFilters);
    } else {
      fetchContracts(newFilters);
    }
  }

  function handleDebouncedChange(key: keyof ExplorerFilters, value: string) {
    const newFilters = { ...filters, [key]: value };
    setFilters(newFilters);
    setCursorStack([]);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      if (tab === "subvencions") {
        fetchGrants(newFilters);
      } else {
        fetchContracts(newFilters);
      }
    }, SEARCH_DEBOUNCE_MS);
  }

  function handleTabChange(newTab: "subvencions" | "contractes") {
    setTab(newTab);
    // Reset filters that only apply to the other tab to avoid stale state
    const newFilters = newTab === "subvencions"
      ? { ...filters, organ: "", cpv: "", procedure: "", type: "" }
      : { ...filters, department: "", finalitat: "" };
    setFilters(newFilters);
    setCursorStack([]);
    if (newTab === "subvencions") {
      fetchGrants(newFilters);
    } else {
      fetchContracts(newFilters);
    }
  }

  function handleClearFilters() {
    const empty: ExplorerFilters = { q: "", department: "", finalitat: "", year: "", min_amount: "", max_amount: "", organ: "", cpv: "", procedure: "", type: "" };
    setFilters(empty);
    setCursorStack([]);
    if (tab === "subvencions") {
      fetchGrants(empty);
    } else {
      fetchContracts(empty);
    }
  }

  // ─── Active filter count (tab-scoped) ─────────────────────────────────────
  function countActiveFilters(f: ExplorerFilters, t: "subvencions" | "contractes") {
    const common = [f.q, f.year, f.min_amount, f.max_amount].filter(Boolean).length;
    const tabSpecific = t === "subvencions"
      ? [f.department, f.finalitat].filter(Boolean).length
      : [f.organ, f.cpv, f.procedure, f.type].filter(Boolean).length;
    return common + tabSpecific;
  }

  // ─── Pagination ──────────────────────────────────────────────────────────
  const currentRows = tab === "subvencions" ? grants : contracts;
  const hasNextPage = currentRows.length === PAGE_SIZE;
  const hasPrevPage = cursorStack.length > 0;

  function handleNextPage() {
    const last = currentRows[currentRows.length - 1];
    if (!last) return;
    const yearValue = tab === "subvencions"
      ? (last as GrantRecord).grant_year
      : (last as ContractRecord).contract_year;
    const cursor = { year: yearValue, id: last.id };
    const newStack = [...cursorStack, cursor];
    setCursorStack(newStack);
    if (tab === "subvencions") {
      fetchGrants(filters, cursor);
    } else {
      fetchContracts(filters, cursor);
    }
  }

  function handlePrevPage() {
    const newStack = [...cursorStack];
    newStack.pop();
    setCursorStack(newStack);
    const cursor = newStack[newStack.length - 1];
    if (tab === "subvencions") {
      fetchGrants(filters, cursor);
    } else {
      fetchContracts(filters, cursor);
    }
  }

  const activeFilterCount = countActiveFilters(filters, tab);
  const hasActiveFilters = activeFilterCount > 0;
  const currentPage = cursorStack.length + 1;
  const rowStart = (currentPage - 1) * PAGE_SIZE + 1;
  const rowEnd = rowStart + currentRows.length - 1;

  // ─── Year options ─────────────────────────────────────────────────────────
  const grantYears = Array.from({ length: 2026 - 2016 + 1 }, (_, i) => 2026 - i);
  const contractYears = Array.from({ length: 2026 - 2015 + 1 }, (_, i) => 2026 - i);

  return (
    <div>
      {/* Tab toggle */}
      <div role="tablist" aria-label="Tipus de registres" className="flex gap-0.5 p-0.5 bg-black/5 rounded-lg w-fit mb-6">
        {(["subvencions", "contractes"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => handleTabChange(t)}
            className={`px-4 py-2 text-sm rounded-md transition-colors cursor-pointer ${
              tab === t
                ? "bg-white shadow-sm font-medium text-foreground"
                : "text-foreground-muted hover:text-foreground"
            }`}
          >
            {t === "subvencions" ? "Subvencions" : "Contractes"}
          </button>
        ))}
      </div>

      {/* Filter bar */}
      <div className="glass-subtle p-4 mb-4 glass-in">
        <div className="flex flex-wrap items-center gap-3">
          {/* Search */}
          <div className="flex items-center gap-2 flex-1 min-w-[200px] max-w-xs">
            <span className="text-foreground-subtle text-sm">🔍</span>
            <input
              type="search"
              placeholder="Entitat o CIF…"
              value={filters.q}
              onChange={(e) => handleDebouncedChange("q", e.target.value)}
              className="glass-pill px-3 py-1.5 text-xs w-full bg-transparent placeholder:text-foreground-subtle"
            />
          </div>

          {/* Year */}
          <div className="flex items-center gap-2">
            <label className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">Any</label>
            <select
              value={filters.year}
              onChange={(e) => handleFilterChange("year", e.target.value)}
              className="glass-pill px-3 py-1.5 text-xs bg-transparent cursor-pointer"
            >
              <option value="">Tots</option>
              {(tab === "subvencions" ? grantYears : contractYears).map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          {/* Subvencions-specific filters */}
          {tab === "subvencions" && (<>
            <div className="flex items-center gap-2">
              <label className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">Departament</label>
              <select
                value={filters.department}
                onChange={(e) => handleFilterChange("department", e.target.value)}
                className="glass-pill px-3 py-1.5 text-xs bg-transparent cursor-pointer max-w-[200px] sm:max-w-[280px] truncate"
              >
                <option value="">Tots</option>
                {deptOptions.map((d) => (
                  <option key={d.department} value={d.department}>
                    {d.department} ({d.grant_count.toLocaleString("ca-ES")})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">Finalitat</label>
              <select
                value={filters.finalitat}
                onChange={(e) => handleFilterChange("finalitat", e.target.value)}
                className="glass-pill px-3 py-1.5 text-xs bg-transparent cursor-pointer max-w-[200px] sm:max-w-[280px] truncate"
              >
                <option value="">Totes</option>
                {finalitatsOptions.map((f) => (
                  <option key={f.finalitat} value={f.finalitat}>
                    {f.finalitat} ({f.grant_count.toLocaleString("ca-ES")})
                  </option>
                ))}
              </select>
            </div>
          </>)}

          {/* Contractes-specific filters */}
          {tab === "contractes" && (<>
            <div className="flex items-center gap-2">
              <label className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">Organ</label>
              <select
                value={filters.organ}
                onChange={(e) => handleFilterChange("organ", e.target.value)}
                className="glass-pill px-3 py-1.5 text-xs bg-transparent cursor-pointer max-w-[200px] sm:max-w-[280px] truncate"
              >
                <option value="">Tots</option>
                {organOptions.map((o) => (
                  <option key={o.organ} value={o.organ}>
                    {o.organ} ({o.contract_count.toLocaleString("ca-ES")})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">CPV</label>
              <select
                value={filters.cpv}
                onChange={(e) => handleFilterChange("cpv", e.target.value)}
                className="glass-pill px-3 py-1.5 text-xs bg-transparent cursor-pointer max-w-[200px] sm:max-w-[300px] truncate"
              >
                <option value="">Tots</option>
                {cpvOptions.map((c) => (
                  <option key={c.cpv_code} value={c.cpv_code} title={c.cpv_code}>
                    {c.cpv_description ?? c.cpv_code} ({c.contract_count.toLocaleString("ca-ES")})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">Procediment</label>
              <select
                value={filters.procedure}
                onChange={(e) => handleFilterChange("procedure", e.target.value)}
                className="glass-pill px-3 py-1.5 text-xs bg-transparent cursor-pointer max-w-[200px] sm:max-w-[280px] truncate"
              >
                <option value="">Tots</option>
                {procedureOptions.map((p) => (
                  <option key={p.procedure_type} value={p.procedure_type}>
                    {p.procedure_type} ({p.contract_count.toLocaleString("ca-ES")})
                  </option>
                ))}
              </select>
            </div>
          </>)}

          {/* Amount range — debounced to avoid RPC on every keystroke */}
          <div className="flex items-center gap-1.5">
            <label className="text-xs uppercase tracking-[0.1em] text-foreground-subtle whitespace-nowrap">Import</label>
            <input
              type="number"
              placeholder="Mínim €"
              value={filters.min_amount}
              onChange={(e) => handleDebouncedChange("min_amount", e.target.value)}
              className="glass-pill px-2 py-1.5 text-xs w-24 bg-transparent"
            />
            <span className="text-xs text-foreground-subtle">–</span>
            <input
              type="number"
              placeholder="Màxim €"
              value={filters.max_amount}
              onChange={(e) => handleDebouncedChange("max_amount", e.target.value)}
              className="glass-pill px-2 py-1.5 text-xs w-24 bg-transparent"
            />
          </div>

          {hasActiveFilters && (
            <button
              onClick={handleClearFilters}
              className="glass-pill px-3 py-1.5 text-xs text-foreground-muted hover:text-foreground transition-colors ml-auto"
            >
              Esborra filtres
            </button>
          )}
        </div>
      </div>

      {/* Results header + export */}
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs text-foreground-muted tabular-nums">
          {loading ? (
            <span className="animate-pulse">Carregant…</span>
          ) : error ? (
            <span className="text-red-600">{error}</span>
          ) : (
            <>
              Registres {rowStart.toLocaleString("ca-ES")}–{rowEnd.toLocaleString("ca-ES")}
              {!hasNextPage && !hasPrevPage ? ` (${currentRows.length.toLocaleString("ca-ES")} total)` : ""}
            </>
          )}
        </p>
        <div className="flex items-center gap-2">
          <a
            href={`/api/export/${tab === "subvencions" ? "grants" : "contracts"}?format=csv${filters.q ? `&q=${encodeURIComponent(filters.q)}` : ""}${filters.department ? `&department=${encodeURIComponent(filters.department)}` : ""}${filters.finalitat ? `&finalitat=${encodeURIComponent(filters.finalitat)}` : ""}${filters.year ? `&year=${filters.year}` : ""}${filters.organ ? `&organ=${encodeURIComponent(filters.organ)}` : ""}${filters.cpv ? `&cpv=${encodeURIComponent(filters.cpv)}` : ""}`}
            className="glass-pill px-2.5 py-1 text-[10px] uppercase tracking-[0.1em] text-foreground-muted hover:text-foreground transition-colors"
          >
            CSV
          </a>
          <a
            href={`/api/export/${tab === "subvencions" ? "grants" : "contracts"}?format=json${filters.q ? `&q=${encodeURIComponent(filters.q)}` : ""}${filters.department ? `&department=${encodeURIComponent(filters.department)}` : ""}${filters.finalitat ? `&finalitat=${encodeURIComponent(filters.finalitat)}` : ""}${filters.year ? `&year=${filters.year}` : ""}${filters.organ ? `&organ=${encodeURIComponent(filters.organ)}` : ""}${filters.cpv ? `&cpv=${encodeURIComponent(filters.cpv)}` : ""}`}
            className="glass-pill px-2.5 py-1 text-[10px] uppercase tracking-[0.1em] text-foreground-muted hover:text-foreground transition-colors"
          >
            JSON
          </a>
        </div>
      </div>

      {/* Table */}
      <div className={`relative transition-opacity duration-200 ${loading ? "opacity-50 pointer-events-none" : ""}`}>
        {tab === "subvencions" ? (
          <GrantsTable rows={grants} />
        ) : (
          <ContractsTable rows={contracts} />
        )}
      </div>

      {/* Pagination */}
      {(hasPrevPage || hasNextPage) && (
        <div className="flex items-center justify-between mt-4 pt-4 border-t border-white/20">
          <button
            onClick={handlePrevPage}
            disabled={!hasPrevPage || loading}
            className="glass-pill px-4 py-2 text-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            ← Anterior
          </button>
          <span className="text-xs text-foreground-subtle tabular-nums">
            Pàgina {currentPage}
          </span>
          <button
            onClick={handleNextPage}
            disabled={!hasNextPage || loading}
            className="glass-pill px-4 py-2 text-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            Següent →
          </button>
        </div>
      )}

      {/* Source note */}
      <p className="text-[10px] text-foreground-subtle/60 mt-6">
        {tab === "subvencions"
          ? "Font: Registre d'Ajuts i Subvencions de Catalunya (RAISC). Dades obertes Generalitat de Catalunya."
          : "Font: Registre de Contractes del Sector Públic de Catalunya. Dades obertes Generalitat de Catalunya."}
      </p>
    </div>
  );
}

// ─── Grants table ─────────────────────────────────────────────────────────────

function GrantsTable({ rows }: { rows: GrantRecord[] }) {
  if (rows.length === 0) {
    return (
      <div className="glass-subtle p-8 text-center text-foreground-muted text-sm">
        Cap resultat per als filtres seleccionats.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-white/20">
            <th className="px-3 py-2.5 text-left text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium">Entitat</th>
            <th className="px-3 py-2.5 text-left text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium hidden sm:table-cell">Departament</th>
            <th className="px-3 py-2.5 text-left text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium hidden md:table-cell">Finalitat</th>
            <th className="px-3 py-2.5 text-right text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium">Any</th>
            <th className="px-3 py-2.5 text-right text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium">Import</th>
            <th className="px-3 py-2.5 text-right text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium">Accions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-white/10 hover:bg-foreground/[0.02] transition-colors">
              <td className="px-3 py-2.5">
                <Link href={`/entitat/${row.entity_slug}`} className="text-primary font-medium hover:underline truncate max-w-[200px] block">
                  {row.entity_name}
                </Link>
                {row.entity_cif && (
                  <span className="text-[10px] text-foreground-subtle tabular-nums">{row.entity_cif}</span>
                )}
              </td>
              <td className="px-3 py-2.5 hidden sm:table-cell">
                <span className="text-xs text-foreground-muted truncate max-w-[160px] block">{row.department}</span>
              </td>
              <td className="px-3 py-2.5 hidden md:table-cell">
                <span className="text-xs text-foreground-muted truncate max-w-[140px] block">{row.finalitat ?? "—"}</span>
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums text-xs">{row.grant_year ?? "—"}</td>
              <td className="px-3 py-2.5 text-right tabular-nums font-medium">{formatEuros(row.amount)}</td>
              <td className="px-3 py-2.5 text-right">
                <div className="flex items-center justify-end gap-2">
                  <Link href={`/entitat/${row.entity_slug}`} className="text-[10px] text-primary hover:underline whitespace-nowrap">
                    Fitxa →
                  </Link>
                  {row.raisc_clau && (
                    <a
                      href={`https://analisi.transparenciacatalunya.cat/dataset/subvencions-atorgades/resource/s9xt-n979?raisc_clau=${row.raisc_clau}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-foreground-subtle hover:text-foreground whitespace-nowrap"
                    >
                      RAISC ↗
                    </a>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Contracts table ──────────────────────────────────────────────────────────

function ContractsTable({ rows }: { rows: ContractRecord[] }) {
  if (rows.length === 0) {
    return (
      <div className="glass-subtle p-8 text-center text-foreground-muted text-sm">
        Cap resultat per als filtres seleccionats.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-white/20">
            <th className="px-3 py-2.5 text-left text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium">Entitat</th>
            <th className="px-3 py-2.5 text-left text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium hidden sm:table-cell">Organ</th>
            <th className="px-3 py-2.5 text-left text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium hidden lg:table-cell">CPV</th>
            <th className="px-3 py-2.5 text-left text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium hidden md:table-cell">Procediment</th>
            <th className="px-3 py-2.5 text-right text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium hidden sm:table-cell">Licit.</th>
            <th className="px-3 py-2.5 text-right text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium">Any</th>
            <th className="px-3 py-2.5 text-right text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium">Import</th>
            <th className="px-3 py-2.5 text-right text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium">Accions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-white/10 hover:bg-foreground/[0.02] transition-colors">
              <td className="px-3 py-2.5">
                <Link href={`/entitat/${row.entity_slug}`} className="text-primary font-medium hover:underline truncate max-w-[180px] block">
                  {row.entity_name}
                </Link>
                {row.entity_cif && (
                  <span className="text-[10px] text-foreground-subtle tabular-nums">{row.entity_cif}</span>
                )}
              </td>
              <td className="px-3 py-2.5 hidden sm:table-cell">
                <span className="text-xs text-foreground-muted truncate max-w-[140px] block">{row.organ ?? "—"}</span>
              </td>
              <td className="px-3 py-2.5 hidden lg:table-cell">
                <span className="text-xs text-foreground-muted truncate max-w-[140px] block" title={row.cpv_code ?? undefined}>
                  {row.cpv_description ?? row.cpv_code ?? "—"}
                </span>
              </td>
              <td className="px-3 py-2.5 hidden md:table-cell">
                <span className="text-xs text-foreground-muted truncate max-w-[120px] block">{row.procedure_type ?? "—"}</span>
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums text-xs hidden sm:table-cell">{row.num_bidders ?? "—"}</td>
              <td className="px-3 py-2.5 text-right tabular-nums text-xs">{row.contract_year ?? "—"}</td>
              <td className="px-3 py-2.5 text-right tabular-nums font-medium">{formatEuros(row.amount)}</td>
              <td className="px-3 py-2.5 text-right">
                <div className="flex items-center justify-end gap-2">
                  <Link href={`/entitat/${row.entity_slug}`} className="text-[10px] text-primary hover:underline whitespace-nowrap">
                    Fitxa →
                  </Link>
                  {row.publication_url && (
                    <a
                      href={row.publication_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-foreground-subtle hover:text-foreground whitespace-nowrap"
                    >
                      Contracte ↗
                    </a>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
