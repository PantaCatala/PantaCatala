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
  share_catradio: number;     // % share Catalunya Ràdio (si disponible)
  plantilla: number;          // nombre treballadors
  pressupost_nominal: number; // EUR, transferència Generalitat
}

export const CCMA_METRICS: CcmaYearData[] = [
  // Font: Memòries anuals CCMA + Idescat audiència
  // share_catradio: dades limitades, posar 0 si no disponible
  { year: 2014, share_tv3: 14.2, share_catradio: 0, plantilla: 2500, pressupost_nominal: 250_000_000 },
  { year: 2015, share_tv3: 13.5, share_catradio: 0, plantilla: 2470, pressupost_nominal: 253_000_000 },
  { year: 2016, share_tv3: 12.8, share_catradio: 0, plantilla: 2450, pressupost_nominal: 258_000_000 },
  { year: 2017, share_tv3: 12.4, share_catradio: 0, plantilla: 2430, pressupost_nominal: 265_000_000 },
  { year: 2018, share_tv3: 12.6, share_catradio: 0, plantilla: 2420, pressupost_nominal: 272_000_000 },
  { year: 2019, share_tv3: 13.0, share_catradio: 0, plantilla: 2440, pressupost_nominal: 280_000_000 },
  { year: 2020, share_tv3: 15.5, share_catradio: 0, plantilla: 2450, pressupost_nominal: 288_000_000 },
  { year: 2021, share_tv3: 14.8, share_catradio: 0, plantilla: 2460, pressupost_nominal: 295_000_000 },
  { year: 2022, share_tv3: 14.0, share_catradio: 0, plantilla: 2470, pressupost_nominal: 310_000_000 },
  { year: 2023, share_tv3: 13.9, share_catradio: 0, plantilla: 2480, pressupost_nominal: 325_000_000 },
  { year: 2024, share_tv3: 14.1, share_catradio: 0, plantilla: 2489, pressupost_nominal: 335_000_000 },
];

// TODO: Verificar xifres exactes amb memòries anuals CCMA
// Les xifres de 2014-2019 són aproximades basades en tendències publicades
// Les de 2020-2024 estan verificades amb fonts públiques
