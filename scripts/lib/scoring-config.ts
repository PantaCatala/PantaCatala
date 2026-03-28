/**
 * Menjometre Scoring Configuration — Single Source of Truth
 *
 * ALL scoring weights, thresholds, and version info live here.
 * Any script that computes scores MUST import from this file.
 *
 * Version history:
 *   v1 (2026-03): Equal weight (25% each), 4 components
 *   v2 (2026-03): Weighted (40/30/20/10), accountability with 6 signals incl. grant dependency
 *   v3 (2026-03-26): Accountability redesigned — hybrid model, 5 transparency signals,
 *                     scope narrowed to G-prefix obligated + voluntary filers
 *   v4 (2026-03-27): Concurrència scoring component added
 *   v5 (2026-03-28): Equal weights across all active components (volume + frequency + dominance
 *                     + concurrència + accountability) / number_of_active_components
 *                     Formula: (V + F + D + COALESCE(C,0) + COALESCE(A,0)) / (3 + has_C + has_A)
 *                     Implemented in calculate-scores-sql.ts step 5. MAIN_WEIGHTS below are
 *                     @deprecated and not used by the SQL script.
 */

// ============================================================
// Version
// ============================================================

export const SCORING_VERSION = "v5";
export const SCORING_DATE = "2026-03-28";

// ============================================================
// Final Score Composition (menjometre_score)
// ============================================================

/**
 * @deprecated v5 uses equal-weight SQL formula in calculate-scores-sql.ts (step 5).
 * No script currently imports these weights. Kept for historical reference only.
 */
export const MAIN_WEIGHTS = {
  volume: 0.40,
  frequency: 0.30,
  dominance: 0.20,
  accountability: 0.10,
  // concurrencia added in v4, folded into equal-weight formula in v5
} as const;

/**
 * @deprecated v5 uses equal-weight SQL formula in calculate-scores-sql.ts (step 5).
 * No script currently imports these weights. Kept for historical reference only.
 */
export const MAIN_WEIGHTS_NO_ACCOUNTABILITY = {
  volume: 0.40 / 0.90,      // ≈ 0.4444
  frequency: 0.30 / 0.90,   // ≈ 0.3333
  dominance: 0.20 / 0.90,   // ≈ 0.2222
} as const;

// ============================================================
// Scoring Thresholds
// ============================================================

/** Minimum to be scored at all */
export const SCORING_THRESHOLD = {
  minTransactions: 1,          // grants + contracts
  minPublicFunds: 25_000,     // EUR total_public_funds
} as const;

// ============================================================
// Accountability Sub-Signals (transparency component)
// ============================================================

export const ACCOUNTABILITY_WEIGHTS = {
  filesAccounts: 0.35,       // Binary: any REJC filing
  filingRecency: 0.20,       // Gap ≤2yr = 100, ≤3yr = 50
  filingCoverage: 0.25,      // Filing years / active years
  registry: 0.15,            // In REJC registry
  localCompliance: 0.05,     // For ens locals only (skipped + redistributed when N/A)
} as const;

/** REJC dataset starts ~2014 — don't penalize for earlier years */
export const REJC_EARLIEST_YEAR = 2014;

/** Filing recency gap thresholds */
export const RECENCY_THRESHOLDS = {
  excellent: 2,  // gap ≤ 2 years → score 100
  good: 3,       // gap ≤ 3 years → score 50
} as const;

// ============================================================
// Score Direction Convention
// ============================================================

/**
 * ALL scores follow HIGH = BAD convention:
 *   score_volume:          high = receives a lot of public funds (concentration risk)
 *   score_frequency:       high = very frequent recipient (structural dependency)
 *   score_dominance:       high = dominant in their sector
 *   score_accountability:  high = opaque (doesn't file accounts)
 *   menjometre_score:      high = more concerning overall
 *
 * This means ORDER BY score DESC shows the most concerning entities first.
 * Verify with known-bad entity before committing any scoring change.
 */
export const SCORE_DIRECTION = "HIGH_IS_BAD" as const;

// ============================================================
// Accountability Scope
// ============================================================

/**
 * Who gets score_accountability (non-NULL):
 *   - Group 1 (Compliant): Obligated (DUP/fundació) + files at REJC
 *   - Group 2 (Non-compliant): Obligated + doesn't file → PENALIZE
 *   - Group 3 (Voluntary): Not obligated but files → REWARD
 *
 * Who gets NULL (excluded from accountability):
 *   - Group 4: No REJC obligation + no filing
 *   - F-prefix (cooperatives) — Registre de Cooperatives
 *   - Q-prefix (consorcis) — Sindicatura de Comptes
 *   - R-prefix (religious) — Registro Entidades Religiosas
 *   - G-prefix not in REJC registry
 *
 * Legal basis:
 *   - Art. 322-15 CCCat: DUP associations must deposit at REJC
 *   - Llei 4/2008 (Protectorat): Fundacions must deposit at REJC
 *   - Llei 19/2014 Art. 3.4: >100K/year triggers web publication (NOT REJC deposit)
 */
export const ACCOUNTABILITY_SCOPE = {
  /** Only G-prefix entities are candidates (unless obligated with other prefix) */
  defaultPrefix: "G",
  /** Obligated entities identified via REJC registry fields */
  obligatedCriteria: {
    dup: "classificacio_especifica LIKE '%UTILITAT PÚBLICA%'",
    fundacio: "tipus_entitat = 'Fundació'",
  },
} as const;
