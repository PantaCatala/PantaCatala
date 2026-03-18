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
    key: "concentration",
    label: "Concentració",
    description: "Índex HHI de la distribució per departaments. 1 dept = 100, diversificat = baix",
    field: "score_concentration",
  },
  {
    key: "recurrence",
    label: "Recurrència",
    description: "Anys consecutius maxims rebent subvencions / anys possibles",
    field: "score_recurrence",
  },
  {
    key: "dominance",
    label: "Dominància",
    description: "Percentil dins la seva finalitat principal (10+ entitats)",
    field: "score_dominance",
  },
];

const ACCOUNTABILITY_METRIC = {
  key: "accountability",
  label: "Transparència",
  description: "Registre oficial, comptes anuals, dependència de subvencions",
  field: "score_accountability" as keyof Entity,
};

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
    case "concentration":
      return value > 80 ? `Concentració departamental elevada (${value.toFixed(0)}%)` : undefined;
    case "recurrence":
      return value > 80 ? "Recurrència continuada" : undefined;
    case "dominance":
      return value > 80 ? `Dominant dins la seva finalitat (percentil ${value.toFixed(0)})` : undefined;
    case "accountability": {
      const ratio = entity.accountability_ratio;
      return ratio != null && ratio < 30 ? `Transparència limitada (${ratio.toFixed(0)}/100)` : undefined;
    }
    default:
      return undefined;
  }
}

export function ScoreBreakdown({ entity }: { entity: Entity }) {
  const metrics = [...SCORE_METRICS];
  if (entity.score_accountability != null) {
    metrics.push(ACCOUNTABILITY_METRIC);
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
      <Link href="/metodologia#algorisme" className="text-[11px] text-primary hover:text-primary-light mt-2 block text-right">
        Com es calcula? →
      </Link>
    </div>
  );
}
