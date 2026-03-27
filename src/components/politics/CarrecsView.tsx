"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toDisplayCase } from "@/lib/normalize";

interface CarrecRow {
  politician_id: string;
  politician_slug?: string | null;
  person_name: string;
  position: string | null;
  department: string | null;
  entity_name: string | null;
  entity_slug: string | null;
  effective_party: string | null;
  salary_eur: number | null;
  accumulated_years: number | null;
  total_public_funds_managed: number | null;
  source: string;
  is_active: boolean;
  total_count: number;
}

const DEPARTMENTS = [
  { code: "PRE", label: "Presidència" },
  { code: "ECF", label: "Economia i Finances" },
  { code: "EDF", label: "Educació i FP" },
  { code: "EMT", label: "Empresa i Treball" },
  { code: "TER", label: "Territori i Habitatge" },
  { code: "SLT", label: "Salut" },
  { code: "DSI", label: "Drets Socials" },
  { code: "REU", label: "Recerca i Universitats" },
  { code: "CLT", label: "Cultura" },
  { code: "ISP", label: "Interior" },
  { code: "JUS", label: "Justícia" },
  { code: "ARP", label: "Agricultura" },
  { code: "IFE", label: "Igualtat i Feminisme" },
  { code: "ESP", label: "Esports" },
  { code: "UEX", label: "Acció Exterior" },
  { code: "PLG", label: "Política Lingüística" },
];

interface Props {
  initialData: CarrecRow[];
  initialTotal: number;
  parties: string[];
}

function formatEuros(amount: number): string {
  if (amount >= 1_000_000_000)
    return `${(amount / 1_000_000_000).toLocaleString("ca-ES", { maximumFractionDigits: 1 })} B €`;
  if (amount >= 1_000_000)
    return `${(amount / 1_000_000).toLocaleString("ca-ES", { maximumFractionDigits: 1 })} M €`;
  if (amount >= 1_000)
    return `${(amount / 1_000).toLocaleString("ca-ES", { maximumFractionDigits: 0 })} K €`;
  return `${amount.toLocaleString("ca-ES", { maximumFractionDigits: 0 })} €`;
}

export default function CarrecsView({ initialData, initialTotal, parties }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const page = parseInt(searchParams.get("page") ?? "1", 10);
  const search = searchParams.get("q") ?? "";
  const tipus = searchParams.get("tipus") ?? "";
  const partit = searchParams.get("partit") ?? "";
  const sort = searchParams.get("sort") ?? "salary";
  const dept = searchParams.get("dept") ?? "";

  const [data, setData] = useState<CarrecRow[]>(initialData);
  const [total, setTotal] = useState(initialTotal);
  const [loading, setLoading] = useState(false);

  const setParam = useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      // Always keep vista=carrecs
      params.set("vista", "carrecs");
      for (const [key, value] of Object.entries(updates)) {
        if (value) params.set(key, value);
        else params.delete(key);
      }
      // Reset page when filters change (unless page itself is changing)
      if (!("page" in updates)) params.set("page", "1");
      router.push(`/politica?${params.toString()}`, { scroll: false });
    },
    [searchParams, router],
  );

  // Fetch data when params change (after initial SSR)
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/politica/carrecs?${new URLSearchParams({
          page: String(page),
          ...(search ? { q: search } : {}),
          ...(tipus ? { tipus } : {}),
          ...(partit ? { partit } : {}),
          ...(dept ? { dept } : {}),
          sort,
        })}`,
      );
      if (res.ok) {
        const json = await res.json();
        setData(json.data);
        setTotal(json.total);
      }
    } finally {
      setLoading(false);
    }
  }, [page, search, tipus, partit, sort, dept]);

  useEffect(() => {
    // Skip initial fetch (we have SSR data)
    if (page === 1 && !search && !tipus && !partit && !dept && sort === "salary") return;
    fetchData();
  }, [page, search, tipus, partit, sort, dept, fetchData]);

  const perPage = 50;
  const totalPages = Math.ceil(total / perPage);
  const from = (page - 1) * perPage + 1;
  const to = Math.min(page * perPage, total);

  return (
    <section>
      {/* Filter bar — guideline 2.6 */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <input
            type="search"
            placeholder="Cerca per nom..."
            defaultValue={search}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                setParam({ q: (e.target as HTMLInputElement).value || null });
              }
            }}
            className="w-full glass-pill pl-9 pr-3 py-2 text-sm"
          />
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground-subtle"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </div>

        {/* Tipus filter */}
        <select
          value={tipus}
          onChange={(e) => setParam({ tipus: e.target.value || null })}
          className="glass-pill px-3 py-2 text-sm"
        >
          <option value="">Tots els tipus</option>
          <option value="electes">Electes</option>
          <option value="nomenaments">Alts càrrecs</option>
          <option value="directius">Directius</option>
        </select>

        {/* Partit filter */}
        <select
          value={partit}
          onChange={(e) => setParam({ partit: e.target.value || null })}
          className="glass-pill px-3 py-2 text-sm"
        >
          <option value="">Tots els partits</option>
          {parties.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        {/* Departament filter */}
        <select
          value={dept}
          onChange={(e) => setParam({ dept: e.target.value || null })}
          className="glass-pill px-3 py-2 text-sm"
        >
          <option value="">Tots els departaments</option>
          {DEPARTMENTS.map((d) => (
            <option key={d.code} value={d.code}>
              {d.label}
            </option>
          ))}
        </select>

        {/* Sort */}
        <select
          value={sort}
          onChange={(e) => setParam({ sort: e.target.value })}
          className="glass-pill px-3 py-2 text-sm"
        >
          <option value="salary">Sou ↓</option>
          <option value="years">Anys ↓</option>
          <option value="funds">Fons ↓</option>
          <option value="name">Nom A-Z</option>
        </select>

        {/* Clear filters */}
        {(search || tipus || partit || dept || sort !== "salary") && (
          <button
            onClick={() => {
              router.push("/politica?vista=carrecs", { scroll: false });
            }}
            className="text-xs text-foreground-muted hover:text-primary transition-colors"
          >
            Esborra filtres
          </button>
        )}
      </div>

      {/* Desktop table — guideline 2.7 */}
      <div
        className={`hidden sm:block overflow-x-auto transition-opacity duration-200 ${loading ? "opacity-50" : ""}`}
      >
        <table className="w-full">
          <thead>
            <tr className="border-b border-foreground/10">
              <th className="text-center text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium py-3 px-2 w-10">
                #
              </th>
              <th className="text-left text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium py-3 px-2">
                Nom
              </th>
              <th className="text-left text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium py-3 px-2">
                Posició
              </th>
              <th className="text-left text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium py-3 px-2">
                Partit
              </th>
              <th className="text-right text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium py-3 px-2">
                Sou
              </th>
              <th className="text-right text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium py-3 px-2">
                Anys
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map((row, i) => (
              <tr
                key={row.politician_id}
                className={`border-t border-foreground/5 hover:bg-foreground/[0.02] transition-colors ${!row.is_active ? "opacity-60" : ""}`}
              >
                <td className="text-center tabular-nums text-foreground-subtle py-3 px-2 text-sm">
                  {String(from + i).padStart(2, "0")}
                </td>
                <td className="py-3 px-2 text-sm">
                  <Link
                    href={`/politica/representant/${row.politician_slug ?? row.politician_id}`}
                    className={`font-medium hover:opacity-80 transition-colors ${row.is_active ? "text-primary" : "text-foreground-muted"}`}
                  >
                    {toDisplayCase(row.person_name)}
                  </Link>
                  {!row.is_active && (
                    <span className="ml-2 text-[10px] uppercase tracking-[0.1em] text-foreground-subtle">Antic</span>
                  )}
                </td>
                <td className="py-3 px-2 text-sm text-foreground-muted truncate max-w-[200px]">
                  {row.position ?? "—"}
                </td>
                <td className="py-3 px-2 text-sm">
                  {row.effective_party ? (
                    <span className="text-foreground-muted">
                      {row.effective_party}
                    </span>
                  ) : (
                    <span className="text-foreground-subtle">—</span>
                  )}
                </td>
                <td className="text-right tabular-nums py-3 px-2 text-sm">
                  {row.salary_eur
                    ? formatEuros(row.salary_eur)
                    : "—"}
                </td>
                <td className="text-right tabular-nums py-3 px-2 text-sm">
                  {row.accumulated_years
                    ? row.accumulated_years.toLocaleString("ca-ES", {
                        maximumFractionDigits: 1,
                      })
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards — guideline 2.13 */}
      <div className={`sm:hidden space-y-3 ${loading ? "opacity-50" : ""}`}>
        {data.map((row, i) => (
          <div key={row.politician_id} className={`glass-subtle rounded-lg p-4 ${!row.is_active ? "opacity-60" : ""}`}>
            <div className="flex justify-between items-baseline mb-1">
              <div className="flex items-baseline gap-2 min-w-0">
                <Link
                  href={`/politica/representant/${row.politician_slug ?? row.politician_id}`}
                  className={`font-medium text-sm ${row.is_active ? "text-primary" : "text-foreground-muted"}`}
                >
                  {toDisplayCase(row.person_name)}
                </Link>
                {!row.is_active && (
                  <span className="text-[10px] uppercase tracking-[0.1em] text-foreground-subtle shrink-0">Antic</span>
                )}
              </div>
              <span className="text-xs text-foreground-subtle tabular-nums">
                #{from + i}
              </span>
            </div>
            {row.position && (
              <p className="text-xs text-foreground-muted truncate">
                {row.position}
              </p>
            )}
            <div className="flex justify-between items-baseline mt-2">
              <span className="text-xs text-foreground-subtle">
                {row.effective_party ?? "Sense partit"}
              </span>
              <span className="text-sm font-heading tabular-nums">
                {row.salary_eur ? formatEuros(row.salary_eur) : "—"}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Pagination — guideline 2.7 */}
      <div className="flex items-center justify-between mt-4 text-sm text-foreground-muted">
        <span>
          Mostrant {from.toLocaleString("ca-ES")}–
          {to.toLocaleString("ca-ES")} de{" "}
          {total.toLocaleString("ca-ES")}
        </span>
        <div className="flex gap-2">
          <button
            disabled={page <= 1}
            onClick={() => setParam({ page: String(page - 1) })}
            className="glass-pill px-3 py-1.5 disabled:opacity-40"
          >
            ← Anterior
          </button>
          <button
            disabled={page >= totalPages}
            onClick={() => setParam({ page: String(page + 1) })}
            className="glass-pill px-3 py-1.5 disabled:opacity-40"
          >
            Següent →
          </button>
        </div>
      </div>
    </section>
  );
}
