"use client";

import { useState } from "react";
import Link from "next/link";

interface PartyScore {
  party: string;
  entity_slug: string | null;
  politician_count: number;
  idx_professionalization: number;
  idx_enrichment: number;
  idx_influence: number;
  idx_opacity: number;
  idx_pes_institucional: number;
  idx_vinculacions: number;
  idx_incompletesa: number;
  idx_menjometre: number;
  median_years_in_office: number;
  pct_professional_politician: number;
  median_efecte_ratio: number;
  pct_enrichment_outlier: number;
  private_ties_per_capita: number;
  institutional_seats_per_capita: number;
  median_declaration_completeness: number;
  pct_highlighted: number;
  median_salary: number;
  total_salary_mass: number;
}

const PARTY_LOGOS: Record<string, string> = {
  PSC: "/parties/PSC.png",
  ERC: "/parties/ERC.png",
  Junts: "/parties/Junts.png",
  PP: "/parties/PP.png",
  VOX: "/parties/VOX.png",
  Comuns: "/parties/Comuns.png",
  CUP: "/parties/CUP.png",
  Cs: "/parties/Cs.png",
  CiU: "/parties/CiU.png",
  CDC: "/parties/CDC.png",
  JxCat: "/parties/JxCat.png",
  "JxSí": "/parties/JxSi.png",
  PDeCAT: "/parties/PDeCAT.png",
};

const DIM_KEYS = [
  "idx_professionalization",
  "idx_enrichment",
  "idx_pes_institucional",
  "idx_vinculacions",
  "idx_incompletesa",
] as const;

const DIM_SHORT: Record<string, string> = {
  idx_professionalization: "Prof.",
  idx_enrichment: "Ef.Càr.",
  idx_pes_institucional: "Pes",
  idx_vinculacions: "Vinc.",
  idx_incompletesa: "Incomp.",
};

function scoreColor(score: number): string {
  if (score >= 80) return "var(--color-score-molt-alt)";
  if (score >= 60) return "var(--color-score-alt)";
  if (score >= 40) return "var(--color-score-moderat)";
  if (score >= 20) return "var(--color-score-mig-baix)";
  return "var(--color-score-baix)";
}

function scoreBg(score: number): string {
  if (score >= 80) return "bg-[var(--color-score-molt-alt)]/10";
  if (score >= 60) return "bg-[var(--color-score-alt)]/10";
  if (score >= 40) return "bg-[var(--color-score-moderat)]/10";
  if (score >= 20) return "bg-[var(--color-score-mig-baix)]/10";
  return "bg-[var(--color-score-baix)]/10";
}

function scoreLabel(score: number): string {
  if (score >= 80) return "Molt Alt";
  if (score >= 60) return "Alt";
  if (score >= 40) return "Moderat";
  if (score >= 20) return "Mig-baix";
  return "Baix";
}

export default function PartyRanking({ parties }: { parties: PartyScore[] }) {
  const [expandedParty, setExpandedParty] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      {parties.map((p, idx) => {
        const isExpanded = expandedParty === p.party;
        const logo = PARTY_LOGOS[p.party];

        return (
          <div
            key={p.party}
            className="glass glass-hover p-4 sm:p-5 cursor-pointer transition-all duration-200"
            onClick={() => setExpandedParty(isExpanded ? null : p.party)}
          >
            {/* Main row: rank + logo + name + score */}
            <div className="flex items-center gap-3 sm:gap-4">
              {/* Rank */}
              <span className="font-mono text-xl font-bold text-foreground-subtle/50 w-6 text-right tabular-nums flex-shrink-0">
                {idx + 1}
              </span>

              {/* Logo */}
              {logo && (
                <img
                  src={logo}
                  alt=""
                  className="h-8 w-8 object-contain flex-shrink-0 rounded"
                />
              )}

              {/* Name + meta */}
              <div className="flex-1 min-w-0">
                <Link
                  href={`/politics/partit/${encodeURIComponent(p.party)}`}
                  className="font-heading text-lg font-semibold truncate hover:text-primary transition-colors block"
                  onClick={(e) => e.stopPropagation()}
                >
                  {p.party}
                </Link>
                <div className="text-xs text-foreground-muted">
                  {p.politician_count} càrrecs
                  <span className="text-foreground-subtle"> · </span>
                  {p.median_years_in_office.toFixed(1)} anys med.
                </div>
              </div>

              {/* Score badge */}
              <div
                className={`w-14 h-14 rounded-xl flex flex-col items-center justify-center flex-shrink-0 ${scoreBg(p.idx_menjometre)}`}
              >
                <span
                  className="font-mono text-xl font-bold tabular-nums leading-none"
                  style={{ color: scoreColor(p.idx_menjometre) }}
                >
                  {p.idx_menjometre.toFixed(0)}
                </span>
                <span className="text-[7px] uppercase tracking-wider text-foreground-muted mt-0.5">
                  {scoreLabel(p.idx_menjometre)}
                </span>
              </div>

              {/* Expand chevron */}
              <svg
                className={`w-4 h-4 text-foreground-subtle/40 flex-shrink-0 transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`}
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                  clipRule="evenodd"
                />
              </svg>
            </div>

            {/* Expanded: 5 dimension bars + key stats */}
            {isExpanded && (
              <div className="mt-4 pt-4 border-t border-foreground/5">
                {/* 5 dimensions */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-x-4 gap-y-3 mb-4">
                  {DIM_KEYS.map((dim) => {
                    const value = p[dim] ?? 0;
                    return (
                      <div key={dim}>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-foreground-muted">{DIM_SHORT[dim]}</span>
                          <span className="tabular-nums font-semibold" style={{ color: scoreColor(value) }}>
                            {value.toFixed(0)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-foreground/5 overflow-hidden">
                          <div
                            className="h-full rounded-full gauge-animate"
                            style={{
                              width: `${Math.min(value, 100)}%`,
                              backgroundColor: scoreColor(value),
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Stats row */}
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-foreground-muted">Mediana sou</span>
                    <div className="font-mono tabular-nums">
                      {p.median_salary > 0 ? `${(p.median_salary / 1000).toFixed(0)}K EUR` : "—"}
                    </div>
                  </div>
                  <div>
                    <span className="text-foreground-muted">Vincles/càpita</span>
                    <div className="font-mono tabular-nums">
                      {p.private_ties_per_capita.toFixed(2)}
                    </div>
                  </div>
                  <div className="text-right">
                    <Link
                      href={`/politics/partit/${encodeURIComponent(p.party)}`}
                      className="text-primary hover:underline font-medium"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Veure fitxa →
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
