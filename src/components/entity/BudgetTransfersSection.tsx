import { formatEuros } from "@/lib/utils";
import { IRPF_DECLARANTS } from "@/lib/constants";
import type { BudgetTransfer } from "@/types";

interface Props {
  budgetTransfers: BudgetTransfer[];
}

export function BudgetTransfersSection({ budgetTransfers }: Props) {
  if (!budgetTransfers || budgetTransfers.length === 0) return null;

  const byYear = new Map<number, { executed: number; approved: number; departments: Set<string> }>();
  for (const bt of budgetTransfers) {
    const entry = byYear.get(bt.fiscal_year) || { executed: 0, approved: 0, departments: new Set<string>() };
    entry.executed += bt.executed_amount || 0;
    entry.approved += bt.approved_budget || 0;
    entry.departments.add(bt.department);
    byYear.set(bt.fiscal_year, entry);
  }
  const years = Array.from(byYear.entries()).sort((a, b) => b[0] - a[0]);
  const latestYear = years[0]?.[0];
  const latestAmount = years[0]?.[1].executed || 0;
  const prevAmount = years[1]?.[1].executed || 0;
  const yoyPct = prevAmount > 0 ? ((latestAmount - prevAmount) / prevAmount * 100) : 0;
  const perContribuent = latestAmount / IRPF_DECLARANTS;

  return (
    <div className="card-dossier grain p-6" id="pressupostos">
      <h3 className="text-lg mb-1" style={{ fontFamily: "var(--font-heading)" }}>
        Pressupostos de la Generalitat
      </h3>
      <p className="text-xs text-foreground-muted mb-4">
        Transferències pressupostàries directes rebudes. Dades de l&apos;execució pressupostària oficial.
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <div className="glass-subtle p-3 text-center">
          <div className="text-lg font-heading text-primary tabular-nums">
            {formatEuros(latestAmount)}
          </div>
          <div className="text-[10px] text-foreground-subtle uppercase tracking-[0.1em] mt-0.5">
            Pressupost {latestYear}
          </div>
        </div>
        <div className="glass-subtle p-3 text-center">
          <div className="text-lg font-heading tabular-nums">
            {perContribuent.toLocaleString("ca-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} &euro;
          </div>
          <div className="text-[10px] text-foreground-subtle uppercase tracking-[0.1em] mt-0.5">
            Per contribuent IRPF
          </div>
        </div>
        <div className="glass-subtle p-3 text-center">
          <div className={`text-lg font-heading tabular-nums ${yoyPct > 10 ? "text-red-500" : yoyPct < -10 ? "text-green-600" : ""}`}>
            {yoyPct > 0 ? "+" : ""}{yoyPct.toFixed(1).replace(".", ",")}%
          </div>
          <div className="text-[10px] text-foreground-subtle uppercase tracking-[0.1em] mt-0.5">
            Evolució anual
          </div>
        </div>
        <div className="glass-subtle p-3 text-center">
          <div className="text-lg font-heading tabular-nums">{years.length}</div>
          <div className="text-[10px] text-foreground-subtle uppercase tracking-[0.1em] mt-0.5">
            Anys amb dades
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-white/20 text-foreground-subtle uppercase tracking-[0.1em]">
              <th className="text-left py-2 px-2">Any</th>
              <th className="text-right py-2 px-2">Aprovat</th>
              <th className="text-right py-2 px-2">Executat</th>
              <th className="text-right py-2 px-2">Execució</th>
              <th className="text-left py-2 px-2">Departament(s)</th>
            </tr>
          </thead>
          <tbody>
            {years.map(([year, data]) => {
              const execPct = data.approved > 0 ? (data.executed / data.approved * 100) : 0;
              return (
                <tr key={year} className="border-t border-white/10">
                  <td className="py-2 px-2 tabular-nums font-medium">{year}</td>
                  <td className="py-2 px-2 tabular-nums text-right text-foreground-muted">{formatEuros(data.approved)}</td>
                  <td className="py-2 px-2 tabular-nums text-right font-medium">{formatEuros(data.executed)}</td>
                  <td className={`py-2 px-2 tabular-nums text-right ${execPct > 105 ? "text-red-500" : execPct < 80 ? "text-amber-600" : "text-foreground-muted"}`}>
                    {execPct.toFixed(0)}%
                  </td>
                  <td className="py-2 px-2 text-foreground-muted">{Array.from(data.departments).join(", ")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[10px] text-foreground-subtle italic">
        Dades de l&apos;<a href="https://analisi.transparenciacatalunya.cat/resource/ajns-4mi7" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary transition-colors">execució pressupostària de la Generalitat</a> (dades obertes). Cost per contribuent: 4,05M declarants IRPF (AEAT 2024).
      </p>
    </div>
  );
}
