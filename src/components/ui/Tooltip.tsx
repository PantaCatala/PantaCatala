export function Tooltip({ label, description, warning }: { label: string; description: string; warning?: string }) {
  return (
    <span className="group/tooltip relative inline-flex items-center gap-1">
      <span className="text-foreground-muted">{label}</span>
      {warning && (
        <span className="w-1.5 h-1.5 rounded-full bg-score-molt-alt flex-shrink-0" />
      )}
      <svg
        className="w-3 h-3 text-foreground-subtle cursor-help flex-shrink-0"
        viewBox="0 0 16 16"
        fill="currentColor"
        aria-label={`Info: ${description}`}
        tabIndex={0}
      >
        <circle cx="8" cy="8" r="7.5" fill="none" stroke="currentColor" strokeWidth="1" />
        <text x="8" y="12" textAnchor="middle" fontSize="10" fontWeight="600">i</text>
      </svg>
      <span className="hidden group-hover/tooltip:block group-focus-within/tooltip:block absolute top-full left-0 mt-2 w-56 glass-subtle p-2 text-xs text-foreground-muted z-50 shadow-lg tooltip-arrow-down">
        {description}
        {warning && (
          <span className="block mt-1 pt-1 border-t border-black/10 text-score-molt-alt font-medium">
            {warning}
          </span>
        )}
      </span>
    </span>
  );
}
