"use client";

import { useState } from "react";
import Link from "next/link";
import { formatEurosExact } from "@/lib/utils";
import type { Grant } from "@/types";

interface GrantsSectionProps {
  grants: Grant[];
  grantCount: number;
  grantPage: number;
  totalGrantPages: number;
  entityIdentifier: string;
}

export function GrantsSection({ grants, grantCount, grantPage, totalGrantPages, entityIdentifier }: GrantsSectionProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="glass p-6 glass-in">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between"
      >
        <h3 className="text-lg font-heading">
          Registre de subvencions
          <span className="text-xs text-foreground-subtle ml-2 font-normal">
            ({grantCount.toLocaleString("ca-ES")} total)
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
              href={`/api/export/entity?id=${entityIdentifier}&type=grants&format=csv`}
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
                  <th className="pb-2 pr-4">Any</th>
                  <th className="pb-2 pr-4">Import</th>
                  <th className="pb-2 pr-4">Organ concedent</th>
                  <th className="pb-2 pr-4">Finalitat</th>
                  <th className="pb-2">Document oficial</th>
                </tr>
              </thead>
              <tbody>
                {grants.map((g) => (
                  <tr
                    key={g.id}
                    className="border-b border-white/20 last:border-0"
                  >
                    <td className="py-2.5 pr-4 text-foreground-muted tabular-nums">
                      {g.grant_year ?? "-"}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums">
                      {formatEurosExact(g.amount)}
                    </td>
                    <td className="py-2.5 pr-4 text-foreground-muted truncate max-w-48">
                      {g.department}
                    </td>
                    <td className="py-2.5 pr-4 text-foreground-muted truncate max-w-48">
                      {g.purpose ?? g.sub_purpose ?? "-"}
                    </td>
                    <td className="py-2.5">
                      {g.regulatory_url_ca ? (
                        <a
                          href={g.regulatory_url_ca}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:text-primary-light underline underline-offset-2"
                        >
                          DOGC
                        </a>
                      ) : g.bdns_code ? (
                        <a
                          href={`https://www.pap.hacienda.gob.es/bdnstrans/GE/es/convocatoria/${g.bdns_code}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:text-primary-light underline underline-offset-2"
                        >
                          BDNS {g.bdns_code}
                        </a>
                      ) : (
                        <span className="text-foreground-subtle">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked cards */}
          <div className="sm:hidden space-y-3 mt-4">
            {grants.map((g) => (
              <div key={g.id} className="glass-subtle p-3 space-y-1.5">
                <div className="flex justify-between items-baseline">
                  <span className="text-xs text-foreground-muted tabular-nums">{g.grant_year ?? "-"}</span>
                  <span className="text-sm tabular-nums font-medium">{formatEurosExact(g.amount)}</span>
                </div>
                <p className="text-xs text-foreground-muted truncate">{g.department}</p>
                {(g.purpose || g.sub_purpose) && (
                  <p className="text-[11px] text-foreground-subtle truncate">{g.purpose ?? g.sub_purpose}</p>
                )}
                {(g.regulatory_url_ca || g.bdns_code) && (
                  <div>
                    {g.regulatory_url_ca ? (
                      <a href={g.regulatory_url_ca} target="_blank" rel="noopener noreferrer" className="text-[11px] text-primary hover:text-primary-light underline underline-offset-2">
                        DOGC
                      </a>
                    ) : g.bdns_code ? (
                      <a href={`https://www.pap.hacienda.gob.es/bdnstrans/GE/es/convocatoria/${g.bdns_code}`} target="_blank" rel="noopener noreferrer" className="text-[11px] text-primary hover:text-primary-light underline underline-offset-2">
                        BDNS {g.bdns_code}
                      </a>
                    ) : null}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalGrantPages > 1 && (
            <div className="flex items-center justify-between mt-4 pt-4 border-t border-white/20">
              <p className="text-xs text-foreground-subtle uppercase tracking-[0.1em]">
                Pagina {grantPage} de {totalGrantPages}
              </p>
              <div className="flex gap-2">
                {grantPage > 1 && (
                  <Link
                    href={`/entitat/${entityIdentifier}${grantPage > 2 ? `?gp=${grantPage - 1}` : ""}`}
                    className="glass-pill text-xs text-primary px-3 py-1"
                  >
                    Anterior
                  </Link>
                )}
                {grantPage < totalGrantPages && (
                  <Link
                    href={`/entitat/${entityIdentifier}?gp=${grantPage + 1}`}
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
