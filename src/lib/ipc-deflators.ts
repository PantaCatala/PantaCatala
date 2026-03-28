/**
 * IPC Catalunya deflators (base 2014 = 1.0)
 *
 * General: INE sèrie IPC208788 (Catalunya general, base 2016=100) → chain-linked 2022+ with IPC251852 (base 2021=100)
 * Sanitat: INE sèrie IPC208782 (Catalunya Sanidad, base 2016=100) → chain-linked 2022+ with IPC251884 (base 2021=100)
 * Educació: INE sèrie IPC208778 (Catalunya Enseñanza, base 2016=100) → chain-linked 2022+ with IPC251904 (base 2021=100)
 *
 * Methodology: chain-linked at December 2021 values. For 2022–2025, national sub-indices used
 * as Catalunya-specific sub-group series are not published in the new 2021 base.
 *
 * Usage: cost_real_2014 = cost_nominal / deflator[year]
 *
 * DO NOT EDIT MANUALLY — regenerate with: npx tsx scripts/update-ipc-deflators.ts
 */

/** IPC general Catalunya */
export const IPC_DEFLATORS: Record<number, number> = {
  2007: 0.8931,
  2008: 0.9073,
  2009: 0.9179,
  2010: 0.9457,
  2011: 0.9695,
  2012: 1.0046,
  2013: 1.0069,
  2014: 1.0000,  // base year
  2015: 1.0028,
  2016: 1.0220,
  2017: 1.0348,
  2018: 1.0492,
  2019: 1.0587,
  2020: 1.0519,
  2021: 1.1166,
  2022: 1.2271,
  2023: 1.2652,
  2024: 1.3012,
  2025: 1.3393,
};

/**
 * IPC Sanitat Catalunya (grup 06).
 * Grows slower than general CPI post-2021 (energy/food drove general inflation,
 * not healthcare services). Using this avoids overstating real health cost growth.
 */
export const IPC_DEFLATORS_SANITAT: Record<number, number> = {
  2007: 0.8950,
  2008: 0.8969,
  2009: 0.8949,
  2010: 0.8823,
  2011: 0.8621,
  2012: 1.0447,
  2013: 1.0008,
  2014: 1.0000,  // base year
  2015: 1.0016,
  2016: 1.0036,
  2017: 1.0204,
  2018: 1.0303,
  2019: 1.0341,
  2020: 1.0350,
  2021: 1.0454,
  2022: 1.0612,
  2023: 1.0846,
  2024: 1.1048,
  2025: 1.1298,
};

/**
 * IPC Ensenyament Catalunya (grup 10).
 * Grows slower than general CPI especially post-2020 (university fees frozen,
 * education services partially public). Using this avoids overstating real education cost growth.
 */
export const IPC_DEFLATORS_EDUCACIO: Record<number, number> = {
  2007: 0.7369,
  2008: 0.7766,
  2009: 0.8009,
  2010: 0.8220,
  2011: 0.8541,
  2012: 0.9798,
  2013: 0.9867,
  2014: 1.0000,  // base year
  2015: 1.0113,
  2016: 1.0221,
  2017: 1.0274,
  2018: 1.0381,
  2019: 1.0510,
  2020: 1.0077,
  2021: 1.0243,
  2022: 1.0468,
  2023: 1.0778,
  2024: 1.1050,
  2025: 1.1338,
};

export type DeflatorSector = "general" | "sanitat" | "educacio";

const SECTOR_DEFLATORS: Record<DeflatorSector, Record<number, number>> = {
  general: IPC_DEFLATORS,
  sanitat: IPC_DEFLATORS_SANITAT,
  educacio: IPC_DEFLATORS_EDUCACIO,
};

/** Deflate a nominal EUR amount to constant 2014 EUR using the appropriate sector deflator */
export function deflate(nominal: number, year: number, sector: DeflatorSector = "general"): number {
  const table = SECTOR_DEFLATORS[sector];
  const deflator = table[year] ?? table[Math.max(...Object.keys(table).map(Number))];
  return nominal / deflator;
}
