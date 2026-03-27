/**
 * CCMA (TV3 + Catalunya Ràdio) — dades verificades.
 * Share audiència TV3: CAC "Informe sobre l'audiovisual a Catalunya" (anual, cac.cat),
 *   font original Kantar Media (proveïdor oficial mesura audiències a Espanya).
 *   Idescat (indicadors/?id=aec&n=15752) publica el valor de l'any en curs com a resum,
 *   però no ofereix sèrie temporal via API. Per actualitzar: consultar l'informe CAC de l'any.
 * Pressupost: SODA API ajns-4mi7, transferències a "Corporació Catalana de Mitjans Audiovisuals"
 *   Query: aplicaci LIKE '%corporaci%catalana%', entitat_codi='1000', mes='12 Desembre'
 *
 * Verificat: 2026-03-27 (tots els valors 2014-2024 contrastats amb informes CAC originals)
 */

export interface CcmaYearData {
  year: number;
  share_tv3: number;          // % share audiència TV3 Catalunya (Idescat/Kantar Media)
  pressupost_nominal: number; // EUR, transferència Generalitat (SODA ajns-4mi7)
}

export const CCMA_METRICS: CcmaYearData[] = [
  // Share: Idescat | Pressupost: SODA ajns-4mi7 obligacions reconegudes
  { year: 2014, share_tv3: 12.6, pressupost_nominal: 227_573_240 },
  { year: 2015, share_tv3: 12.5, pressupost_nominal: 227_242_448 },
  { year: 2016, share_tv3: 11.4, pressupost_nominal: 237_369_259 },
  { year: 2017, share_tv3: 11.8, pressupost_nominal: 238_609_743 },
  { year: 2018, share_tv3: 14.0, pressupost_nominal: 250_748_631 },
  { year: 2019, share_tv3: 14.6, pressupost_nominal: 237_533_882 },
  { year: 2020, share_tv3: 14.6, pressupost_nominal: 253_930_624 },
  { year: 2021, share_tv3: 14.0, pressupost_nominal: 262_555_812 },
  { year: 2022, share_tv3: 14.1, pressupost_nominal: 280_174_678 },
  { year: 2023, share_tv3: 13.9, pressupost_nominal: 314_512_643 },
  { year: 2024, share_tv3: 13.7, pressupost_nominal: 369_985_700 },
];
