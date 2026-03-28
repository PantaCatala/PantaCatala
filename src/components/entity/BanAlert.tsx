import type { Entity } from "@/types";

interface BanAlertProps {
  entity: Entity;
}

/**
 * BanAlert — shown when an entity has a verified active procurement ban.
 *
 * Only renders if entity.has_active_ban === true (set only for verified bans
 * via entity_bans.verified = TRUE). Unverified bans are invisible to the public.
 *
 * Uses factual, neutral language — no accusatory legal terms.
 * Mandatory legal disclaimer per W-04 (plan).
 */
export function BanAlert({ entity }: BanAlertProps) {
  if (!entity.has_active_ban) return null;

  return (
    <div
      className="glass p-4 sm:p-5 border-l-4 border-l-[#E8342E]/70 glass-in"
      role="alert"
      aria-label="Prohibició de contractar"
    >
      <div className="flex items-start gap-3">
        {/* Icon */}
        <svg
          className="w-5 h-5 mt-0.5 shrink-0 text-[#E8342E]"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z"
            clipRule="evenodd"
          />
        </svg>

        <div className="flex-1 min-w-0">
          <p className="text-sm sm:text-base font-heading leading-snug">
            Consta al{" "}
            <abbr title="Registre d'Empreses i entitats amb Llistes d'Incompatibilitats i Conflictes">
              RELIC
            </abbr>{" "}
            amb una prohibició de contractar vigent
          </p>

          {(entity.ban_severity || entity.ban_scope) && (
            <p className="text-xs text-foreground-muted mt-1 leading-relaxed">
              {entity.ban_severity && (
                <span className="mr-2">
                  <span className="text-foreground-subtle">Base legal:</span>{" "}
                  {entity.ban_severity}
                </span>
              )}
              {entity.ban_scope && (
                <span>
                  <span className="text-foreground-subtle">Àmbit:</span>{" "}
                  {entity.ban_scope}
                </span>
              )}
            </p>
          )}

          <p className="text-[10px] text-foreground-subtle/60 mt-1.5 leading-relaxed">
            Font:{" "}
            <a
              href="https://analisi.transparenciacatalunya.cat/d/t3wj-j4pu"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-foreground-subtle"
            >
              RELIC — Registre d&apos;Empreses i entitats amb prohibicions de Contractar
            </a>
            {" "}(Generalitat de Catalunya). La informació publicada reflecteix les dades del
            registre oficial i pot no estar actualitzada en temps real.
          </p>
        </div>
      </div>
    </div>
  );
}
