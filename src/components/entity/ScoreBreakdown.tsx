import Link from "next/link";
import { Tooltip } from "@/components/ui/Tooltip";
import type { Entity } from "@/types";

const SCORE_METRICS: { key: string; label: string; description: string; field: keyof Entity }[] = [
  {
    key: "volume",
    label: "Volum",
    description: "Percentil de l'import total rebut entre les entitats puntuades",
    field: "score_volume",
  },
  {
    key: "frequency",
    label: "Freqüència",
    description: "Percentil de subvencions per any (intensitat de captació)",
    field: "score_frequency",
  },
  {
    key: "dominance",
    label: "Dominància",
    description: "Percentil dins la seva finalitat principal (10+ entitats)",
    field: "score_dominance",
  },
];

function getBarColor(value: number) {
  if (value > 75) return "#E8342E";
  if (value > 50) return "#E05A00";
  if (value > 25) return "#D9A825";
  return "#2D9B52";
}

function getWarning(key: string, value: number, entity: Entity): string | undefined {
  switch (key) {
    case "volume":
      return value > 90 ? "Volum al percentil superior (top 10%)" : undefined;
    case "frequency":
      return value > 90 ? `Freqüència al percentil superior (top 10%)` : undefined;
    case "dominance":
      return value > 80 ? `Dominant dins la seva finalitat (percentil ${value.toFixed(0)})` : undefined;
    case "concurrencia":
      return value > 80 ? `${value.toFixed(0)}% dels contractes adjudicats sense competència de mercat` :
        value > 50 ? `${value.toFixed(0)}% dels contractes adjudicats sense competència` :
        value > 20 ? `${value.toFixed(0)}% dels contractes sense competència (llindar EC: 20%)` : undefined;
    case "accountability":
      return value >= 100 ? "No presenta comptes anuals al Registre d'Entitats (Art. 322-15 CCCat)" :
        value > 0 ? `Comptes parcials: ${(100 - value).toFixed(0)}% dels exercicis obligats coberts` : undefined;
    default:
      return undefined;
  }
}

/** Check if entity type is subject to Art. 322-15 CCCat accountability.
 *  Only applies to associations/foundations (CIF prefix G, F, R, Q, S),
 *  NOT private companies (A=SA, B=SL, etc.) */
function isAccountabilityApplicable(entity: Entity): boolean {
  if (entity.score_accountability == null) return false;
  if (!entity.cif) return false;
  const prefix = entity.cif.charAt(0);
  return ['G', 'F', 'R', 'Q', 'S'].includes(prefix);
}

export function ScoreBreakdown({ entity }: { entity: Entity }) {
  const metrics = [...SCORE_METRICS];
  const hasAccountability = isAccountabilityApplicable(entity);

  const hasConcurrencia = (entity.total_contract_amount ?? 0) >= 25000
    && entity.score_concurrencia != null;

  if (hasConcurrencia) {
    metrics.push({
      key: "concurrencia",
      label: "Concurrència",
      description: "Percentatge de contractes adjudicats sense competència de mercat (contracte menor, adjudicació directa o sol licitador). Metodologia alineada amb l'EC Single Market Scoreboard.",
      field: "score_concurrencia" as keyof Entity,
    });
  }

  if (hasAccountability) {
    metrics.push({
      key: "accountability",
      label: "Transparència",
      description: "Cobertura de comptes anuals al Registre d'Entitats per als exercicis on l'entitat ha rebut >100K EUR en subvencions (Art. 322-15 CCCat)",
      field: "score_accountability" as keyof Entity,
    });
  }

  return (
    <div className="space-y-2">
      {metrics.map(({ key, label, description, field }) => {
        const value = (entity[field] as number) ?? 0;
        const warning = entity.menjometre_score > 0 ? getWarning(key, value, entity) : undefined;
        return (
          <div key={key}>
            <div className="flex justify-between text-xs mb-0.5">
              <Tooltip label={label} description={description} warning={warning} />
              <span className="tabular-nums">{value.toFixed(1)}</span>
            </div>
            <div className="h-2 bg-black/5 rounded-full overflow-hidden gauge-bar">
              <div
                className="h-full rounded-full gauge-animate"
                style={{
                  width: `${Math.min(value, 100)}%`,
                  backgroundColor: getBarColor(value),
                }}
              />
            </div>
          </div>
        );
      })}

      {!hasConcurrencia && entity.menjometre_score > 0 && (entity.total_contracts ?? 0) > 0 && (
        <p className="text-[10px] text-foreground-subtle mt-1 leading-relaxed">
          La concurrència no s&apos;avalua per a aquesta entitat perquè no disposa de prou
          contractes públics classificables (&lt;25.000 EUR o sense dades de procediment).
        </p>
      )}

      {!hasAccountability && entity.menjometre_score > 0 && (
        <p className="text-[10px] text-foreground-subtle mt-1 leading-relaxed">
          La transparència no s&apos;avalua per a aquesta entitat. Aquesta mètrica s&apos;aplica
          a associacions i fundacions catalanes obligades a presentar comptes al Registre
          d&apos;Entitats (Art. 322-15 CCCat) i que reben &gt;100.000 EUR/any en subvencions.
        </p>
      )}

      <Link href="/metodologia#algorisme" className="text-[11px] text-primary hover:text-primary-light mt-2 block text-right">
        Com es calcula? →
      </Link>
    </div>
  );
}
