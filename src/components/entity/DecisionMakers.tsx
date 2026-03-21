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

function personUrl(name: string): string {
  return `/xarxa/persona/${encodeURIComponent(name)}`;
}

function formatCompensation(amount: number): string {
  return amount.toLocaleString("ca-ES", { maximumFractionDigits: 0 }) + " €/any";
}

function CompensationDisclosure({ compensations, hasMakers }: { compensations: ExecutiveCompensation[]; hasMakers: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <div className={hasMakers ? "mt-6" : ""}>
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between text-left"
      >
        <h3 className="text-lg" style={{ fontFamily: "var(--font-heading)" }}>
          Retribucions declarades
        </h3>
        <span className="text-xs text-primary">
          {open ? "Plega" : "Desplega"} ({compensations.length})
        </span>
      </button>
      <p className="mt-1 text-[10px] text-foreground-subtle">
        Font: <a href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Retribucions-dels-c-rrecs-directius-de-les-entitat/ut3h-wvbc" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary transition-colors" onClick={(e) => e.stopPropagation()}>Portal de transparència de Catalunya</a> (Llei 19/2014). Càrrecs directius d&apos;entitats que reben &gt;10K€ en subvencions.
      </p>
      {open && (
        <ul className="space-y-3 mt-4">
          {compensations.map((comp, i) => (
            <li key={i} className="text-xs pl-3 border-l border-border">
              <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle">
                {comp.position}
              </p>
              <div className="flex items-baseline justify-between gap-2 mt-0.5">
                <span className="text-foreground-muted tabular-nums whitespace-nowrap">
                  {formatCompensation(comp.annual_compensation)}
                </span>
                {comp.min_year && comp.max_year && comp.min_year !== comp.max_year && (
                  <span className="text-foreground-subtle text-[10px]">
                    {comp.min_year}–{comp.max_year}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DecisionMakers({ entity, compensations = [], connectedPersonNames }: DecisionMakersProps) {
  const makers = parseDecisionMakers(entity.decision_makers);
  const [expanded, setExpanded] = useState(false);

  if (makers.length === 0 && compensations.length === 0) return null;

  const COLLAPSE_THRESHOLD = 5;

  // BORME board members section (names are public registry data)
  const shouldCollapseMakers = makers.length > COLLAPSE_THRESHOLD;
  const visibleMakers = shouldCollapseMakers && !expanded ? makers.slice(0, COLLAPSE_THRESHOLD) : makers;

  return (
    <div className="card-dossier grain p-6">
      {/* BORME board members — public registry, names legally mandated */}
      {makers.length > 0 && (
        <>
          <h3 className="text-lg mb-4" style={{ fontFamily: "var(--font-heading)" }}>
            Òrgans de govern
          </h3>
          <ul className="space-y-3">
            {visibleMakers.map((dm, i) => (
              <li
                key={i}
                className={`text-xs pl-3 ${dm.isPrimary ? "border-l-2 border-primary" : "border-l border-border"}`}
              >
                <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle">
                  {dm.role}
                </p>
                <p className="text-foreground font-medium mt-0.5">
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
              </li>
            ))}
          </ul>

          {shouldCollapseMakers && (
            <button
              onClick={() => setExpanded(!expanded)}
              className="mt-3 text-xs text-primary hover:text-primary-light transition-colors"
            >
              {expanded ? "Mostra menys" : `Veure tots (${makers.length})`}
            </button>
          )}
        </>
      )}

      {/* Compensation by position — SODA data, NO person names, collapsed by default */}
      {compensations.length > 0 && (
        <CompensationDisclosure compensations={compensations} hasMakers={makers.length > 0} />
      )}
    </div>
  );
}
