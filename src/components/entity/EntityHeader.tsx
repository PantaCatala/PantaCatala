import { SupernodeBadge } from "@/components/entity/SupernodeBadge";
import { ScoreBreakdown } from "@/components/entity/ScoreBreakdown";
import { formatEuros, formatNumber, getScoreCategory } from "@/lib/utils";
import { isBudgetDominated as checkBudgetDominated } from "@/lib/constants";
import { calculateEurPerContribuentForPeriod, formatEurPerContribuent, formatDeclarants } from "@/lib/tax-calculations";
import type { Entity } from "@/types";

interface EntityHeaderProps {
  entity: Entity;
  latestBudgetYear?: { year: number; amount: number; department?: string };
  budgetTotalYear?: number;
}

const SCORE_STROKE_COLORS: Record<string, string> = {
  "molt-alt": "#E8342E",
  alt: "#E05A00",
  moderat: "#D9A825",
  baix: "#2D9B52",
};

export function EntityHeader({ entity, latestBudgetYear, budgetTotalYear }: EntityHeaderProps) {
  const score = entity.menjometre_score ?? 0;
  const category = getScoreCategory(score);
  const strokeColor = SCORE_STROKE_COLORS[category.key] || SCORE_STROKE_COLORS.baix;
  const scoreClasses = `${category.color} ${category.color.replace("text-", "border-")}`;

  const budgetDominated = checkBudgetDominated(entity);

  // SVG donut gauge
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const progress = (Math.min(score, 100) / 100) * circumference;

  // For budget-dominated: per contribuent using 3-year average (consistent with TaxImpactCards)
  const budget3y = entity.budget_transfers_3y;
  const annualBudgetPerCapita = budget3y && budget3y > 0
    ? calculateEurPerContribuentForPeriod(budget3y, 2023, 2025)
    : null;
  const budgetPerCapita = annualBudgetPerCapita?.eurPerContribuent ?? 0;

  return (
    <div className="glass p-4 sm:p-6 md:p-8 glass-in overflow-hidden max-w-full">
      <div className="flex flex-col md:flex-row gap-6 md:gap-8 items-stretch md:items-start w-full">
        {/* Score gauge OR budget hero metric */}
        {budgetDominated ? (
          <div className="flex-shrink-0 self-center md:self-start">
            <div className="relative w-36 h-36">
              <svg viewBox="0 0 100 100" className="w-full h-full">
                <circle
                  cx="50" cy="50" r={radius}
                  fill="none"
                  stroke="rgba(0,0,0,0.05)"
                  strokeWidth="6"
                />
                <circle
                  cx="50" cy="50" r={radius}
                  fill="none"
                  stroke="#E8342E"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={0}
                  className="transition-all duration-1000 ease-out"
                  style={{ filter: "drop-shadow(0 0 4px #E8342E40)" }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-heading tabular-nums font-semibold text-primary leading-tight">
                  {Math.round(budgetPerCapita).toLocaleString("ca-ES")} €
                </span>
                <span className="text-[11px] uppercase tracking-[0.1em] text-primary text-center leading-tight mt-0.5">
                  / contribuent / any
                </span>
              </div>
            </div>
          </div>
        ) : score > 0 ? (
          <div className="flex-shrink-0 self-center md:self-start">
            <div className="relative w-32 h-32">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                <circle
                  cx="50" cy="50" r={radius}
                  fill="none"
                  stroke="rgba(0,0,0,0.05)"
                  strokeWidth="6"
                />
                <circle
                  cx="50" cy="50" r={radius}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference - progress}
                  className="transition-all duration-1000 ease-out"
                  style={{ filter: `drop-shadow(0 0 4px ${strokeColor}40)` }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className={`text-3xl font-heading tabular-nums font-semibold ${scoreClasses.split(" ")[0]}`}>
                  {score.toFixed(1)}
                </span>
                <span className="text-[11px] uppercase tracking-[0.1em] text-foreground-subtle">
                  {category.labelCa}
                </span>
              </div>
            </div>
          </div>
        ) : null}

        {/* Entity info */}
        <div className="flex-1 min-w-0">
          <p className="text-xs uppercase tracking-[0.2em] text-foreground-subtle mb-2">
            {budgetDominated ? "Ens públic" : "Fitxa pública"}
          </p>
          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-heading leading-tight break-words">
            {entity.name}
            {entity.is_supernode && (
              <span className="ml-2 align-middle inline-block">
                <SupernodeBadge isSupernodeValue={entity.is_supernode} />
              </span>
            )}
          </h1>
          <p className="text-foreground-muted text-xs mt-2">
            {entity.cif && <span className="tabular-nums">CIF: {entity.cif}</span>}
            {entity.registry_tipus_entitat && (
              <span> &middot; {entity.registry_tipus_entitat}</span>
            )}
            {!entity.registry_tipus_entitat && entity.beneficiary_type && (
              <span> &middot; {({
                FSA: "Persona física",
                JSA: "Entitat sense activitat econòmica",
                PFA: "PIME / Autònom",
                GRA: "Gran empresa",
              } as Record<string, string>)[entity.beneficiary_type] || entity.beneficiary_type}</span>
            )}
            {entity.classification_general && (
              <span> &middot; {entity.classification_general}</span>
            )}
            {entity.is_public_admin && (
              <span> &middot; Administració pública</span>
            )}
            {entity.is_public_sector && !entity.is_public_admin && (
              <span> &middot; {entity.public_sector_type ?? "Sector públic"}</span>
            )}
            {entity.is_lobby && (
              <span> &middot; Grup d&apos;interès registrat</span>
            )}
          </p>
        </div>

        {/* Score breakdown — right column on desktop (hidden for budget-dominated entities) */}
        {score > 0 && !budgetDominated && (
          <div className="w-full md:w-64 lg:w-72 border-t md:border-t-0 md:border-l border-white/30 pt-4 md:pt-0 md:pl-6 mt-2 md:mt-0 overflow-hidden">
            <ScoreBreakdown entity={entity} />
          </div>
        )}
      </div>

      {/* Stats row */}
      <div className={`grid grid-cols-2 ${budgetDominated ? "sm:grid-cols-3" : entity.total_contracts > 0 ? (entity.total_credit_amount > 0 ? "sm:grid-cols-6" : "sm:grid-cols-5") : "sm:grid-cols-4"} gap-3 mt-6 pt-6 border-t border-white/30`}>
        {(budgetDominated ? [
          { value: formatEuros(latestBudgetYear?.amount || entity.total_budget_transfers || 0), label: latestBudgetYear ? `Pressupost ${latestBudgetYear.year}` : "Pressupostos", source: latestBudgetYear?.department ? `Dept. ${latestBudgetYear.department}` : "Transferències directes de la Generalitat" },
          { value: `${Math.round(budgetPerCapita).toLocaleString("ca-ES")} \u20AC/any`, label: "Per contribuent", source: `${annualBudgetPerCapita ? formatDeclarants(annualBudgetPerCapita.avgDeclarants) : "4,05M"} declarants IRPF (mitjana 2023\u20132025)` },
          ...(budgetTotalYear && latestBudgetYear ? [{
            value: `${((latestBudgetYear.amount / budgetTotalYear) * 100).toFixed(1)}%`,
            label: "Pressupost Generalitat",
            source: `${formatEuros(latestBudgetYear.amount)} de ${formatEuros(budgetTotalYear)} (${latestBudgetYear.year})`,
          }] : []),
        ] : [
          ...(entity.total_contracts > 0
            ? [{ value: formatEuros(entity.total_public_funds || entity.total_amount), label: "Fons públics totals", source: null as string | null }]
            : []),
          { value: formatEuros(entity.total_amount), label: entity.total_contracts > 0 ? "Subvencions" : "Total rebut", source: null as string | null },
          ...(entity.total_contracts > 0
            ? [{ value: formatEuros(entity.total_contract_amount), label: "Contractes", source: null as string | null }]
            : []),
          ...(entity.total_credit_amount > 0
            ? [{ value: formatEuros(entity.total_credit_amount), label: "Préstecs ICF", source: null as string | null }]
            : []),
          { value: entity.total_grants > 0 && entity.total_contracts > 0
            ? `${formatNumber(entity.total_grants)} + ${formatNumber(entity.total_contracts)}`
            : entity.total_contracts > 0
            ? formatNumber(entity.total_contracts)
            : formatNumber(entity.total_grants),
            label: entity.total_grants > 0 && entity.total_contracts > 0 ? "Subv. + Contr." : entity.total_contracts > 0 ? "Contractes" : "Subvencions", source: null as string | null },
          (() => {
            const years = [entity.first_grant_year, entity.last_grant_year, entity.first_contract_year, entity.last_contract_year].filter((y): y is number => y != null);
            const first = years.length > 0 ? Math.min(...years) : null;
            const last = years.length > 0 ? Math.max(...years) : null;
            return { value: `${first ?? "-"}\u2013${last ?? "-"}`, label: "Període", source: null as string | null };
          })(),
        ]).map((stat) => (
          <div key={stat.label} className="glass-subtle p-2 sm:p-3 text-center overflow-hidden">
            <p className="text-lg sm:text-xl tabular-nums font-heading truncate">
              {stat.value}
            </p>
            <p className="text-[11px] sm:text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-0.5 leading-tight">{stat.label}</p>
            {stat.source && (
              <p className="text-[9px] text-foreground-subtle/60 mt-0.5">{stat.source}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
