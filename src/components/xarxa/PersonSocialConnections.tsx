"use client";

import { useState } from "react";
import Link from "next/link";
import { formatEurosChart } from "@/lib/utils";

export interface SocialConnection {
  person_name: string;
  person_display_name: string;
  shared_entity_count: number;
  total_public_funds: number;
}

interface PersonSocialConnectionsProps {
  connections: SocialConnection[];
  /** Total public funds across all entities this person is connected to via BORME */
  totalRelatedFunds: number;
  /** Number of unique entities this person is connected to via BORME */
  relatedEntityCount: number;
}

const INITIAL_VISIBLE = 5;

function SharedEntityDots({ count }: { count: number }) {
  const dots = Math.min(count, 5);
  return (
    <span className="inline-flex gap-0.5">
      {Array.from({ length: dots }).map((_, i) => (
        <span
          key={i}
          className="w-1.5 h-1.5 rounded-full bg-primary/60"
          style={{ opacity: 0.4 + (i / dots) * 0.6 }}
        />
      ))}
    </span>
  );
}

export function PersonSocialConnections({
  connections,
  totalRelatedFunds,
  relatedEntityCount,
}: PersonSocialConnectionsProps) {
  const [expanded, setExpanded] = useState(false);
  const [showAll, setShowAll] = useState(false);

  if (connections.length === 0) return null;

  const visible = showAll ? connections : connections.slice(0, INITIAL_VISIBLE);

  return (
    <div className="glass p-6 glass-in">
      {/* Header toggle */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between"
      >
        <h3 className="text-lg font-heading text-left">
          Xarxa de persones
          <span className="text-xs text-foreground-subtle ml-2 font-normal">
            ({connections.length.toLocaleString("ca-ES")} persones en comú)
          </span>
        </h3>
        <span className="text-xs text-primary shrink-0 ml-4">
          {expanded ? "Amaga" : "Mostra"}
        </span>
      </button>

      {expanded && (
        <div className="mt-5">
          {/* Summary stats */}
          <div className="grid grid-cols-3 gap-3 mb-5">
            <div className="glass-subtle p-3 text-center">
              <p className="text-xl sm:text-2xl tabular-nums font-heading">
                {connections.length.toLocaleString("ca-ES")}
              </p>
              <p className="text-[10px] uppercase tracking-[0.12em] text-foreground-subtle mt-0.5 leading-tight">
                Persones en comú
              </p>
            </div>
            <div className="glass-subtle p-3 text-center">
              <p className="text-xl sm:text-2xl tabular-nums font-heading">
                {relatedEntityCount.toLocaleString("ca-ES")}
              </p>
              <p className="text-[10px] uppercase tracking-[0.12em] text-foreground-subtle mt-0.5 leading-tight">
                Entitats vinculades
              </p>
            </div>
            <div className="glass-subtle p-3 text-center">
              <p className="text-xl sm:text-2xl tabular-nums font-heading text-primary">
                {formatEurosChart(totalRelatedFunds)}
              </p>
              <p className="text-[10px] uppercase tracking-[0.12em] text-foreground-subtle mt-0.5 leading-tight">
                Fons públics totals
              </p>
            </div>
          </div>

          {/* Desktop table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-foreground-subtle uppercase tracking-[0.1em] border-b border-white/30">
                  <th className="pb-2 pr-4">Persona</th>
                  <th className="pb-2 pr-4 text-right whitespace-nowrap">Entitats en comú</th>
                  <th className="pb-2 text-right whitespace-nowrap">Fons públics</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((conn) => (
                  <tr
                    key={conn.person_name}
                    className="border-b border-white/20 last:border-0 hover:bg-white/20 transition-colors"
                  >
                    <td className="py-2.5 pr-4">
                      <Link
                        href={`/xarxa/persona/${encodeURIComponent(conn.person_name)}`}
                        className="text-primary hover:text-primary-light underline underline-offset-2 transition-colors"
                      >
                        {conn.person_display_name || conn.person_name}
                      </Link>
                    </td>
                    <td className="py-2.5 pr-4 text-right tabular-nums">
                      <span className="inline-flex items-center gap-1.5 justify-end">
                        <SharedEntityDots count={conn.shared_entity_count} />
                        <span className="text-foreground-muted">
                          {conn.shared_entity_count.toLocaleString("ca-ES")}
                        </span>
                      </span>
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-foreground-muted">
                      {conn.total_public_funds > 0
                        ? formatEurosChart(conn.total_public_funds)
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked cards */}
          <div className="sm:hidden space-y-2">
            {visible.map((conn) => (
              <div key={conn.person_name} className="glass-subtle p-3">
                <div className="flex justify-between items-start gap-2">
                  <Link
                    href={`/xarxa/persona/${encodeURIComponent(conn.person_name)}`}
                    className="text-sm text-primary hover:text-primary-light font-medium leading-tight"
                  >
                    {conn.person_display_name || conn.person_name}
                  </Link>
                  <span className="text-xs tabular-nums text-foreground-muted shrink-0">
                    {conn.shared_entity_count}{" "}
                    entitat{conn.shared_entity_count !== 1 ? "s" : ""}
                  </span>
                </div>
                {conn.total_public_funds > 0 && (
                  <p className="text-[11px] text-foreground-subtle mt-1 tabular-nums">
                    {formatEurosChart(conn.total_public_funds)} en fons públics
                  </p>
                )}
              </div>
            ))}
          </div>

          {/* Show more / less */}
          {connections.length > INITIAL_VISIBLE && (
            <button
              onClick={() => setShowAll(!showAll)}
              className="mt-3 text-xs text-primary hover:text-primary-light transition-colors"
            >
              {showAll
                ? "Mostra menys"
                : `Mostra les ${connections.length - INITIAL_VISIBLE} restants`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
