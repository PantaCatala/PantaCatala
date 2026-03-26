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
 *   v4 (2026-03-26): Concurrència added as 5th component
 *   v5 (2026-03-26): Equal weights (1/N) per IMF/Fazekas CRI international standard.
 *                     Previous differential weights (40/30/20/10) replaced.
 *                     Each active component receives weight 1/N (N = 3..5).
 *                     Academic consensus (Fazekas CRI, EU Arachne, opentender.eu,
 *                     OECD 2025) argues against differential weights for interpretability
 *                     and robustness against manipulation.
 */

// ============================================================
// Version
// ============================================================

export const SCORING_VERSION = "v5";
export const SCORING_DATE = "2026-03-26";

// ============================================================
// Final Score Composition (menjometre_score)
// ============================================================

/**
 * Equal-weight formula: menjometre_score = SUM(active_components) / N
 *
 * Mandatory (always active, baseline N = 3):
 *   - score_volume
 *   - score_frequency
 *   - score_dominance
 *
 * Optional (each adds 1 to N when data available):
 *   - score_concurrencia  (requires >= 25K EUR in classifiable contracts)
 *   - score_accountability (requires REJC obligation or voluntary filing)
 *
 * Result: N=3 → 33.3% each | N=4 → 25% each | N=5 → 20% each
 */
export const SCORING_MODE = "equal_weight_1_over_N" as const;

/** Mandatory components — always contribute */
export const MANDATORY_COMPONENTS = ["volume", "frequency", "dominance"] as const;

/** Optional components — included only when data is available */
export const OPTIONAL_COMPONENTS = ["concurrencia", "accountability"] as const;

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
