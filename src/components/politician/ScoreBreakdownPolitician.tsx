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
    weight: "60%",
    weightNonDiputat: "100%",
    info: "Suma dels anys en cada càrrec públic ocupat. No és seqüencial: un any en dos càrrecs compta com a dos. Percentil respecte de tots els càrrecs amb dades. Fonts: Parlament, Gobierto, Portal de Transparència.",
  },
  {
    key: "efecteCarrec" as const,
    label: "Variació Patrimonial",
    weight: "40%",
    weightNonDiputat: null,
    info: "Variació del patrimoni net declarat entre la primera i última legislatura. Font: declaracions patrimonials del Parlament de Catalunya. Només disponible per a diputats amb 2+ declaracions de legislatures diferents.",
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
  const scores: Record<string, number | null> = {
    acumulacio,
    efecteCarrec,
    xarxaControl,
    opacitat,
  };

  const issueTitle = encodeURIComponent(`Correcció dades: ${politicianName}`);

  return (
    <div className="glass p-5 sm:p-6">
      <div className="flex items-baseline justify-between mb-5">
        <h2 className="font-heading text-xl sm:text-2xl font-semibold">
          Desglossament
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

      {/* Info box */}
      <div className="bg-foreground/[0.03] rounded-lg p-3 mb-5 text-xs text-foreground-muted leading-relaxed">
        <strong className="text-foreground/80">Què són els anys-càrrec?</strong> Suma dels anys en cada càrrec públic ocupat per aquesta persona.
        No és temps cronològic: si una persona ocupa dos càrrecs simultanis durant un any, compta com a 2 anys-càrrec.
        Mesura el pes acumulat d&apos;una persona en el sistema de càrrecs públics.
        {(isDiputat || (efecteData != null && efecteData.changeEur != null)) && (
          <span className="block mt-1.5">
            La puntuació combina anys-càrrec (60%) i variació patrimonial declarada (40%).
          </span>
        )}
        <span className="block mt-1.5 text-foreground-subtle">
          Fonts: Parlament de Catalunya, Gobierto (Direcció Pública), Portal de Transparència.
          Les dades reflecteixen el que és públicament disponible — absència de dades no implica absència de fets.
        </span>
      </div>

      <div className="space-y-4">
        {COMPONENTS.map(({ key, label, weight, weightNonDiputat, info }) => {
          const score = scores[key];
          const hasValue = score != null;
          // For non-diputats, skip Var.Patrimonial unless they have efecte data
          const hasEfecteDataAvailable = efecteData != null && efecteData.changeEur != null;
          if (!isDiputat && weightNonDiputat === null && !hasEfecteDataAvailable) return null;
          const showPatrimonyWeight = isDiputat || hasEfecteDataAvailable;
          const displayWeight = showPatrimonyWeight ? weight : (weightNonDiputat ?? weight);

          const traceText = buildTraceText(key, score, {
            opacitat, xarxaControl, efecteCarrec, acumulacio, retribucio: null,
            scoreTotal, yearsInOffice, peerGroup, isDiputat, efecteData, conflictSummary,
            declarationCategories, politicianName,
          });

          return (
            <div key={key}>
              {/* Label row */}
              <div className="flex items-baseline justify-between mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{label}</span>
                  <span className="text-[10px] text-foreground-subtle">
                    pes {displayWeight}
                  </span>
                </div>
                <span
                  className="font-mono text-sm tabular-nums font-semibold"
                  style={
                    hasValue ? { color: scoreCssColor(score) } : undefined
                  }
                >
                  {hasValue ? score.toFixed(0) : "\u2014"}
                </span>
              </div>

              {/* Gauge bar */}
              <div className="h-2 rounded-full bg-foreground/5 overflow-hidden">
                {hasValue && (
                  <div
                    className="h-full rounded-full gauge-animate"
                    style={{
                      width: `${score}%`,
                      backgroundColor: scoreCssColor(score),
                    }}
                  />
                )}
              </div>

              {/* Inline info (tooltip alternative for mobile) */}
              <p className="text-[10px] text-foreground-subtle mt-1 leading-snug">
                {info}
              </p>

              {/* Expandable traceability data */}
              {traceText && (
                <details className="mt-1">
                  <summary className="text-[10px] text-foreground-subtle cursor-pointer hover:text-foreground-muted select-none">
                    Veure dades ▸
                  </summary>
                  <div className="mt-1 text-[11px] text-foreground-muted bg-foreground/[0.02] rounded p-2 leading-relaxed">
                    {traceText}
                  </div>
                </details>
              )}
            </div>
          );
        })}
      </div>

      {/* CTA: Report incorrect data */}
      <div className="mt-5 pt-4 border-t border-foreground/5 flex items-start gap-2">
        <svg className="w-4 h-4 text-foreground-subtle flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
        </svg>
        <p className="text-[11px] text-foreground-subtle leading-relaxed">
          Veus dades incorrectes o incompletes?{" "}
          <a
            href={`https://gitlab.com/segellfoscIA/menjometre/-/issues/new?issue[title]=${issueTitle}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:underline"
          >
            Envia&apos;ns una petició de correcció
          </a>{" "}
          i ho revisarem.
        </p>
      </div>
    </div>
  );
}
