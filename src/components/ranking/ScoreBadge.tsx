import { getScoreCategory, formatScore, cn } from "@/lib/utils";

interface ScoreBadgeProps {
  score: number;
  size?: "sm" | "md" | "lg";
  showLabel?: boolean;
}

const sizeClasses = {
  sm: "text-xs px-2 py-0.5",
  md: "text-xs px-2.5 py-1",
  lg: "text-base px-4 py-2",
};

const colorMap = {
  baix: "bg-score-baix/8 text-score-baix border-score-baix/20",
  moderat: "bg-score-moderat/8 text-score-moderat border-score-moderat/20",
  alt: "bg-score-alt/8 text-score-alt border-score-alt/20",
  "molt-alt": "bg-score-molt-alt/8 text-score-molt-alt border-score-molt-alt/20",
};

export function ScoreBadge({ score, size = "md", showLabel = false }: ScoreBadgeProps) {
  const category = getScoreCategory(score);

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 border tabular-nums",
        sizeClasses[size],
        colorMap[category.key],
        size === "lg" && "font-semibold"
      )}
      title={`Menjòmetre Score: ${formatScore(score)}/100 — ${category.labelCa}`}
    >
      <span>{formatScore(score)}</span>
      {showLabel && (
        <span className="text-[0.85em] opacity-70 uppercase tracking-wider">
          {category.labelCa}
        </span>
      )}
    </span>
  );
}
