import { scoreCssColor } from "@/lib/political/score-display";

interface EfecteData {
  earliestNet: number | null;
  latestNet: number | null;
  changeEur: number | null;
  earliestLegislature: number | null;
  latestLegislature: number | null;
  changePct: number | null;
  estimatedSalaryTotal: number | null;
  efecteRatio: number | null;
}

interface ConflictSummary {
  privateTies: number;
  institutionalTies: number;
  topCompanyName: string | null;
  topCompanyFunds: number | null;
}

interface DeclarationCategories {
  hasRealEstate: boolean;
  hasFinancial: boolean;
  hasVehicles: boolean;
  hasDebtInfo: boolean;
  totalFilled: number;
}

interface Props {
  opacitat: number | null;
  xarxaControl: number | null;
  efecteCarrec: number | null;
  acumulacio: number | null;
  retribucio: number | null;
  scoreTotal: number;
  // Traceability data
  yearsInOffice: number | null;
  peerGroup: string;
  isDiputat: boolean;
  efecteData: EfecteData | null;
  conflictSummary: ConflictSummary;
  declarationCategories: DeclarationCategories | null;
  politicianName: string;
}

function formatEur(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) return `${(abs / 1_000_000).toFixed(2).replace(".", ",")}M\u00a0EUR`;
  if (abs >= 1_000) return `${Math.round(abs).toLocaleString("ca-ES")}\u00a0EUR`;
  return `${Math.round(abs)}\u00a0EUR`;
}

const COMPONENTS = [
  {
    key: "acumulacio" as const,
    label: "Anys-Càrrec",
    weight: "100%",
    info: "Suma dels anys en cada càrrec públic ocupat. No és seqüencial: un any en dos càrrecs simultanis compta com a dos. Percentil respecte de tots els càrrecs documentats a Catalunya. Fonts: Parlament, Gobierto, Portal de Transparència.",
  },
];

function buildTraceText(
  key: string,
  score: number | null,
  props: Props,
): string | null {
  switch (key) {
    case "acumulacio": {
      if (props.yearsInOffice == null) return "Sense dades de nomenament disponibles per a aquest càrrec.";
      const years = props.yearsInOffice;
      return `${years.toFixed(1)} anys-càrrec (suma dels anys en cada càrrec públic ocupat). Percentil ${score != null ? score.toFixed(0) : "—"} entre càrrecs amb dades. Un any en dos càrrecs simultanis compta com a dos. Fonts: Parlament, Gobierto, Portal de Transparència.`;
    }
    case "efecteCarrec": {
      const e = props.efecteData;
      if (!e || e.earliestNet == null || e.latestNet == null) {
        return "Sense dades suficients (requereix 2+ declaracions de legislatures diferents). Les declaracions patrimonials són publicades pel Parlament de Catalunya; els alts càrrecs tenen un règim diferent no disponible en format obert.";
      }
      const sign = (e.changeEur ?? 0) >= 0 ? "+" : "";
      const change = formatEur(e.changeEur ?? 0);
      const ratio = e.efecteRatio != null ? ` (ràtio patrimoni/salari: ${e.efecteRatio.toFixed(2)})` : "";
      return `Patrimoni net: ${formatEur(e.earliestNet)} (leg.\u00a0${e.earliestLegislature ?? "?"}) → ${formatEur(e.latestNet)} (leg.\u00a0${e.latestLegislature ?? "?"}). Variació: ${sign}${change}${ratio}.`;
    }
    case "xarxaControl": {
      const c = props.conflictSummary;
      if (c.privateTies === 0 && c.institutionalTies === 0) {
        return "Cap vincle privat detectat al BORME (Registre Mercantil) amb entitats receptores de fons públics. Cerca basada en coincidència de nom complet.";
      }
      const parts: string[] = [];
      if (c.privateTies > 0) {
        parts.push(`${c.privateTies} vincle${c.privateTies > 1 ? "s" : ""} privat${c.privateTies > 1 ? "s" : ""} amb entitats receptores de fons públics`);
      }
      if (c.topCompanyName && c.topCompanyFunds) {
        parts.push(`Entitat amb més fons: ${c.topCompanyName} (${formatEur(c.topCompanyFunds)})`);
      }
      if (c.institutionalTies > 0) {
        parts.push(`${c.institutionalTies} càrrec${c.institutionalTies > 1 ? "s" : ""} institucional${c.institutionalTies > 1 ? "s" : ""}`);
      }
      return parts.join(". ") + ".";
    }
    case "opacitat": {
      const d = props.declarationCategories;
      if (!d) {
        return "Sense declaració patrimonial disponible al Parlament de Catalunya. Si és un alt càrrec, les seves declaracions es regeixen per la Llei 13/2005 i no estan publicades en format obert.";
      }
      const categories: string[] = [];
      const missing: string[] = [];
      if (d.hasRealEstate) categories.push("immobles"); else missing.push("immobles");
      if (d.hasFinancial) categories.push("actius financers"); else missing.push("actius financers");
      if (d.hasVehicles) categories.push("vehicles"); else missing.push("vehicles");
      if (d.hasDebtInfo) categories.push("deutes"); else missing.push("deutes");
      const filledText = categories.length > 0 ? categories.join(", ") : "cap";
      const missingText = missing.length > 0 ? ` Falten: ${missing.join(", ")}.` : "";
      return `Declaració patrimonial: ${d.totalFilled}/4 categories amb dades (${filledText}).${missingText} Percentil ${score != null ? score.toFixed(0) : "—"} dins del grup ${props.peerGroup}.`;
    }
    default:
      return null;
  }
}

export default function ScoreBreakdownPolitician({
  opacitat,
  xarxaControl,
  efecteCarrec,
  acumulacio,
  scoreTotal,
  yearsInOffice,
  peerGroup,
  isDiputat,
  efecteData,
  conflictSummary,
  declarationCategories,
  politicianName,
}: Props) {
  const scores: Record<string, number | null> = { acumulacio };

  const issueTitle = encodeURIComponent(`Correcció dades: ${politicianName}`);
  const yearsText = yearsInOffice != null ? `${yearsInOffice.toFixed(1)} anys` : null;

  return (
    <div className="glass p-5 sm:p-6">
      <div className="flex items-baseline justify-between mb-5">
        <h2 className="font-heading text-xl sm:text-2xl font-semibold">
          Detall de la puntuació
        </h2>
        <span
          className="font-mono text-2xl font-bold tabular-nums"
          style={{ color: scoreCssColor(scoreTotal) }}
        >
          {scoreTotal.toFixed(1)}
          <span className="text-xs text-foreground-muted font-normal ml-1">
            /100
          </span>
        </span>
      </div>

      {/* Plain language explanation */}
      <p className="text-sm text-foreground-muted leading-relaxed mb-4">
        Aquesta persona acumula {yearsText ?? "temps"}{" "}
        <span className="text-foreground-subtle" title="Suma dels anys en cada càrrec, no anys naturals consecutius. Un any en dos càrrecs simultanis compta com a dos anys-càrrec.">
          anys-càrrec
        </span>{" "}
        en càrrecs públics.
        La puntuació reflecteix la seva posició relativa respecte
        de la resta de càrrecs públics documentats a Catalunya.
      </p>

      {/* Component bar */}
      <div className="space-y-3 mb-4">
        {COMPONENTS.map(({ key, label, weight, info }) => {
            const score = scores[key];
            const hasValue = score != null;

            return (
              <div key={key}>
                <div className="flex items-baseline justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{label}</span>
                    <span className="text-[10px] text-foreground-subtle">
                      pes {weight}
                    </span>
                  </div>
                  <span
                    className="font-mono text-sm tabular-nums font-semibold"
                    style={hasValue ? { color: scoreCssColor(score) } : undefined}
                  >
                    {hasValue ? score.toFixed(0) : "\u2014"}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-foreground/5 overflow-hidden">
                  {hasValue && (
                    <div
                      className="h-full rounded-full gauge-animate"
                      style={{ width: `${score}%`, backgroundColor: scoreCssColor(score) }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>

      {/* Expandable: technical detail */}
      <details className="mt-3">
        <summary className="text-xs text-foreground-subtle cursor-pointer hover:text-foreground-muted select-none">
          Com es calcula? ▸
        </summary>
        <div className="mt-2 text-xs text-foreground-muted bg-foreground/[0.02] rounded-lg p-3 leading-relaxed space-y-2">
          <p>
            La puntuació es basa en la posició relativa dins el conjunt de tots els càrrecs públics documentats.
            Un valor de {scoreTotal.toFixed(1)} significa que acumula més <strong>anys-càrrec</strong> (suma dels anys en cada càrrec, no anys naturals; un any en dos càrrecs simultanis compta com a dos) que el {Math.min(Math.round(scoreTotal), 99)}% de la resta.
          </p>
        </div>
      </details>

      <details className="mt-2">
        <summary className="text-xs text-foreground-subtle cursor-pointer hover:text-foreground-muted select-none">
          D&apos;on surten les dades? ▸
        </summary>
        <div className="mt-2 text-xs text-foreground-muted bg-foreground/[0.02] rounded-lg p-3 leading-relaxed space-y-1">
          <a href="https://www.parlament.cat" target="_blank" rel="noopener noreferrer" className="block hover:text-primary">Parlament de Catalunya — diputats i declaracions</a>
          <a href="https://analisi.transparenciacatalunya.cat/dataset/x9au-abcn" target="_blank" rel="noopener noreferrer" className="block hover:text-primary">Portal de Transparència — retribucions</a>
          <a href="https://direcciopublica.transparencia.gencat.cat" target="_blank" rel="noopener noreferrer" className="block hover:text-primary">Direcció Pública — nomenaments i cessaments</a>
          <a href="https://dogc.gencat.cat" target="_blank" rel="noopener noreferrer" className="block hover:text-primary">DOGC — Diari Oficial de la Generalitat</a>
          <a href="/metodologia" className="block hover:text-primary font-medium mt-1">Metodologia completa ↗</a>
        </div>
      </details>

      {/* CTA: Report incorrect data */}
      <div className="mt-5 pt-4 border-t border-foreground/5 flex items-start gap-2">
        <svg className="w-4 h-4 text-foreground-subtle flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
        </svg>
        <p className="text-[11px] text-foreground-subtle leading-relaxed">
          Veus dades incorrectes o incompletes?{" "}
          <a
            href={`mailto:segellfosc_dev@proton.me?subject=${issueTitle}`}
            className="text-primary hover:underline"
          >
            Escriu-nos
          </a>{" "}
          i ho revisarem.
        </p>
      </div>
    </div>
  );
}
