import type { Entity } from "@/types";

interface RegistryProfileProps {
  entity: Entity;
}

export function RegistryProfile({ entity }: RegistryProfileProps) {
  if (!entity.registry_enriched_at) return null;

  const address = [
    entity.registry_address,
    [entity.registry_postal_code, entity.registry_municipality].filter(Boolean).join(" "),
    entity.registry_province,
  ]
    .filter(Boolean)
    .join(", ");

  const classifications = entity.classification_specific
    ? entity.classification_specific.split("|").map((c) => c.trim()).filter(Boolean)
    : [];

  const finalitats = entity.registry_finalitats;
  const isLong = finalitats && finalitats.length > 300;

  return (
    <div className="glass p-6 space-y-4 glass-in">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-heading">Fitxa del Registre d&apos;Entitats</h3>
        {entity.cif && (
          <a
            href={`https://analisi.transparenciacatalunya.cat/d/y6fz-g3ff/explore/query/SELECT%20%2A%20WHERE%20cif%3D%27${entity.cif}%27/page/filter`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs uppercase tracking-[0.15em] px-2 py-0.5 border border-primary/30 text-primary hover:text-primary-light transition-colors"
          >
            Font: Registre Generalitat
          </a>
        )}
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-xs">
        {entity.registry_tipus_entitat && (
          <div>
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Tipus d&apos;entitat</dt>
            <dd className="text-foreground mt-0.5">{entity.registry_tipus_entitat}</dd>
          </div>
        )}

        {entity.classification_general && (
          <div>
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Classificacio general</dt>
            <dd className="text-foreground mt-0.5">{entity.classification_general}</dd>
          </div>
        )}

        {classifications.length > 0 && (
          <div className="sm:col-span-2">
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Classificacio especifica</dt>
            <dd className="flex flex-wrap gap-1.5 mt-1">
              {classifications.map((c) => (
                <span
                  key={c}
                  className="glass-pill px-2.5 py-0.5 text-xs text-foreground-muted"
                >
                  {c}
                </span>
              ))}
            </dd>
          </div>
        )}

        {entity.registry_num_inscripcio && (
          <div>
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Num. inscripcio</dt>
            <dd className="text-foreground mt-0.5 tabular-nums">{entity.registry_num_inscripcio}</dd>
          </div>
        )}

        {entity.registration_date && (
          <div>
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Data d&apos;inscripcio</dt>
            <dd className="text-foreground mt-0.5 tabular-nums">{entity.registration_date}</dd>
          </div>
        )}

        {address && (
          <div className="sm:col-span-2">
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Adreca</dt>
            <dd className="text-foreground mt-0.5">{address}</dd>
          </div>
        )}

        {entity.website && (
          <div>
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Web</dt>
            <dd className="text-foreground mt-0.5">
              <a
                href={entity.website.startsWith("http") ? entity.website : `https://${entity.website}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:text-primary-light underline underline-offset-2 transition-colors"
              >
                {entity.website.replace(/^https?:\/\//, "")}
              </a>
            </dd>
          </div>
        )}

        {entity.registry_phone && (
          <div>
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Telefon</dt>
            <dd className="text-foreground mt-0.5">
              <a
                href={`tel:${entity.registry_phone}`}
                className="text-primary hover:text-primary-light underline underline-offset-2 transition-colors"
              >
                {entity.registry_phone}
              </a>
            </dd>
          </div>
        )}

        {entity.registry_fundadors && (
          <div className="sm:col-span-2">
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Fundadors</dt>
            <dd className="text-foreground mt-0.5">{entity.registry_fundadors}</dd>
          </div>
        )}
      </dl>

      {finalitats && (
        <div className="pt-3 border-t border-white/30">
          <p className="text-foreground-subtle uppercase tracking-[0.15em] text-xs mb-2">Finalitats</p>
          {isLong ? (
            <details className="group">
              <summary className="text-xs text-foreground-muted leading-relaxed cursor-pointer list-none">
                <span>{finalitats.slice(0, 300).trim()}...</span>
                <span className="text-primary hover:text-primary-light ml-1 text-xs uppercase tracking-[0.1em]">
                  Mostra mes
                </span>
              </summary>
              <p className="text-xs text-foreground-muted leading-relaxed mt-2 whitespace-pre-line">
                {finalitats}
              </p>
            </details>
          ) : (
            <p className="text-xs text-foreground-muted leading-relaxed whitespace-pre-line">
              {finalitats}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
