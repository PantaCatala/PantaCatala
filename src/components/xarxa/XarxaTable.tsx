"use client";

import { useState, useMemo, useRef, useCallback } from "react";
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
  party?: string | null;
  is_politician?: boolean;
}

type SortField = "entity_count" | "total_amount";
type SortOrder = "asc" | "desc";

const PARTIES = ["ERC", "PSC", "Junts", "CUP", "PP", "VOX", "Comuns", "Independent"];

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

const PAGE_SIZE = 50;

interface XarxaTableProps {
  initialContacts: ContactRow[];
  totalCount: number;
  maxEntities: number;
  comarques: string[];
}

export function XarxaTable({ initialContacts, totalCount: initialTotal, maxEntities, comarques }: XarxaTableProps) {
  const [contacts, setContacts] = useState<ContactRow[]>(initialContacts);
  const [totalCount, setTotalCount] = useState(initialTotal);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [sortField, setSortField] = useState<SortField>("total_amount");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Filter state
  const [showFilters, setShowFilters] = useState(false);
  const [filterPolitician, setFilterPolitician] = useState("");
  const [filterParty, setFilterParty] = useState("");
  const [filterSource, setFilterSource] = useState("");
  const [filterMinEntities, setFilterMinEntities] = useState("2");
  const [filterComarca, setFilterComarca] = useState("");

  const activeFilterCount = [filterPolitician, filterParty, filterSource, filterMinEntities !== "2" ? filterMinEntities : "", filterComarca].filter(Boolean).length;

  // Use refs so fetch always reads latest filter values (avoids stale closure)
  const filterRef = useRef({ politician: "", party: "", source: "", minEntities: "2", comarca: "" });
  const searchRef = useRef("");

  const doFetch = useCallback(async (offset: number, append: boolean) => {
    setLoading(true);
    try {
      const f = filterRef.current;
      const params = new URLSearchParams({ offset: String(offset), limit: String(PAGE_SIZE) });
      if (searchRef.current) params.set("search", searchRef.current);
      if (f.politician) params.set("is_politician", f.politician);
      if (f.party) params.set("party", f.party);
      if (f.source) params.set("source", f.source);
      if (f.minEntities !== "2") params.set("min_entities", f.minEntities);
      if (f.comarca) params.set("comarca", f.comarca);
      const res = await fetch(`/api/xarxa/contacts?${params}`);
      if (!res.ok) return;
      const json = await res.json();
      setContacts(prev => append ? [...prev, ...json.contacts] : json.contacts);
      setTotalCount(json.total_count);
    } finally {
      setLoading(false);
    }
  }, []);

  function handleSearch(value: string) {
    setSearch(value);
    searchRef.current = value;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => doFetch(0, false), 300);
  }

  function handleFilterChange(key: keyof typeof filterRef.current, value: string) {
    filterRef.current[key] = value;
    if (key === "politician") setFilterPolitician(value);
    if (key === "party") setFilterParty(value);
    if (key === "source") setFilterSource(value);
    if (key === "minEntities") setFilterMinEntities(value);
    if (key === "comarca") setFilterComarca(value);
    doFetch(0, false);
  }

  function handleLoadMore() {
    doFetch(contacts.length, true);
  }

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

  const hasMore = contacts.length < totalCount;

  const selectClass = "px-3 py-2 text-xs bg-white/10 border border-white/20 rounded-lg text-foreground focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors min-h-[44px] w-full appearance-none";

  return (
    <div>
      {/* Search + Filter toggle */}
      <div className="mb-4 space-y-2">
        <div className="flex items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="Cerca per nom de persona..."
            className="flex-1 sm:w-80 sm:flex-none px-4 py-2.5 text-sm bg-white/10 border border-white/20 rounded-lg text-foreground placeholder:text-foreground-subtle/60 focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors"
          />
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`shrink-0 px-3 py-2.5 text-xs border rounded-lg transition-colors min-h-[44px] ${
              activeFilterCount > 0
                ? "border-primary/40 text-primary bg-primary/5"
                : "border-white/20 text-foreground-subtle hover:text-foreground"
            }`}
          >
            Filtres{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""} {showFilters ? "▲" : "▼"}
          </button>
        </div>

        {/* Filter panel */}
        {showFilters && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-3 bg-white/5 border border-white/10 rounded-lg">
            <select
              value={filterPolitician}
              onChange={(e) => handleFilterChange("politician", e.target.value)}
              className={selectClass}
            >
              <option value="">Tots</option>
              <option value="true">Càrrecs electes</option>
              <option value="false">No electes</option>
            </select>

            <select
              value={filterParty}
              onChange={(e) => handleFilterChange("party", e.target.value)}
              className={selectClass}
            >
              <option value="">Tots els partits</option>
              {PARTIES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>

            <select
              value={filterSource}
              onChange={(e) => handleFilterChange("source", e.target.value)}
              className={selectClass}
            >
              <option value="">Totes les fonts</option>
              <option value="decision_makers">RAISC</option>
              <option value="borme">BORME</option>
              <option value="electes_locals">Electes</option>
            </select>

            <select
              value={filterMinEntities}
              onChange={(e) => handleFilterChange("minEntities", e.target.value)}
              className={selectClass}
            >
              <option value="2">2+ entitats</option>
              <option value="5">5+ entitats</option>
              <option value="10">10+ entitats</option>
              <option value="20">20+ entitats</option>
            </select>

            <select
              value={filterComarca}
              onChange={(e) => handleFilterChange("comarca", e.target.value)}
              className={selectClass}
            >
              <option value="">Totes les comarques</option>
              {comarques.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        )}
      </div>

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
                    {contact.is_politician && contact.party && (
                      <span className="text-[9px] text-foreground-subtle/60 ml-1.5 border border-foreground-subtle/20 px-1 py-0.5 rounded-sm">
                        {contact.party}
                      </span>
                    )}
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
                {contact.is_politician && contact.party && (
                  <span className="text-[9px] text-foreground-subtle/60 border border-foreground-subtle/20 px-1 py-0.5 rounded-sm shrink-0">
                    {contact.party}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between text-xs text-foreground-muted">
                <span>{contact.entity_count} entitats vinculades</span>
                <span className="tabular-nums font-medium">{formatEuros(contact.total_amount)}</span>
              </div>
            </div>
          ))}
        </div>

        {sorted.length === 0 && (
          <div className="py-12 text-center text-foreground-subtle text-sm">
            Cap resultat amb els filtres seleccionats.
          </div>
        )}
      </div>

      {/* Footer: count + load more */}
      <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <p className="text-xs text-foreground-subtle tabular-nums">
          Mostrant {contacts.length.toLocaleString("ca-ES")} de {totalCount.toLocaleString("ca-ES")} contactes
        </p>
        {hasMore && (
          <button
            onClick={handleLoadMore}
            disabled={loading}
            className="w-full sm:w-auto px-6 py-2.5 text-sm font-medium bg-primary/15 text-primary border border-primary/30 rounded-lg hover:bg-primary/25 active:bg-primary/35 transition-colors disabled:opacity-50 disabled:cursor-not-allowed min-h-[44px]"
          >
            {loading ? "Carregant…" : "Mostrar més"}
          </button>
        )}
      </div>
    </div>
  );
}
