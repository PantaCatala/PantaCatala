"use client";

import { formatEuros } from "@/lib/utils";
import { FISCAL_DEFICIT, CATALAN_GDP } from "./income-constants";
import type { IncomeRow } from "@/lib/budget-income-data";

interface Props {
  allData: IncomeRow[];
  selectedYear: number;
  transferTotal: number;
}

export function IncomeSection({ allData, selectedYear, transferTotal }: Props) {
  // Fiscal deficit data
  const officialYears = Object.keys(FISCAL_DEFICIT).map(Number).sort();
  const officialPerCapitaByYear = officialYears.map(y => {
    const d = FISCAL_DEFICIT[y];
    return { year: y, perCapita: Math.round(d.amount / d.population), amount: d.amount, population: d.population, estimated: false, pctPib: (CATALAN_GDP[y] ? d.amount / CATALAN_GDP[y] * 100 : d.pctGdp) };
  });

  // Estimated years 2017-2018 (average of 2016 and 2019)
  const d2016 = FISCAL_DEFICIT[2016];
  const d2019 = FISCAL_DEFICIT[2019];
  const estimatedPerCapita = Math.round(((d2016.amount / d2016.population) + (d2019.amount / d2019.population)) / 2);
  const estimatedAmount = Math.round((d2016.amount + d2019.amount) / 2);
  const estimatedPopulation = Math.round((d2016.population + d2019.population) / 2);
  const gdp2017 = CATALAN_GDP[2017] ?? 1;
  const gdp2018 = CATALAN_GDP[2018] ?? 1;
  const estimatedYears = [
    { year: 2017, perCapita: estimatedPerCapita, amount: estimatedAmount, population: estimatedPopulation, estimated: true, pctPib: estimatedAmount / gdp2017 * 100 },
    { year: 2018, perCapita: estimatedPerCapita, amount: estimatedAmount, population: estimatedPopulation, estimated: true, pctPib: estimatedAmount / gdp2018 * 100 },
  ];

  const deficitPerCapitaByYear = [...officialPerCapitaByYear, ...estimatedYears].sort((a, b) => a.year - b.year);
  const deficitYears = deficitPerCapitaByYear.map(d => d.year);

  const accumulatedTotal = deficitPerCapitaByYear.reduce((s, d) => s + d.amount, 0);
  const accumulatedPerCapita = deficitPerCapitaByYear.reduce((s, d) => s + d.perCapita, 0);
  const maxDeficitPerCapita = Math.max(...deficitPerCapitaByYear.map(d => d.perCapita));

  const latestOfficial = officialPerCapitaByYear[officialPerCapitaByYear.length - 1];
  const latestDeficitAmount = latestOfficial?.amount ?? 0;
  const latestDeficitYear = latestOfficial?.year ?? 0;

  // Non-financial spending (chapters 1-7)
  const BUDGET_REFERENCE: Record<number, number> = {
    2021: 39_973_000_000,
    2022: 39_248_000_000,
  };
  const refBudget = BUDGET_REFERENCE[latestDeficitYear] ?? 47_000_000_000;
  const deficitPctBudget = Math.round((latestDeficitAmount / refBudget) * 100);

  const totalDeficitYears = deficitPerCapitaByYear.length;
  const avgAnnualDeficit = accumulatedTotal / totalDeficitYears;
  const avgPctPib = deficitPerCapitaByYear.reduce((s, d) => s + d.pctPib, 0) / totalDeficitYears;
  const avgPerCapitaYear = accumulatedPerCapita / totalDeficitYears;

  return (
    <section className="max-w-7xl mx-auto px-4 mb-6">
      {deficitYears.length > 0 && (
        <div className="glass p-5 sm:p-6">
          <h2 className="text-base font-heading mb-1">Dèficit fiscal per persona</h2>
          <p className="text-xs text-foreground-muted mb-4">
            Diferència entre el que els residents de Catalunya aporten en impostos i el que reben en despesa pública de l&apos;Estat.
          </p>

          <div className="rounded-md bg-amber-50 border border-amber-200 px-4 py-2.5 mb-6">
            <p className="text-xs text-amber-800">
              &#9888; Última dada oficial: 2022 (publicada dins l&apos;annex dels pressupostos 2026, sense presentació pública). Les balances de 2023-2025 segueixen sense publicar-se, incomplint la{" "}
              <a href="https://economia.gencat.cat/ca/ambits-actuacio/analisi-finances-publiques/balanca-fiscal-catalunya-administracio-central/" target="_blank" rel="noopener noreferrer" className="underline hover:text-amber-900 font-medium">Llei 10/2012</a>.
            </p>
          </div>

          <div className="text-center mb-8">
            <div className="text-6xl sm:text-8xl font-heading text-primary tabular-nums leading-none tracking-tight">
              {Math.round(accumulatedPerCapita).toLocaleString("ca-ES")} €
            </div>
            <div className="text-base text-foreground-muted mt-3">per cada resident de Catalunya</div>
            <div className="text-xs text-foreground-subtle mt-1">
              acumulat {deficitPerCapitaByYear.length} anys (2010&ndash;2022)
            </div>
            <div className="text-lg font-heading text-foreground mt-3">
              El d&egrave;ficit d&apos;un sol any ({latestDeficitYear}) equival al <span className="text-primary font-bold">{deficitPctBudget}%</span> del pressupost anual de la Generalitat
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-x-8 gap-y-3 mb-8 text-center">
            <div>
              <div className="text-xl font-heading tabular-nums">{Math.round(avgPerCapitaYear).toLocaleString("ca-ES")} €</div>
              <div className="text-[11px] text-foreground-subtle">dèficit per habitant / any</div>
            </div>
            <div>
              <div className="text-xl font-heading text-primary tabular-nums">{avgPctPib.toFixed(1).replace(".", ",")}%</div>
              <div className="text-[11px] text-foreground-subtle">del PIB / any</div>
            </div>
            <div>
              <div className="text-xl font-heading tabular-nums">{formatEuros(avgAnnualDeficit)}</div>
              <div className="text-[11px] text-foreground-subtle">dèficit fiscal / any</div>
            </div>
          </div>

          <div className="max-w-3xl mx-auto">
            <div className="space-y-2">
              {deficitPerCapitaByYear.map(({ year, perCapita: pc, pctPib, estimated }) => {
                const pct = maxDeficitPerCapita > 0 ? (pc / maxDeficitPerCapita) * 100 : 0;
                return (
                  <div key={year} className="flex items-center gap-3">
                    <span className={`text-xs tabular-nums w-10 text-right font-medium ${estimated ? "text-foreground-subtle/60" : "text-foreground-muted"}`}>{year}</span>
                    <div className="flex-1 h-6 rounded overflow-hidden bg-black/[0.03]">
                      <div className={`h-full rounded transition-all ${estimated ? "bg-gray-400/50" : "bg-primary/60"}`} style={{ width: `${pct}%` }} />
                    </div>
                    <span className={`text-xs tabular-nums text-right ${estimated ? "text-foreground-subtle/60 w-36" : "text-foreground-muted w-32"}`}>
                      {pc.toLocaleString("ca-ES")} € &middot; {pctPib.toFixed(1).replace(".", ",")}% PIB{estimated ? " (est.)" : ""}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center gap-4 mt-2">
              <p className="text-[10px] text-foreground-subtle">Per càpita anual (€/persona)</p>
              <div className="flex items-center gap-1.5">
                <span className="inline-block w-3 h-2 rounded-sm bg-gray-400/50" />
                <span className="text-[9px] text-foreground-subtle">estimat</span>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-black/5 text-center">
            <span className="text-2xl font-heading text-foreground tabular-nums">{formatEuros(accumulatedTotal)}</span>
            <span className="text-xs text-foreground-muted ml-2">dèficit acumulat (2010&ndash;2022)</span>
          </div>

          <div className="text-[11px] text-foreground-subtle mt-5 space-y-2 leading-relaxed">
            <p>
              <strong className="text-foreground-muted">Fonts:</strong> Dep. d&apos;Economia i Finances, Generalitat de Catalunya. Metodologia: flux monetari.
              Per c&agrave;pita calculat amb la poblaci&oacute; de cada any (<a href="https://www.idescat.cat/indicadors/?id=anuals&n=10327" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">Idescat</a>).
            </p>
            <p>
              <strong className="text-foreground-muted">Dades:</strong> Oficials 2010-2016 i 2019-2022. Dades 2017-2018 estimades (promig 2016 i 2019).
              Dada 2022 publicada el febrer 2026 (annex pressupostos Generalitat).
              {officialYears.length} anys amb dades oficials, {deficitPerCapitaByYear.length - officialYears.length} estimats.
            </p>
            <p>
              <strong className="text-foreground-muted">Comparaci&oacute; pressupost&agrave;ria:</strong> D&egrave;ficit {latestDeficitYear} ({formatEuros(latestDeficitAmount)}) / despesa no financera executada (cap. 1-7: {formatEuros(refBudget)}) ={" "}
              <a href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Execuci-mensual-del-pressupost-de-la-Generalitat-d/ajns-4mi7" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">SODA ajns-4mi7</a>.
              S&apos;exclouen cap. 8-9 (deute) per coher&egrave;ncia amb la xifra comunicada com a &laquo;pressupost&raquo;.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
