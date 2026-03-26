/**
 * EC Single Market Scoreboard semaphore badge.
 * RED: >20% direct awards OR >20% sole bidder
 * AMBER: 10-20%
 * GREEN: <10%
 */
const COLORS: Record<string, { bg: string; text: string; label: string }> = {
  RED: { bg: "bg-red-100 dark:bg-red-950", text: "text-red-700 dark:text-red-400", label: "Per sobre del llindar CE" },
  AMBER: { bg: "bg-amber-100 dark:bg-amber-950", text: "text-amber-700 dark:text-amber-400", label: "Llindar intermedi" },
  GREEN: { bg: "bg-green-100 dark:bg-green-950", text: "text-green-700 dark:text-green-400", label: "Dins l'estàndard CE" },
};

export function ECSemaphore({ value }: { value: string }) {
  const c = COLORS[value] ?? COLORS.RED;
  const dot = value === "RED" ? "🔴" : value === "AMBER" ? "🟡" : "🟢";
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${c.bg} ${c.text}`}
      title={c.label}
    >
      {dot}
    </span>
  );
}
