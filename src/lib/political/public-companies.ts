/**
 * List of known Catalan public/semi-public companies.
 * Used to classify BORME ties as institutional (vs private).
 *
 * Sources: official registries, DOGC, public company directories.
 */

// CIFs of known public companies/entities
export const PUBLIC_COMPANY_CIFS = new Set([
  'Q0801175A', // Institut Català del Sòl (INCASOL)
  'Q5856178I', // Ferrocarrils de la Generalitat de Catalunya (FGC)
  'A08016081', // Transports de Barcelona SA (TMB Bus)
  'A08005218', // Ferrocarril Metropolità de Barcelona SA (TMB Metro)
  'A08827934', // Circuits de Catalunya SL
  'A58116183', // Teatre Nacional de Catalunya SA (TNC)
  'A59545349', // Infraestructures de la Generalitat de Catalunya SAU
  'A08862139', // Tabasa Infraestructures SA (Túnels de Vallvidrera)
  'Q0801031F', // Agència Catalana de l'Aigua (ACA)
  'A08255961', // Aigües Ter Llobregat SA (ATLL)
  'A60386511', // Ports de la Generalitat SAU
  'A61485718', // Gestió d'Infraestructures SAU (GISA)
  'Q5856023G', // Institut Català de les Dones
  'A08169220', // Badalona Serveis Assistencials SA (BSA)
  'A60140843', // Institut Català de Finances (ICF)
  'Q0801397B', // Servei Català de la Salut (CatSalut)
  'Q5856307D', // Agència Catalana de Turisme
  'A08773948', // Barcelona Activa SA
  'A08862352', // Barcelona d'Infraestructures Municipals SA (BIMSA)
  'A59907978', // Barcelona de Serveis Municipals SA (BSM)
  'A08696545', // Fira Internacional de Barcelona SA
  'A60917515', // Centre de Telecomunicacions i Tecnologies de la Informació (CTTI)
  'A08862246', // Barcelona Regional SA
  'A60900065', // Aigües de Barcelona SA (AGBAR — mixta)
  'Q0801484H', // Institut Cartogràfic i Geològic de Catalunya
  'A08901093', // Barcelona Sagrera Alta Velocitat SA
  'A08254097', // Àrea Metropolitana de Barcelona (AMB entities)
  'A08606437', // Consorci de la Zona Franca de Barcelona
]);

// Patterns in company names that suggest public/institutional nature
export const PUBLIC_NAME_PATTERNS = [
  /\bMUNICIPAL\b/i,
  /\bMETROPOLITAN[AO]\b/i,
  /\bPROVINCIAL\b/i,
  /\bCATALUNYA\b/i,
  /\bGENERALITAT\b/i,
  /\bCOMARCAL\b/i,
  /\bCONSORCI\b/i,
  /\bFUNDACIO\s+PUBLICA/i,
  /\bINSTITUT\b/i,
  /\bAJUNTAMENT\b/i,
  /\bDIPUTACI[OÓ]\b/i,
  /\bPATRONAT\b/i,
  /\bAGENCIA\b/i,
  /\bENTITAT\s+PUBLICA/i,
  /\bEMPRESA\s+PUBLICA/i,
  /\bSOCIETAT\s+PUBLICA/i,
];

/**
 * Determine if a company is likely public/institutional.
 * @param cif Company CIF/NIF
 * @param companyName Company name (from BORME)
 * @returns true if company is likely public/institutional
 */
export function isPublicCompany(cif: string | null, companyName: string): boolean {
  // Check CIF list
  if (cif && PUBLIC_COMPANY_CIFS.has(cif.toUpperCase().trim())) {
    return true;
  }

  // Check name patterns
  const upper = companyName.toUpperCase();
  for (const pattern of PUBLIC_NAME_PATTERNS) {
    if (pattern.test(upper)) {
      return true;
    }
  }

  return false;
}
