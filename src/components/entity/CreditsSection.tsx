import Link from "next/link";
import { formatEurosExact } from "@/lib/utils";
import type { Grant } from "@/types";

interface CreditsSectionProps {
  credits: Grant[];
  creditCount: number;
  creditPage: number;
  totalCreditPages: number;
  entityIdentifier: string;
  searchParams: Record<string, string>;
}

function buildPaginationHref(entityIdentifier: string, page: number, searchParams: Record<string, string>) {
  const params = new URLSearchParams();
  if (page > 1) params.set("crp", String(page));
  // Preserve grant page and filters
  if (searchParams.gp) params.set("gp", searchParams.gp);
  for (const key of ["gy", "gq", "gs"]) {
    if (searchParams[key]) params.set(key, searchParams[key]);
  }
  // Preserve contract page and filters
  if (searchParams.cp) params.set("cp", searchParams.cp);
  for (const key of ["cy", "ct", "cq", "cs"]) {
    if (searchParams[key]) params.set(key, searchParams[key]);
  }
  const qs = params.toString();
  return `/entitat/${entityIdentifier}${qs ? `?${qs}` : ""}`;
}

function getSourceLine(g: Grant): string | null {
  if (g.source_dataset === "raisc_concessions") {
    return g.raisc_clau ? `RAISC · ${g.raisc_clau}` : "RAISC";
  }
  if (g.source_dataset === "bdns_concesiones") {
    return g.bdns_code ? `BDNS · ${g.bdns_code}` : "BDNS";
  }
  return null;
}

function getExternalUrl(g: Grant): string | null {
  if (g.raisc_clau) return `https://analisi.transparenciacatalunya.cat/resource/s9xt-n979.json?clau=${g.raisc_clau}`;
  if (g.bdns_code) return `https://www.pap.hacienda.gob.es/bdnstrans/GE/es/convocatoria/${g.bdns_code}`;
  return null;
}

function getExternalLabel(g: Grant): string {
  if (g.raisc_clau) return "RAISC";
  if (g.bdns_code) return "BDNS";
  return "";
}

export function CreditsSection({
  credits,
  creditCount,
  creditPage,
  totalCreditPages,
  entityIdentifier,
  searchParams,
}: CreditsSectionProps) {
  if (creditCount === 0 && credits.length === 0) return null;

  return (
    <div className="glass p-6 glass-in" id="credits">
      <div className="flex items-center justify-between mb-1">
        <h3 className="text-lg font-heading">
          Crèdits retornables
          <span className="text-xs text-foreground-subtle ml-2 font-normal">
            ({creditCount.toLocaleString("ca-ES")} total)
          </span>
        </h3>
        <a
          href={`/api/export/entity?id=${entityIdentifier}&type=credits&format=csv`}
          className="glass-pill px-2 py-1 text-foreground-muted hover:text-foreground text-[11px]"
          download
        >
          CSV
        </a>
      </div>
      <p className="text-xs text-foreground-subtle mb-4">
        {"Préstecs de l'Institut Català de Finances. No computen com a subvencions."}
      </p>

      {credits.length === 0 ? (
        <p className="text-xs text-foreground-subtle mt-4 py-8 text-center">
          Cap crèdit trobat
        </p>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden sm:block overflow-x-auto mt-4">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-foreground-subtle uppercase tracking-[0.1em] border-b border-white/30">
                  <th className="pb-2 pr-4">Data</th>
                  <th className="pb-2 pr-4">Import</th>
                  <th className="pb-2 pr-4">Departament</th>
                  <th className="pb-2 pr-4">Finalitat</th>
                  <th className="pb-2 w-12">Font</th>
                </tr>
              </thead>
              <tbody>
                {credits.map((c) => {
                  const url = getExternalUrl(c);
                  const label = getExternalLabel(c);
                  return (
                    <tr
                      key={c.id}
                      className="border-b border-white/20 last:border-0"
                    >
                      <td className="py-2.5 pr-4 text-foreground-muted tabular-nums whitespace-nowrap">
                        {c.grant_date ? new Date(c.grant_date).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" }) : c.grant_year ?? "-"}
                      </td>
                      <td className="py-2.5 pr-4 tabular-nums whitespace-nowrap">
                        {formatEurosExact(c.amount)}
                      </td>
                      <td className="py-2.5 pr-4 text-foreground-muted truncate max-w-48">
                        {c.department}
                      </td>
                      <td className="py-2.5 pr-4 text-foreground-muted truncate max-w-48">
                        {c.purpose ?? c.sub_purpose ?? "-"}
                      </td>
                      <td className="py-2.5 text-center whitespace-nowrap">
                        {url ? (
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary hover:text-primary-light text-[10px] uppercase tracking-wide"
                            title={`Veure al ${label}`}
                          >
                            {label} ↗
                          </a>
                        ) : "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked cards */}
          <div className="sm:hidden space-y-3 mt-4">
            {credits.map((c) => {
              const sourceLine = getSourceLine(c);
              return (
                <div key={c.id} className="glass-subtle p-3 space-y-1.5">
                  <div className="flex justify-between items-baseline">
                    <span className="text-xs text-foreground-muted tabular-nums">
                      {c.grant_date ? new Date(c.grant_date).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" }) : c.grant_year ?? "-"}
                    </span>
                    <span className="text-sm tabular-nums font-medium">{formatEurosExact(c.amount)}</span>
                  </div>
                  <p className="text-xs text-foreground-muted truncate">{c.department}</p>
                  {sourceLine && <p className="text-[9px] text-foreground-subtle/50 tabular-nums">{sourceLine}</p>}
                </div>
              );
            })}
          </div>

          {/* Pagination */}
          {totalCreditPages > 1 && (
            <div className="flex items-center justify-between mt-4 pt-4 border-t border-white/20">
              <p className="text-xs text-foreground-subtle uppercase tracking-[0.1em]">
                Pàgina {creditPage} de {totalCreditPages}
              </p>
              <div className="flex gap-2">
                {creditPage > 1 && (
                  <Link
                    href={buildPaginationHref(entityIdentifier, creditPage - 1, searchParams)}
                    className="glass-pill text-xs text-primary px-3 py-1"
                  >
                    Anterior
                  </Link>
                )}
                {creditPage < totalCreditPages && (
                  <Link
                    href={buildPaginationHref(entityIdentifier, creditPage + 1, searchParams)}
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
