import Link from "next/link";

interface Conflict {
  company_name: string;
  company_nif: string;
  borme_role: string;
  borme_role_type: string;
  is_institutional: boolean;
  grants_eur: number | null;
  contracts_eur: number | null;
  total_public_funds: number | null;
  date_start: string | null;
  date_end: string | null;
  entities?: { slug: string } | null;
}

interface Props {
  conflicts: Conflict[];
}

function formatEUR(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M EUR`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}K EUR`;
  return `${n.toLocaleString("ca-ES")} EUR`;
}

function fundsColor(amount: number): string {
  if (amount >= 1_000_000) return "var(--color-score-molt-alt)";
  if (amount >= 100_000) return "var(--color-score-alt)";
  if (amount >= 10_000) return "var(--color-score-moderat)";
  return "var(--color-score-baix)";
}

function translateRole(role: string): string {
  const ROLE_MAP: Record<string, string> = {
    "ADM.UNICO": "Administrador Únic",
    "APODERAD.SOL": "Apoderat Solidari",
    "APO.MAN.SOLI": "Apoderat Mancomunat Solidari",
    "ADM.SOLID": "Administrador Solidari",
    "ADM. SOLID": "Administrador Solidari",
    CONSEJERO: "Conseller/a",
    VOCAL: "Vocal",
    PRESIDENTE: "President/a",
    SECRETARIO: "Secretari/ària",
    VICEPRESIDENTE: "Vicepresident/a",
    REPRESENTANTE: "Representant",
    LIQUIDADOR: "Liquidador/a",
  };
  return ROLE_MAP[role.toUpperCase().trim()] || role;
}

function formatDate(d: string | null): string {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleDateString("ca-ES", { month: "2-digit", year: "numeric" });
  } catch {
    return d;
  }
}

function bormeSearchUrl(companyName: string): string {
  const q = encodeURIComponent(companyName);
  return `https://www.boe.es/diario_borme/buscar.php?campo%5B0%5D=TXT&dato%5B0%5D=${q}&operador%5B0%5D=AND&acession=&formato=html&boton_borme=Buscar`;
}

export default function BusinessTies({ conflicts }: Props) {
  const privateTiesWithFunds = conflicts.filter(
    (c) => !c.is_institutional && (c.total_public_funds ?? 0) > 0
  );
  const privateTiesNoFunds = conflicts.filter(
    (c) => !c.is_institutional && (c.total_public_funds ?? 0) <= 0
  );
  const institutionalTies = conflicts.filter((c) => c.is_institutional);

  const totalPrivateFunds = privateTiesWithFunds.reduce(
    (s, c) => s + (c.total_public_funds ?? 0), 0
  );

  return (
    <div className="glass p-5 sm:p-6">
      <h2 className="font-heading text-xl sm:text-2xl font-semibold mb-1">
        Vinculacions empresarials
      </h2>
      <p className="text-xs text-foreground-muted mb-4">
        Càrrecs en societats mercantils registrats al BORME (Butlletí Oficial del
        Registre Mercantil).
      </p>

      {/* Info box */}
      <div className="bg-foreground/[0.03] rounded-lg p-3 mb-5 text-[10px] text-foreground-subtle leading-relaxed">
        Les vinculacions <strong>institucionals</strong> (en gris) corresponen a
        nomenaments per raó del càrrec públic (ex: vocal d&apos;una empresa
        pública). Les vinculacions <strong>privades</strong> són càrrecs en
        empreses no públiques. Només contribueixen al score si l&apos;empresa rep
        fons públics (subvencions o contractació pública). Font: Registre
        Mercantil via BORME.
      </div>

      {/* === PRIVATE TIES WITH PUBLIC FUNDS — Full table === */}
      {privateTiesWithFunds.length > 0 && (
        <div className="mb-6">
          <div className="flex items-baseline justify-between mb-3">
            <h3 className="text-xs uppercase tracking-[0.12em] text-foreground-muted">
              Vincles privats amb empreses receptores de fons públics ({privateTiesWithFunds.length})
            </h3>
            <span
              className="font-mono text-sm tabular-nums font-semibold"
              style={{ color: fundsColor(totalPrivateFunds) }}
            >
              {formatEUR(totalPrivateFunds)} total
            </span>
          </div>

          {/* Responsive table */}
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-foreground/10">
                  <th className="text-left py-2 pr-3 text-[10px] uppercase tracking-[0.1em] text-foreground-muted font-medium">
                    Empresa
                  </th>
                  <th className="text-left py-2 pr-3 text-[10px] uppercase tracking-[0.1em] text-foreground-muted font-medium hidden sm:table-cell">
                    CIF
                  </th>
                  <th className="text-left py-2 pr-3 text-[10px] uppercase tracking-[0.1em] text-foreground-muted font-medium">
                    Càrrec BORME
                  </th>
                  <th className="text-right py-2 pr-3 text-[10px] uppercase tracking-[0.1em] text-foreground-muted font-medium hidden md:table-cell">
                    Subvencions
                  </th>
                  <th className="text-right py-2 pr-3 text-[10px] uppercase tracking-[0.1em] text-foreground-muted font-medium hidden md:table-cell">
                    Contractes
                  </th>
                  <th className="text-right py-2 text-[10px] uppercase tracking-[0.1em] text-foreground-muted font-medium">
                    Fons públics
                  </th>
                </tr>
              </thead>
              <tbody>
                {privateTiesWithFunds
                  .sort((a, b) => (b.total_public_funds ?? 0) - (a.total_public_funds ?? 0))
                  .map((c, i) => {
                    const entitySlug = c.entities?.slug;
                    const funds = c.total_public_funds ?? 0;
                    const grants = c.grants_eur ?? 0;
                    const contracts = c.contracts_eur ?? 0;

                    return (
                      <tr
                        key={i}
                        className="border-b border-foreground/5 hover:bg-foreground/[0.02] transition-colors"
                      >
                        {/* Company name + links */}
                        <td className="py-2.5 pr-3">
                          <div className="flex flex-col gap-0.5">
                            {entitySlug ? (
                              <Link
                                href={`/entitat/${entitySlug}`}
                                className="font-medium text-primary hover:underline"
                              >
                                {c.company_name}
                              </Link>
                            ) : (
                              <span className="font-medium">{c.company_name}</span>
                            )}
                            <div className="flex gap-2">
                              {entitySlug && (
                                <Link
                                  href={`/entitat/${entitySlug}`}
                                  className="text-[9px] text-foreground-subtle hover:text-primary"
                                >
                                  Fitxa Menjometre
                                </Link>
                              )}
                              <a
                                href={bormeSearchUrl(c.company_name)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[9px] text-foreground-subtle hover:text-primary"
                              >
                                Cerca BORME &rarr;
                              </a>
                            </div>
                          </div>
                        </td>

                        {/* CIF */}
                        <td className="py-2.5 pr-3 font-mono text-foreground-muted hidden sm:table-cell">
                          {c.company_nif || "—"}
                        </td>

                        {/* Role */}
                        <td className="py-2.5 pr-3 text-foreground-muted">
                          {translateRole(c.borme_role)}
                          {c.date_start && (
                            <span className="block text-[9px] text-foreground-subtle">
                              {formatDate(c.date_start)}
                              {c.date_end ? ` — ${formatDate(c.date_end)}` : " — actualitat"}
                            </span>
                          )}
                        </td>

                        {/* Grants */}
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-foreground-muted hidden md:table-cell">
                          {grants > 0 ? formatEUR(grants) : "—"}
                        </td>

                        {/* Contracts */}
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-foreground-muted hidden md:table-cell">
                          {contracts > 0 ? formatEUR(contracts) : "—"}
                        </td>

                        {/* Total public funds */}
                        <td className="py-2.5 text-right">
                          <span
                            className="font-mono tabular-nums font-semibold"
                            style={{ color: fundsColor(funds) }}
                          >
                            {formatEUR(funds)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>

          {/* Mobile summary for hidden columns */}
          <p className="md:hidden text-[9px] text-foreground-subtle mt-2">
            Desglossament subvencions/contractes visible en pantalla completa.
          </p>
        </div>
      )}

      {/* Private ties WITHOUT public funds — compact list */}
      {privateTiesNoFunds.length > 0 && (
        <div className="mb-4">
          <h3 className="text-xs uppercase tracking-[0.12em] text-foreground-subtle mb-2">
            Altres vinculacions privades ({privateTiesNoFunds.length})
          </h3>
          <div className="divide-y divide-foreground/5">
            {privateTiesNoFunds.map((c, i) => (
              <div key={i} className="py-2 flex items-center justify-between gap-3 text-xs text-foreground-muted">
                <span>{c.company_name} — {translateRole(c.borme_role)}</span>
                <span className="text-[10px] text-foreground-subtle whitespace-nowrap">
                  Sense fons públics
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Institutional ties — de-emphasized */}
      {institutionalTies.length > 0 && (
        <div>
          <h3 className="text-xs uppercase tracking-[0.12em] text-foreground-subtle mb-2">
            Vinculacions institucionals ({institutionalTies.length})
          </h3>
          <div className="divide-y divide-foreground/3 opacity-50">
            {institutionalTies.map((c, i) => {
              const entitySlug = c.entities?.slug;
              return (
                <div key={i} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    {entitySlug ? (
                      <Link
                        href={`/entitat/${entitySlug}`}
                        className="text-foreground-muted hover:underline"
                      >
                        {c.company_name}
                      </Link>
                    ) : (
                      <span className="text-foreground-muted">{c.company_name}</span>
                    )}
                    <span className="text-[10px] text-foreground-subtle ml-2">
                      {translateRole(c.borme_role)} (institucional)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {conflicts.length === 0 && (
        <p className="text-sm text-foreground-muted py-4 text-center">
          No s&apos;han trobat vinculacions al BORME.
        </p>
      )}
    </div>
  );
}
