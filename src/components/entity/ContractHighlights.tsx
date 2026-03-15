import { formatEuros } from "@/lib/utils";
import type { Entity, ContractOrganBreakdown } from "@/types";

interface ContractHighlightsProps {
  entity: Entity;
  topOrgan?: ContractOrganBreakdown;
}

interface HighlightCard {
  value: string;
  label: string;
  severity: "red" | "orange" | "amber" | "blue";
}

export function ContractHighlights({ entity, topOrgan }: ContractHighlightsProps) {
  if (entity.total_contracts === 0) return null;

  const cards: HighlightCard[] = [];

  // 1. Total contracts volume (always)
  const firstYear = entity.first_contract_year ?? entity.first_grant_year ?? 2016;
  const lastYear = entity.last_contract_year ?? entity.last_grant_year ?? 2026;
  cards.push({
    value: formatEuros(entity.total_contract_amount),
    label: `en contractes públics (${entity.total_contracts.toLocaleString("ca-ES")} contractes, ${firstYear}–${lastYear})`,
    severity: "blue",
  });

  // 2. Sole-source alert
  if (entity.sole_source_pct > 15) {
    cards.push({
      value: `${entity.sole_source_pct.toFixed(0)}%`,
      label: `dels contractes sense competència (${entity.sole_source_count.toLocaleString("ca-ES")} per adjudicació directa o amb un únic ofertant)`,
      severity: entity.sole_source_pct >= 50 ? "red" : "orange",
    });
  }

  // 3. Concentration (top organ > 40%)
  if (topOrgan && topOrgan.pct > 40) {
    cards.push({
      value: `${topOrgan.pct.toFixed(0)}%`,
      label: `dels contractes d'un sol organisme: ${topOrgan.organ}`,
      severity: topOrgan.pct >= 70 ? "red" : "orange",
    });
  }

  // 4. Fragmentation
  if (entity.fragmentation_count > 5) {
    cards.push({
      value: String(entity.fragmentation_count),
      label: "contractes entre 14,9K–15K EUR (sota el llindar de licitació)",
      severity: "amber",
    });
  }

  // Max 3 cards
  const display = cards.slice(0, 3);

  const borderColors = {
    red: "border-l-red-500/70",
    orange: "border-l-orange-500/70",
    amber: "border-l-yellow-500/70",
    blue: "border-l-primary/70",
  };

  const valueColors = {
    red: "text-red-500",
    orange: "text-orange-500",
    amber: "text-yellow-600",
    blue: "text-primary",
  };

  return (
    <div className="glass-subtle p-6 glass-in">
      <h3 className="text-lg font-heading mb-4">
        Contractes públics
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {display.map((card, i) => (
          <div
            key={i}
            className={`glass-subtle p-4 border-l-4 ${borderColors[card.severity]}`}
          >
            <p className={`text-2xl sm:text-3xl font-heading tabular-nums ${valueColors[card.severity]}`}>
              {card.value}
            </p>
            <p className="text-xs text-foreground-muted mt-1.5 leading-relaxed">
              {card.label}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
