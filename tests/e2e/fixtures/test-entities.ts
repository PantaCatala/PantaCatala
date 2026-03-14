/**
 * Hardcoded test entity identifiers covering all edge cases.
 * These entities are known to exist in the database and represent
 * different data patterns for comprehensive testing.
 */

/** Entity with grants + contracts (moderate) */
export const AJUNTAMENT_BARCELONA = {
  cif: "P0801900B",
  slug: "AJUNTAMENT-DE-BARCELONA",
  name: "AJUNTAMENT DE BARCELONA",
};

/** Entity with grants + contracts (large contracts volume) */
export const SUARA_SERVEIS = {
  cif: "F17444225",
  slug: "SUARA-SERVEIS-SCCL",
  name: "SUARA SERVEIS",
};

/** Entity with grants only (high score, no contracts) */
export const STA_COLOMA = {
  cif: "P0824500C",
  slug: "AJUNTAMENT-DE-SANTA-COLOMA-DE-GRAMENET",
  name: "SANTA COLOMA DE GRAMENET",
};

/** Entity with many grants for pagination testing */
export const UNIVERSITAT_BARCELONA = {
  cif: "Q0818001J",
  slug: "UNIVERSITAT-DE-BARCELONA",
  name: "UNIVERSITAT DE BARCELONA",
};

/** Entity below scoring threshold (1 grant, score=0) */
export const BASF_BATTERY = {
  slug: "BASF-BATTERY-MATERIALS-AND-RECYCLING-SPA",
  name: "BASF BATTERY MATERIALS",
};

/** Entity with accountability data */
export const WITH_ACCOUNTABILITY = AJUNTAMENT_BARCELONA;

/** Entity without accountability data */
export const ABACUS = {
  cif: "A08226714",
  slug: "ABACUS-SCCL",
  name: "ABACUS",
};

/** Person entity (generic placeholder CIF) */
export const PERSONA_FISICA = {
  slug: "PERSONA-FISICA",
  name: "PERSONA FISICA",
};

/** Entity with network connections */
export const OBRET_EBRE = {
  cif: "G43794528",
  slug: "OBRET-EBRE",
  name: "OBRE'T EBRE",
};

/** Entity without CIF (slug-only access) */
export const GENERALITAT = {
  slug: "GENERALITAT-DE-CATALUNYA",
  name: "GENERALITAT DE CATALUNYA",
};

/** Entity with very large amounts (billions) */
export const FCC_MEDIO_AMBIENTE = {
  cif: "A28541639",
  slug: "FCC-MEDIO-AMBIENTE-SAU",
  name: "FCC MEDIO AMBIENTE",
};

/** Entity with RAISC + BDNS (superseded test) */
export const CONSELL_ADVOCACIA = {
  cif: "Q5856176B",
  slug: "CONSELL-DE-LADVOCACIA-CATALANA",
  name: "CONSELL DE L'ADVOCACIA CATALANA",
};

/** Good entity for contract data accuracy testing */
export const SERVICIOS_MICROINFORMATICA = {
  cif: "A25027145",
  slug: "SERVICIOS-MICROINFORMATICA-SA",
  name: "SERVICIOS MICROINFORMATICA",
};
