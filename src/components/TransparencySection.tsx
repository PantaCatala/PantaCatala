import Link from "next/link";

interface TransparencySectionProps {
  grantCount: number;
  entityCount: number;
}

export function TransparencySection({ grantCount, entityCount }: TransparencySectionProps) {
  const formatCount = (n: number) => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
    return String(n);
  };

  return (
    <section className="py-16 px-4">
      <div className="max-w-5xl mx-auto">
        <p className="text-xs uppercase tracking-[0.3em] text-primary mb-4">
          Transparent i auditable
        </p>
        <h2 className="text-2xl sm:text-3xl font-heading mb-8">
          Com <em className="font-heading italic">funciona</em>
        </h2>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* The Scoring */}
          <div className="glass p-6">
            <h3 className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mb-4 flex items-center gap-2">
              <span className="w-5 h-5 rounded bg-primary/10 text-primary flex items-center justify-center text-[10px] font-bold">
                {"</>"}
              </span>
              El scoring
            </h3>
            <p className="text-xs text-foreground-muted mb-4 leading-relaxed">
              Cada entitat rep un score 0–100 basat en 5 components amb pes igual.
              Un score alt indica concentracio i recurrencia, no una valoració jurídica.
            </p>
            <div className="font-mono text-[11px] bg-foreground/[0.03] rounded-lg p-4 overflow-x-auto">
              <pre className="text-foreground-muted whitespace-pre leading-relaxed">{`score = avg(
  volume,        -- percentil import total
  concentration, -- HHI departaments
  recurrence,    -- anys consecutius / total
  dominance,     -- max % en una finalitat
  fiscalització -- registre + comptes + dep.
)

-- Min: 3 subvencions AND 5.000 EUR
-- Sense fiscalització: avg de 4 components`}</pre>
            </div>
          </div>

          {/* The Data */}
          <div className="glass p-6">
            <h3 className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mb-4 flex items-center gap-2">
              <span className="w-5 h-5 rounded bg-primary/10 text-primary flex items-center justify-center text-[10px] font-bold">
                DB
              </span>
              Les dades
            </h3>
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <span className="text-primary font-bold text-xs mt-0.5">1</span>
                <div>
                  <p className="text-xs font-medium text-foreground">RAISC — Font primaria</p>
                  <p className="text-[11px] text-foreground-muted mt-0.5">
                    Registre d&apos;Ajuts i Subvencions de Catalunya. ~19.5M registres, 2016–2026.
                    CIF, municipi, finalitat, tipus de beneficiari.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="text-primary font-bold text-xs mt-0.5">2</span>
                <div>
                  <p className="text-xs font-medium text-foreground">BDNS — Font secundaria</p>
                  <p className="text-[11px] text-foreground-muted mt-0.5">
                    Base de Datos Nacional de Subvenciones. ~300K registres no duplicats, 2022–2026.
                  </p>
                </div>
              </div>
              <div className="border-t border-white/30 pt-3 mt-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-foreground-muted">
                    {formatCount(grantCount)} subvencions · {formatCount(entityCount)} entitats
                  </span>
                  <Link
                    href="/metodologia"
                    className="text-primary hover:text-primary-light text-[10px] uppercase tracking-[0.1em]"
                  >
                    Metodologia completa →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
