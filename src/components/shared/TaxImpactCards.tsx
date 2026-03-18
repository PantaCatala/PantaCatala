import Link from "next/link";
import { formatEuros } from "@/lib/utils";
import {
  calculateEurPerContribuent,
  calculateEurPerContribuentForPeriod,
  formatEurPerContribuent,
  formatDeclarants,
} from "@/lib/tax-calculations";

interface TaxImpactCardsProps {
  totalAmount: number;
  year?: number;
  firstYear?: number;
  lastYear?: number;
  contextLabel: string;
  variant: "full" | "compact";
  aggregateTotal?: number;
  aggregateLabel?: string;
}

export function TaxImpactCards({ totalAmount, year, firstYear, lastYear, contextLabel, variant, aggregateTotal, aggregateLabel }: TaxImpactCardsProps) {
  if (totalAmount <= 0) return null;

  const usePeriod = firstYear != null && lastYear != null && firstYear !== lastYear;
  const periodLabel = usePeriod ? `${firstYear}–${lastYear}` : String(year ?? firstYear ?? lastYear ?? "");

  const perContribuent = usePeriod
    ? calculateEurPerContribuentForPeriod(totalAmount, firstYear!, lastYear!)
    : calculateEurPerContribuent(totalAmount, year);

  const declarantCount = usePeriod
    ? (perContribuent as { avgDeclarants: number }).avgDeclarants
    : (perContribuent as { declarants: number }).declarants;

  const declarantLabel = usePeriod
    ? `${formatDeclarants(declarantCount)} declarants IRPF (mitjana ${periodLabel})`
    : `${formatDeclarants(declarantCount)} declarants IRPF (${(perContribuent as { sourceYear: number }).sourceYear})`;

  if (variant === "compact") {
    return (
      <div className="glass-subtle p-5 glass-in">
        <div className="flex items-baseline gap-6 flex-wrap">
          {aggregateTotal != null && aggregateTotal > 0 && (
            <>
              <div>
                <p className="text-2xl tabular-nums text-primary font-heading">
                  {formatEuros(aggregateTotal)}
                </p>
                <p className="text-xs uppercase tracking-[0.1em] text-foreground-muted mt-0.5">
                  {aggregateLabel ?? "total acumulat"}
                </p>
              </div>
              <div className="hidden sm:block w-px self-stretch bg-foreground/10" />
            </>
          )}
          <div>
            <p className="text-2xl tabular-nums text-primary font-heading">
              {formatEurPerContribuent(perContribuent.eurPerContribuent)}
            </p>
            <p className="text-xs uppercase tracking-[0.1em] text-foreground-muted mt-0.5">
              per contribuent català / any
            </p>
            <p className="text-xs text-foreground-subtle mt-0.5">
              {declarantLabel}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Full variant
  return (
    <div className="glass p-6 glass-in text-center" style={{ animationDelay: "0.15s" }}>
      <p className="text-xs text-foreground-subtle mb-2">
        Amb els {formatEuros(totalAmount)} destinats a {contextLabel} ({periodLabel}):
      </p>
      <p className="text-4xl sm:text-5xl tabular-nums text-primary font-heading mb-1">
        {formatEurPerContribuent(perContribuent.eurPerContribuent)}
      </p>
      <p className="text-xs uppercase tracking-[0.15em] text-foreground-muted">
        per contribuent català / any
      </p>
      <p className="text-xs text-foreground-subtle mt-2">
        {declarantLabel}
      </p>
      <p className="text-xs text-foreground-subtle mt-2">
        <Link href="/metodologia#impacte-fiscal" className="underline hover:text-primary transition-colors">
          Veure metodologia
        </Link>
      </p>
    </div>
  );
}
