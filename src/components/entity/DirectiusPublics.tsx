"use client";

import { useState } from "react";

function titleCase(s: string): string {
  if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
  return s.toLowerCase().replace(/(?:^|\s|-)\S/g, (c) => c.toUpperCase());
}

interface Directiu {
  person_name: string;
  pos: string;
  salary_eur: number | null;
  dept: string;
}

interface Props {
  directius: Directiu[];
}

const INITIAL_SHOW = 5;
const DATASET_URL = "https://analisi.transparenciacatalunya.cat/resource/b5st-bkp4";

export function DirectiusPublics({ directius }: Props) {
  const [expanded, setExpanded] = useState(false);
  if (directius.length === 0) return null;

  const visible = expanded ? directius : directius.slice(0, INITIAL_SHOW);
  const hasMore = directius.length > INITIAL_SHOW;

  return (
    <div className="card-dossier grain p-6">
      <h3 className="text-lg mb-1" style={{ fontFamily: "var(--font-heading)" }}>
        Alts executius
      </h3>
      <p className="text-xs text-foreground-muted mb-4">
        {directius.length} càrrecs directius &middot; Font:{" "}
        <a href={DATASET_URL} target="_blank" rel="noopener noreferrer" className="underline hover:text-primary transition-colors">
          Direcció pública de Catalunya
        </a>{" "}
        (dades obertes)
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-white/20 text-foreground-subtle uppercase tracking-[0.1em]">
              <th className="text-left py-2 px-2">
                <div>Nom</div>
                <div className="text-[9px] normal-case tracking-normal font-normal mt-0.5">Persona titular</div>
              </th>
              <th className="text-left py-2 px-2">
                <div>Càrrec</div>
                <div className="text-[9px] normal-case tracking-normal font-normal mt-0.5">Posició dins l&apos;organisme</div>
              </th>
              <th className="text-right py-2 px-2">
                <div>Retribució anual</div>
                <div className="text-[9px] normal-case tracking-normal font-normal mt-0.5">Brut anual declarat</div>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map((d, i) => (
              <tr key={i} className="border-t border-white/10">
                <td className="py-2 px-2 font-medium">{titleCase(d.person_name)}</td>
                <td className="py-2 px-2 text-foreground-muted">{d.pos}</td>
                <td className="py-2 px-2 tabular-nums text-right whitespace-nowrap">
                  {d.salary_eur ? `${Number(d.salary_eur).toLocaleString("ca-ES", { maximumFractionDigits: 0 })} €/any` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hasMore && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="mt-3 text-xs text-primary hover:text-primary/80 transition-colors"
        >
          {expanded ? "Mostra menys" : `Mostra tots (${directius.length})`}
        </button>
      )}
    </div>
  );
}
