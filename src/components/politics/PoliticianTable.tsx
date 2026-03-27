"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { resolveParty } from "@/lib/political/sources";

interface Politician {
  id: string;
  slug?: string | null;
  name: string;
  name_normalized?: string;
  party: string;
  effective_party?: string | null;
  peer_group: string;
  position: string | null;
  department: string | null;
  score_total: number;
  years_in_office: number | null;
  accumulated_years?: number | null;
  salary_eur: number | null;
  source: string;
}

type SortField = "years_in_office" | "salary_eur";

function formatPosition(p: Politician): string {
  if (p.source === "parlament") return "Diputat/da";
  if (p.position) return p.position;
  return p.peer_group;
}

/** Title-case a name: "JOAN GARCIA LOPEZ" → "Joan Garcia Lopez" */
function displayName(name: string): string {
  if (name !== name.toUpperCase()) return name;
  return name
    .toLowerCase()
    .replace(/(^|\s|[-'])\S/g, (c) => c.toUpperCase());
}

/** Dedup politicians by name_normalized or uppercased name, keeping the record with most data */
function dedup(politicians: Politician[]): Politician[] {
  const byKey = new Map<string, Politician>();
  for (const p of politicians) {
    const key = (p.name_normalized ?? p.name).toUpperCase().replace(/[^A-Z\u00C0-\u024F]/g, "");
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, p);
      continue;
    }
    // Keep the one with more data (salary > score > position)
    const scoreCurrent = (p.salary_eur ? 4 : 0) + (p.score_total ? 2 : 0) + (p.position ? 1 : 0);
    const scoreExisting = (existing.salary_eur ? 4 : 0) + (existing.score_total ? 2 : 0) + (existing.position ? 1 : 0);
    if (scoreCurrent > scoreExisting) {
      byKey.set(key, p);
    }
  }
  return [...byKey.values()];
}

const PAGE_SIZE = 100;

export default function PoliticianTable({
  politicians: initialPoliticians,
  parties,
  initialSort = "years_in_office",
  showAllByDefault = false,
}: {
  politicians: Politician[];
  parties: string[];
  initialSort?: SortField;
  showAllByDefault?: boolean;
}) {
  const [sortBy, setSortBy] = useState<SortField>(initialSort);
  const [partyFilter, setPartyFilter] = useState<string | null>(null);
  const [politicians, setPoliticians] = useState<Politician[]>(initialPoliticians);
  const [loading, setLoading] = useState(false);
  const [showAll, setShowAll] = useState(showAllByDefault);

  const fetchPoliticians = useCallback(async (party: string | null, sort: SortField) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        view: "politicians",
        limit: "1000",
        sort_by: sort,
      });
      if (party) params.set("party", party);
      const res = await fetch(`/api/politics?${params}`);
      if (res.ok) {
        const data = await res.json();
        setPoliticians(data.politicians ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (partyFilter !== null || sortBy !== initialSort) {
      fetchPoliticians(partyFilter, sortBy);
    } else {
      setPoliticians(initialPoliticians);
    }
  }, [partyFilter, sortBy, fetchPoliticians, initialPoliticians, initialSort]);

  const deduplicated = dedup(politicians);

  const sorted = [...deduplicated].sort((a, b) => {
    const av = sortBy === "years_in_office"
      ? (a.accumulated_years ?? a.years_in_office ?? 0)
      : (a[sortBy] ?? 0);
    const bv = sortBy === "years_in_office"
      ? (b.accumulated_years ?? b.years_in_office ?? 0)
      : (b[sortBy] ?? 0);
    return (bv as number) - (av as number);
  });

  const displayed = showAll ? sorted : sorted.slice(0, PAGE_SIZE);
  const hasMore = sorted.length > PAGE_SIZE && !showAll;

  // Check if enough salary data exists to show the column
  const salaryCount = sorted.filter(p => p.salary_eur != null).length;
  const showSalaryColumn = salaryCount >= sorted.length * 0.3;

  const sortHeaders: { field: SortField; label: string; sub: string; show: boolean; hint: string }[] = [
    { field: "years_in_office", label: "Anys-Càrrec", sub: "total acumulat", show: true, hint: "Suma d'anys en tots els càrrecs públics. Si dos càrrecs coincideixen en el temps, compten per separat." },
    { field: "salary_eur", label: "Retribució", sub: "bruta anual", show: showSalaryColumn, hint: "Retribució bruta anual de l'últim càrrec documentat" },
  ];

  return (
    <div>
      {/* Filter bar */}
      {parties.length > 1 && (
        <div className="glass-subtle p-3 mb-4 flex flex-wrap gap-2 items-center">
          <span className="text-xs uppercase tracking-[0.12em] text-foreground-muted mr-1">
            Partit:
          </span>
          <button
            onClick={() => setPartyFilter(null)}
            className={`text-xs px-2.5 py-1 rounded-full transition-colors ${
              !partyFilter ? "glass-pill-active" : "glass-pill"
            }`}
          >
            Tots
          </button>
          {parties.map((party) => (
            <button
              key={party}
              onClick={() => setPartyFilter(partyFilter === party ? null : party)}
              className={`text-xs px-2.5 py-1 rounded-full transition-colors ${
                partyFilter === party ? "glass-pill-active" : "glass-pill"
              }`}
            >
              {party}
            </button>
          ))}
        </div>
      )}

      {/* Table */}
      <div className={`glass overflow-x-auto transition-opacity duration-200 ${loading ? "opacity-50" : ""}`}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-foreground/5">
              <th className="text-left px-4 py-3 text-xs uppercase tracking-[0.1em] text-foreground-muted font-medium w-8">
                #
              </th>
              <th className="text-left px-4 py-3 text-xs uppercase tracking-[0.1em] text-foreground-muted font-medium">
                Nom
              </th>
              <th className="text-left px-4 py-3 text-xs uppercase tracking-[0.1em] text-foreground-muted font-medium hidden sm:table-cell">
                Partit
              </th>
              <th className="text-left px-4 py-3 text-xs uppercase tracking-[0.1em] text-foreground-muted font-medium hidden md:table-cell">
                Càrrec
              </th>
              {sortHeaders.filter(h => h.show).map(({ field, label, sub, hint }) => (
                <th
                  key={field}
                  onClick={() => setSortBy(field)}
                  className={`text-right px-3 py-3 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap group relative ${
                    sortBy === field
                      ? "text-primary"
                      : "text-foreground-muted hover:text-foreground"
                  }`}
                >
                  <span className="uppercase tracking-[0.1em]">{label}</span>
                  {sortBy === field && " \u2193"}
                  <span className="block text-[9px] font-normal normal-case tracking-normal text-foreground-subtle mt-0.5">{sub}</span>
                  <span className="absolute right-0 top-full mt-1 z-10 hidden group-hover:block bg-foreground text-background text-[10px] font-normal normal-case tracking-normal px-2.5 py-1.5 rounded shadow-lg whitespace-normal w-52 text-left leading-relaxed">
                    {hint}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {displayed.map((p, idx) => (
              <tr
                key={p.id}
                className="border-b border-foreground/3 hover:bg-foreground/[0.02] transition-colors"
              >
                <td className="px-4 py-2.5 font-mono text-foreground-subtle tabular-nums">
                  {idx + 1}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/politica/representant/${p.slug ?? p.id}`}
                      className="font-medium truncate max-w-[200px] hover:text-primary transition-colors"
                    >
                      {displayName(p.name)}
                    </Link>
                  </div>
                </td>
                <td className="px-4 py-2.5 text-foreground-muted hidden sm:table-cell">
                  {resolveParty(p.effective_party, p.party) ?? "—"}
                </td>
                <td className="px-4 py-2.5 text-foreground-muted text-sm hidden md:table-cell max-w-[300px]" title={formatPosition(p)}>
                  <span className="block truncate">{formatPosition(p)}</span>
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-foreground-muted">
                  {(p.accumulated_years ?? p.years_in_office) != null ? (
                    <>
                      <span className="font-mono">{(p.accumulated_years ?? p.years_in_office)!.toFixed(1)}</span>
                      <span className="text-[10px] text-foreground-subtle ml-0.5">a.</span>
                    </>
                  ) : "\u2014"}
                </td>
                {showSalaryColumn && (
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-foreground-muted">
                    {p.salary_eur
                      ? `${(p.salary_eur / 1000).toFixed(0)}K`
                      : "\u2014"}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {sorted.length === 0 && (
          <div className="text-center py-12 text-foreground-muted">
            Cap resultat amb els filtres actuals.
          </div>
        )}
      </div>

      {/* Show more button */}
      {hasMore && (
        <div className="mt-4 text-center">
          <button
            onClick={() => setShowAll(true)}
            className="glass-pill px-5 py-2 text-sm hover:text-primary transition-colors"
          >
            Veure tots els {sorted.length} càrrecs
          </button>
        </div>
      )}

      {/* Count */}
      <div className="mt-3 text-xs text-foreground-subtle text-right">
        {displayed.length}{showAll ? "" : ` de ${sorted.length}`} càrrecs
        {partyFilter && ` de ${partyFilter}`}
      </div>
    </div>
  );
}
