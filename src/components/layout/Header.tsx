"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { SearchAutocomplete } from "@/components/SearchAutocomplete";

const NAV_LINKS = [
  { href: "/subvencions", label: "Subvencions" },
  { href: "/contractes", label: "Contractes" },
  { href: "/pressupostos", label: "Pressupostos" },
  { href: "/carrecs", label: "Càrrecs" },
  { href: "/politics", label: "Partits" },
  { href: "/xarxa", label: "Xarxa" },
  { href: "/metodologia", label: "Metodologia" },
];

export function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const pathname = usePathname();

  function isActive(href: string) {
    if (href.includes("?")) {
      return pathname + (typeof window !== "undefined" ? window.location.search : "") === href;
    }
    return pathname === href;
  }

  return (
    <>
      <header className="sticky top-0 z-50 backdrop-blur-xl bg-white/60 border-b border-white/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-14">
            <Link href="/" className="flex items-center gap-2.5 flex-shrink-0">
              <img src="/logo-mark.svg" alt="" width={28} height={28} className="flex-shrink-0" />
              <div className="flex flex-col">
                <span className="text-primary text-xl tracking-wide font-heading font-semibold leading-tight">
                  Menjòmetre
                </span>
                <span className="hidden sm:block text-[9px] uppercase tracking-[0.15em] text-foreground-subtle leading-tight">
                  El cercador de menjadores
                </span>
              </div>
            </Link>

            {/* Desktop: Search + Nav */}
            <div className="hidden md:flex items-center gap-4 flex-1 justify-end">
              <div className="flex-1 max-w-xs">
                <SearchAutocomplete variant="header" />
              </div>
              <nav className="flex items-center gap-1 shrink-0">
                {NAV_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`px-2.5 py-1.5 text-xs uppercase tracking-[0.08em] rounded-full transition-colors whitespace-nowrap ${
                      isActive(link.href)
                        ? "bg-primary/10 text-primary font-medium"
                        : "text-foreground-muted hover:text-primary hover:bg-white/50"
                    }`}
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>
            </div>

            {/* Mobile: search icon + hamburger */}
            <div className="flex items-center gap-1 md:hidden">
              <button
                onClick={() => setSearchOpen(!searchOpen)}
                className="p-2 text-foreground-muted hover:text-foreground transition-colors"
                aria-label="Cercar"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </button>
              <button
                onClick={() => setMenuOpen(true)}
                className="p-2 -mr-2 text-foreground-muted hover:text-foreground transition-colors"
                aria-label="Obrir menu"
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile search bar */}
      {searchOpen && (
        <div className="md:hidden sticky top-14 z-40 bg-white/80 backdrop-blur-xl border-b border-white/40 px-4 py-2">
          <SearchAutocomplete variant="header" onNavigate={() => setSearchOpen(false)} />
        </div>
      )}

      {/* Mobile overlay */}
      {menuOpen && (
        <div className="fixed inset-0 z-[60] md:hidden">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/30 backdrop-blur-md"
            onClick={() => setMenuOpen(false)}
          />

          {/* Slide-in panel */}
          <div className="absolute right-0 top-0 bottom-0 w-72 max-w-[85vw] bg-white/90 backdrop-blur-xl border-l border-white/50 p-6 flex flex-col animate-slide-in">
            {/* Close button */}
            <button
              onClick={() => setMenuOpen(false)}
              className="self-end p-2 -mr-2 -mt-2 text-foreground-muted hover:text-foreground transition-colors"
              aria-label="Tancar menu"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>

            {/* Logo */}
            <div className="flex items-center gap-2.5 mt-4 mb-8">
              <img src="/logo-mark.svg" alt="" width={28} height={28} />
              <span className="text-primary text-xl tracking-wide font-heading font-semibold">
                Menjòmetre
              </span>
            </div>

            {/* Nav links */}
            <nav className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMenuOpen(false)}
                  className={`px-4 py-3 text-sm rounded-xl transition-colors min-h-[48px] flex items-center ${
                    isActive(link.href)
                      ? "bg-primary/10 text-primary font-medium"
                      : "text-foreground-muted hover:text-foreground hover:bg-white/60"
                  }`}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      )}

      <style jsx>{`
        @keyframes slide-in {
          from {
            transform: translateX(100%);
            opacity: 0;
          }
          to {
            transform: translateX(0);
            opacity: 1;
          }
        }
        .animate-slide-in {
          animation: slide-in 0.25s cubic-bezier(0.4, 0, 0.2, 1);
        }
      `}</style>
    </>
  );
}
