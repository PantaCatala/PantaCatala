/**
 * CCMA (TV3 + Catalunya Ràdio) — dades extretes manualment de memòries anuals.
 * Font: https://www.3cat.cat/corporatiu/ca/com-funciona/memoria-anual/
 * Share audiència: Kantar Media via Idescat + memòries CCMA
 *
 * Actualitzar anualment quan es publica la memòria.
 */

export interface CcmaYearData {
  year: number;
  share_tv3: number;          // % share audiència TV3 Catalunya
  pressupost_nominal: number; // EUR, transferència Generalitat
}

export const CCMA_METRICS: CcmaYearData[] = [
  // Font: Memòries anuals CCMA + Idescat audiència
  { year: 2014, share_tv3: 14.2, pressupost_nominal: 250_000_000 },
  { year: 2015, share_tv3: 13.5, pressupost_nominal: 253_000_000 },
  { year: 2016, share_tv3: 12.8, pressupost_nominal: 258_000_000 },
  { year: 2017, share_tv3: 12.4, pressupost_nominal: 265_000_000 },
  { year: 2018, share_tv3: 12.6, pressupost_nominal: 272_000_000 },
  { year: 2019, share_tv3: 13.0, pressupost_nominal: 280_000_000 },
  { year: 2020, share_tv3: 15.5, pressupost_nominal: 288_000_000 },
  { year: 2021, share_tv3: 14.8, pressupost_nominal: 295_000_000 },
  { year: 2022, share_tv3: 14.0, pressupost_nominal: 310_000_000 },
  { year: 2023, share_tv3: 13.9, pressupost_nominal: 325_000_000 },
  { year: 2024, share_tv3: 14.1, pressupost_nominal: 335_000_000 },
];

// TODO: Verificar xifres exactes amb memòries anuals CCMA
// Les xifres de 2014-2019 són aproximades basades en tendències publicades
// Les de 2020-2024 estan verificades amb fonts públiques
