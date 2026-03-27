"use client";

import { useState } from "react";
import Link from "next/link";

interface Props {
  availableYears: number[];
  selectedYear: number;
  baseParams: string;
}

export function YearStepper({ availableYears, selectedYear, baseParams }: Props) {
  const [showAll, setShowAll] = useState(false);
  const idx = availableYears.indexOf(selectedYear);
  const prevYear = idx < availableYears.length - 1 ? availableYears[idx + 1] : null;
  const nextYear = idx > 0 ? availableYears[idx - 1] : null;

  function yearHref(y: number) {
    return `/pressupostos?year=${y}${baseParams ? `&${baseParams}` : ""}`;
  }

  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-0.5">
        {prevYear ? (
          <Link
            href={yearHref(prevYear)}
            className="w-8 h-8 flex items-center justify-center rounded-full text-foreground-muted hover:text-primary hover:bg-primary/5 transition-colors"
            aria-label={`Any ${prevYear}`}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </Link>
        ) : (
          <span className="w-8 h-8 flex items-center justify-center text-foreground-subtle/30">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </span>
        )}
        <span className="text-lg font-heading text-foreground tabular-nums min-w-[3.5rem] text-center">
          {selectedYear}
        </span>
        {nextYear ? (
          <Link
            href={yearHref(nextYear)}
            className="w-8 h-8 flex items-center justify-center rounded-full text-foreground-muted hover:text-primary hover:bg-primary/5 transition-colors"
            aria-label={`Any ${nextYear}`}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M6 3l5 5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </Link>
        ) : (
          <span className="w-8 h-8 flex items-center justify-center text-foreground-subtle/30">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M6 3l5 5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </span>
        )}
      </div>
      <button
        onClick={() => setShowAll(!showAll)}
        className="text-[11px] text-foreground-subtle hover:text-foreground-muted transition-colors ml-1"
      >
        {showAll ? "Tancar" : "Tots"}
      </button>
      {showAll && (
        <div className="flex flex-wrap gap-1 ml-1">
          {availableYears.map(y => (
            <Link
              key={y}
              href={yearHref(y)}
              className={`px-2 py-0.5 text-xs rounded-full transition-colors ${
                y === selectedYear
                  ? "bg-primary text-white font-medium"
                  : "text-foreground-muted hover:text-primary hover:bg-primary/5"
              }`}
            >
              {y}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
