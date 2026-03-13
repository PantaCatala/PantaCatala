import type { SodaRecord } from "@/types";

// Public dataset: Concessions MRR (beneficiary-level grants)
const SODA_ENDPOINT =
  "https://analisi.transparenciacatalunya.cat/resource/5ecc-5xv6.json";

const DEFAULT_BATCH_SIZE = 50_000;
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 2_000;

interface SodaQueryOptions {
  select?: string;
  where?: string;
  group?: string;
  order?: string;
  limit?: number;
  offset?: number;
}

function buildUrl(options: SodaQueryOptions): string {
  const params = new URLSearchParams();
  if (options.select) params.set("$select", options.select);
  if (options.where) params.set("$where", options.where);
  if (options.group) params.set("$group", options.group);
  if (options.order) params.set("$order", options.order);
  if (options.limit) params.set("$limit", String(options.limit));
  if (options.offset) params.set("$offset", String(options.offset));
  return `${SODA_ENDPOINT}?${params.toString()}`;
}

async function fetchWithRetry(url: string, retries = MAX_RETRIES): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  const appToken = process.env.SODA_APP_TOKEN;
  if (appToken) {
    headers["X-App-Token"] = appToken;
  }

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers });

      if (res.ok) return res;

      if (res.status === 429 || res.status >= 500) {
        if (attempt < retries) {
          const delay = BASE_DELAY_MS * Math.pow(2, attempt);
          console.warn(
            `SODA API returned ${res.status}, retrying in ${delay}ms (attempt ${attempt + 1}/${retries})`
          );
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
      }

      throw new Error(`SODA API error: ${res.status} ${res.statusText}`);
    } catch (err) {
      if (attempt < retries && (err as Error).message?.includes("fetch")) {
        const delay = BASE_DELAY_MS * Math.pow(2, attempt);
        console.warn(`Network error, retrying in ${delay}ms...`);
        await new Promise((r) => setTimeout(r, delay));
        continue;
      }
      throw err;
    }
  }

  throw new Error("SODA API: max retries exceeded");
}

export async function fetchBatch(
  offset: number,
  batchSize = DEFAULT_BATCH_SIZE
): Promise<SodaRecord[]> {
  const url = buildUrl({
    limit: batchSize,
    offset,
    where: `total_ajuts > '0'`,
    order: ":id",
  });

  const res = await fetchWithRetry(url);
  return res.json();
}

export async function fetchCount(): Promise<number> {
  const url = buildUrl({
    select: "count(*) as total",
    where: `total_ajuts > '0'`,
  });

  const res = await fetchWithRetry(url);
  const data = await res.json();
  return parseInt(data[0]?.total ?? "0", 10);
}

export async function fetchTopEntitiesAggregated(
  limit = 100
): Promise<{ name: string; total: string }[]> {
  const url = buildUrl({
    select:
      "entitat_benefici_ria as name, sum(total_ajuts) as total",
    group: "entitat_benefici_ria",
    order: "total DESC",
    limit,
  });

  const res = await fetchWithRetry(url);
  return res.json();
}

export async function fetchSample(limit = 10): Promise<SodaRecord[]> {
  const url = buildUrl({
    limit,
    where: `total_ajuts > '0'`,
  });

  const res = await fetchWithRetry(url);
  return res.json();
}

export { DEFAULT_BATCH_SIZE, SODA_ENDPOINT };
