import { getTaxDataWithFallback, TAX_TYPES, type TaxTypeKey } from "./tax-reference";

export interface TaxReductionResult {
  taxKey: TaxTypeKey;
  taxLabel: string;
  taxShortLabel: string;
  percentage: number;
  taxCollection: number;
  sourceYear: number;
  isEstimate: boolean;
}

export interface EurPerContribuentResult {
  eurPerContribuent: number;
  declarants: number;
  sourceYear: number;
  isEstimate: boolean;
}

export interface PeriodTaxReductionResult {
  taxKey: TaxTypeKey;
  taxLabel: string;
  taxShortLabel: string;
  percentage: number;
  totalTaxCollection: number;
  firstYear: number;
  lastYear: number;
  hasEstimates: boolean;
}

export interface PeriodEurPerContribuentResult {
  eurPerContribuent: number;
  avgDeclarants: number;
  firstYear: number;
  lastYear: number;
  hasEstimates: boolean;
}

export function calculateTaxReductions(grantAmount: number, year?: number): TaxReductionResult[] {
  const { data, isEstimate } = getTaxDataWithFallback(year);

  return TAX_TYPES.map((tax) => ({
    taxKey: tax.key,
    taxLabel: tax.label,
    taxShortLabel: tax.shortLabel,
    percentage: (grantAmount / data[tax.key]) * 100,
    taxCollection: data[tax.key],
    sourceYear: data.year,
    isEstimate,
  }));
}

export function calculateEurPerContribuent(grantAmount: number, year?: number): EurPerContribuentResult {
  const { data, isEstimate } = getTaxDataWithFallback(year);

  return {
    eurPerContribuent: grantAmount / data.irpfDeclarants,
    declarants: data.irpfDeclarants,
    sourceYear: data.year,
    isEstimate,
  };
}

export function calculateTaxReductionsForPeriod(
  grantAmount: number,
  firstYear: number,
  lastYear: number
): PeriodTaxReductionResult[] {
  let hasEstimates = false;
  const yearCount = lastYear - firstYear + 1;

  return TAX_TYPES.map((tax) => {
    let totalCollection = 0;
    for (let y = firstYear; y <= lastYear; y++) {
      const { data, isEstimate } = getTaxDataWithFallback(y);
      totalCollection += data[tax.key];
      if (isEstimate) hasEstimates = true;
    }
    return {
      taxKey: tax.key,
      taxLabel: tax.label,
      taxShortLabel: tax.shortLabel,
      percentage: (grantAmount / totalCollection) * 100,
      totalTaxCollection: totalCollection,
      firstYear,
      lastYear,
      hasEstimates,
    };
  });
}

export function calculateEurPerContribuentForPeriod(
  grantAmount: number,
  firstYear: number,
  lastYear: number
): PeriodEurPerContribuentResult {
  let totalDeclarants = 0;
  let hasEstimates = false;
  const yearCount = lastYear - firstYear + 1;

  for (let y = firstYear; y <= lastYear; y++) {
    const { data, isEstimate } = getTaxDataWithFallback(y);
    totalDeclarants += data.irpfDeclarants;
    if (isEstimate) hasEstimates = true;
  }

  const avgDeclarants = totalDeclarants / yearCount;

  return {
    eurPerContribuent: (grantAmount / yearCount) / avgDeclarants,
    avgDeclarants,
    firstYear,
    lastYear,
    hasEstimates,
  };
}

export function formatTaxReductionPct(pct: number): string {
  if (pct >= 10) {
    return pct.toLocaleString("ca-ES", { maximumFractionDigits: 0 }) + "%";
  }
  if (pct >= 0.01) {
    return pct.toLocaleString("ca-ES", { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + "%";
  }
  return "< 0,01%";
}

export function formatEurPerContribuent(eur: number): string {
  if (eur >= 1) {
    return eur.toLocaleString("ca-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " \u20AC";
  }
  if (eur >= 0.01) {
    return eur.toLocaleString("ca-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " \u20AC";
  }
  return "< 0,01 \u20AC";
}

export function formatDeclarants(n: number): string {
  if (n >= 1_000_000) {
    return (n / 1_000_000).toLocaleString("ca-ES", { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + "M";
  }
  return n.toLocaleString("ca-ES");
}
