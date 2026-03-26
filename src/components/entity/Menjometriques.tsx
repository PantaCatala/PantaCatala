import Link from "next/link";
import { getRotatingEquivalences } from "@/lib/equivalences";
import { formatEuros, formatNumber } from "@/lib/utils";

interface MenjometriquesProps {
  totalAmount: number;
  annualAmount: number;
  entityName: string;
}

export function Menjometriques({ totalAmount, annualAmount, entityName }: MenjometriquesProps) {
  const equivalences = getRotatingEquivalences(annualAmount, 3);

  if (equivalences.length === 0) return null;

  return (
    <div className="glass p-5 glass-in" style={{ animationDelay: "0.1s" }}>
      <h3 className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mb-3">
        Amb els {formatEuros(annualAmount)}/any de {entityName}:
      </h3>
      <div className="flex flex-wrap gap-3">
        {equivalences.map(({ equivalence, count }) => (
          <div
            key={equivalence.key}
            className="glass-subtle p-3 flex items-center gap-2"
          >
            <span className="text-lg">{equivalence.icon}</span>
            <span className="text-lg tabular-nums text-primary font-heading">
              {formatNumber(count)}
            </span>
            <span className="text-xs uppercase tracking-[0.1em] text-foreground-muted">
              {equivalence.label}
            </span>
          </div>
        ))}
      </div>
      <p className="text-xs text-foreground-subtle mt-3">
        Equivalencies orientatives basades en costos mitjans estimats.{" "}
        <Link href="/metodologia#equivalencies" className="underline hover:text-primary transition-colors">
          Veure metodologia
        </Link>
      </p>
    </div>
  );
}
