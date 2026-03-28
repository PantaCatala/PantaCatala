/**
 * EC Single Market Scoreboard semaphore — colored circle with tooltip.
 * RED: >20% direct awards OR >20% sole bidder
 * AMBER: 10-20%
 * GREEN: <10%
 */
const LABELS: Record<string, string> = {
  RED: "Per sobre del llindar crític de la CE (>20%)",
  AMBER: "Per sobre de la mitjana europea (10-20%)",
  GREEN: "Dins l'estàndard europeu (<10%)",
};

const COLORS: Record<string, string> = {
  RED: "bg-red-500",
  AMBER: "bg-amber-400",
  GREEN: "bg-green-500",
};

export function ECSemaphore({ value }: { value: string }) {
  return (
    <span title={LABELS[value] ?? LABELS.RED} className="cursor-help inline-flex items-center justify-center">
      <span className={`inline-block w-3.5 h-3.5 rounded-full ${COLORS[value] ?? COLORS.RED}`} />
    </span>
  );
}
