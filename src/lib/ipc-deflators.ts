/**
 * IPC Catalunya deflators (base 2014 = 1.0)
 * Source: INE, sèrie IPC251852 (IPC general Catalunya, base 2021=100, valor desembre)
 * Generated from: https://servicios.ine.es/wstempus/js/ES/DATOS_SERIE/IPC251852
 *
 * Usage: cost_real_2014 = cost_nominal / IPC_DEFLATORS[year]
 *
 * DO NOT EDIT MANUALLY — update by running the INE query and recalculating.
 */

export const IPC_DEFLATORS: Record<number, number> = {
  2007: 0.8822,
  2008: 0.8954,
  2009: 0.8917,
  2010: 0.9064,
  2011: 0.9249,
  2012: 0.9396,
  2013: 0.9422,
  2014: 1.0000,  // base year
  2015: 1.0002,
  2016: 1.0159,
  2017: 1.0272,
  2018: 1.0393,
  2019: 1.0475,
  2020: 1.0419,
  2021: 1.1102,
  2022: 1.1736,
  2023: 1.2100,
  2024: 1.2444,
  2025: 1.2808,
};

/** Deflate a nominal EUR amount to constant 2014 EUR */
export function deflate(nominal: number, year: number): number {
  const deflator = IPC_DEFLATORS[year] ?? IPC_DEFLATORS[2025];
  return nominal / deflator;
}

/** Get the cumulative inflation from base year to target year */
export function cumulativeInflation(fromYear: number, toYear: number): number {
  const from = IPC_DEFLATORS[fromYear] ?? 1;
  const to = IPC_DEFLATORS[toYear] ?? 1;
  return (to / from) - 1;
}
