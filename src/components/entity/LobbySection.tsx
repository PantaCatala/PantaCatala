import type { Entity } from "@/types";
import { formatEuros } from "@/lib/utils";

interface LobbyMeeting {
  id: string;
  meeting_date: string | null;
  official_name: string;
  official_role: string | null;
  department: string | null;
  meeting_type: string | null;
  interest_group: string | null;
  topic: string | null;
}

interface LobbySectionProps {
  entity: Entity;
  meetings: LobbyMeeting[];
  meetingCount: number;
}

function formatMeetingDate(iso: string | null): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleDateString("ca-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function DeclarationAlert({ entity }: { entity: Entity }) {
  const declared = entity.lobby_declared_funds;
  const real = entity.total_public_funds;

  if (declared === null || declared === undefined) return null;

  // No funds declared but significant real funds → AMBER
  if (declared === 0 && real > 100_000) {
    return (
      <div className="mt-3 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
        No ha declarat fons al registre per a l&apos;exercici {entity.lobby_declared_year ?? "declarat"}.
        Els fons acumulats a la base de dades de Menjometre sumen{" "}
        <span className="font-mono font-medium">{formatEuros(real)}</span>.
      </div>
    );
  }

  if (declared <= 0 || real <= 0) return null;

  const ratio = real / declared;

  // Ratio > 100x → AMBER (declared < 1% of real)
  if (ratio > 100) {
    return (
      <div className="mt-3 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
        Els fons declarats al registre ({formatEuros(declared)}) representen menys de l&apos;1% dels fons
        totals registrats a Menjometre ({formatEuros(real)}).{" "}
        <span className="text-foreground-subtle">
          Nota: la declaració correspon a l&apos;exercici {entity.lobby_declared_year ?? "declarat"};
          els fons de Menjometre són acumulats (tots els anys disponibles).
        </span>
      </div>
    );
  }

  // Ratio > 10x → softer AMBER
  if (ratio > 10) {
    return (
      <div className="mt-3 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
        Els fons declarats al registre ({formatEuros(declared)}) representen menys del 10% dels fons
        totals registrats a Menjometre ({formatEuros(real)}).{" "}
        <span className="text-foreground-subtle">
          La declaració correspon a l&apos;exercici {entity.lobby_declared_year ?? "declarat"};
          els fons de Menjometre són acumulats.
        </span>
      </div>
    );
  }

  return null;
}

export function LobbySection({ entity, meetings, meetingCount }: LobbySectionProps) {
  if (!entity.is_lobby) return null;

  const interestAreas = entity.lobby_data?.ambits_interes ?? [];
  const subcategoria = entity.lobby_data?.subcategoria;

  return (
    <div className="glass p-6 glass-in" id="lobby">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 className="text-lg font-heading">
            Registre de Grups d&apos;Interès
          </h3>
          <p className="text-xs text-foreground-subtle mt-0.5">
            {entity.lobby_category ?? "Categoria no especificada"}
            {subcategoria && <span> · {subcategoria}</span>}
          </p>
        </div>
        <a
          href={`https://aplicacions.govern.cat/grupinteres/`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[11px] text-primary hover:text-primary-light whitespace-nowrap ml-4 mt-1"
        >
          Registre oficial ↗
        </a>
      </div>

      {/* Funds comparison */}
      <div className="grid grid-cols-2 gap-3 mb-2">
        <div className="glass-subtle p-3 rounded-lg">
          <p className="text-[10px] text-foreground-subtle uppercase tracking-[0.1em] mb-1">
            Fons declarats al registre
          </p>
          <p className="text-base font-mono font-medium tabular-nums">
            {entity.lobby_declared_funds != null && entity.lobby_declared_funds > 0
              ? formatEuros(entity.lobby_declared_funds)
              : <span className="text-foreground-subtle text-sm">No declarat</span>
            }
          </p>
          {entity.lobby_declared_year && (
            <p className="text-[10px] text-foreground-subtle mt-0.5">
              Exercici {entity.lobby_declared_year}
            </p>
          )}
        </div>
        <div className="glass-subtle p-3 rounded-lg">
          <p className="text-[10px] text-foreground-subtle uppercase tracking-[0.1em] mb-1">
            Fons totals (Menjometre)
          </p>
          <p className="text-base font-mono font-medium tabular-nums">
            {formatEuros(entity.total_public_funds)}
          </p>
          <p className="text-[10px] text-foreground-subtle mt-0.5">
            Acumulats (tots els anys)
          </p>
        </div>
      </div>

      <DeclarationAlert entity={entity} />

      {/* Interest areas */}
      {interestAreas.length > 0 && (
        <div className="mt-4">
          <p className="text-[10px] text-foreground-subtle uppercase tracking-[0.1em] mb-1.5">
            Àmbits d&apos;interès declarats
          </p>
          <div className="flex flex-wrap gap-1.5">
            {interestAreas.slice(0, 12).map((area) => (
              <span
                key={area}
                className="text-[10px] px-2 py-0.5 rounded-full glass-subtle text-foreground-muted"
              >
                {area}
              </span>
            ))}
            {interestAreas.length > 12 && (
              <span className="text-[10px] text-foreground-subtle px-1">
                +{interestAreas.length - 12} més
              </span>
            )}
          </div>
        </div>
      )}

      {/* Meeting list */}
      <div className="mt-5">
        <h4 className="text-sm font-medium mb-3">
          Reunions amb la Generalitat
          <span className="text-xs text-foreground-subtle ml-2 font-normal">
            ({meetingCount > 0 ? `${meetingCount.toLocaleString("ca-ES")} registrades` : "cap registrada"})
          </span>
        </h4>

        {meetings.length === 0 ? (
          <p className="text-xs text-foreground-subtle py-4 text-center">
            No s&apos;han trobat reunions d&apos;aquesta entitat a l&apos;agenda pública de la Generalitat.
          </p>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-foreground-subtle uppercase tracking-[0.1em] border-b border-white/30">
                    <th className="pb-2 pr-3 whitespace-nowrap">Data</th>
                    <th className="pb-2 pr-3">Càrrec</th>
                    <th className="pb-2 pr-3">Departament</th>
                    <th className="pb-2">Tema</th>
                  </tr>
                </thead>
                <tbody>
                  {meetings.map((m) => (
                    <tr
                      key={m.id}
                      className="border-b border-white/20 last:border-0 hover:bg-white/5 transition-colors"
                    >
                      <td className="py-2.5 pr-3 text-foreground-muted tabular-nums whitespace-nowrap">
                        {formatMeetingDate(m.meeting_date)}
                      </td>
                      <td className="py-2.5 pr-3 text-foreground-muted">
                        <span className="block truncate max-w-36" title={m.official_name}>
                          {m.official_name}
                        </span>
                        {m.official_role && (
                          <span className="block text-[10px] text-foreground-subtle truncate max-w-36" title={m.official_role}>
                            {m.official_role}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-foreground-muted max-w-40 truncate" title={m.department ?? undefined}>
                        {m.department ?? "-"}
                      </td>
                      <td className="py-2.5 text-foreground-muted max-w-64 truncate" title={m.topic ?? undefined}>
                        {m.topic ?? m.meeting_type ?? "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked */}
            <div className="sm:hidden space-y-2">
              {meetings.map((m) => (
                <div key={m.id} className="glass-subtle p-3 space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] font-medium truncate">{m.official_name}</span>
                    <span className="text-[10px] text-foreground-subtle tabular-nums whitespace-nowrap">
                      {formatMeetingDate(m.meeting_date)}
                    </span>
                  </div>
                  {m.official_role && (
                    <p className="text-[10px] text-foreground-subtle truncate">{m.official_role}</p>
                  )}
                  {m.department && (
                    <p className="text-[10px] text-foreground-muted truncate">{m.department}</p>
                  )}
                  {(m.topic || m.meeting_type) && (
                    <p className="text-[10px] text-foreground-muted line-clamp-2">
                      {m.topic ?? m.meeting_type}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {meetingCount > meetings.length && (
              <p className="text-xs text-foreground-subtle mt-3 text-center">
                Mostrant les {meetings.length} reunions més recents de {meetingCount} totals
              </p>
            )}
          </>
        )}
      </div>

      {/* Legal attribution */}
      <p className="text-[10px] text-foreground-subtle mt-4 border-t border-white/20 pt-3">
        Dades del{" "}
        <a
          href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Registre-de-grups-d-inter-s-de-Catalunya/gwpn-de62/about_data"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-primary transition-colors"
        >
          Registre de Grups d&apos;Interès de Catalunya
        </a>{" "}
        i de l&apos;{" "}
        <a
          href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Agenda-p-blica-amb-grups-d-inter-s/hd8k-y28e/about_data"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-primary transition-colors"
        >
          Agenda pública amb grups d&apos;interès
        </a>
        . En compliment de la{" "}
        <a
          href="https://www.parlament.cat/activitat/cataleg/TL195.pdf"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-primary transition-colors"
        >
          Llei 19/2014
        </a>{" "}
        i el Decret 171/2015. Les reunions mostrades corresponen a les comunicades pels alts càrrecs.
      </p>
    </div>
  );
}
