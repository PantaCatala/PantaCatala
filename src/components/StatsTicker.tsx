import { formatNumber } from "@/lib/utils";

interface StatsTickerProps {
  entityCount: number;
  grantCount: number;
  totalAmount: number;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}

export function StatsTicker({ entityCount, grantCount, totalAmount }: StatsTickerProps) {
  return (
    <div className="bg-foreground/[0.03] border-b border-border-subtle">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-center gap-6 h-8 font-mono text-[10px] uppercase tracking-[0.15em] text-foreground-subtle overflow-x-auto">
          <span className="whitespace-nowrap">
            <span className="text-foreground-muted font-medium">Entitats:</span>{" "}
            {formatNumber(entityCount)}
          </span>
          <span className="text-border-subtle">·</span>
          <span className="whitespace-nowrap">
            <span className="text-foreground-muted font-medium">Subvencions:</span>{" "}
            {formatCompact(grantCount)}
          </span>
          <span className="text-border-subtle">·</span>
          <span className="whitespace-nowrap">
            <span className="text-foreground-muted font-medium">Import total:</span>{" "}
            {formatCompact(totalAmount)} EUR
          </span>
          <span className="text-border-subtle">·</span>
          <span className="whitespace-nowrap">
            <span className="text-foreground-muted font-medium">Dades:</span>{" "}
            2016–2026
          </span>
        </div>
      </div>
    </div>
  );
}
