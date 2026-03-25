"use client";

import { formatEuros } from "@/lib/utils";

interface Bar {
  label: string;
  value: number;
}

interface Props {
  title: string;
  total: number;
  bars: Bar[];
  footnote?: string;
}

export function HorizontalBars({ title, total, bars, footnote }: Props) {
  if (bars.length === 0) return null;

  const maxValue = Math.max(...bars.map(b => b.value));

  return (
    <div className="glass-subtle p-5 sm:p-6">
      <h3 className="text-sm font-heading mb-0.5">{title}</h3>
      <p className="text-xs text-foreground-muted tabular-nums mb-4">
        {formatEuros(total)}
      </p>

      <div className="space-y-2.5">
        {bars.map((bar) => {
          const pct = total > 0 ? (bar.value / total * 100) : 0;
          const barWidth = maxValue > 0 ? (bar.value / maxValue * 100) : 0;
          return (
            <div key={bar.label}>
              <div className="flex justify-between items-baseline gap-2 mb-0.5">
                <span className="text-xs text-foreground-muted truncate">{bar.label}</span>
                <span className="text-xs tabular-nums text-foreground-subtle flex-shrink-0">
                  {formatEuros(bar.value)} ({pct.toFixed(pct >= 10 ? 0 : 1)}%)
                </span>
              </div>
              <div className="h-2 bg-foreground/5 rounded-full overflow-hidden">
                <div
                  className="h-full bg-foreground/20 rounded-full transition-all duration-300"
                  style={{ width: `${barWidth}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {footnote && (
        <p className="text-[10px] text-foreground-subtle mt-4 leading-relaxed">
          {footnote}
        </p>
      )}
    </div>
  );
}
