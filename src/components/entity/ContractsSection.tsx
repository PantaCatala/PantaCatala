"use client";

import { useState } from "react";
import Link from "next/link";
import { formatEurosExact } from "@/lib/utils";
import type { Contract } from "@/types";

interface ContractsSectionProps {
  contracts: Contract[];
  contractCount: number;
  contractPage: number;
  totalContractPages: number;
  entityIdentifier: string;
}

export function ContractsSection({ contracts, contractCount, contractPage, totalContractPages, entityIdentifier }: ContractsSectionProps) {
  const [expanded, setExpanded] = useState(false);

  if (contractCount === 0) return null;

  return (
    <div className="glass p-6 glass-in">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between"
      >
        <h3 className="text-lg font-heading">
          Registre de contractes
          <span className="text-xs text-foreground-subtle ml-2 font-normal">
            ({contractCount.toLocaleString("ca-ES")} total)
          </span>
        </h3>
        <span className="text-xs text-primary">
          {expanded ? "Amaga" : "Mostra"}
        </span>
      </button>

      {expanded && (
        <>
          <div className="flex justify-end gap-1 mt-2">
            <a
              href={`/api/export/entity?id=${entityIdentifier}&type=contracts&format=csv`}
              className="glass-pill px-2 py-1 text-foreground-muted hover:text-foreground text-[11px]"
              download
            >
              CSV
            </a>
          </div>

          {/* Desktop table */}
          <div className="hidden sm:block overflow-x-auto mt-4">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-foreground-subtle uppercase tracking-[0.1em] border-b border-white/30">
                  <th className="pb-2 pr-4">Data</th>
                  <th className="pb-2 pr-4">Import (sense IVA)</th>
                  <th className="pb-2 pr-4">Organ contractant</th>
                  <th className="pb-2 pr-4">Tipus</th>
                  <th className="pb-2 pr-4">Procediment</th>
                  <th className="pb-2 w-8"></th>
                </tr>
              </thead>
              <tbody>
                {contracts.map((c) => (
                  <tr
                    key={c.id}
                    className="border-b border-white/20 last:border-0"
                  >
                    <td className="py-2.5 pr-4 text-foreground-muted tabular-nums">
                      {c.contract_date ? new Date(c.contract_date).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" }) : c.contract_year ?? "-"}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums">
                      {formatEurosExact(c.amount)}
                    </td>
                    <td className="py-2.5 pr-4 text-foreground-muted truncate max-w-48">
                      {c.organ ?? "-"}
                    </td>
                    <td className="py-2.5 pr-4 text-foreground-muted">
                      {c.contract_type ?? "-"}
                    </td>
                    <td className="py-2.5 pr-4 text-foreground-muted truncate max-w-32">
                      {c.procedure_type ?? "-"}
                    </td>
                    <td className="py-2.5 text-center">
                      {(c.publication_url || c.codi_expedient) && (
                        <a
                          href={c.publication_url || `https://contractaciopublica.cat/ca/cerca?text=${encodeURIComponent(c.codi_expedient!)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:text-primary-light text-[11px]"
                          title="Veure a contractaciopublica.cat"
                        >
                          ↗
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked cards */}
          <div className="sm:hidden space-y-3 mt-4">
            {contracts.map((c) => (
              <div key={c.id} className="glass-subtle p-3 space-y-1.5">
                <div className="flex justify-between items-baseline">
                  <span className="text-xs text-foreground-muted tabular-nums">{c.contract_date ? new Date(c.contract_date).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" }) : c.contract_year ?? "-"}</span>
                  <span className="flex items-baseline gap-2">
                    <span className="text-sm tabular-nums font-medium">{formatEurosExact(c.amount)}</span>
                    {(c.publication_url || c.codi_expedient) && (
                      <a
                        href={c.publication_url || `https://contractaciopublica.cat/ca/cerca?text=${encodeURIComponent(c.codi_expedient!)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary text-[11px]"
                      >
                        ↗
                      </a>
                    )}
                  </span>
                </div>
                <p className="text-xs text-foreground-muted truncate">{c.organ ?? "-"}</p>
                {c.contract_type && (
                  <p className="text-[11px] text-foreground-subtle">{c.contract_type}</p>
                )}
                {c.description && (
                  <p className="text-[11px] text-foreground-subtle truncate">{c.description}</p>
                )}
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalContractPages > 1 && (
            <div className="flex items-center justify-between mt-4 pt-4 border-t border-white/20">
              <p className="text-xs text-foreground-subtle uppercase tracking-[0.1em]">
                Pagina {contractPage} de {totalContractPages}
              </p>
              <div className="flex gap-2">
                {contractPage > 1 && (
                  <Link
                    href={`/entitat/${entityIdentifier}?cp=${contractPage - 1}`}
                    className="glass-pill text-xs text-primary px-3 py-1"
                  >
                    Anterior
                  </Link>
                )}
                {contractPage < totalContractPages && (
                  <Link
                    href={`/entitat/${entityIdentifier}?cp=${contractPage + 1}`}
                    className="glass-pill text-xs text-primary px-3 py-1"
                  >
                    Seguent
                  </Link>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
