/**
 * EC Single Market Scoreboard semaphore — emoji only, no background.
 * RED: >20% direct awards OR >20% sole bidder
 * AMBER: 10-20%
 * GREEN: <10%
 */
const LABELS: Record<string, string> = {
  RED: "Per sobre del llindar crític de la CE (>20%)",
  AMBER: "Per sobre de la mitjana europea (10-20%)",
  GREEN: "Dins l'estàndard europeu (<10%)",
};

export function ECSemaphore({ value }: { value: string }) {
  const dot = value === "RED" ? "\uD83D\uDD34" : value === "AMBER" ? "\uD83D\uDFE1" : "\uD83D\uDFE2";
  return (
    <span title={LABELS[value] ?? LABELS.RED} className="text-sm cursor-help">
      {dot}
    </span>
  );
}
