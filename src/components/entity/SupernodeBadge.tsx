interface SupernodeBadgeProps {
  isSupernodeValue: string | null;
}

export function SupernodeBadge({ isSupernodeValue }: SupernodeBadgeProps) {
  if (!isSupernodeValue || (isSupernodeValue !== "yes" && isSupernodeValue !== "likely")) {
    return null;
  }

  return (
    <span className="inline-flex items-center gap-1 text-xs uppercase tracking-[0.15em] px-2 py-0.5 bg-amber-800/30 text-amber-300 border border-amber-700/50">
      {isSupernodeValue === "yes" ? "Supernode" : "Supernode probable"}
    </span>
  );
}
