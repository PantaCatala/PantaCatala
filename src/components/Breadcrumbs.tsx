import Link from "next/link";

interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface BreadcrumbsProps {
  items: BreadcrumbItem[];
}

export default function Breadcrumbs({ items }: BreadcrumbsProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.label,
      ...(item.href ? { item: `https://menjometre.cat${item.href}` } : {}),
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <nav aria-label="Breadcrumb" className="glass-pill flex items-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs uppercase tracking-wide max-w-full overflow-hidden w-fit">
        {items.map((item, i) => {
          const isLast = i === items.length - 1;
          return (
            <span key={i} className={`inline-flex items-center gap-1.5 shrink-0 ${isLast ? "shrink min-w-0" : ""}`}>
              {i > 0 && (
                <span className="text-foreground-subtle/50 select-none shrink-0" aria-hidden="true">
                  ›
                </span>
              )}
              {item.href && !isLast ? (
                <Link
                  href={item.href}
                  className="text-foreground-subtle hover:text-foreground transition-colors whitespace-nowrap"
                >
                  {item.label}
                </Link>
              ) : (
                <span className="text-foreground font-medium truncate" aria-current="page">
                  {item.label}
                </span>
              )}
            </span>
          );
        })}
      </nav>
    </>
  );
}
