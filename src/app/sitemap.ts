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
  { url: "/suggeriments", priority: 0.3, changeFrequency: "yearly" as const },
];

export async function generateSitemaps() {
  try {
    const supabase = createServerClient();
    const { count, error } = await supabase
      .from("entities")
      .select("id", { count: "exact", head: true })
      .gt("total_grants", 0);

    if (error) {
      console.error("Sitemap generateSitemaps error:", error.message);
      return [{ id: 0 }];
    }

    const totalEntities = count ?? 0;
    const totalSitemaps = Math.max(1, Math.ceil((totalEntities + STATIC_PAGES.length) / URLS_PER_SITEMAP));

    return Array.from({ length: totalSitemaps }, (_, i) => ({ id: i }));
  } catch (err) {
    console.error("Sitemap generateSitemaps exception:", err);
    return [{ id: 0 }];
  }
}

export default async function sitemap({ id }: { id: number }): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [];
  const now = new Date();

  // Always include static pages in sitemap 0
  if (id === 0) {
    for (const page of STATIC_PAGES) {
      entries.push({
        url: `https://menjometre.cat${page.url}`,
        lastModified: now,
        changeFrequency: page.changeFrequency,
        priority: page.priority,
      });
    }
  }

  try {
    const supabase = createServerClient();

    // Get last sync date for lastModified
    const { data: lastSync } = await supabase
      .from("data_sync_log")
      .select("completed_at")
      .eq("status", "completed")
      .order("completed_at", { ascending: false })
      .limit(1);

    const lastModified = lastSync?.[0]?.completed_at
      ? new Date(lastSync[0].completed_at)
      : now;

    // Calculate offset for this sitemap chunk
    const staticCount = id === 0 ? STATIC_PAGES.length : 0;
    const entityLimit = URLS_PER_SITEMAP - staticCount;
    const entityOffset = id === 0 ? 0 : (id * URLS_PER_SITEMAP - STATIC_PAGES.length);

    // Cursor-based pagination to avoid PostgREST 1000-row limit
    let fetched = 0;
    let lastId = "";
    const batchSize = 1000;

    // Skip to the right offset using ordered pagination
    if (entityOffset > 0) {
      // Fetch just the ID at the offset position to get our cursor start
      const { data: offsetRow } = await supabase
        .from("entities")
        .select("id")
        .gt("total_grants", 0)
        .order("id", { ascending: true })
        .range(entityOffset - 1, entityOffset - 1);

      if (!offsetRow || offsetRow.length === 0) return entries;
      lastId = offsetRow[0].id;
    }

    while (fetched < entityLimit) {
      const remaining = entityLimit - fetched;
      const limit = Math.min(batchSize, remaining);

      let query = supabase
        .from("entities")
        .select("id, slug")
        .gt("total_grants", 0)
        .order("id", { ascending: true })
        .limit(limit);

      if (lastId) {
        query = query.gt("id", lastId);
      }

      const { data: batch, error } = await query;

      if (error) {
        console.error("Sitemap entity fetch error:", error.message);
        break;
      }

      if (!batch || batch.length === 0) break;

      for (const entity of batch) {
        entries.push({
          url: `https://menjometre.cat/entitat/${entity.slug.toLowerCase()}`,
          lastModified,
          changeFrequency: "weekly",
          priority: 0.6,
        });
      }

      lastId = batch[batch.length - 1].id;
      fetched += batch.length;

      if (batch.length < limit) break;
    }
  } catch (err) {
    console.error("Sitemap entity generation exception:", err);
    // Static pages are already added above, so we return what we have
  }

  return entries;
}
