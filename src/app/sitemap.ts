import type { MetadataRoute } from "next";
import { createServerClient } from "@/lib/supabase/server";

const URLS_PER_SITEMAP = 50000;

const STATIC_PAGES = [
  { url: "/", priority: 1.0, changeFrequency: "daily" as const },
  { url: "/subvencions", priority: 0.9, changeFrequency: "daily" as const },
  { url: "/contractes", priority: 0.9, changeFrequency: "daily" as const },
  { url: "/metodologia", priority: 0.5, changeFrequency: "monthly" as const },
  { url: "/avis-legal", priority: 0.3, changeFrequency: "yearly" as const },
  { url: "/xarxa", priority: 0.5, changeFrequency: "weekly" as const },
];

export async function generateSitemaps() {
  const supabase = createServerClient();
  const { count } = await supabase
    .from("entities")
    .select("id", { count: "exact", head: true })
    .gt("total_grants", 0);

  const totalEntities = count ?? 0;
  const totalSitemaps = Math.max(1, Math.ceil((totalEntities + STATIC_PAGES.length) / URLS_PER_SITEMAP));

  return Array.from({ length: totalSitemaps }, (_, i) => ({ id: i }));
}

export default async function sitemap({ id }: { id: number }): Promise<MetadataRoute.Sitemap> {
  const supabase = createServerClient();

  const { data: lastSync } = await supabase
    .from("data_sync_log")
    .select("completed_at")
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(1);

  const lastModified = lastSync?.[0]?.completed_at
    ? new Date(lastSync[0].completed_at)
    : new Date();

  const entries: MetadataRoute.Sitemap = [];

  if (id === 0) {
    for (const page of STATIC_PAGES) {
      entries.push({
        url: `https://menjometre.cat${page.url}`,
        lastModified,
        changeFrequency: page.changeFrequency,
        priority: page.priority,
      });
    }
  }

  const staticCount = id === 0 ? STATIC_PAGES.length : 0;
  const entityLimit = URLS_PER_SITEMAP - staticCount;
  const entityOffset = id === 0 ? 0 : (id * URLS_PER_SITEMAP - STATIC_PAGES.length);

  const { data: entities } = await supabase
    .from("entities")
    .select("slug, cif")
    .gt("total_grants", 0)
    .order("id", { ascending: true })
    .range(entityOffset, entityOffset + entityLimit - 1);

  for (const entity of entities ?? []) {
    const identifier = entity.cif || entity.slug;
    entries.push({
      url: `https://menjometre.cat/entitat/${identifier}`,
      lastModified,
      changeFrequency: "weekly",
      priority: 0.6,
    });
  }

  return entries;
}
