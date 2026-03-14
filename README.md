# Menjometre

Observatori independent de subvencions públiques a Catalunya. Rastreja entitats beneficiàries, imports, patrons de finançament i calcula una puntuació indicant anomalies de concentració i recurrència.

## Fonts de dades

| Font | Registres | Descripció |
|------|-----------|------------|
| **RAISC** | ~19,5M | Registre Autoritzat d'Inscripció de Subvencions de Catalunya. Font primària i autoritativa. Inclou CIF, geografia, jerarquia de finalitats i tipus de beneficiari. |
| **BDNS** | ~520K | Base de Datos Nacional de Subvenciones. Font secundària via API REST pública. Inclou CIF. Els registres duplicats amb RAISC es marquen com a `superseded`. |
| **Contractes.cat** | ~1,7M | Contractes públics de Catalunya via SODA API (dataset `ybgg-dgi6`). Inclou CIF adjudicatari, tipus de contracte, procediment, i import (sense IVA). |

La deduplicació creua RAISC i BDNS per evitar dobles comptabilitzacions de subvencions. Les dades de contractes es mantenen en una taula separada (`contracts`) i no afecten la puntuació Menjometre.

## Metodologia de puntuació

Cada entitat rep una puntuació (0–100) basada en cinc components amb igual ponderació:

| Component | Què mesura |
|-----------|-----------|
| **Volum** | Percentil de l'import total rebut respecte totes les entitats |
| **Concentració** | Índex Herfindahl-Hirschman (HHI) de la distribució per departaments |
| **Recurrència** | Anys consecutius màxims amb subvencions / anys possibles totals |
| **Dominància** | Quota màxima en qualsevol finalitat amb >100K€ totals |
| **Rendició de comptes** | Presència al registre, comptes dipositats, dependència de subvencions |

Quan hi ha dades de rendició de comptes: mitjana de 5 components (20% cadascun).
Quan no n'hi ha: mitjana de 4 components (25% cadascun).

**Llindars mínims:** 3 subvencions i 5.000€ totals per ser puntuada.

## Stack tecnològic

- **Framework:** Next.js 15 + React 19
- **Estils:** Tailwind CSS 4
- **Base de dades:** Supabase (PostgreSQL + PostgREST)
- **Llenguatge:** TypeScript
- **Pipelines de dades:** TypeScript via `npx tsx`

## Configuració local

### Requisits

- Node.js 20+
- Docker (per Supabase local)
- Supabase CLI

### Variables d'entorn

```bash
cp .env.local.example .env.local
# Editar amb els valors locals de `supabase start`
```

### Instal·lació

```bash
npm install
npx supabase start
npx supabase migration up
npm run dev
```

## Scripts de dades

| Script | Propòsit |
|--------|----------|
| `sync-raisc.ts` | Importa dades RAISC des de CSVs locals |
| `sync-bdns.ts` | Importa dades BDNS via API REST |
| `reconcile-raisc-bdns.ts` | Marca duplicats BDNS com a `superseded` |
| `seed-territorial-mapping.ts` | Inicialitza mapa de comarques i províncies |
| `aggregate-stats.ts` | Agrega estadístiques per entitat |
| `calculate-scores-fast.ts` | Calcula puntuacions Menjometre |
| `verify-raisc.ts` | Verifica importació RAISC |
| `verify-stats.ts` | Comprovació ràpida d'estadístiques |

### Ordre d'execució (refresc complet)

```bash
npx tsx scripts/seed-territorial-mapping.ts
npx tsx scripts/sync-raisc.ts --all --skip-aggregation
npx tsx scripts/sync-bdns.ts --full --skip-aggregation
npx tsx scripts/reconcile-raisc-bdns.ts
npx tsx scripts/aggregate-stats.ts
npx tsx scripts/calculate-scores-fast.ts
```

## Com contribuir

1. Fes un fork del repositori
2. Crea una branca per la teva funcionalitat (`git checkout -b feat/la-meva-funcionalitat`)
3. Assegura't que `npm run build` passa sense errors
4. Envia un Pull Request amb descripció detallada

## Llicència

Pendent de definir.
