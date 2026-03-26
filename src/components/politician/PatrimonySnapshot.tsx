interface Declaration {
  legislature: number;
  declaration_date: string | null;
  real_estate_total: number;
  real_estate_count: number;
  financial_assets_total: number;
  vehicles_count: number;
  debts_total: number;
  total_assets: number;
  total_patrimony_net: number;
  source: string;
}

interface Props {
  declaration: Declaration;
  politicianName: string;
  deputyCode?: number | null;
}

function formatEUR(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(".", ",")} M €`;
  if (Math.abs(n) >= 1_000) return `${Math.round(n / 1000).toLocaleString("ca-ES")} K €`;
  return `${Math.round(n).toLocaleString("ca-ES")} €`;
}

const LEG_NAMES: Record<number, string> = {
  11: "XI", 12: "XII", 13: "XIII", 14: "XIV", 15: "XV",
};

export default function PatrimonySnapshot({ declaration: d, politicianName, deputyCode }: Props) {
  const legLabel = LEG_NAMES[d.legislature] ?? `Leg. ${d.legislature}`;
  const hasBreakdown = d.total_assets > 0 || d.debts_total > 0;

  return (
    <div className="glass p-5 sm:p-6">
      <h2 className="font-heading text-xl sm:text-2xl font-semibold mb-1">
        Patrimoni declarat
      </h2>
      <p className="text-xs text-foreground-muted mb-5">
        Última declaració disponible · Legislatura {legLabel} · Font: Parlament de Catalunya.
      </p>

      {/* Net patrimony — the number */}
      <div className="mb-5">
        <p className="text-xs uppercase tracking-[0.12em] text-foreground-subtle font-medium mb-1">
          Patrimoni net
        </p>
        <p className="font-heading text-3xl sm:text-4xl font-bold tabular-nums">
          {formatEUR(d.total_patrimony_net)}
        </p>
      </div>

      {/* Breakdown row */}
      {hasBreakdown && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">
          {d.real_estate_total > 0 && (
            <div className="bg-foreground/[0.03] rounded-lg p-3">
              <p className="text-[10px] uppercase tracking-[0.1em] text-foreground-subtle mb-0.5">
                Immobles{d.real_estate_count > 0 ? ` (${d.real_estate_count})` : ""}
              </p>
              <p className="font-mono text-sm tabular-nums font-semibold">
                {formatEUR(d.real_estate_total)}
              </p>
            </div>
          )}
          {d.financial_assets_total > 0 && (
            <div className="bg-foreground/[0.03] rounded-lg p-3">
              <p className="text-[10px] uppercase tracking-[0.1em] text-foreground-subtle mb-0.5">
                Capital mobiliari
              </p>
              <p className="font-mono text-sm tabular-nums font-semibold">
                {formatEUR(d.financial_assets_total)}
              </p>
            </div>
          )}
          {d.debts_total > 0 && (
            <div className="bg-foreground/[0.03] rounded-lg p-3">
              <p className="text-[10px] uppercase tracking-[0.1em] text-foreground-subtle mb-0.5">
                Deutes
              </p>
              <p className="font-mono text-sm tabular-nums font-semibold text-foreground-muted">
                −{formatEUR(d.debts_total)}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Source link */}
      <div className="flex items-center justify-between mb-3">
        <a
          href={
            deputyCode
              ? `https://www.parlament.cat/web/composicio-parlament/composicio/diputat.html?iddip=${deputyCode}`
              : "https://www.parlament.cat/web/composicio-parlament/composicio/index.html"
          }
          target="_blank"
          rel="noopener noreferrer"
          className="text-[10px] text-primary hover:underline flex items-center gap-1"
        >
          Consulta la declaració original al Parlament ↗
        </a>
      </div>

      {/* Legal basis + data disclaimer */}
      <details className="mt-1">
        <summary className="text-[10px] text-foreground-subtle cursor-pointer hover:text-foreground-muted select-none">
          Base legal i qualitat de les dades ▸
        </summary>
        <div className="mt-2 bg-foreground/[0.03] rounded-lg p-3 text-[10px] text-foreground-subtle leading-relaxed space-y-1.5">
          <p>
            <strong className="text-foreground-muted">Base legal:</strong>{" "}
            Llei 19/2014, de transparència de Catalunya (art. 11.1.d) i Reglament del Parlament de Catalunya (art. 12 i 16).
            Els diputats en actiu estan obligats a publicar la seva declaració de béns i patrimoni.
          </p>
          <p>
            <strong className="text-foreground-muted">Qualitat:</strong>{" "}
            Valor cadastral dels immobles, no valor de mercat.
            No s&apos;aplica la quota de titularitat (un immoble al 50% pot aparèixer pel valor total).
            El valor net = actius − deutes.
          </p>
          <p>
            Font: Parlament de Catalunya
            {d.source === "wayback" ? " (arxiu Wayback Machine de l'URL oficial)" : " (portal oficial, legislatura actual)"}.
          </p>
        </div>
      </details>

      {/* CTA: report incorrect data */}
      <div className="mt-4 pt-3 border-t border-foreground/5 text-[10px] text-foreground-subtle">
        Veus alguna dada incorrecta?{" "}
        <a
          href={`/suggeriments?prefill=${encodeURIComponent(`Declaració patrimonial de ${politicianName}: `)}`}
          className="text-primary hover:underline"
        >
          Fes-nos-ho saber ↗
        </a>
      </div>
    </div>
  );
}
