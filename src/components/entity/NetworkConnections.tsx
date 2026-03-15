import Link from "next/link";

export interface NetworkConnection {
  id: string;
  connection_type: string;
  detail: string;
  strength: number;
  related_entity: {
    slug: string;
    name: string;
    menjometre_score: number;
  };
}

interface NetworkConnectionsProps {
  connections: NetworkConnection[];
}

const TYPE_LABELS: Record<string, string> = {
  shared_person: "Responsables compartits",
  shared_domain: "Domini compartit",
  supernode_cluster: "Cluster supernodes",
};

export function NetworkConnections({ connections }: NetworkConnectionsProps) {
  if (connections.length === 0) return null;

  const grouped = new Map<string, NetworkConnection[]>();
  for (const conn of connections) {
    const existing = grouped.get(conn.connection_type) || [];
    existing.push(conn);
    grouped.set(conn.connection_type, existing);
  }

  return (
    <div className="card-dossier grain p-6">
      <h3 className="text-lg mb-4" style={{ fontFamily: "var(--font-heading)" }}>
        Connexions amb altres entitats
      </h3>
      <div className="space-y-5">
        {Array.from(grouped.entries()).map(([type, conns]) => (
          <div key={type}>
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
                        <Link
                          href={`/xarxa/persona/${encodeURIComponent(conn.detail)}`}
                          className="text-primary/70 hover:text-primary underline underline-offset-2 transition-colors"
                        >
                          {conn.detail}
                        </Link>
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
        ))}
      </div>
    </div>
  );
}
