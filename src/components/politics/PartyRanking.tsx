"use client";

import { useState } from "react";
import Link from "next/link";
import { PARTY_LOGOS } from "@/lib/political/party-entity-mapping";

interface PartyScore {
  party: string;
  entity_slug: string | null;
  politician_count: number;
  avg_years_in_office: number;
  median_salary: number;
  total_salary_mass: number;
  active_count: number;
}

function formatEuros(amount: number): string {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}M \u20ac`;
  if (amount >= 1_000) return `${(amount / 1_000).toFixed(0)}K \u20ac`;
  return `${Math.round(amount)} \u20ac`;
}

function PartyRow({ p, rank }: { p: PartyScore; rank: number }) {
  const logo = PARTY_LOGOS[p.party];

  return (
    <Link
      href={`/politica/partit/${encodeURIComponent(p.party)}`}
      className="glass glass-hover p-4 sm:p-5 block transition-all duration-200"
    >
      <div className="flex items-center gap-3 sm:gap-4">
        <span className="font-mono text-xl font-bold text-foreground-subtle/50 w-6 text-right tabular-nums flex-shrink-0">
          {rank}
        </span>

        <div className="flex-1 min-w-0">
          <span className="font-heading text-lg font-semibold truncate block">
            {p.party}
          </span>
          <p className="text-sm text-foreground-muted/90 leading-snug">
            {p.politician_count} càrrecs
            <span className="text-foreground-subtle"> · </span>
            {p.avg_years_in_office.toFixed(1)} anys-càrrec promig
            {p.median_salary > 0 && (
              <>
                <span className="text-foreground-subtle"> · </span>
                {formatEuros(p.median_salary)} sou mitjà
              </>
            )}
            {p.total_salary_mass > 0 && (
              <>
                <span className="text-foreground-subtle"> · </span>
                {formatEuros(p.total_salary_mass)} massa salarial
              </>
            )}
          </p>
        </div>

        {logo && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={logo}
            alt=""
            className="h-10 w-10 object-contain flex-shrink-0"
          />
        )}

        <svg
          className="w-4 h-4 text-foreground-subtle/40 flex-shrink-0"
          viewBox="0 0 20 20"
          fill="currentColor"
        >
          <path
            fillRule="evenodd"
            d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
            clipRule="evenodd"
          />
        </svg>
      </div>
    </Link>
  );
}

export default function PartyRanking({ parties }: { parties: PartyScore[] }) {
  const [showHistoric, setShowHistoric] = useState(false);

  // Current legislature: parties with 2+ active officials
  // Historical: dissolved parties or those with only 1 remnant member
  const current = parties.filter((p) => p.active_count >= 2);
  const historic = parties.filter((p) => p.active_count < 2);

  return (
    <div className="space-y-3">
      {current.map((p, idx) => (
        <PartyRow key={p.party} p={p} rank={idx + 1} />
      ))}

      {/* Historic parties — collapsible section */}
      {historic.length > 0 && (
        <div className="pt-2">
          <button
            onClick={() => setShowHistoric(!showHistoric)}
            className="w-full flex items-center justify-between glass-subtle p-4 hover:bg-foreground/[0.03] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-foreground-muted">
                Partits històrics
              </span>
              <span className="text-xs text-foreground-subtle">
                {historic.length} partits sense càrrecs actius
              </span>
            </div>
            <svg
              className={`w-4 h-4 text-foreground-subtle transition-transform duration-200 ${showHistoric ? "rotate-180" : ""}`}
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fillRule="evenodd"
                d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                clipRule="evenodd"
              />
            </svg>
          </button>

          {showHistoric && (
            <div className="space-y-3 mt-3">
              {historic.map((p, idx) => (
                <PartyRow key={p.party} p={p} rank={current.length + idx + 1} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      <div className="glass-subtle p-3 mt-4">
        <p className="text-[10px] text-foreground-subtle text-center">
          Fonts: Parlament de Catalunya, Portal de Transparència, Gobierto (Direcció Pública).
        </p>
      </div>
    </div>
  );
}
