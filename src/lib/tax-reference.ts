export interface CatalanTaxYear {
  year: number;
  successions: number;      // EUR
  patrimoni: number;         // EUR
  tributsCedits: number;     // EUR
  irpfDeclarants: number;   // count
}

/**
 * Official Catalan tax collection data.
 * Sources:
 *  - Idescat AEC n.15649 (tributs cedits)
 *  - AEAT IRPF statistics (declarants)
 */
export const CATALAN_TAX_DATA: Record<number, CatalanTaxYear> = {
  2021: { year: 2021, successions: 870_860_000, patrimoni: 596_220_000, tributsCedits: 4_156_610_000, irpfDeclarants: 3_900_000 },
  2022: { year: 2022, successions: 893_080_000, patrimoni: 690_180_000, tributsCedits: 4_653_720_000, irpfDeclarants: 3_993_108 },
  2023: { year: 2023, successions: 951_250_000, patrimoni: 678_460_000, tributsCedits: 4_289_080_000, irpfDeclarants: 4_020_000 },
  2024: { year: 2024, successions: 1_111_090_000, patrimoni: 728_760_000, tributsCedits: 4_815_160_000, irpfDeclarants: 4_050_000 },
};

export const TAX_TYPES = [
  { key: "successions" as const, label: "Impost de Successions i Donacions", shortLabel: "Successions" },
  { key: "patrimoni" as const, label: "Impost sobre el Patrimoni", shortLabel: "Patrimoni" },
  { key: "tributsCedits" as const, label: "Total tributs cedits", shortLabel: "Tributs cedits" },
];

export type TaxTypeKey = typeof TAX_TYPES[number]["key"];

const YEARS = Object.keys(CATALAN_TAX_DATA).map(Number).sort((a, b) => b - a);

export function getLatestTaxData(): CatalanTaxYear {
  return CATALAN_TAX_DATA[YEARS[0]];
}

export function getTaxDataForYear(year: number): CatalanTaxYear | null {
  return CATALAN_TAX_DATA[year] ?? null;
}

export function getTaxDataWithFallback(year?: number): { data: CatalanTaxYear; isEstimate: boolean } {
  if (year && CATALAN_TAX_DATA[year]) {
    return { data: CATALAN_TAX_DATA[year], isEstimate: false };
  }
  return { data: getLatestTaxData(), isEstimate: true };
}
