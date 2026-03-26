import Link from "next/link";
import { scoreHexColor } from "@/lib/political/score-display";

export interface PoliticalConnection {
  politician_id: string;
  politician_slug?: string | null;
  politician_name: string;
  party: string | null;
  position: string | null;
  score_total: number | null;
  is_highlighted: boolean;
  borme_role: string;
  borme_role_type: string | null;
  is_institutional: boolean;
  total_public_funds: number;
  date_start: string | null;
  date_end: string | null;
}

const PARTY_COLORS: Record<string, string> = {
  PSC: "text-red-400",
  ERC: "text-amber-400",
  Junts: "text-teal-400",
  JxCat: "text-teal-400",
  CiU: "text-blue-400",
  PP: "text-blue-500",
  Comuns: "text-purple-400",
  CUP: "text-yellow-400",
  Cs: "text-orange-400",
  "Ciutadans": "text-orange-400",
  ICV: "text-green-400",
  VOX: "text-green-700",
};

function partyColor(party: string | null): string {
  if (!party) return "text-foreground-subtle";
  for (const [key, color] of Object.entries(PARTY_COLORS)) {
    if (party.includes(key)) return color;
  }
  return "text-foreground-subtle";
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("ca-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function scoreBadgeStyle(score: number): { backgroundColor: string; color: string } {
  const hex = scoreHexColor(score);
  return { backgroundColor: `${hex}33`, color: hex };
}

export function PoliticalConnections({ connections }: { connections: PoliticalConnection[] }) {
  if (connections.length === 0) return null;

  return (
    <div className="card-dossier grain p-6">
      <h3 className="text-lg mb-1" style={{ fontFamily: "var(--font-heading)" }}>
        Carrecs publics vinculats
      </h3>
      <p className="text-xs text-foreground-subtle mb-4">
        Politics amb vincles BORME a aquesta entitat
      </p>

      {/* Desktop table */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-foreground-subtle uppercase tracking-[0.1em] border-b border-white/30">
              <th className="pb-2 pr-4">Nom</th>
              <th className="pb-2 pr-4">Partit</th>
              <th className="pb-2 pr-4">Carrec BORME</th>
              <th className="pb-2 pr-4">Tipus</th>
              <th className="pb-2 pr-4">Periode</th>
              <th className="pb-2 pr-4 text-right">Score</th>
            </tr>
          </thead>
          <tbody>
            {connections.map((conn, i) => (
              <tr
                key={`${conn.politician_id}-${conn.borme_role}-${i}`}
                className="border-b border-white/20 last:border-0"
              >
                <td className="py-2.5 pr-4">
                  <Link
                    href={`/politica/representant/${conn.politician_slug ?? conn.politician_id}`}
                    className="text-primary hover:text-primary-light underline underline-offset-2 transition-colors font-medium"
                  >
                    {conn.politician_name}
                  </Link>
                  {conn.position && (
                    <p className="text-foreground-subtle mt-0.5">{conn.position}</p>
                  )}
                </td>
                <td className="py-2.5 pr-4">
                  <span className={`font-medium ${partyColor(conn.party)}`}>
                    {conn.party || "-"}
                  </span>
                </td>
                <td className="py-2.5 pr-4 text-foreground-muted">
                  {conn.borme_role}
                </td>
                <td className="py-2.5 pr-4">
                  <span className={`text-[11px] ${conn.is_institutional ? "text-blue-400" : "text-foreground-subtle"}`}>
                    {conn.is_institutional ? "Institucional" : "Privat"}
                  </span>
                </td>
                <td className="py-2.5 pr-4 text-foreground-muted tabular-nums">
                  {conn.date_start || conn.date_end ? (
                    <>
                      {formatDate(conn.date_start)}
                      {conn.date_start && conn.date_end && " - "}
                      {formatDate(conn.date_end)}
                    </>
                  ) : (
                    "-"
                  )}
                </td>
                <td className="py-2.5 pr-4 text-right">
                  {conn.score_total != null && conn.score_total > 0 ? (
                    <span className="inline-block px-1.5 py-0.5 rounded text-[11px] tabular-nums font-medium" style={scoreBadgeStyle(conn.score_total)}>
                      {conn.score_total.toFixed(1)}
                    </span>
                  ) : (
                    <span className="text-foreground-subtle">-</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked cards */}
      <div className="sm:hidden space-y-3">
        {connections.map((conn, i) => (
          <div
            key={`${conn.politician_id}-${conn.borme_role}-${i}`}
            className="glass-subtle p-3 space-y-1.5"
          >
            <div className="flex justify-between items-baseline">
              <Link
                href={`/politica/representant/${conn.politician_slug ?? conn.politician_id}`}
                className="text-sm text-primary hover:text-primary-light font-medium"
              >
                {conn.politician_name}
              </Link>
              {conn.score_total != null && conn.score_total > 0 && (
                <span className="inline-block px-1.5 py-0.5 rounded text-[11px] tabular-nums font-medium" style={scoreBadgeStyle(conn.score_total)}>
                  {conn.score_total.toFixed(1)}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className={`font-medium ${partyColor(conn.party)}`}>
                {conn.party || "-"}
              </span>
              <span className="text-foreground-subtle">·</span>
              <span className="text-foreground-muted">{conn.borme_role}</span>
              <span className="text-foreground-subtle">·</span>
              <span className={`text-[11px] ${conn.is_institutional ? "text-blue-400" : "text-foreground-subtle"}`}>
                {conn.is_institutional ? "Institucional" : "Privat"}
              </span>
            </div>
            {conn.position && (
              <p className="text-xs text-foreground-subtle">{conn.position}</p>
            )}
            {(conn.date_start || conn.date_end) && (
              <div className="text-[11px] text-foreground-subtle tabular-nums">
                {formatDate(conn.date_start)}
                {conn.date_start && conn.date_end && " - "}
                {formatDate(conn.date_end)}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
