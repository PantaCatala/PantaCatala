"use client";

import { useState } from "react";
import Link from "next/link";
import { parseDecisionMakers } from "@/lib/parse-decision-makers";
import type { Entity, ExecutiveCompensation } from "@/types";

interface DecisionMakersProps {
  entity: Entity;
  compensations?: ExecutiveCompensation[];
  connectedPersonNames?: Set<string>;
}

function normalizeForMatch(s: string): string {
  return s
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]/g, "");
}

/** Person URL uses the display name as-is; the RPC matches case+diacritics insensitively */
function personUrl(name: string): string {
  return `/xarxa/persona/${encodeURIComponent(name)}`;
}

function formatCompensation(amount: number): string {
  return amount.toLocaleString("ca-ES", { maximumFractionDigits: 0 }) + " €/any";
}

export function DecisionMakers({ entity, compensations = [], connectedPersonNames }: DecisionMakersProps) {
  const makers = parseDecisionMakers(entity.decision_makers);
  const [expanded, setExpanded] = useState(false);

  // Build compensation lookup by normalized role
  const compByRole = new Map<string, ExecutiveCompensation>();
  for (const comp of compensations) {
    compByRole.set(normalizeForMatch(comp.position), comp);
  }

  // Show section if we have makers OR standalone compensations
  const hasStandaloneComps = compensations.length > 0 && makers.length === 0;
  if (makers.length === 0 && !hasStandaloneComps) return null;

  const COLLAPSE_THRESHOLD = 5;
  const shouldCollapse = makers.length > COLLAPSE_THRESHOLD;
  const visibleMakers = shouldCollapse && !expanded ? makers.slice(0, COLLAPSE_THRESHOLD) : makers;

  return (
    <div className="card-dossier grain p-6">
      <h3 className="text-lg mb-4" style={{ fontFamily: "var(--font-heading)" }}>
        Responsables
      </h3>

      {makers.length > 0 && (
        <ul className="space-y-3">
          {visibleMakers.map((dm, i) => {
            const comp = compByRole.get(normalizeForMatch(dm.role));
            return (
              <li
                key={i}
                className={`text-xs pl-3 ${dm.isPrimary ? "border-l-2 border-primary" : "border-l border-border"}`}
              >
                <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle">
                  {dm.role}
                </p>
                <div className="flex items-baseline justify-between gap-2 mt-0.5">
                  <p className="text-foreground font-medium">
                    {connectedPersonNames?.has(normalizeForMatch(dm.name)) ? (
                      <Link
                        href={personUrl(dm.name)}
                        className="hover:text-primary transition-colors"
                      >
                        {dm.name}
                      </Link>
                    ) : (
                      <span>{dm.name}</span>
                    )}
                  </p>
                  {comp && (
                    <span className="text-foreground-muted tabular-nums whitespace-nowrap">
                      {formatCompensation(comp.annual_compensation)}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-3 mt-1">
                  {dm.email && (
                    <a
                      href={`mailto:${dm.email}`}
                      className="text-primary hover:text-primary-light underline underline-offset-2 transition-colors"
                    >
                      {dm.email}
                    </a>
                  )}
                  {dm.phone && (
                    <a
                      href={`tel:${dm.phone}`}
                      className="text-primary hover:text-primary-light underline underline-offset-2 transition-colors"
                    >
                      {dm.phone}
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Standalone compensations when no decision_makers data exists */}
      {hasStandaloneComps && (
        <ul className="space-y-3">
          {compensations.map((comp, i) => (
            <li key={i} className="text-xs pl-3 border-l border-border">
              <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle">
                {comp.position}
              </p>
              <div className="flex items-baseline justify-between gap-2 mt-0.5">
                <p className="text-foreground font-medium">
                  {comp.person_name ? (
                    connectedPersonNames?.has(normalizeForMatch(comp.person_name)) ? (
                      <Link
                        href={personUrl(comp.person_name)}
                        className="hover:text-primary transition-colors"
                      >
                        {comp.person_name}
                      </Link>
                    ) : (
                      <span>{comp.person_name}</span>
                    )
                  ) : (
                    <span className="text-foreground-subtle italic">Anònim</span>
                  )}
                </p>
                <span className="text-foreground-muted tabular-nums whitespace-nowrap">
                  {formatCompensation(comp.annual_compensation)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}

      {shouldCollapse && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="mt-3 text-xs text-primary hover:text-primary-light transition-colors"
        >
          {expanded ? "Mostra menys" : `Veure tots (${makers.length})`}
        </button>
      )}

      {compensations.length > 0 && (
        <p className="mt-3 text-[10px] text-foreground-subtle">
          Retribució declarada (Llei 19/2014, portal de transparència)
        </p>
      )}

      {compensations.some((c) => !c.person_name) && (
        <p className="mt-2 text-[10px] text-foreground-subtle italic">
          Si apareix &ldquo;Anònim&rdquo; vol dir que les dades de posició i persona encara no s&apos;han creuat, i es mostren tal com apareixen els càrrecs a la font de dades pública.
        </p>
      )}
    </div>
  );
}
