"use client";

import { useState } from "react";
import Link from "next/link";
import type { BormeAdminSpan } from "@/types";

interface BormeGovernanceProps {
  admins: BormeAdminSpan[];
  entityIdentifier: string;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("ca-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/** Normalize name to match entity_connections.detail format (uppercase, no diacritics, letters+spaces) */
function normalizeName(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z ]/g, "")
    .trim()
    .replace(/\s+/g, " ");
}

function personHref(name: string): string {
  return `/xarxa/persona/${encodeURIComponent(normalizeName(name))}`;
}

function AdminTable({ admins, showActive }: { admins: BormeAdminSpan[]; showActive?: boolean }) {
  return (
    <>
      {/* Desktop table */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-foreground-subtle uppercase tracking-[0.1em] border-b border-white/30">
              <th className="pb-2 pr-4">Nom</th>
              <th className="pb-2 pr-4">Càrrec</th>
              <th className="pb-2 pr-4">Data inici</th>
              <th className="pb-2 pr-4">Data fi</th>
              <th className="pb-2 pr-4">Font</th>
              {showActive && <th className="pb-2 w-8"></th>}
            </tr>
          </thead>
          <tbody>
            {admins.map((admin, i) => (
              <tr
                key={`${admin.person_name}-${admin.relation_type}-${i}`}
                className="border-b border-white/20 last:border-0"
              >
                <td className="py-2.5 pr-4">
                  <Link
                    href={personHref(admin.person_name)}
                    className="text-primary hover:text-primary-light"
                  >
                    {admin.person_name_display || admin.person_name}
                  </Link>
                </td>
                <td className="py-2.5 pr-4 text-foreground-muted">
                  {admin.relation_type}
                </td>
                <td className="py-2.5 pr-4 text-foreground-muted tabular-nums">
                  {formatDate(admin.date_start)}
                </td>
                <td className="py-2.5 pr-4 text-foreground-muted tabular-nums">
                  {formatDate(admin.date_end)}
                </td>
                <td className="py-2.5 pr-4 text-foreground-muted text-[11px]">
                  {admin.source_borme_id ?? "-"}
                </td>
                {showActive && (
                  <td className="py-2.5 text-center">
                    {admin.is_active && (
                      <span
                        className="inline-block w-2 h-2 rounded-full bg-emerald-400"
                        title="Actiu"
                      />
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked cards */}
      <div className="sm:hidden space-y-3">
        {admins.map((admin, i) => (
          <div
            key={`${admin.person_name}-${admin.relation_type}-${i}`}
            className="glass-subtle p-3 space-y-1.5"
          >
            <div className="flex justify-between items-baseline">
              <Link
                href={personHref(admin.person_name)}
                className="text-sm text-primary hover:text-primary-light font-medium"
              >
                {admin.person_name_display || admin.person_name}
              </Link>
              {admin.is_active && (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-400" />
                  Actiu
                </span>
              )}
            </div>
            <p className="text-xs text-foreground-muted">{admin.relation_type}</p>
            <div className="flex gap-4 text-[11px] text-foreground-subtle tabular-nums">
              <span>Inici: {formatDate(admin.date_start)}</span>
              <span>Fi: {formatDate(admin.date_end)}</span>
            </div>
            {admin.source_borme_id && (
              <p className="text-[11px] text-foreground-subtle">
                Font: {admin.source_borme_id}
              </p>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

export default function BormeGovernance({ admins, entityIdentifier }: BormeGovernanceProps) {
  const activeAdmins = admins.filter((a) => a.is_active);
  const historicalAdmins = admins.filter((a) => !a.is_active);
  const hasActive = activeAdmins.length > 0;

  const [expanded, setExpanded] = useState(hasActive);

  if (admins.length === 0) return null;

  return (
    <div className="glass p-6 glass-in">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between"
      >
        <h3 className="text-lg font-heading">
          Govern corporatiu (BORME)
          <span className="text-xs text-foreground-subtle ml-2 font-normal">
            ({admins.length.toLocaleString("ca-ES")} càrrecs)
          </span>
        </h3>
        <span className="text-xs text-primary">
          {expanded ? "Amaga" : "Mostra"}
        </span>
      </button>

      {expanded && (
        <div className="mt-4 space-y-6">
          {/* Active admins */}
          {activeAdmins.length > 0 && (
            <div>
              <h4 className="text-sm font-heading text-foreground-muted mb-3 flex items-center gap-2">
                <span className="inline-block w-2 h-2 rounded-full bg-emerald-400" />
                Càrrecs actius
                <span className="text-[11px] text-foreground-subtle font-normal">
                  ({activeAdmins.length})
                </span>
              </h4>
              <AdminTable admins={activeAdmins} showActive />
            </div>
          )}

          {/* Historical admins */}
          {historicalAdmins.length > 0 && (
            <div>
              <h4 className="text-sm font-heading text-foreground-muted mb-3">
                Càrrecs històrics
                <span className="text-[11px] text-foreground-subtle font-normal ml-2">
                  ({historicalAdmins.length})
                </span>
              </h4>
              <AdminTable admins={historicalAdmins} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
