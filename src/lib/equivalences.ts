export interface Equivalence {
  key: string;
  label: string;
  icon: string;
  annualCost: number;
  unit: "salary" | "equipment" | "service" | "capital" | "infra";
  tier: "personal" | "professional" | "infrastructure";
  source: string;
}

export const EQUIVALENCES: Equivalence[] = [
  // Personal tier
  { key: "t_jove", label: "Abonaments T-jove anuals", icon: "🚌", annualCost: 176, unit: "service", tier: "personal", source: "ATM, 44€/trimestre × 4" },
  { key: "textbooks", label: "Lots de llibres de text", icon: "📚", annualCost: 300, unit: "service", tier: "personal", source: "Mitjana editorials 2024-2025" },
  { key: "school_lunches", label: "Menjadors escolars/any (per nen)", icon: "🍽️", annualCost: 1_320, unit: "service", tier: "personal", source: "DOGC, 7.54€/dia × 175 dies lectius" },
  { key: "scholarships", label: "Beques universitàries/any", icon: "🎓", annualCost: 6_000, unit: "service", tier: "personal", source: "Beca general MEC completa amb component de residència (~6.4K)" },
  { key: "daycare", label: "Places llar d'infants/any", icon: "👶", annualCost: 9_000, unit: "service", tier: "personal", source: "Ajuntament BCN, preu públic 2024-2025" },

  // Professional tier
  { key: "eldercare", label: "Places de residència/any", icon: "🏠", annualCost: 24_000, unit: "service", tier: "professional", source: "Preu públic referència Generalitat: 2.002 EUR/mes" },
  { key: "nurses", label: "Infermers/any", icon: "💉", annualCost: 35_000, unit: "salary", tier: "professional", source: "III Acord ICS 2024 — mínim 35K brut/any per DUI" },
  { key: "teachers", label: "Mestres d'escola/any", icon: "👩‍🏫", annualCost: 42_000, unit: "salary", tier: "professional", source: "Dept. Educació 2024, brut + SS inclosa" },
  { key: "mossos", label: "Mossos d'Esquadra/any", icon: "👮", annualCost: 45_000, unit: "salary", tier: "professional", source: "Pressupostos Generalitat 2024, brut + SS" },
  { key: "bombers", label: "Bombers/any", icon: "🧑‍🚒", annualCost: 48_000, unit: "salary", tier: "professional", source: "Pressupostos Generalitat 2024, brut + SS" },
  { key: "doctors", label: "Metges/any", icon: "🩺", annualCost: 55_000, unit: "salary", tier: "professional", source: "Llibre de Retribucions ICS 2024 — rang 48-60K" },

  // Infrastructure tier
  { key: "solar", label: "Instal·lacions solars (30kWp)", icon: "☀️", annualCost: 45_000, unit: "infra", tier: "infrastructure", source: "ICAEN, 30kWp a 1.500€/kWp" },
  { key: "playground", label: "Parcs infantils nous", icon: "🛝", annualCost: 120_000, unit: "infra", tier: "infrastructure", source: "Cost mitja parc infantil municipal nou (100-150K)" },
  { key: "housing", label: "Habitatges socials", icon: "🏗️", annualCost: 175_000, unit: "capital", tier: "infrastructure", source: "VPO Llinars del Vallès, 165-195K EUR (2024)" },
  { key: "bike_lane", label: "Km de carril bici urbà", icon: "🚲", annualCost: 200_000, unit: "infra", tier: "infrastructure", source: "Mitjana licitacions municipals 2024" },
  { key: "ambulance", label: "Ambulàncies equipades", icon: "🚑", annualCost: 230_000, unit: "equipment", tier: "infrastructure", source: "SVA carretera 229.900 EUR, licitació Exèrcit 2025" },
  { key: "school_renovation", label: "Renovacions d'escola", icon: "🔧", annualCost: 620_000, unit: "infra", tier: "infrastructure", source: "BCN 2025, 64.4M/104 escoles" },
  { key: "mri", label: "Ressonàncies magnètiques", icon: "🏥", annualCost: 1_500_000, unit: "equipment", tier: "infrastructure", source: "Hospital Valdepeñas CLM: 1.507.830 EUR" },
  { key: "school", label: "Escoles públiques noves", icon: "🏫", annualCost: 7_300_000, unit: "infra", tier: "infrastructure", source: "Escola Sentmenat + Institut Vallcarca, Generalitat 2026" },
  { key: "train", label: "Trens de Rodalies", icon: "🚆", annualCost: 6_650_000, unit: "infra", tier: "infrastructure", source: "Renfe-CAF 2023: 29 trens per 193M EUR (inclou manteniment 15 anys)" },
];

/**
 * Get 3 rotating equivalences, one from each tier when possible.
 * Uses Math.random() — safe because Menjometriques is a server component.
 */
export function getRotatingEquivalences(totalAmount: number, count = 3): { equivalence: Equivalence; count: number }[] {
  // Filter to equivalences with count in the sweet spot (1-999)
  const valid = EQUIVALENCES
    .map((eq) => ({ equivalence: eq, count: Math.floor(totalAmount / eq.annualCost) }))
    .filter((e) => e.count >= 1 && e.count <= 999);

  if (valid.length === 0) return [];

  const result: typeof valid = [];

  // Pin eldercare as first card if valid for this amount
  const eldercare = valid.find((v) => v.equivalence.key === "eldercare");
  if (eldercare) {
    result.push(eldercare);
  }

  // Fill remaining slots from other tiers (excluding eldercare)
  const remaining = valid.filter((v) => v.equivalence.key !== "eldercare");
  const byTier: Record<string, typeof valid> = {};
  for (const item of remaining) {
    const tier = item.equivalence.tier;
    if (!byTier[tier]) byTier[tier] = [];
    byTier[tier].push(item);
  }

  const tiers = ["personal", "professional", "infrastructure"];
  for (const tier of tiers) {
    const candidates = byTier[tier];
    if (candidates && candidates.length > 0 && result.length < count) {
      const idx = Math.floor(Math.random() * candidates.length);
      result.push(candidates[idx]);
    }
  }

  // Backfill if needed
  if (result.length < count) {
    const usedKeys = new Set(result.map((r) => r.equivalence.key));
    const leftover = valid.filter((v) => !usedKeys.has(v.equivalence.key));
    while (result.length < count && leftover.length > 0) {
      const idx = Math.floor(Math.random() * leftover.length);
      result.push(leftover.splice(idx, 1)[0]);
    }
  }

  return result;
}

/**
 * Deterministic best equivalence for ShareCard.
 * Priority order optimized for emotional impact.
 */
const IMPACT_PRIORITY = [
  "eldercare", "school_lunches", "daycare", "scholarships",
  "teachers", "nurses", "housing", "school_renovation",
  "ambulance", "school", "train",
];

export function getBestEquivalence(totalAmount: number): { equivalence: Equivalence; count: number } | null {
  const map = new Map(EQUIVALENCES.map((eq) => [eq.key, eq]));

  for (const key of IMPACT_PRIORITY) {
    const eq = map.get(key);
    if (!eq) continue;
    const count = Math.floor(totalAmount / eq.annualCost);
    if (count >= 1 && count <= 9999) {
      return { equivalence: eq, count };
    }
  }

  // Fallback: first valid equivalence
  for (const eq of EQUIVALENCES) {
    const count = Math.floor(totalAmount / eq.annualCost);
    if (count >= 1) return { equivalence: eq, count };
  }

  return null;
}
