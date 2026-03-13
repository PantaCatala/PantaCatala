import type { Entity } from "@/types";

interface EntityContactProps {
  entity: Entity;
}

const CONFIDENCE_COLORS: Record<string, string> = {
  high: "bg-green-800/30 text-green-300 border-green-700/50",
  medium: "bg-yellow-800/30 text-yellow-300 border-yellow-700/50",
  low: "bg-red-800/30 text-red-300 border-red-700/50",
};

export function EntityContact({ entity }: EntityContactProps) {
  const hasData = entity.website || entity.email || entity.phone ||
    entity.org_type || entity.org_description || entity.member_count ||
    entity.classification_general || entity.registration_date;

  if (!hasData) return null;

  const confidence = entity.enrichment_match_confidence || "medium";
  const confidenceClass = CONFIDENCE_COLORS[confidence] || CONFIDENCE_COLORS.medium;

  return (
    <div className="card-dossier grain p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg" style={{ fontFamily: "var(--font-heading)" }}>
          Contacte i dades de l&apos;entitat
        </h3>
        <span className={`text-xs uppercase tracking-[0.15em] px-2 py-0.5 border ${confidenceClass}`}>
          Font: Org Database
        </span>
      </div>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-xs">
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
        {entity.email && (
          <div>
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Email</dt>
            <dd className="text-foreground mt-0.5">
              <a href={`mailto:${entity.email}`} className="text-primary hover:text-primary-light underline underline-offset-2 transition-colors">
                {entity.email}
              </a>
            </dd>
          </div>
        )}
        {entity.phone && (
          <div>
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Telefon</dt>
            <dd className="text-foreground mt-0.5">
              <a href={`tel:${entity.phone}`} className="text-primary hover:text-primary-light underline underline-offset-2 transition-colors">
                {entity.phone}
              </a>
            </dd>
          </div>
        )}
        {entity.org_type && (
          <div>
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Tipus d&apos;organitzacio</dt>
            <dd className="text-foreground mt-0.5">{entity.org_type}</dd>
          </div>
        )}
        {entity.org_description && (
          <div className="sm:col-span-2">
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Descripcio</dt>
            <dd className="text-foreground mt-0.5">{entity.org_description}</dd>
          </div>
        )}
        {entity.member_count != null && entity.member_count > 0 && (
          <div>
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Membres</dt>
            <dd className="text-foreground mt-0.5">{entity.member_count.toLocaleString("ca-ES")}</dd>
          </div>
        )}
        {entity.classification_general && (
          <div>
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Classificacio</dt>
            <dd className="text-foreground mt-0.5">
              {entity.classification_general}
              {entity.classification_specific && ` — ${entity.classification_specific}`}
            </dd>
          </div>
        )}
        {entity.registration_date && (
          <div>
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">Data registre</dt>
            <dd className="text-foreground mt-0.5">{entity.registration_date}</dd>
          </div>
        )}
        {entity.linkedin_url && (
          <div>
            <dt className="text-foreground-subtle uppercase tracking-[0.15em]">LinkedIn</dt>
            <dd className="text-foreground mt-0.5">
              <a
                href={entity.linkedin_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:text-primary-light underline underline-offset-2 transition-colors"
              >
                Perfil LinkedIn
              </a>
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}
