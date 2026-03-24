interface Directiu {
  person_name: string;
  pos: string;
  salary_eur: number | null;
  dept: string;
}

interface Props {
  directius: Directiu[];
}

export function DirectiusPublics({ directius }: Props) {
  if (directius.length === 0) return null;

  return (
    <div className="card-dossier grain p-6">
      <h3 className="text-lg mb-1" style={{ fontFamily: "var(--font-heading)" }}>
        Alts executius
      </h3>
      <p className="text-xs text-foreground-muted mb-4">
        {directius.length} càrrecs directius &middot; Font: Portal de dades obertes de Catalunya
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-white/20 text-foreground-subtle uppercase tracking-[0.1em]">
              <th className="text-left py-2 px-2">Càrrec</th>
              <th className="text-left py-2 px-2">Nom</th>
              <th className="text-right py-2 px-2">Retribució anual</th>
            </tr>
          </thead>
          <tbody>
            {directius.map((d, i) => (
              <tr key={i} className="border-t border-white/10">
                <td className="py-2 px-2 text-foreground-muted">{d.pos}</td>
                <td className="py-2 px-2 font-medium">{d.person_name}</td>
                <td className="py-2 px-2 tabular-nums text-right whitespace-nowrap">
                  {d.salary_eur ? `${Number(d.salary_eur).toLocaleString("ca-ES", { maximumFractionDigits: 0 })} €/any` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
