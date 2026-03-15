import type { Entity } from "@/types";

interface HighlightStripProps {
  entity: Entity;
}

export function HighlightStrip({ entity }: HighlightStripProps) {
  if (entity.sole_source_pct <= 50) return null;

  return (
    <div className="glass-subtle p-4 sm:p-5 border-l-4 border-l-orange-500/60 relative glass-in">
      <p className="text-base sm:text-xl lg:text-2xl font-heading leading-snug pr-16 sm:pr-20">
        El {entity.sole_source_pct.toFixed(0)}% dels seus contractes són sense competència
      </p>
      <span className="absolute bottom-2 right-3 text-[9px] text-foreground-subtle/30 tracking-[0.15em] uppercase">
        menjometre.cat
      </span>
    </div>
  );
}
