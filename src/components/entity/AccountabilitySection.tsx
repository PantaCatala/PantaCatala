"use client";

import type { Entity, EntityFinancialYearly } from "@/types";
import { formatEuros } from "@/lib/utils";

interface AccountabilitySectionProps {
  entity: Entity;
  financials: EntityFinancialYearly[];
}

function pctColor(value: number, thresholds: { green: number; yellow: number }): string {
  if (value < thresholds.green) return "bg-green-500";
  if (value < thresholds.yellow) return "bg-yellow-500";
  return "bg-red-500";
}

function pctTextColor(value: number, thresholds: { green: number; yellow: number }): string {
  if (value < thresholds.green) return "text-green-600";
  if (value < thresholds.yellow) return "text-yellow-600";
  return "text-red-600";
}

function formatPct(value: number): string {
  if (value > 200) return ">200%";
  return `${value.toFixed(1)}%`;
}

export function AccountabilitySection({ entity, financials }: AccountabilitySectionProps) {
  const execRevPct = entity.exec_comp_to_revenue_pct;
  const execGrantPct = entity.exec_comp_to_grants_pct;
  const execRevThresholds = { green: 5, yellow: 15 };
  const execGrantThresholds = { green: 10, yellow: 25 };

  const hasAnyData =
    entity.files_accounts != null ||
    entity.in_official_registry != null ||
    entity.avg_grant_dependency_pct != null ||
    entity.avg_personnel_cost_pct != null ||
    execRevPct != null ||
    execGrantPct != null ||
    financials.length > 0 ||
    entity.is_lobby;

  if (!hasAnyData) return null;

  const avgDep = entity.avg_grant_dependency_pct;
  const avgPer = entity.avg_personnel_cost_pct;
  const depThresholds = { green: 30, yellow: 70 };
  const perThresholds = { green: 40, yellow: 70 };

  return (
    <div className="glass p-6 space-y-5 glass-in">
      <h3 className="text-lg font-heading">
        Transparència i rendició de comptes
      </h3>

      {/* Badges: Comptes anuals + Registre */}
      <div className="flex flex-wrap gap-3">
        {entity.files_accounts != null && (
          <div className="group/tooltip relative flex items-center gap-1.5 text-xs cursor-help">
            {entity.files_accounts ? (
              <span className="text-green-600">{"\u2713"}</span>
            ) : (
              <span className="text-foreground-subtle">&mdash;</span>
            )}
            <span className="text-foreground-muted">
              {entity.files_accounts
                ? <>Comptes al REJC{entity.account_years && entity.account_years.length > 0
                    ? `: ${entity.account_years[0]}-${entity.account_years[entity.account_years.length - 1]}`
                    : ""}</>
                : "No consten comptes al REJC"}
            </span>
            <span className="hidden group-hover/tooltip:block group-focus-within/tooltip:block absolute bottom-full left-0 mb-2 w-72 glass-subtle p-3 text-xs text-foreground-muted z-50 shadow-lg tooltip-arrow">
              <span className="font-medium text-foreground block mb-1">Comptes anuals al REJC</span>
              El Registre d&apos;Entitats Jurídiques (REJC) recull comptes anuals de fundacions i associacions declarades d&apos;utilitat pública (Llei 4/2008, art. 322-15, 333-12). La majoria d&apos;associacions <strong>no estan obligades</strong> a dipositar-hi comptes — poden complir la seva obligació de transparència publicant-los a la seva web (Llei 19/2014). Que no constin comptes al REJC no implica incompliment.
            </span>
          </div>
        )}
        {entity.in_official_registry != null && (
          <div className="group/tooltip relative flex items-center gap-1.5 text-xs cursor-help">
            <span className={entity.in_official_registry ? "text-green-600" : "text-red-500"}>
              {entity.in_official_registry ? "\u2713" : "\u2717"}
            </span>
            <span className="text-foreground-muted">
              Registrada al registre oficial
            </span>
            <span className="hidden group-hover/tooltip:block group-focus-within/tooltip:block absolute bottom-full left-0 mb-2 w-72 glass-subtle p-3 text-xs text-foreground-muted z-50 shadow-lg tooltip-arrow">
              <span className="font-medium text-foreground block mb-1">Registre d&apos;Entitats Jurídiques (REJC)</span>
              Totes les associacions i fundacions catalanes han d&apos;inscriure&apos;s al REJC (Dept. de Justícia i Qualitat Democràtica). La inscripció és obligatòria per adquirir personalitat jurídica (Llei 4/2008, art. 321-1 i 331-1).
            </span>
          </div>
        )}
      </div>

      {/* Average Metrics */}
      {(avgDep != null || avgPer != null || execRevPct != null || execGrantPct != null) && (
        <div className="space-y-4">
          <h4 className="text-xs uppercase tracking-[0.15em] text-foreground-subtle">
            Indicadors financers
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {avgDep != null && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-foreground-muted">Grau dependència de subvencions (mitjana)</span>
                  <span className={`tabular-nums font-medium ${pctTextColor(avgDep, depThresholds)}`}>
                    {formatPct(avgDep)}
                  </span>
                </div>
                <div className="h-2 bg-black/5 rounded-full overflow-hidden gauge-bar">
                  <div
                    className={`h-full rounded-full gauge-animate ${pctColor(avgDep, depThresholds)}`}
                    style={{ width: `${Math.min(avgDep, 100)}%` }}
                  />
                </div>
                <p className="text-xs text-foreground-subtle mt-0.5">
                  {avgDep >= 90 ? "Dependència crítica"
                    : avgDep >= 70 ? "Alta dependència"
                    : avgDep >= 30 ? "Dependència moderada"
                    : "Baixa dependència"}
                </p>
              </div>
            )}
            {avgPer != null && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-foreground-muted">Cost personal (mitjana)</span>
                  <span className={`tabular-nums font-medium ${pctTextColor(avgPer, perThresholds)}`}>
                    {formatPct(avgPer)}
                  </span>
                </div>
                <div className="h-2 bg-black/5 rounded-full overflow-hidden gauge-bar">
                  <div
                    className={`h-full rounded-full gauge-animate ${pctColor(avgPer, perThresholds)}`}
                    style={{ width: `${Math.min(avgPer, 100)}%` }}
                  />
                </div>
              </div>
            )}
            {execRevPct != null && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-foreground-muted">Retrib. directius / ingressos</span>
                  <span className={`tabular-nums font-medium ${pctTextColor(execRevPct, execRevThresholds)}`}>
                    {formatPct(execRevPct)}
                  </span>
                </div>
                <div className="h-2 bg-black/5 rounded-full overflow-hidden gauge-bar">
                  <div
                    className={`h-full rounded-full gauge-animate ${pctColor(execRevPct, execRevThresholds)}`}
                    style={{ width: `${Math.min(execRevPct, 100)}%` }}
                  />
                </div>
              </div>
            )}
            {execGrantPct != null && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-foreground-muted">Retrib. directius / subvencions</span>
                  <span className={`tabular-nums font-medium ${pctTextColor(execGrantPct, execGrantThresholds)}`}>
                    {formatPct(execGrantPct)}
                  </span>
                </div>
                <div className="h-2 bg-black/5 rounded-full overflow-hidden gauge-bar">
                  <div
                    className={`h-full rounded-full gauge-animate ${pctColor(execGrantPct, execGrantThresholds)}`}
                    style={{ width: `${Math.min(execGrantPct, 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Yearly Financial Table — only official accounts (soda_comptes_anuals) */}
      {(() => {
        const officialFinancials = financials.filter(f => f.source === "soda_comptes_anuals");
        if (officialFinancials.length === 0) return null;
        return (
          <div>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-foreground-subtle text-left">
                  <th className="py-1 pr-3 font-medium">Any</th>
                  <th className="py-1 pr-3 font-medium text-right">
                    <span className="group/tooltip relative cursor-help">
                      Grau dep.
                      <span className="hidden group-hover/tooltip:block group-focus-within/tooltip:block absolute top-full right-0 mt-1 w-64 glass-subtle p-3 text-xs text-foreground-muted z-50 shadow-lg text-left font-normal">
                        <strong>Grau de dependència de fons públics</strong><br/>
                        Subvencions públiques rebudes (Generalitat + altres administracions) dividit pels ingressos totals per activitats.<br/>
                        <span className="text-foreground-subtle/70">Partides: (pos. 5 + pos. 6) / pos. 20500</span>
                      </span>
                    </span>
                  </th>
                  <th className="py-1 pr-3 font-medium text-right">
                    <span className="group/tooltip relative cursor-help">
                      Cost pers.
                      <span className="hidden group-hover/tooltip:block group-focus-within/tooltip:block absolute top-full right-0 mt-1 w-64 glass-subtle p-3 text-xs text-foreground-muted z-50 shadow-lg text-left font-normal">
                        <strong>Pes del cost de personal</strong><br/>
                        Despeses de personal (sous, salaris i càrregues socials) dividit pels ingressos totals per activitats.<br/>
                        <span className="text-foreground-subtle/70">Partides: pos. 26200 / pos. 20500</span>
                      </span>
                    </span>
                  </th>
                  <th className="py-1 font-medium text-right">
                    <span className="group/tooltip relative cursor-help">
                      Ingressos
                      <span className="hidden group-hover/tooltip:block group-focus-within/tooltip:block absolute top-full right-0 mt-1 w-64 glass-subtle p-3 text-xs text-foreground-muted z-50 shadow-lg text-left font-normal">
                        <strong>Ingressos totals per activitats</strong><br/>
                        Suma de tots els ingressos derivats de les activitats de l&apos;entitat: vendes, prestació de serveis, subvencions i donacions.<br/>
                        <span className="text-foreground-subtle/70">Partida: pos. 20500 dels comptes anuals al REJC</span>
                      </span>
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="text-foreground-muted">
                {[...officialFinancials].reverse().map((f) => (
                  <tr key={f.year} className="border-t border-white/20">
                    <td className="py-1 pr-3 tabular-nums">{f.year}</td>
                    <td className="py-1 pr-3 text-right tabular-nums">
                      {f.grant_dependency_pct != null ? (
                        <span className={pctTextColor(f.grant_dependency_pct, depThresholds)}>
                          {formatPct(f.grant_dependency_pct)}
                        </span>
                      ) : "—"}
                    </td>
                    <td className="py-1 pr-3 text-right tabular-nums">
                      {f.personnel_cost_pct != null ? (
                        <span className={pctTextColor(f.personnel_cost_pct, perThresholds)}>
                          {formatPct(f.personnel_cost_pct)}
                        </span>
                      ) : "—"}
                    </td>
                    <td className="py-1 text-right tabular-nums">
                      {f.revenue != null ? formatEuros(f.revenue) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-[9px] text-foreground-subtle/60 mt-1">
              Font: Comptes anuals dipositats al REJC (Registre d&apos;Entitats Jurídiques)
            </p>
          </div>
        );
      })()}

      {/* Lobby Register */}
      {entity.is_lobby && (
        <div className="pt-2 border-t border-white/30">
          <p className="text-xs text-foreground-subtle uppercase tracking-[0.15em] mb-2">
            Registre de grups d&apos;interès
          </p>
          <div className="space-y-1 text-xs text-foreground-muted">
            {entity.lobby_category && (
              <p>{entity.lobby_category}</p>
            )}
            {entity.lobby_declared_funds != null && entity.lobby_declared_funds > 0 && (
              <p>
                <span className="text-foreground-subtle">Fons públics declarats:</span>{" "}
                <span className="tabular-nums font-medium">
                  {formatEuros(entity.lobby_declared_funds)}
                  {entity.lobby_declared_year ? ` (${entity.lobby_declared_year})` : ""}
                </span>
              </p>
            )}
          </div>
          <p className="text-[9px] text-foreground-subtle/60 mt-1.5">
            Font: Registre de grups d&apos;interès de Catalunya (Generalitat de Catalunya)
          </p>
        </div>
      )}

      {/* Documents Publics */}
      {((entity.registry_id_entitat && entity.files_accounts) || (entity.in_official_registry && entity.cif)) && (
        <div className="pt-2 border-t border-white/30">
          <div className="space-y-2">
            {entity.registry_id_entitat && entity.files_accounts && (
              <a
                href={`https://analisi.transparenciacatalunya.cat/d/tjhe-8syr/explore/query/SELECT%20%2A%20WHERE%20id_entitat%3D${entity.registry_id_entitat}/page/filter`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-xs text-primary hover:text-primary-light"
              >
                <span className="text-foreground-subtle">&rarr;</span>
                Comptes anuals al portal de transparència
              </a>
            )}
            {entity.in_official_registry && entity.cif && (
              <a
                href={`https://analisi.transparenciacatalunya.cat/d/y6fz-g3ff/explore/query/SELECT%20%2A%20WHERE%20cif%3D%27${entity.cif}%27/page/filter`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-xs text-primary hover:text-primary-light"
              >
                <span className="text-foreground-subtle">&rarr;</span>
                Fitxa registral
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
