// ============================================================
// BDNS API types (raw records from national grants database)
// ============================================================

// BDNS concesiones response item
// API: GET https://www.infosubvenciones.es/bdnstrans/api/concesiones/busqueda
export interface BDNSConcesion {
  id: number;
  codConcesion: string;
  fechaConcesion: string; // YYYY-MM-DD
  beneficiario: string; // "NIF ENTITY_NAME" concatenated
  instrumento: string | null;
  importe: number;
  ayudaEquivalente: number | null;
  urlBR: string | null;
  tieneProyecto: boolean;
  numeroConvocatoria: string | null;
  idConvocatoria: number | null;
  convocatoria: string | null;
  descripcionCooficial: string | null;
  nivel1: string; // admin level: AUTONOMICA, ESTATAL, LOCAL
  nivel2: string; // CCAA: CATALUÑA
  nivel3: string; // granting body
  codigoInvente: string | null;
  idPersona: number | null;
  fechaAlta: string | null;
}

// ============================================================
// SODA API types (raw records from public datasets)
// ============================================================

// Original RAISC dataset (s9xt-n979) - requires GICAR auth
export interface SodaRecordRaisc {
  cif_beneficiari: string;
  ra_social_del_beneficiari: string;
  import_subvenci_pr_stec_ajut: string;
  entitat_oo_aa_o_departament_1: string;
  subfinalitat?: string;
  finalitat_rais?: string;
  data_concessi?: string;
  any_de_la_convocat_ria?: string;
  codi_bdns?: string;
  tipus_de_beneficiaris?: string;
}

// Public MRR concessions dataset (5ecc-5xv6)
export interface SodaRecord {
  codi_bdns: string;
  tipologia_de_convocat_ries?: string;
  any: string;
  mbit_sectorial?: string;
  rgan_convocant?: string;
  categoria_nivell_0?: string;
  categoria_nivell_1?: string;
  categoria_nivell_2?: string;
  entitat_benefici_ria: string;
  municipi?: string;
  codi_municipi?: string;
  comarca?: string;
  codi_comarca?: string;
  vegueria?: string;
  total_ajuts: string; // comes as string from API
}

// ============================================================
// RAISC CSV types (local CSVs from Grants_Database_Cat/)
// ============================================================

export interface RaiscRecord {
  clau: string;
  entitat_oo_aa_o_departament: string;
  entitat_oo_aa_o_departament_1: string;
  codi_raisc: string;
  codi_bdns: string;
  any_de_la_convocat_ria: string;
  t_tol_convocat_ria_catal: string;
  subfinalitat: string;
  finalitat_rais: string;
  finalitat_p_blica: string;
  tipus_d_instument_d_ajut: string;
  tipus_de_beneficiaris_codi: string;
  cif_beneficiari: string;
  ra_social_del_beneficiari: string;
  codi_territorial: string;
  data_concessi: string;
  import_subvenci_pr_stec_ajut: string;
  administraci_: string;
  departament_o_entitat_local_d_adscripci_: string;
}

// ============================================================
// Database types
// ============================================================

export interface Entity {
  id: string;
  cif: string | null;
  slug: string;
  name: string;
  name_history: string[];
  total_amount: number;
  total_grants: number;
  first_grant_year: number | null;
  last_grant_year: number | null;
  menjometre_score: number;
  score_volume: number;
  score_frequency: number;
  score_concentration: number | null;
  score_recurrence: number | null;
  score_dominance: number;
  score_accountability: number | null;
  score_concurrencia: number | null;
  idx_market_competition: number | null;
  accountability_ratio: number | null;
  beneficiary_type: string | null;
  municipality: string | null;
  comarca: string | null;
  comarca_code: string | null;
  province_code: string | null;
  vegueria: string | null;
  category_level_0: string | null;
  category_level_1: string | null;
  category_level_2: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  org_type: string | null;
  org_description: string | null;
  member_count: number | null;
  is_supernode: string | null;
  holds_elections: string | null;
  decision_makers: string | null;
  lat: number | null;
  lon: number | null;
  classification_general: string | null;
  classification_specific: string | null;
  registration_date: string | null;
  linkedin_url: string | null;
  decision_makers_source: string | null;
  decision_makers_updated_at: string | null;
  personnel_cost_pct: number | null;
  personnel_cost_source: string | null;
  personnel_cost_year: number | null;
  enrichment_match_method: string | null;
  enrichment_match_confidence: string | null;
  is_observatory: boolean;
  is_tercer_sector: boolean;
  tercer_sector_source: string | null;
  tercer_sector_classification: string | null;
  is_premsa: boolean;
  premsa_amount: number;
  premsa_grant_count: number;
  premsa_pct: number;
  files_accounts: boolean | null;
  latest_account_year: number | null;
  in_official_registry: boolean | null;
  grant_dependency_pct: number | null;
  registry_id_entitat: string | null;
  registry_finalitats: string | null;
  registry_fundadors: string | null;
  registry_tipus_entitat: string | null;
  registry_phone: string | null;
  registry_address: string | null;
  registry_municipality: string | null;
  registry_postal_code: string | null;
  registry_province: string | null;
  registry_comarca: string | null;
  registry_num_inscripcio: string | null;
  registry_enriched_at: string | null;
  account_years: number[] | null;
  accountability_source: string | null;
  accountability_updated_at: string | null;
  is_person: boolean;
  is_public_admin: boolean;
  is_anonymized: boolean;
  avg_grant_dependency_pct: number | null;
  avg_personnel_cost_pct: number | null;
  financial_years_count: number | null;
  exec_compensation_total: number | null;
  exec_comp_to_revenue_pct: number | null;
  exec_comp_to_grants_pct: number | null;
  total_contracts: number;
  total_contract_amount: number;
  total_credits: number;
  total_credit_amount: number;
  total_convenis: number;
  total_conveni_amount: number;
  total_budget_transfers: number;
  budget_transfers_3y: number;
  is_public_entity: boolean;
  total_public_funds: number;
  sole_source_count: number;
  sole_source_amount: number;
  sole_source_pct: number;
  fragmentation_risk: number;
  fragmentation_count: number;
  first_contract_year: number | null;
  last_contract_year: number | null;
  primary_organ: string | null;
  primary_contract_type: string | null;
  contract_risk_score: number;
  score_contract_sole_source: number;
  score_contract_concentration: number;
  score_contract_fragmentation: number;
  score_contract_benford: number;
  score_contract_recurrence: number;
  score_contract_procedure: number;
  has_borme_data: boolean;
  borme_admin_count: number;
  slug_aliases: string[];
  // Open data integrity fields (Phase 1-4)
  has_active_ban: boolean;
  ban_severity: string | null;
  ban_scope: string | null;
  is_public_sector: boolean;
  public_sector_type: string | null;
  is_lobby: boolean;
  lobby_category: string | null;
  lobby_declared_funds: number | null;
  lobby_declared_year: number | null;
  lobby_source: string | null;
  lobby_data: Record<string, unknown> | null;
  exec_pay_total: number | null;
  exec_pay_count: number;
  created_at: string;
  updated_at: string;
  // Lobby register (gwpn-de62)
  is_lobby: boolean;
  lobby_rgi_code: string | null;
  lobby_category: string | null;
  lobby_declared_funds: number | null;
  lobby_declared_year: number | null;
  lobby_source: string | null;
  lobby_data: { subcategoria?: string | null; ambits_interes?: string[]; tipus_grup?: string | null } | null;
}

export interface Grant {
  id: string;
  entity_id: string;
  cif: string | null;
  entity_slug: string | null;
  amount: number;
  department: string;
  sub_purpose: string | null;
  purpose: string | null;
  grant_year: number | null;
  grant_date: string | null;
  bdns_code: string | null;
  convocatoria: string | null;
  has_memoria: boolean | null;
  memoria_url: string | null;
  source_dataset: string;
  raisc_clau: string | null;
  raisc_code: string | null;
  beneficiary_type_code: string | null;
  instrument_type: string | null;
  finalitat_rais: string | null;
  finalitat_publica: string | null;
  administracio: string | null;
  regulatory_url_ca: string | null;
  regulatory_url_es: string | null;
  grant_description: string | null;
  budget_code: string | null;
  is_state_aid: boolean;
  state_aid_mechanism: string | null;
  eu_reference: string | null;
  is_credit: boolean;
  is_premsa: boolean;
  superseded: boolean;
  created_at: string;
}

export interface EntityFinancialYearly {
  id: string;
  entity_id: string;
  year: number;
  revenue: number | null;
  grant_income: number | null;
  personnel_cost: number | null;
  grant_dependency_pct: number | null;
  personnel_cost_pct: number | null;
  source: string | null;
}

export interface EntityYearlyStats {
  id: string;
  entity_id: string;
  year: number;
  total_amount: number;
  grant_count: number;
  departments: string[];
  purposes: string[];
  contract_count: number;
  contract_amount: number;
  credit_count: number;
  credit_amount: number;
}

export interface Conveni {
  id: string;
  entity_id: string;
  entity_slug: string | null;
  conveni_number: string | null;
  title: string | null;
  purpose: string | null;
  category: string | null;
  section_code: string | null;
  section: string | null;
  signatory_department: string | null;
  signatory_local_entities: string | null;
  signatory_others: string | null;
  aoc_codes: string | null;
  amount_generalitat: number | null;
  amount_local: number | null;
  amount_other: number | null;
  amount_total: number | null;
  signature_date: string | null;
  signature_year: number | null;
  expiry_date: string | null;
  is_active: boolean | null;
  is_renewable: boolean | null;
  document_url: string | null;
  source_dataset: string;
  created_at: string;
}

export interface BudgetTransfer {
  id: string;
  entity_id: string | null;
  entity_slug: string | null;
  budget_name_raw: string;
  fiscal_year: number;
  budget_chapter: string;
  department: string;
  budget_line: string;
  initial_budget: number;
  approved_budget: number;
  executed_amount: number;
}

export interface BudgetYearlyTotal {
  fiscal_year: number;
  total_executed: number;
  total_approved: number;
  entity_count: number;
}

export interface BudgetTopEntity {
  entity_slug: string;
  entity_name: string;
  entity_cif: string | null;
  total_executed: number;
  total_approved: number;
  department: string;
  prev_year_executed: number | null;
  first_year_executed: number | null;
  first_year: number | null;
}

export interface Contract {
  id: string;
  entity_id: string;
  entity_slug: string | null;
  cif: string | null;
  codi_expedient: string | null;
  lot_number: string | null;
  amount: number;
  amount_with_vat: number | null;
  contract_year: number | null;
  contract_date: string | null;
  organ: string | null;
  contract_type: string | null;
  procedure_type: string | null;
  cpv_code: string | null;
  description: string | null;
  num_bidders: number | null;
  publication_url: string | null;
  superseded: boolean;
  created_at: string;
}

export interface WhistleblowerReport {
  id: string;
  tracking_code: string;
  entity_cif: string | null;
  entity_name: string | null;
  encrypted_description: string;
  encrypted_evidence_urls: string[] | null;
  status: 'pending' | 'reviewing' | 'verified' | 'dismissed';
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface DataSyncLog {
  id: string;
  started_at: string;
  completed_at: string | null;
  records_fetched: number;
  records_processed: number;
  records_skipped: number;
  last_offset: number;
  status: 'running' | 'completed' | 'failed';
  error_message: string | null;
}
export interface EntityBan {
  id: number;
  entity_id: string | null;
  entity_slug: string;
  source_name: string;
  causa_legal: string | null;
  ambit: string | null;
  data_inici: string | null;
  data_fi: string | null;
  data_resolucio: string | null;
  matched_by: string;
  match_confidence: string | null;
  verified: boolean;
  verified_at: string | null;
  is_currently_active: boolean;
  created_at: string;
}

export interface EntityExecPay {
  id: number;
  entity_id: string;
  entity_slug: string;
  source_name: string;
  position: string | null;
  annual_salary: number | null;
  grant_purpose: string | null;
  granting_unit: string | null;
  matched_by: string;
  created_at: string;
}

export interface ExecutiveCompensation {
  position: string;
  annual_compensation: number;
  min_year: number | null;
  max_year: number | null;
  record_count: number;
}

export interface NetworkConnection {
  id: string;
  connection_type: string;
  detail: string;
  strength: number;
  is_institutional: boolean;
  related_entity: {
    slug: string;
    name: string;
    menjometre_score: number;
    total_public_funds: number;
  };
}

export interface BormeAdminSpan {
  person_name: string;
  person_name_display: string | null;
  relation_type: string;
  date_start: string | null;
  date_end: string | null;
  source_borme_id: string | null;
  source_borme_date: string | null;
  is_active: boolean;
}

// ============================================================
// Contract breakdown types
// ============================================================

export interface ContractOrganBreakdown {
  organ: string;
  organ_slug: string | null;
  total_amount: number;
  contract_count: number;
  pct: number;
}

export interface EntityRank {
  rank: number;
  total_entities: number;
  percentile: number;
}

// ============================================================
// Scoring types
// ============================================================

export type ScoreCategory = 'baix' | 'moderat' | 'alt' | 'molt-alt';

export interface ScoreCategoryInfo {
  key: ScoreCategory;
  label: string;
  labelCa: string;
  color: string;
  bgColor: string;
  min: number;
  max: number;
}

// ============================================================
// UI types
// ============================================================

export interface RankingFilters {
  page: number;
  sort: string;
  order: 'asc' | 'desc';
  q: string;
  department: string;
  year: string;
  purpose: string;
  scoreMin: number;
  scoreMax: number;
}

export interface PaginatedResult<T> {
  data: T[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// ============================================================
// Graph types (for /xarxa/graph)
// ============================================================

export type GraphNodeType = 'entity' | 'donor' | 'person';

export interface GraphNode {
  id: string;
  type: GraphNodeType;
  label: string;
  x: number;
  y: number;
  // Entity-specific
  slug?: string;
  amount?: number;
  score?: number;
  grants?: number;
  // Donor-specific
  entityCount?: number;
  totalFunding?: number;
  // Person-specific
  linkedEntities?: number;
}

export interface GraphEdge {
  source: string;
  target: string;
  strength: number;
}
