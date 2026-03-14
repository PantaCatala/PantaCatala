"use client";

import { useState, useRef, useEffect } from "react";

interface RankingOptionsProps {
  activeType: string;
  params: Record<string, string | undefined>;
  showAccountability: boolean;
}

export function RankingOptions({ activeType, params, showAccountability }: RankingOptionsProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const accountabilityHref = (() => {
    const p = new URLSearchParams();
    if (activeType) p.set("type", activeType);
    if (params.period) p.set("period", params.period);
    if (params.q) p.set("q", params.q);
    if (!showAccountability) p.set("accountability", "1");
    p.set("page", "1");
    return `/subvencions?${p.toString()}`;
  })();

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={`glass-pill px-3 py-1.5 text-xs inline-flex items-center gap-1 ${
          showAccountability
            ? "text-primary border-primary/30"
            : "text-foreground-muted hover:text-foreground"
        }`}
      >
        Opcions
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="6 9 12 15 18 9" />
        </svg>
        {showAccountability && (
          <span className="w-1.5 h-1.5 rounded-full bg-primary" />
        )}
      </button>

      {open && (
        <div className="absolute top-full mt-1 right-0 z-40 glass rounded-xl shadow-lg p-3 min-w-[220px]">
          <a
            href={accountabilityHref}
            className="flex items-center gap-2 px-2 py-2 text-xs rounded-lg hover:bg-white/50 transition-colors"
            onClick={() => setOpen(false)}
          >
            <span className={`inline-block w-3.5 h-3.5 rounded border ${
              showAccountability
                ? "bg-primary border-primary text-white"
                : "border-foreground-subtle"
            } flex items-center justify-center text-xs leading-none`}>
              {showAccountability ? "✓" : ""}
            </span>
            Només amb dades de transparència
          </a>
        </div>
      )}
    </div>
  );
}
