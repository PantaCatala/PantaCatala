import Link from "next/link";
import { formatEurosExact } from "@/lib/utils";
import { GrantFilters } from "@/components/entity/GrantFilters";
import type { Grant } from "@/types";

interface GrantsSectionProps {
  grants: Grant[];
  grantCount: number;
  grantPage: number;
  totalGrantPages: number;
  entityIdentifier: string;
  entityCif?: string | null;
  firstYear: number;
  lastYear: number;
  searchParams: Record<string, string>;
}

function buildPaginationHref(entityIdentifier: string, page: number, searchParams: Record<string, string>) {
  const params = new URLSearchParams();
  if (page > 1) params.set("gp", String(page));
  // Preserve contract page
  if (searchParams.cp) params.set("cp", searchParams.cp);
  // Preserve grant filters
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

const GENERIC_REGULATORY_URL = "economia.gencat.cat/ca/ambits-actuacio/ajuts-subvencions/plans-estrategics";

function hasSpecificRegulatoryUrl(g: Grant): boolean {
  return !!g.regulatory_url_ca && !g.regulatory_url_ca.includes(GENERIC_REGULATORY_URL);
}

function getExternalUrl(g: Grant): string | null {
  if (hasSpecificRegulatoryUrl(g)) return g.regulatory_url_ca!;
  if (g.raisc_clau) return `https://analisi.transparenciacatalunya.cat/resource/s9xt-n979.json?clau=${g.raisc_clau}`;
  if (g.bdns_code) return `https://www.pap.hacienda.gob.es/bdnstrans/GE/es/convocatoria/${g.bdns_code}`;
  return null;
}

function getExternalTitle(g: Grant): string {
  if (hasSpecificRegulatoryUrl(g)) return "Veure la convocatòria al DOGC";
  if (g.raisc_clau) return "Veure al RAISC";
  if (g.bdns_code) return "Veure la convocatòria al BDNS";
  return "";
}

function getExternalLabel(g: Grant): string {
  if (hasSpecificRegulatoryUrl(g)) return "DOGC";
  if (g.raisc_clau) return "RAISC";
  if (g.bdns_code) return "BDNS";
  return "";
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

export function GrantsSection({
  grants,
  grantCount,
  grantPage,
  totalGrantPages,
  entityIdentifier,
  entityCif,
  firstYear,
  lastYear,
  searchParams,
}: GrantsSectionProps) {
  if (grantCount === 0 && grants.length === 0) return null;

  return (
    <div className="glass p-6 glass-in" id="subvencions">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-heading">
          Registre de subvencions
          <span className="text-xs text-foreground-subtle ml-2 font-normal">
            ({grantCount.toLocaleString("ca-ES")} total)
          </span>
        </h3>
        <div className="flex items-center gap-2">
          <Link
            href={`/explorer?q=${encodeURIComponent(entityCif ?? entityIdentifier)}&tab=subvencions`}
            className="glass-pill px-2 py-1 text-foreground-muted hover:text-primary text-[11px] transition-colors"
          >
            Explorador →
          </Link>
          <a
            href={`/api/export/entity?id=${entityIdentifier}&type=grants&format=csv`}
            className="glass-pill px-2 py-1 text-foreground-muted hover:text-foreground text-[11px]"
            download
          >
            CSV
          </a>
        </div>
      </div>

      <GrantFilters
        entityIdentifier={entityIdentifier}
        firstYear={firstYear}
        lastYear={lastYear}
      />

      {grants.length === 0 ? (
        <p className="text-xs text-foreground-subtle mt-4 py-8 text-center">
          Cap subvenció trobada amb aquests filtres
        </p>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden sm:block overflow-x-auto mt-4">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-foreground-subtle uppercase tracking-[0.1em] border-b border-white/30">
                  <th className="pb-2 pr-4" title="Quan es va concedir oficialment, no quan es van rebre els fons">Data concessio</th>
                  <th className="pb-2 pr-4">Import</th>
                  <th className="pb-2 pr-4">Organ concedent</th>
                  <th className="pb-2 pr-4">Convocatòria</th>
                  <th className="pb-2 w-8" title="Link a la convocatòria oficial (DOGC o BDNS)">Font</th>
                </tr>
              </thead>
              <tbody>
                {grants.map((g) => {
                  const url = getExternalUrl(g);
                  const title = getExternalTitle(g);
                  const label = getExternalLabel(g);
                  const sourceLine = getSourceLine(g);
                  return (
                    <tr
                      key={g.id}
                      className="border-b border-white/20 last:border-0"
                    >
                      <td className="py-2.5 pr-4 text-foreground-muted tabular-nums whitespace-nowrap">
                        {g.grant_date ? new Date(g.grant_date).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" }) : g.grant_year ?? "-"}
                      </td>
                      <td className="py-2.5 pr-4 tabular-nums whitespace-nowrap">
                        {formatEurosExact(g.amount)}
                      </td>
                      <td className="py-2.5 pr-4 text-foreground-muted max-w-48">
                        <span className="truncate block">{g.department}</span>
                        {sourceLine && <span className="block text-[9px] text-foreground-subtle/50 tabular-nums">{sourceLine}</span>}
                      </td>
                      <td className="py-2.5 pr-4 text-foreground-muted max-w-72">
                        {g.convocatoria ? (
                          <>
                            <span className="block text-xs leading-snug line-clamp-2">{g.convocatoria}</span>
                            {g.raisc_clau && <span className="block text-[9px] text-foreground-subtle/50 tabular-nums mt-0.5">{g.raisc_clau}</span>}
                          </>
                        ) : (
                          <span className="truncate block">{g.purpose ?? g.sub_purpose ?? "-"}</span>
                        )}
                      </td>
                      <td className="py-2.5 text-center whitespace-nowrap">
                        {url && (
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary hover:text-primary-light text-[10px] uppercase tracking-wide"
                            title={title}
                          >
                            {label} ↗
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked cards */}
          <div className="sm:hidden space-y-3 mt-4">
            {grants.map((g) => {
              const url = getExternalUrl(g);
              const title = getExternalTitle(g);
              const label = getExternalLabel(g);
              const sourceLine = getSourceLine(g);
              return (
                <div key={g.id} className="glass-subtle p-3 space-y-1.5">
                  {g.convocatoria ? (
                    <p className="text-xs font-medium line-clamp-2 leading-snug">{g.convocatoria}</p>
                  ) : (g.purpose || g.sub_purpose) ? (
                    <p className="text-xs font-medium truncate">{g.purpose ?? g.sub_purpose}</p>
                  ) : null}
                  <div className="flex justify-between items-baseline">
                    <span className="text-xs text-foreground-muted tabular-nums">
                      {g.grant_date ? new Date(g.grant_date).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" }) : g.grant_year ?? "-"}
                    </span>
                    <span className="flex items-baseline gap-2">
                      <span className="text-sm tabular-nums font-medium">{formatEurosExact(g.amount)}</span>
                      {url && (
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary text-[10px] uppercase tracking-wide"
                          title={title}
                        >
                          {label} ↗
                        </a>
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-foreground-muted truncate">{g.department}</p>
                  {sourceLine && <p className="text-[9px] text-foreground-subtle/50 tabular-nums">{sourceLine}</p>}
                </div>
              );
            })}
          </div>

          {/* Pagination */}
          {totalGrantPages > 1 && (
            <div className="flex items-center justify-between mt-4 pt-4 border-t border-white/20">
              <p className="text-xs text-foreground-subtle uppercase tracking-[0.1em]">
                Pàgina {grantPage} de {totalGrantPages}
              </p>
              <div className="flex gap-2">
                {grantPage > 1 && (
                  <Link
                    href={buildPaginationHref(entityIdentifier, grantPage - 1, searchParams)}
                    className="glass-pill text-xs text-primary px-3 py-1"
                  >
                    Anterior
                  </Link>
                )}
                {grantPage < totalGrantPages && (
                  <Link
                    href={buildPaginationHref(entityIdentifier, grantPage + 1, searchParams)}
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
