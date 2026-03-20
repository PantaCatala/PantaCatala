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

interface CompanyGroup {
  company_name: string;
  company_nif: string;
  is_institutional: boolean;
  grants_eur: number;
  contracts_eur: number;
  total_public_funds: number;
  roles: { role: string; date_start: string | null; date_end: string | null }[];
  entities: { slug: string } | null;
}

function groupByCompany(items: Conflict[]): CompanyGroup[] {
  const map = new Map<string, CompanyGroup>();
  for (const c of items) {
    const key = c.company_nif || c.company_name;
    if (!map.has(key)) {
      map.set(key, {
        company_name: c.company_name,
        company_nif: c.company_nif,
        is_institutional: c.is_institutional,
        grants_eur: c.grants_eur ?? 0,
        contracts_eur: c.contracts_eur ?? 0,
        total_public_funds: c.total_public_funds ?? 0,
        roles: [],
        entities: c.entities ?? null,
      });
    }
    const group = map.get(key)!;
    // Don't duplicate roles
    const roleKey = `${c.borme_role}__${c.date_start}`;
    if (!group.roles.some(r => `${r.role}__${r.date_start}` === roleKey)) {
      group.roles.push({ role: c.borme_role, date_start: c.date_start, date_end: c.date_end });
    }
    // Keep entity slug if found
    if (!group.entities && c.entities) group.entities = c.entities;
  }
  return Array.from(map.values());
}

export default function BusinessTies({ conflicts }: Props) {
  const companies = groupByCompany(conflicts);
  const privateTiesWithFunds = companies.filter(
    (c) => !c.is_institutional && c.total_public_funds > 0
  );
  const privateTiesNoFunds = companies.filter(
    (c) => !c.is_institutional && c.total_public_funds <= 0
  );
  const institutionalTies = companies.filter((c) => c.is_institutional);

  const totalPrivateFunds = privateTiesWithFunds.reduce(
    (s, c) => s + c.total_public_funds, 0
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
        empreses no públiques. Dades informatives — no contribueixen al score.
        Font: Registre Mercantil via BORME.
      </div>

      {/* === PRIVATE TIES WITH PUBLIC FUNDS === */}
      {privateTiesWithFunds.length > 0 && (
        <div className="mb-6">
          <div className="flex items-baseline justify-between mb-3">
            <h3 className="text-xs uppercase tracking-[0.12em] text-foreground-muted">
              Empreses vinculades receptores de fons públics ({privateTiesWithFunds.length})
            </h3>
            <span
              className="font-mono text-sm tabular-nums font-semibold"
              style={{ color: fundsColor(totalPrivateFunds) }}
            >
              {formatEUR(totalPrivateFunds)} total
            </span>
          </div>

          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-foreground/10">
                  <th className="text-left py-2 pr-3 text-[10px] uppercase tracking-[0.1em] text-foreground-muted font-medium">
                    Empresa
                  </th>
                  <th className="text-left py-2 pr-3 text-[10px] uppercase tracking-[0.1em] text-foreground-muted font-medium">
                    Càrrecs BORME
                  </th>
                  <th className="text-right py-2 pr-3 text-[10px] uppercase tracking-[0.1em] text-foreground-muted font-medium">
                    Subvencions
                  </th>
                  <th className="text-right py-2 pr-3 text-[10px] uppercase tracking-[0.1em] text-foreground-muted font-medium">
                    Contractes
                  </th>
                  <th className="text-right py-2 text-[10px] uppercase tracking-[0.1em] text-foreground-muted font-medium">
                    Total fons
                  </th>
                </tr>
              </thead>
              <tbody>
                {privateTiesWithFunds
                  .sort((a, b) => b.total_public_funds - a.total_public_funds)
                  .map((co, i) => {
                    const entitySlug = co.entities?.slug;
                    return (
                      <tr
                        key={i}
                        className="border-b border-foreground/5 hover:bg-foreground/[0.02] transition-colors align-top"
                      >
                        <td className="py-2.5 pr-3">
                          <div className="flex flex-col gap-0.5">
                            {entitySlug ? (
                              <Link
                                href={`/entitat/${entitySlug}`}
                                className="font-medium text-primary hover:underline"
                              >
                                {co.company_name}
                              </Link>
                            ) : (
                              <span className="font-medium">{co.company_name}</span>
                            )}
                            <div className="flex gap-2">
                              <span className="font-mono text-[9px] text-foreground-subtle">{co.company_nif || ""}</span>
                              {entitySlug && (
                                <Link href={`/entitat/${entitySlug}`} className="text-[9px] text-foreground-subtle hover:text-primary">
                                  Fitxa
                                </Link>
                              )}
                              <a href={bormeSearchUrl(co.company_name)} target="_blank" rel="noopener noreferrer" className="text-[9px] text-foreground-subtle hover:text-primary">
                                BORME &rarr;
                              </a>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-foreground-muted">
                          {co.roles.map((r, j) => (
                            <div key={j} className={j > 0 ? "mt-1" : ""}>
                              {translateRole(r.role)}
                              {r.date_start && (
                                <span className="text-[9px] text-foreground-subtle ml-1">
                                  ({formatDate(r.date_start)}{r.date_end ? ` — ${formatDate(r.date_end)}` : " — act."})
                                </span>
                              )}
                            </div>
                          ))}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-foreground-muted">
                          {co.grants_eur > 0 ? formatEUR(co.grants_eur) : "—"}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-foreground-muted">
                          {co.contracts_eur > 0 ? formatEUR(co.contracts_eur) : "—"}
                        </td>
                        <td className="py-2.5 text-right">
                          <span className="font-mono tabular-nums font-semibold" style={{ color: fundsColor(co.total_public_funds) }}>
                            {formatEUR(co.total_public_funds)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Private ties WITHOUT public funds — compact list */}
      {privateTiesNoFunds.length > 0 && (
        <div className="mb-4">
          <h3 className="text-xs uppercase tracking-[0.12em] text-foreground-subtle mb-2">
            Altres vinculacions privades ({privateTiesNoFunds.length})
          </h3>
          <div className="divide-y divide-foreground/5">
            {privateTiesNoFunds.map((co, i) => (
              <div key={i} className="py-2 flex items-start justify-between gap-3 text-xs text-foreground-muted">
                <div>
                  <span className="font-medium">{co.company_name}</span>
                  <span className="text-foreground-subtle ml-1">
                    — {co.roles.map(r => translateRole(r.role)).join(", ")}
                  </span>
                </div>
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
            {institutionalTies.map((co, i) => {
              const entitySlug = co.entities?.slug;
              return (
                <div key={i} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    {entitySlug ? (
                      <Link
                        href={`/entitat/${entitySlug}`}
                        className="text-foreground-muted hover:underline"
                      >
                        {co.company_name}
                      </Link>
                    ) : (
                      <span className="text-foreground-muted">{co.company_name}</span>
                    )}
                    <span className="text-[10px] text-foreground-subtle ml-2">
                      {co.roles.map(r => translateRole(r.role)).join(", ")} (institucional)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {conflicts.length === 0 && (
        <div className="py-4 text-center">
          <p className="text-sm text-foreground-muted">
            No s&apos;han trobat vincles empresarials al BORME per a aquest càrrec públic.
          </p>
          <p className="text-[10px] text-foreground-subtle mt-1">
            El BORME recull nomenaments i cessaments en societats mercantils. No totes les persones hi consten.
          </p>
        </div>
      )}
    </div>
  );
}
