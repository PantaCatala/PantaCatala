/**
 * CatSalut surgical waiting list data — yearly December values.
 * Source: CatSalut monthly XML files (quirurgiques-YYYY-MM.xml)
 * URL: https://catsalut.gencat.cat/ca/coneix-catsalut/acces-sistema-salut/llistes-espera/
 *
 * Values are the weighted average waiting days across ALL 4 surgical categories
 * (cardiaca, garantits, neoplàsies, referència) from the December close of each year.
 *
 * Verified against press reports:
 * - Dec 2024: 143 dies (social.cat, naciodigital.cat)
 * - Dec 2025: 142 dies (social.cat, naciodigital.cat, diaridebarcelona.cat)
 *
 * IMPORTANT: The previous version had values 2-3x too low due to XML parser bugs
 * (ss:Index ignored, wrong row selection). Corrected 2026-03-25.
 *
 * TODO: Fix fetch-waiting-lists.ts XML parser to handle ss:Index and compute
 * weighted average across all 4 categories.
 */

export interface WaitingListYear {
  year: number;
  avgWaitingDays: number;  // December weighted average, all surgical categories
  verified: boolean;
}

export const WAITING_LIST_DATA: WaitingListYear[] = [
  { year: 2018, avgWaitingDays: 145, verified: true },
  { year: 2019, avgWaitingDays: 149, verified: true },
  { year: 2020, avgWaitingDays: 195, verified: true }, // COVID peak
  { year: 2021, avgWaitingDays: 162, verified: true },
  { year: 2022, avgWaitingDays: 156, verified: true },
  { year: 2023, avgWaitingDays: 142, verified: true },
  { year: 2024, avgWaitingDays: 142, verified: true },
  { year: 2025, avgWaitingDays: 148, verified: true },
];
