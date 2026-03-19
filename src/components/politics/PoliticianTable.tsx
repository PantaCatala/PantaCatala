"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";

interface Politician {
  id: string;
  name: string;
  party: string;
  peer_group: string;
  position: string | null;
  department: string | null;
  score_total: number;
  score_acumulacio: number | null;
  score_efecte_carrec: number | null;
  score_xarxa_control: number | null;
  score_opacitat: number | null;
  score_retribucio: number | null;
  is_highlighted: boolean;
  years_in_office: number | null;
  salary_eur: number | null;
  source: string;
}

type SortField = "score_total" | "score_acumulacio" | "years_in_office" | "salary_eur";

function scoreColor(score: number): string {
  if (score >= 80) return "text-[var(--color-score-molt-alt)]";
  if (score >= 60) return "text-[var(--color-score-alt)]";
  if (score >= 40) return "text-[var(--color-score-moderat)]";
  if (score >= 20) return "text-[var(--color-score-mig-baix)]";
  return "text-[var(--color-score-baix)]";
}

function formatPosition(p: Politician): string {
  if (p.source === "parlament") return "Diputat/da";
  if (p.position) return p.position;
  return p.peer_group;
}

export default function PoliticianTable({
  politicians: initialPoliticians,
  parties,
}: {
  politicians: Politician[];
  parties: string[];
}) {
  const [sortBy, setSortBy] = useState<SortField>("score_total");
  const [partyFilter, setPartyFilter] = useState<string | null>(null);
  const [politicians, setPoliticians] = useState<Politician[]>(initialPoliticians);
  const [loading, setLoading] = useState(false);

  const fetchPoliticians = useCallback(async (party: string | null, sort: SortField) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        view: "politicians",
        limit: "200",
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
    // On filter/sort change, fetch from API (skip initial render with no filter)
    if (partyFilter !== null || sortBy !== "score_total") {
      fetchPoliticians(partyFilter, sortBy);
    } else {
      // Reset to SSR data
      setPoliticians(initialPoliticians);
    }
  }, [partyFilter, sortBy, fetchPoliticians, initialPoliticians]);

  const sorted = [...politicians].sort((a, b) => {
    const av = a[sortBy] ?? 0;
    const bv = b[sortBy] ?? 0;
    return (bv as number) - (av as number);
  });

  const sortHeaders: { field: SortField; label: string; shortLabel: string }[] = [
    { field: "score_total", label: "Score Total", shortLabel: "Score" },
    { field: "score_acumulacio", label: "Acumulació", shortLabel: "Acum." },
    { field: "years_in_office", label: "Anys càrrec", shortLabel: "Anys" },
    { field: "salary_eur", label: "Retribució", shortLabel: "Sou" },
  ];

  return (
    <div>
      {/* Filter bar */}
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
              {sortHeaders.map(({ field, shortLabel }) => (
                <th
                  key={field}
                  onClick={() => setSortBy(field)}
                  className={`text-right px-3 py-3 text-xs uppercase tracking-[0.1em] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    sortBy === field
                      ? "text-primary"
                      : "text-foreground-muted hover:text-foreground"
                  }`}
                >
                  {shortLabel}
                  {sortBy === field && " \u2193"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((p, idx) => (
              <tr
                key={p.id}
                className={`border-b border-foreground/3 hover:bg-foreground/[0.02] transition-colors ${
                  p.is_highlighted ? "bg-primary/[0.02]" : ""
                }`}
              >
                <td className="px-4 py-2.5 font-mono text-foreground-subtle tabular-nums">
                  {idx + 1}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/politics/representant/${p.id}`}
                      className="font-medium truncate max-w-[200px] hover:text-primary transition-colors"
                    >
                      {p.name}
                    </Link>
                    {p.is_highlighted && (
                      <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-primary/10 text-primary font-semibold whitespace-nowrap">
                        Destacat
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-2.5 text-foreground-muted hidden sm:table-cell">
                  {p.party}
                </td>
                <td className="px-4 py-2.5 text-foreground-subtle text-xs hidden md:table-cell truncate max-w-[180px]">
                  {formatPosition(p)}
                </td>
                <td
                  className={`px-3 py-2.5 text-right font-mono tabular-nums font-semibold ${scoreColor(p.score_total)}`}
                >
                  {p.score_total.toFixed(1)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-foreground-muted">
                  {p.score_acumulacio != null ? p.score_acumulacio.toFixed(0) : "\u2014"}
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-foreground-muted">
                  {p.years_in_office != null
                    ? p.years_in_office.toFixed(1)
                    : "\u2014"}
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-foreground-muted">
                  {p.salary_eur
                    ? `${(p.salary_eur / 1000).toFixed(0)}K`
                    : "\u2014"}
                </td>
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

      {/* Count */}
      <div className="mt-3 text-xs text-foreground-subtle text-right">
        {sorted.length} càrrecs
        {partyFilter && ` de ${partyFilter}`}
      </div>
    </div>
  );
}
