"use client";

import Link from "next/link";
import { formatEuros } from "@/lib/utils";

interface Beneficiari {
  entity_id: string | null;
  entity_slug: string | null;
  entity_name: string | null;
  total_amount: number;
  total_contracts: number;
  pct_of_organ: number;
}

interface OrganTopBeneficiarisTableProps {
  beneficiaris: Beneficiari[];
  organName: string;
}

export function OrganTopBeneficiarisTable({ beneficiaris, organName }: OrganTopBeneficiarisTableProps) {
  if (beneficiaris.length === 0) {
    return (
      <div className="glass-subtle p-6 rounded-xl text-center text-foreground-subtle text-sm">
        Sense dades de beneficiaris
      </div>
    );
  }

  return (
    <div className="glass p-4 sm:p-6">
      <h2 className="text-lg font-heading font-semibold mb-1">Principals adjudicataris</h2>
      <p className="text-xs text-foreground-subtle mb-4">
        Top {beneficiaris.length} empreses i entitats que han rebut més contractes de {organName}
      </p>

      {/* Desktop table */}
      <div className="hidden sm:block overflow-hidden">
        <table className="w-full text-xs">
          <thead className="glass-subtle">
            <tr>
              <th className="px-3 py-2.5 text-left text-foreground-subtle uppercase tracking-[0.1em] w-10">#</th>
              <th className="px-3 py-2.5 text-left text-foreground-subtle uppercase tracking-[0.1em]">Entitat</th>
              <th className="px-3 py-2.5 text-right text-foreground-subtle uppercase tracking-[0.1em]">Import</th>
              <th className="px-3 py-2.5 text-right text-foreground-subtle uppercase tracking-[0.1em]">Contr.</th>
              <th className="px-3 py-2.5 text-right text-foreground-subtle uppercase tracking-[0.1em] w-20">% total</th>
            </tr>
          </thead>
          <tbody>
            {beneficiaris.map((b, i) => (
              <tr key={b.entity_id ?? i} className="border-t border-white/20 hover:bg-white/30 transition-colors">
                <td className="px-3 py-2.5 text-foreground-subtle tabular-nums">{i + 1}</td>
                <td className="px-3 py-2.5 font-medium max-w-xs truncate">
                  {b.entity_slug ? (
                    <Link
                      href={`/entitat/${b.entity_slug}`}
                      className="text-primary hover:text-primary-light"
                    >
                      {b.entity_name ?? b.entity_slug}
                    </Link>
                  ) : (
                    <span className="text-foreground-muted">{b.entity_name ?? "Entitat desconeguda"}</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{formatEuros(b.total_amount)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-foreground-muted">
                  {b.total_contracts.toLocaleString("ca-ES")}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <div className="h-1.5 w-12 bg-black/5 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary/60"
                        style={{ width: `${Math.min(b.pct_of_organ, 100)}%` }}
                      />
                    </div>
                    <span className="tabular-nums text-foreground-muted w-9 text-right">
                      {b.pct_of_organ.toFixed(1)}%
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="sm:hidden space-y-2">
        {beneficiaris.map((b, i) => (
          <div key={b.entity_id ?? i} className="glass-subtle p-3 rounded-lg">
            <div className="flex items-start justify-between gap-2 mb-1">
              <span className="text-foreground-subtle text-xs tabular-nums shrink-0">{i + 1}</span>
              <span className="text-xs font-medium tabular-nums">{formatEuros(b.total_amount)}</span>
            </div>
            {b.entity_slug ? (
              <Link
                href={`/entitat/${b.entity_slug}`}
                className="text-sm font-medium text-primary hover:text-primary-light block truncate mb-1"
              >
                {b.entity_name ?? b.entity_slug}
              </Link>
            ) : (
              <p className="text-sm text-foreground-muted truncate mb-1">
                {b.entity_name ?? "Entitat desconeguda"}
              </p>
            )}
            <p className="text-xs text-foreground-muted">
              {b.total_contracts.toLocaleString("ca-ES")} contractes &middot; {b.pct_of_organ.toFixed(1)}% del total
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
