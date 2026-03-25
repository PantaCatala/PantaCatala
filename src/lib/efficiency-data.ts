/**
 * Department efficiency metrics from official open data sources.
 * Generated: 2026-03-25
 * Departments: Drets Socials, Interior, Salut
 * Years: 2014-2026
 * Rows: 44
 *
 * DO NOT EDIT MANUALLY — regenerate with: npx tsx scripts/fetch-efficiency-metrics.ts
 */

export interface EfficiencyMetric {
  department: string;
  year: number;
  metric_name: string;
  metric_value: number;
  direction: "up_good" | "down_good";
  source_dataset: string;
}

export const EFFICIENCY_METRICS: EfficiencyMetric[] = [
  { department: "Drets Socials", year: 2018, metric_name: "Persones ateses SSBS", metric_value: 965081, direction: "up_good", source_dataset: "fvnd-jbxf" },
  { department: "Drets Socials", year: 2019, metric_name: "Persones ateses SSBS", metric_value: 952030, direction: "up_good", source_dataset: "fvnd-jbxf" },
  { department: "Drets Socials", year: 2020, metric_name: "Persones ateses SSBS", metric_value: 1023155, direction: "up_good", source_dataset: "fvnd-jbxf" },
  { department: "Drets Socials", year: 2021, metric_name: "Persones ateses SSBS", metric_value: 1000744, direction: "up_good", source_dataset: "fvnd-jbxf" },
  { department: "Drets Socials", year: 2022, metric_name: "Persones ateses SSBS", metric_value: 978534, direction: "up_good", source_dataset: "fvnd-jbxf" },
  { department: "Drets Socials", year: 2023, metric_name: "Persones ateses SSBS", metric_value: 1050982, direction: "up_good", source_dataset: "fvnd-jbxf" },
  { department: "Drets Socials", year: 2024, metric_name: "Persones ateses SSBS", metric_value: 1049643, direction: "up_good", source_dataset: "fvnd-jbxf" },
  { department: "Interior", year: 2014, metric_name: "Fets penals resolts", metric_value: 156098, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2014, metric_name: "Taxa resolució (%)", metric_value: 30.65, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2015, metric_name: "Fets penals resolts", metric_value: 145130, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2015, metric_name: "Taxa resolució (%)", metric_value: 29.2, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2016, metric_name: "Fets penals resolts", metric_value: 139638, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2016, metric_name: "Taxa resolució (%)", metric_value: 28.62, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2017, metric_name: "Fets penals resolts", metric_value: 140123, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2017, metric_name: "Taxa resolució (%)", metric_value: 27.59, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2018, metric_name: "Fets penals resolts", metric_value: 148479, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2018, metric_name: "Taxa resolució (%)", metric_value: 26.5, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2019, metric_name: "Fets penals resolts", metric_value: 150879, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2019, metric_name: "Taxa resolució (%)", metric_value: 26.07, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2020, metric_name: "Fets penals resolts", metric_value: 132513, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2020, metric_name: "Taxa resolució (%)", metric_value: 31.3, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2021, metric_name: "Fets penals resolts", metric_value: 145009, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2021, metric_name: "Taxa resolució (%)", metric_value: 30.91, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2022, metric_name: "Fets penals resolts", metric_value: 168624, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2022, metric_name: "Taxa resolució (%)", metric_value: 29.58, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2023, metric_name: "Fets penals resolts", metric_value: 185191, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2023, metric_name: "Taxa resolució (%)", metric_value: 30.45, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2024, metric_name: "Fets penals resolts", metric_value: 196978, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2024, metric_name: "Taxa resolució (%)", metric_value: 32.49, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2025, metric_name: "Fets penals resolts", metric_value: 199016, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Interior", year: 2025, metric_name: "Taxa resolució (%)", metric_value: 34.18, direction: "up_good", source_dataset: "qnyt-emjc" },
  { department: "Salut", year: 2014, metric_name: "Assegurats CatSalut", metric_value: 7556335, direction: "up_good", source_dataset: "ftq4-h9vk" },
  { department: "Salut", year: 2015, metric_name: "Assegurats CatSalut", metric_value: 7503772, direction: "up_good", source_dataset: "ftq4-h9vk" },
  { department: "Salut", year: 2016, metric_name: "Assegurats CatSalut", metric_value: 7483761, direction: "up_good", source_dataset: "ftq4-h9vk" },
  { department: "Salut", year: 2017, metric_name: "Assegurats CatSalut", metric_value: 7488302, direction: "up_good", source_dataset: "ftq4-h9vk" },
  { department: "Salut", year: 2018, metric_name: "Assegurats CatSalut", metric_value: 7518913, direction: "up_good", source_dataset: "ftq4-h9vk" },
  { department: "Salut", year: 2019, metric_name: "Assegurats CatSalut", metric_value: 7570452, direction: "up_good", source_dataset: "ftq4-h9vk" },
  { department: "Salut", year: 2020, metric_name: "Assegurats CatSalut", metric_value: 7653845, direction: "up_good", source_dataset: "ftq4-h9vk" },
  { department: "Salut", year: 2021, metric_name: "Assegurats CatSalut", metric_value: 7697069, direction: "up_good", source_dataset: "ftq4-h9vk" },
  { department: "Salut", year: 2022, metric_name: "Assegurats CatSalut", metric_value: 7794749, direction: "up_good", source_dataset: "ftq4-h9vk" },
  { department: "Salut", year: 2023, metric_name: "Assegurats CatSalut", metric_value: 7900489, direction: "up_good", source_dataset: "ftq4-h9vk" },
  { department: "Salut", year: 2024, metric_name: "Assegurats CatSalut", metric_value: 8010661, direction: "up_good", source_dataset: "ftq4-h9vk" },
  { department: "Salut", year: 2025, metric_name: "Assegurats CatSalut", metric_value: 8115895, direction: "up_good", source_dataset: "ftq4-h9vk" },
  { department: "Salut", year: 2026, metric_name: "Assegurats CatSalut", metric_value: 8204444, direction: "up_good", source_dataset: "ftq4-h9vk" },
];
