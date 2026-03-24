/** Number of IRPF declarants in Catalonia (AEAT 2024) */
export const IRPF_DECLARANTS = 4_050_000;

/** Format amount per IRPF contribuent */
export function formatPerContribuent(amount: number): string {
  const perCapita = amount / IRPF_DECLARANTS;
  if (perCapita >= 1000) return `${(perCapita / 1000).toLocaleString("ca-ES", { maximumFractionDigits: 1 })}K €`;
  return perCapita.toLocaleString("ca-ES", { maximumFractionDigits: 2 }) + " €";
}

/** Check if entity is budget-dominated (pressupostos > 10x grants+contracts) */
export function isBudgetDominated(entity: {
  total_budget_transfers?: number;
  total_amount?: number;
  total_contract_amount?: number;
}): boolean {
  const budget = entity.total_budget_transfers || 0;
  const other = (entity.total_amount || 0) + (entity.total_contract_amount || 0);
  return budget > 0 && budget > 10 * other;
}
