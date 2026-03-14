import { formatEuros } from "@/lib/utils";
import type { Entity } from "@/types";

interface ContractRiskFlagsProps {
  entity: Entity;
}

export function ContractRiskFlags({ entity }: ContractRiskFlagsProps) {
  const hasSoleSource = entity.sole_source_count > 0;
  const hasFragmentation = entity.fragmentation_count > 0;

  if (!hasSoleSource && !hasFragmentation) return null;

  return (
    <div className="glass-subtle p-6 glass-in">
      <h3 className="text-lg font-heading mb-4">
        Indicadors de risc contractual
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {hasSoleSource && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className={`inline-block w-2 h-2 rounded-full ${
                entity.sole_source_pct >= 50 ? "bg-red-500" :
                entity.sole_source_pct >= 25 ? "bg-orange-500" : "bg-yellow-500"
              }`} />
              <span className="text-xs uppercase tracking-[0.1em] text-foreground-subtle">
                Contractes sense competencia
              </span>
            </div>
            <p className="text-sm tabular-nums">
              {entity.sole_source_count} contractes ({entity.sole_source_pct.toFixed(1)}%)
            </p>
            <p className="text-xs text-foreground-muted tabular-nums">
              {formatEuros(entity.sole_source_amount)} en adjudicacions directes
            </p>
            <p className="text-[11px] text-foreground-subtle">
              Contractes amb un únic ofertant (sense licitació competitiva)
            </p>
          </div>
        )}
        {hasFragmentation && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className={`inline-block w-2 h-2 rounded-full ${
                entity.fragmentation_risk >= 30 ? "bg-red-500" :
                entity.fragmentation_risk >= 15 ? "bg-orange-500" : "bg-yellow-500"
              }`} />
              <span className="text-xs uppercase tracking-[0.1em] text-foreground-subtle">
                Risc de fraccionament
              </span>
            </div>
            <p className="text-sm tabular-nums">
              {entity.fragmentation_count} contractes entre 14,9K-15K EUR
            </p>
            <p className="text-xs text-foreground-muted">
              Risc: {entity.fragmentation_risk.toFixed(1)}%
            </p>
            <p className="text-[11px] text-foreground-subtle">
              Contractes just per sota del llindar de 15.000 EUR que requereix licitació
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
