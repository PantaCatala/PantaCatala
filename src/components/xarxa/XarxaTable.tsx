"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { formatEuros } from "@/lib/utils";

interface ContactRow {
  person_name: string;
  entity_count: number;
  total_connections: number;
  max_strength: number;
  total_amount: number;
  entity_slugs: string[];
  entity_names: string[];
}

type SortField = "entity_count" | "total_amount";
type SortOrder = "asc" | "desc";

function StrengthDots({ count, max }: { count: number; max: number }) {
  return (
    <div className="flex gap-0.5 justify-center" title={`${count} entitats vinculades`}>
      {Array.from({ length: max }, (_, i) => (
        <div
          key={i}
          className={`w-2 h-2 rounded-full ${
            i < count ? "bg-primary" : "bg-black/10"
          }`}
        />
      ))}
    </div>
  );
}

function SortIcon({ active, order }: { active: boolean; order: SortOrder }) {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`inline-block ml-1 transition-transform ${active ? "text-primary" : "text-foreground-subtle/50"} ${active && order === "asc" ? "rotate-180" : ""}`}
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

interface XarxaTableProps {
  contacts: ContactRow[];
  maxEntities: number;
}

export function XarxaTable({ contacts, maxEntities }: XarxaTableProps) {
  const [sortField, setSortField] = useState<SortField>("total_amount");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");

  const sorted = useMemo(() => {
    return [...contacts].sort((a, b) => {
      const diff = a[sortField] - b[sortField];
      return sortOrder === "desc" ? -diff : diff;
    });
  }, [contacts, sortField, sortOrder]);

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortOrder((o) => (o === "desc" ? "asc" : "desc"));
    } else {
      setSortField(field);
      setSortOrder("desc");
    }
  }

  return (
    <div className="glass overflow-hidden">
      {/* Desktop table */}
      <div className="hidden sm:block">
        <table className="w-full text-xs">
          <thead>
            <tr className="glass-subtle text-foreground-subtle uppercase tracking-[0.1em] text-left">
              <th className="px-4 py-3 w-10">#</th>
              <th className="px-4 py-3">Persona</th>
              <th
                className="px-4 py-3 text-center cursor-pointer select-none hover:text-foreground transition-colors"
                onClick={() => toggleSort("entity_count")}
              >
                Entitats
                <SortIcon active={sortField === "entity_count"} order={sortOrder} />
              </th>
              <th
                className="px-4 py-3 text-right cursor-pointer select-none hover:text-foreground transition-colors"
                onClick={() => toggleSort("total_amount")}
              >
                Import associat
                <SortIcon active={sortField === "total_amount"} order={sortOrder} />
              </th>
              <th className="px-4 py-3">Vinculacions</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((contact, index) => (
              <tr
                key={contact.person_name}
                className="border-t border-white/20 hover:bg-white/30 transition-colors group"
              >
                <td className="px-4 py-3 text-foreground-subtle tabular-nums">
                  {index + 1}
                </td>
                <td className="px-4 py-3 font-medium">
                  <Link
                    href={`/xarxa/persona/${encodeURIComponent(contact.person_name)}`}
                    className="text-primary hover:text-primary-light underline underline-offset-2 transition-colors"
                  >
                    {contact.person_name}
                  </Link>
                </td>
                <td className="px-4 py-3 text-center">
                  <StrengthDots count={contact.entity_count} max={maxEntities} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-foreground-muted">
                  {formatEuros(contact.total_amount)}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                    {contact.entity_slugs.map((slug, i) => (
                      <Link
                        key={slug}
                        href={`/entitat/${encodeURIComponent(slug.toLowerCase())}`}
                        className="text-[11px] text-foreground-subtle hover:text-primary transition-colors truncate max-w-32"
                        title={contact.entity_names[i]}
                      >
                        {contact.entity_names[i]}
                      </Link>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="sm:hidden divide-y divide-white/20">
        {sorted.map((contact, index) => (
          <div key={contact.person_name} className="p-4 space-y-1.5">
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="text-foreground-subtle tabular-nums text-xs shrink-0">
                {index + 1}.
              </span>
              <Link
                href={`/xarxa/persona/${encodeURIComponent(contact.person_name)}`}
                className="text-sm font-medium text-primary hover:text-primary-light underline underline-offset-2 transition-colors truncate"
              >
                {contact.person_name}
              </Link>
            </div>
            <div className="flex items-center justify-between text-xs text-foreground-muted">
              <span>{contact.entity_count} entitats vinculades</span>
              <span className="tabular-nums font-medium">{formatEuros(contact.total_amount)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
