/**
 * Constants for the income section of /pressupostos.
 * Colocated with the component — not in shared constants.ts.
 */

/**
 * Dèficit fiscal de Catalunya amb l'Estat (metodologia: flux monetari).
 * Font: Departament d'Economia i Finances, Generalitat de Catalunya.
 * https://economia.gencat.cat/ca/ambits-actuacio/analisi-finances-publiques/balanca-fiscal-catalunya-administracio-central/
 */
/**
 * Population by year (Idescat). Used to compute per-capita deficit correctly per year.
 * https://www.idescat.cat/indicadors/?id=anuals&n=10327
 */
export const CATALAN_POPULATION: Record<number, number> = {
  2010: 7_512_381,
  2011: 7_539_618,
  2012: 7_515_398,
  2013: 7_478_968,
  2014: 7_433_894,
  2019: 7_675_217,
  2020: 7_780_479,
  2021: 7_763_362,
};

export const FISCAL_DEFICIT: Record<number, { amount: number; pctGdp: number; population: number }> = {
  2010: { amount: 16_543_000_000, pctGdp: 8.5, population: CATALAN_POPULATION[2010] },
  2011: { amount: 15_006_000_000, pctGdp: 7.7, population: CATALAN_POPULATION[2011] },
  2012: { amount: 14_623_000_000, pctGdp: 7.5, population: CATALAN_POPULATION[2012] },
  2013: { amount: 15_493_000_000, pctGdp: 8.0, population: CATALAN_POPULATION[2013] },
  2014: { amount: 16_570_000_000, pctGdp: 8.4, population: CATALAN_POPULATION[2014] },
  // 2015-2018: no publicats per la Generalitat
  2019: { amount: 20_203_000_000, pctGdp: 8.5, population: CATALAN_POPULATION[2019] },
  2020: { amount: 20_772_000_000, pctGdp: 9.8, population: CATALAN_POPULATION[2020] },
  2021: { amount: 21_982_000_000, pctGdp: 9.6, population: CATALAN_POPULATION[2021] },
};

/** Latest year with deficit data available */
export const LATEST_DEFICIT_YEAR = 2021;

/** Income group display config */
export const INCOME_GROUPS = [
  { key: "impostos", label: "Impostos propis", color: "#2563EB", description: "IRPF, IVA, taxes i preus públics (cessió de l'Estat)" },
  { key: "estat", label: "Transferències de l'Estat", color: "#E8342E", description: "Fons de suficiència, garantia i competitivitat" },
  { key: "deute", label: "Deute i actius financers", color: "#D97706", description: "Variació d'actius i passius financers" },
  { key: "altres", label: "Altres ingressos", color: "#9CA3AF", description: "Patrimonials, alienació d'inversions" },
] as const;
