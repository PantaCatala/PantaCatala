import Link from "next/link";
import { formatEurosExact } from "@/lib/utils";
import { ConveniFilters } from "@/components/entity/ConveniFilters";
import type { Conveni } from "@/types";

interface ConvenisSectionProps {
  convenis: Conveni[];
  conveniCount: number;
  conveniPage: number;
  totalConveniPages: number;
  entityIdentifier: string;
  firstYear: number;
  lastYear: number;
  searchParams: Record<string, string>;
}

function buildPaginationHref(entityIdentifier: string, page: number, searchParams: Record<string, string>) {
  const params = new URLSearchParams();
  if (page > 1) params.set("vp", String(page));
  // Preserve other section pages and filters
  if (searchParams.gp) params.set("gp", searchParams.gp);
  if (searchParams.cp) params.set("cp", searchParams.cp);
  for (const key of ["gy", "gq", "gs"]) {
    if (searchParams[key]) params.set(key, searchParams[key]);
  }
  for (const key of ["cy", "ct", "cq", "cs"]) {
    if (searchParams[key]) params.set(key, searchParams[key]);
  }
  for (const key of ["vy", "vq", "vs"]) {
    if (searchParams[key]) params.set(key, searchParams[key]);
  }
  const qs = params.toString();
  return `/entitat/${entityIdentifier}${qs ? `?${qs}` : ""}`;
}

export function ConvenisSection({
  convenis,
  conveniCount,
  conveniPage,
  totalConveniPages,
  entityIdentifier,
  firstYear,
  lastYear,
  searchParams,
}: ConvenisSectionProps) {
  if (conveniCount === 0 && convenis.length === 0) return null;

  return (
    <div className="glass p-6 glass-in" id="convenis">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-heading">
          Registre de convenis
          <span className="text-xs text-foreground-subtle ml-2 font-normal">
            ({conveniCount.toLocaleString("ca-ES")} total)
          </span>
        </h3>
      </div>

      <ConveniFilters
        entityIdentifier={entityIdentifier}
        firstYear={firstYear}
        lastYear={lastYear}
      />

      {convenis.length === 0 ? (
        <p className="text-xs text-foreground-subtle mt-4 py-8 text-center">
          Cap conveni trobat amb aquests filtres
        </p>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden sm:block overflow-x-auto mt-4">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-foreground-subtle uppercase tracking-[0.1em] border-b border-white/30">
                  <th className="pb-2 pr-4">Títol</th>
                  <th className="pb-2 pr-4">Data</th>
                  <th className="pb-2 pr-4">Import</th>
                  <th className="pb-2 pr-4">Matèria</th>
                  <th className="pb-2 pr-4">Estat</th>
                  <th className="pb-2 w-8"></th>
                </tr>
              </thead>
              <tbody>
                {convenis.map((c) => (
                  <tr
                    key={c.id}
                    className="border-b border-white/20 last:border-0"
                  >
                    <td className="py-2.5 pr-4 text-foreground-muted max-w-56 truncate" title={c.title ?? undefined}>
                      {c.title ?? c.purpose ?? "-"}
                    </td>
                    <td className="py-2.5 pr-4 text-foreground-muted tabular-nums whitespace-nowrap">
                      {c.signature_date ? new Date(c.signature_date).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" }) : c.signature_year ?? "-"}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums whitespace-nowrap">
                      {c.amount_total != null ? formatEurosExact(c.amount_total) : <span className="text-foreground-subtle">n/d</span>}
                    </td>
                    <td className="py-2.5 pr-4 text-foreground-muted truncate max-w-40">
                      {c.category ?? "-"}
                    </td>
                    <td className="py-2.5 pr-4 text-foreground-muted whitespace-nowrap">
                      {c.is_active === true ? "Vigent" : c.is_active === false ? "Finalitzat" : "-"}
                    </td>
                    <td className="py-2.5 text-center">
                      {c.document_url && (
                        <a
                          href={c.document_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:text-primary-light text-[11px]"
                          title="Descarregar PDF del conveni"
                        >
                          PDF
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
            {convenis.map((c) => (
              <div key={c.id} className="glass-subtle p-3 space-y-1.5">
                {(c.title || c.purpose) && (
                  <p className="text-xs font-medium truncate">{c.title ?? c.purpose}</p>
                )}
                <div className="flex justify-between items-baseline">
                  <span className="text-xs text-foreground-muted tabular-nums">
                    {c.signature_date ? new Date(c.signature_date).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" }) : c.signature_year ?? "-"}
                  </span>
                  <span className="flex items-baseline gap-2">
                    <span className="text-sm tabular-nums font-medium">
                      {c.amount_total != null ? formatEurosExact(c.amount_total) : "n/d"}
                    </span>
                    {c.document_url && (
                      <a
                        href={c.document_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary text-[11px]"
                      >
                        PDF
                      </a>
                    )}
                  </span>
                </div>
                <p className="text-xs text-foreground-muted truncate">{c.category ?? "-"}</p>
                <p className="text-[11px] text-foreground-subtle">
                  {c.is_active === true ? "Vigent" : c.is_active === false ? "Finalitzat" : "-"}
                </p>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalConveniPages > 1 && (
            <div className="flex items-center justify-between mt-4 pt-4 border-t border-white/20">
              <p className="text-xs text-foreground-subtle uppercase tracking-[0.1em]">
                Pàgina {conveniPage} de {totalConveniPages}
              </p>
              <div className="flex gap-2">
                {conveniPage > 1 && (
                  <Link
                    href={buildPaginationHref(entityIdentifier, conveniPage - 1, searchParams)}
                    className="glass-pill text-xs text-primary px-3 py-1"
                  >
                    Anterior
                  </Link>
                )}
                {conveniPage < totalConveniPages && (
                  <Link
                    href={buildPaginationHref(entityIdentifier, conveniPage + 1, searchParams)}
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
