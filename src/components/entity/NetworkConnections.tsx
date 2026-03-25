"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import type { NetworkConnection } from "@/types";
import type { MiniNetworkGraphProps } from "./MiniNetworkGraph";

// Lazy-load the graph (heavy: ReactFlow + d3-force) — only on client
const MiniNetworkGraph = dynamic<MiniNetworkGraphProps>(
  () => import("./MiniNetworkGraph").then((m) => m.MiniNetworkGraph),
  { ssr: false }
);

export type { NetworkConnection };

interface NetworkConnectionsProps {
  connections: NetworkConnection[];
  centralEntity?: {
    slug: string;
    name: string;
    total_public_funds: number;
  };
}

const TYPE_LABELS: Record<string, string> = {
  shared_person: "Responsables compartits",
  shared_funder: "Finançador comú",
  sole_source_repeat: "Contractes directes recurrents",
  shared_domain: "Domini web compartit",
  supernode_cluster: "Grup d'entitats vinculades",
};

export function NetworkConnections({ connections, centralEntity }: NetworkConnectionsProps) {
  if (connections.length === 0) return null;

  const grouped = new Map<string, NetworkConnection[]>();
  for (const conn of connections) {
    const existing = grouped.get(conn.connection_type) || [];
    existing.push(conn);
    grouped.set(conn.connection_type, existing);
  }

  // Graph only for shared_person connections (top 15)
  const sharedPersonConns = grouped.get("shared_person") || [];
  const showGraph = centralEntity && sharedPersonConns.length > 0;
  const graphConnections = sharedPersonConns.slice(0, 15);

  return (
    <div className="card-dossier grain p-6">
      <h3 className="text-lg mb-4" style={{ fontFamily: "var(--font-heading)" }}>
        Connexions amb altres entitats
      </h3>

      {showGraph ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Graph — shows first on mobile */}
          <div className="lg:order-2">
            <MiniNetworkGraph
              centralEntity={centralEntity}
              connections={graphConnections}
            />
          </div>

          {/* List — desktop left */}
          <div className="lg:order-1 space-y-5">
            {Array.from(grouped.entries()).map(([type, conns]) => (
              <ConnectionGroup key={type} type={type} conns={conns} />
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {Array.from(grouped.entries()).map(([type, conns]) => (
            <ConnectionGroup key={type} type={type} conns={conns} />
          ))}
        </div>
      )}
    </div>
  );
}

function ConnectionGroup({ type, conns }: { type: string; conns: NetworkConnection[] }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mb-2">
        {TYPE_LABELS[type] || type}
      </p>
      <ul className="space-y-2">
        {conns.map((conn) => (
          <li key={conn.id} className="flex items-center justify-between text-xs border-l border-border pl-3 py-1">
            <div>
              <Link
                href={`/entitat/${conn.related_entity.slug.toLowerCase()}`}
                className="text-primary hover:text-primary-light underline underline-offset-2 transition-colors font-medium"
              >
                {conn.related_entity.name}
              </Link>
              <p className="text-foreground-subtle mt-0.5">
                {conn.connection_type === "shared_person" ? (
                  <>
                    <Link
                      href={`/xarxa/persona/${encodeURIComponent(conn.detail)}`}
                      className="text-primary/70 hover:text-primary underline underline-offset-2 transition-colors"
                    >
                      {conn.detail}
                    </Link>
                    {conn.is_institutional && (
                      <span className="text-[10px] text-foreground-subtle/60 ml-1.5">(càrrec públic)</span>
                    )}
                  </>
                ) : (
                  conn.detail
                )}
              </p>
            </div>
            {conn.related_entity.menjometre_score > 0 && (
              <span className="text-xs tabular-nums text-foreground-subtle whitespace-nowrap ml-3" title="Menjòmetre score de l'entitat connectada">
                Score {conn.related_entity.menjometre_score.toFixed(1)}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
