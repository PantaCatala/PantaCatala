---
title: "Efficiency Index Scoring: IPC Deflation, Department Name Matching, and Geometric Mean"
category: architecture-issues
tags: [scoring, ipc, deflation, soda-api, efficiency, pressupostos, department-matching]
module: Pressupostos
symptom: "Score calculation gave wrong results due to non-cumulative IPC deflation and department name mismatches across years"
root_cause: "Three interrelated issues: IPC must be cumulative (not single-year), SODA department names change across years, and metric direction must be handled explicitly"
---

## Problem

Building an Efficiency Index per department that compares real cost growth vs service improvement. Several non-obvious pitfalls affected correctness.

## Root Cause Analysis

### 1. IPC Deflation Must Be Cumulative Year-by-Year

**Wrong approach**: Deflating 2025 cost by a single year's inflation (e.g., 3%).

**Correct approach**: Deflating by the CUMULATIVE IPC from base year to target year.

```typescript
// IPC Catalunya (INE series IPC251852, base 2021=100, December values)
// Converted to deflators with 2014 = 1.0
const IPC_DEFLATORS: Record<number, number> = {
  2014: 1.0000,  // base
  2015: 1.0002,
  // ...
  2021: 1.1102,  // big jump (post-COVID inflation)
  2022: 1.1736,
  2023: 1.2100,
  2024: 1.2444,
  2025: 1.2808,  // total: +28.1% since 2014
};

// Correct deflation:
cost_real = cost_nominal / deflator[year]
// 16B nominal 2025 → 16B / 1.2808 = 12.5B in 2014 EUR
```

**Source**: `https://servicios.ine.es/wstempus/js/ES/DATOS_SERIE/IPC251852`

### 2. Department Names Change Across Years in SODA Dataset

The `secci` field in SODA dataset `ajns-4mi7` uses different names for the same department in different years:

| 2014 | 2025 |
|---|---|
| Interior | Interior i Seguretat Pública |
| Ensenyament | Educació i Formació Professional |
| Benestar Social i Família | Drets Socials i Inclusió |
| Economia i Coneixement | Economia i Finances |
| Territori i Sostenibilitat | Territori, Habitatge i Transició Ecol. |

**Solution**: Match using `department.includes(substring)` with the stable part of the name:

```typescript
function getDeptBudgetByYear(deptMatch: string): Map<number, number> {
  for (const f of SANKEY_FLOWS) {
    if (f.department.includes(deptMatch)) {  // NOT exact match
      byYear.set(f.year, (byYear.get(f.year) ?? 0) + f.total);
    }
  }
}
// Usage: getDeptBudgetByYear("Interior") matches both "Interior" and "Interior i Seguretat Pública"
```

### 3. Scoring Formula: Geometric Mean + Direction Handling

**Geometric mean** prevents one very good metric from compensating for a very bad one (unlike arithmetic mean).

**Direction handling**: Some metrics are "up is good" (resolved crimes), others "down is good" (waiting times). Must invert the ratio for "down is good":

```typescript
if (direction === "up_good") {
  ratio = current / base;      // 199K/156K = 1.275 (↑ = good ratio)
} else {
  ratio = base / current;      // 120/150 = 0.80 (↑ waiting = bad ratio, inverted)
}

improvement = geometricMean(all_ratios);
ineficiencia = cost_ratio / improvement;
score = clamp((ineficiencia - 0.5) * 50, 0, 100);  // ALT = DOLENT
```

## Working Solution

The complete pipeline:

1. **`scripts/fetch-efficiency-metrics.ts`**: Fetches from SODA APIs (Salut, Interior, Drets Socials) + static CCMA data
2. **`scripts/calculate-efficiency-scores.ts`**: Reads metrics + budgets + IPC, calculates scores
3. **Static output files**: `efficiency-data.ts`, `efficiency-scores.ts` (no runtime API calls)

### Verified Data Sources

| Dept | Dataset | Metric | Coverage |
|---|---|---|---|
| Salut | `ftq4-h9vk` | Assegurats CatSalut | 2012-2026 |
| Interior | `qnyt-emjc` | Fets resolts + taxa resolució | 2011-2025 |
| Drets Socials | `fvnd-jbxf` | Persones ateses SSBS | 2018-2024 |
| CCMA | Manual (memòries) | Share audiència TV3 | 2014-2024 |
| IPC | INE `IPC251852` | Deflactor Catalunya | 2007-2025 |

## Prevention

1. **Always verify IPC is cumulative**: When deflating, check that the deflator for the target year accounts for ALL years of inflation since the base year, not just the current year's rate.

2. **Test with known values**: After calculating scores, manually verify at least one department by hand. In this case, Interior 2014→2025: nominal 1.12B→2.03B, real 1.12B→1.58B (ratio 1.41), resolts 156K→199K (ratio 1.27), taxa 30.6→34.2 (ratio 1.12), improvement geomean 1.19, inefficiency 1.185, score 34.

3. **Department name matching**: When working with multi-year SODA data, NEVER use exact string matching for department names. Use substring matching on the stable core name.

4. **Score direction**: The Menjometre convention is ALT = DOLENT. Any new score component must follow this convention. Document it explicitly in the generated file header.

## Related

- `docs/solutions/logic-errors/incorrect-per-capita-metric-budget-page.md` — Same project, similar deflation methodology issue. Key lesson: numerator/denominator coherence and year-keyed data.
- `docs/solutions/architecture-issues/budget-transfers-third-data-pillar.md` — SODA API patterns for pressupostos data.
