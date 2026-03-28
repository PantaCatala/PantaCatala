import Link from "next/link";
import { formatEurosExact } from "@/lib/utils";
import { ContractFilters } from "@/components/entity/ContractFilters";
import type { Contract } from "@/types";

interface ContractsSectionProps {
  contracts: Contract[];
  contractCount: number;
  contractPage: number;
  totalContractPages: number;
  entityIdentifier: string;
  entityCif?: string | null;
  firstYear: number;
  lastYear: number;
  searchParams: Record<string, string>;
}

function buildPaginationHref(entityIdentifier: string, page: number, searchParams: Record<string, string>) {
  const params = new URLSearchParams();
  if (page > 1) params.set("cp", String(page));
  // Preserve grant page and filters
  if (searchParams.gp) params.set("gp", searchParams.gp);
  for (const key of ["gy", "gq", "gs"]) {
    if (searchParams[key]) params.set(key, searchParams[key]);
  }
  // Preserve contract filters
  for (const key of ["cy", "ct", "cq", "cs"]) {
    if (searchParams[key]) params.set(key, searchParams[key]);
  }
  const qs = params.toString();
  return `/entitat/${entityIdentifier}${qs ? `?${qs}` : ""}`;
}

export function ContractsSection({
  contracts,
  contractCount,
  contractPage,
  totalContractPages,
  entityIdentifier,
  entityCif,
  firstYear,
  lastYear,
  searchParams,
}: ContractsSectionProps) {
  if (contractCount === 0 && contracts.length === 0) return null;

  return (
    <div className="glass p-6 glass-in" id="contractes">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-heading">
          Registre de contractes
          <span className="text-xs text-foreground-subtle ml-2 font-normal">
            ({contractCount.toLocaleString("ca-ES")} total)
          </span>
        </h3>
        <div className="flex items-center gap-2">
          <Link
            href={`/explorer?q=${encodeURIComponent(entityCif ?? entityIdentifier)}&tab=contractes`}
            className="glass-pill px-2 py-1 text-foreground-muted hover:text-primary text-[11px] transition-colors"
          >
            Explorador →
          </Link>
          <a
            href={`/api/export/entity?id=${entityIdentifier}&type=contracts&format=csv`}
            className="glass-pill px-2 py-1 text-foreground-muted hover:text-foreground text-[11px]"
            download
          >
            CSV
          </a>
        </div>
      </div>

      <ContractFilters
        entityIdentifier={entityIdentifier}
        firstYear={firstYear}
        lastYear={lastYear}
      />

      {contracts.length === 0 ? (
        <p className="text-xs text-foreground-subtle mt-4 py-8 text-center">
          Cap contracte trobat amb aquests filtres
        </p>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden sm:block overflow-x-auto mt-4">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-foreground-subtle uppercase tracking-[0.1em] border-b border-white/30">
                  <th className="pb-2 pr-4">Descripció</th>
                  <th className="pb-2 pr-4">Data</th>
                  <th className="pb-2 pr-4">Import (sense IVA)</th>
                  <th className="pb-2 pr-4">Organ contractant</th>
                  <th className="pb-2 pr-4">Tipus</th>
                  <th className="pb-2 w-8"></th>
                </tr>
              </thead>
              <tbody>
                {contracts.map((c) => (
                  <tr
                    key={c.id}
                    className="border-b border-white/20 last:border-0"
                  >
                    <td className="py-2.5 pr-4 text-foreground-muted max-w-56 truncate" title={c.description ?? undefined}>
                      {c.description ?? "-"}
                    </td>
                    <td className="py-2.5 pr-4 text-foreground-muted tabular-nums whitespace-nowrap">
                      {c.contract_date ? new Date(c.contract_date).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" }) : c.contract_year ?? "-"}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums whitespace-nowrap">
                      {formatEurosExact(c.amount)}
                    </td>
                    <td className="py-2.5 pr-4 text-foreground-muted truncate max-w-40">
                      {c.organ ?? "-"}
                    </td>
                    <td className="py-2.5 pr-4 text-foreground-muted whitespace-nowrap">
                      {c.contract_type ?? "-"}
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
                {c.description && (
                  <p className="text-xs font-medium truncate">{c.description}</p>
                )}
                <div className="flex justify-between items-baseline">
                  <span className="text-xs text-foreground-muted tabular-nums">
                    {c.contract_date ? new Date(c.contract_date).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" }) : c.contract_year ?? "-"}
                  </span>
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
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalContractPages > 1 && (
            <div className="flex items-center justify-between mt-4 pt-4 border-t border-white/20">
              <p className="text-xs text-foreground-subtle uppercase tracking-[0.1em]">
                Pàgina {contractPage} de {totalContractPages}
              </p>
              <div className="flex gap-2">
                {contractPage > 1 && (
                  <Link
                    href={buildPaginationHref(entityIdentifier, contractPage - 1, searchParams)}
                    className="glass-pill text-xs text-primary px-3 py-1"
                  >
                    Anterior
                  </Link>
                )}
                {contractPage < totalContractPages && (
                  <Link
                    href={buildPaginationHref(entityIdentifier, contractPage + 1, searchParams)}
                    className="glass-pill text-xs text-primary px-3 py-1"
                  >
                    Següent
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
