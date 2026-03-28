"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { formatEuros } from "@/lib/utils";

interface SearchResult {
  type: "entity" | "person" | "politician";
  identifier: string;
  name: string;
  cif: string | null;
  total_amount: number | null;
  municipality: string | null;
  entity_count: number | null;
  party: string | null;
  role: string | null;
  is_active: boolean | null;
}

interface SearchAutocompleteProps {
  variant?: "default" | "header";
  onNavigate?: () => void;
}

export function SearchAutocomplete({ variant = "default", onNavigate }: SearchAutocompleteProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const router = useRouter();

  const search = useCallback(async (q: string) => {
    abortRef.current?.abort();
    if (q.length < 2) {
      setResults([]);
      setOpen(false);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
      });
      if (!res.ok) return;
      const data: SearchResult[] = await res.json();
      setResults(data);
      setOpen(data.length > 0);
      setActiveIndex(-1);
    } catch {
      // aborted or network error
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => search(query), 200);
    return () => clearTimeout(timer);
  }, [query, search]);

  // Close on click outside
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  function navigate(result: SearchResult) {
    setOpen(false);
    setQuery("");
    onNavigate?.();
    if (result.type === "politician") {
      router.push(`/politica/representant/${result.identifier}`);
    } else if (result.type === "person") {
      router.push(`/xarxa/persona/${encodeURIComponent(result.identifier)}`);
    } else {
      router.push(`/entitat/${encodeURIComponent(result.identifier)}`);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!open) {
      if (e.key === "Enter") {
        e.preventDefault();
        if (query.trim()) router.push(`/subvencions?q=${encodeURIComponent(query.trim())}`);
      }
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActiveIndex((i) => Math.min(i + 1, results.length - 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActiveIndex((i) => Math.max(i - 1, -1));
        break;
      case "Enter":
        e.preventDefault();
        if (activeIndex >= 0 && results[activeIndex]) {
          navigate(results[activeIndex]);
        } else if (query.trim()) {
          router.push(`/subvencions?q=${encodeURIComponent(query.trim())}`);
          setOpen(false);
        }
        break;
      case "Escape":
        setOpen(false);
        break;
    }
  }

  const isHeader = variant === "header";

  return (
    <div ref={containerRef} className={`relative ${isHeader ? "w-full max-w-[220px] lg:max-w-xs" : "max-w-lg"}`}>
      <div className="flex">
        <div className="relative flex-1">
          <svg
            className={`absolute left-3 top-1/2 -translate-y-1/2 text-foreground-subtle pointer-events-none ${isHeader ? "w-3.5 h-3.5" : "hidden"}`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => results.length > 0 && setOpen(true)}
            onKeyDown={handleKeyDown}
            placeholder={isHeader ? "Cerca entitats, càrrecs, persones..." : "Cerca entitats, càrrecs públics, persones relacionades..."}
            className={`flex-1 w-full glass-input text-foreground placeholder:text-foreground-subtle ${
              isHeader
                ? "pl-9 pr-3 py-1.5 text-xs rounded-lg"
                : "px-4 py-3 text-sm rounded-r-none"
            }`}
            autoComplete="off"
            role="combobox"
            aria-expanded={open}
            aria-autocomplete="list"
            aria-controls="search-results"
          />
        </div>
        {!isHeader && (
          <button
            type="button"
            onClick={() => {
              if (query.trim()) {
                router.push(`/subvencions?q=${encodeURIComponent(query.trim())}`);
                setOpen(false);
              }
            }}
            className="bg-primary hover:bg-primary-light text-white text-xs uppercase tracking-[0.15em] font-semibold px-6 py-3 rounded-r-xl transition-colors"
          >
            Cercar
          </button>
        )}
      </div>

      {open && (
        <ul
          id="search-results"
          role="listbox"
          className={`absolute z-50 top-full mt-1 bg-white rounded-xl overflow-hidden shadow-lg ring-1 ring-black/5 max-h-[400px] overflow-y-auto ${isHeader ? "left-0 right-0 md:left-auto md:right-0 md:w-[min(520px,90vw)]" : "left-0 right-0"}`}
        >
          {results.map((result, i) => (
            <li
              key={`${result.type}-${result.identifier}`}
              role="option"
              aria-selected={i === activeIndex}
              className={`px-4 py-3 cursor-pointer transition-colors border-b border-gray-100 last:border-0 ${
                i === activeIndex ? "bg-primary/10" : "hover:bg-gray-50"
              }`}
              onMouseEnter={() => setActiveIndex(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                navigate(result);
              }}
            >
              {result.type === "politician" ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 flex items-center gap-2">
                    <svg className="w-3.5 h-3.5 text-foreground-subtle shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                      <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
                    </svg>
                    <div className="min-w-0">
                      <p className="text-sm truncate">{result.name}</p>
                      <p className="text-xs text-foreground-subtle mt-0.5">
                        {result.role && <span>{result.role}</span>}
                        {result.role && result.party && " · "}
                        {result.party && <span>{result.party}</span>}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] uppercase tracking-wider text-foreground-subtle whitespace-nowrap px-1.5 py-0.5 rounded bg-gray-100">
                    Política
                  </span>
                </div>
              ) : result.type === "person" ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 flex items-center gap-2">
                    <svg className="w-3.5 h-3.5 text-foreground-subtle shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                    <div className="min-w-0">
                      <p className="text-sm truncate">{result.name}</p>
                      <p className="text-xs text-foreground-subtle mt-0.5">
                        {result.entity_count} entitat{result.entity_count !== 1 ? "s" : ""} connectad{result.entity_count !== 1 ? "es" : "a"}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] uppercase tracking-wider text-foreground-subtle whitespace-nowrap px-1.5 py-0.5 rounded bg-gray-100">
                    Xarxa
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm truncate">{result.name}</p>
                    <p className="text-xs text-foreground-subtle mt-0.5">
                      {result.cif && <span className="tabular-nums">{result.cif}</span>}
                      {result.cif && result.municipality && " · "}
                      {result.municipality}
                    </p>
                  </div>
                  <span className="text-xs tabular-nums text-primary font-semibold whitespace-nowrap">
                    {result.total_amount ? formatEuros(result.total_amount) : ""}
                  </span>
                </div>
              )}
            </li>
          ))}
          <li className="px-4 py-2 text-center">
            <button
              type="button"
              className="text-xs uppercase tracking-[0.15em] text-foreground-subtle hover:text-primary transition-colors"
              onMouseDown={(e) => {
                e.preventDefault();
                router.push(`/subvencions?q=${encodeURIComponent(query.trim())}`);
                setOpen(false);
              }}
            >
              Veure tots els resultats →
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
