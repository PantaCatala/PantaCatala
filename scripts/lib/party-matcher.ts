/**
 * Party matching for Catalan elected officials.
 *
 * Matches raw candidature names (e.g. "ERC - AM", "JperL'Aldea-CM")
 * to normalized national party names. Candidatures without a known
 * national party are preserved as-is.
 *
 * Based on analysis of SODA dataset nm3n-3vbj (10,591 records, 1,067 unique party names):
 * - 42.2% match national parties
 * - 24.0% are "CM" (Candidatura Municipal) → Independent
 * - 33.8% are micro-local candidatures
 */

const NATIONAL_PARTIES: Array<{ party: string; patterns: RegExp[] }> = [
  { party: "ERC", patterns: [/\bERC\b/] },
  // NO /\bESQUERRA\b/ alone — "ESQUERRA PER VILANOVA" is not ERC
  { party: "PSC", patterns: [/\bPSC\b/, /\bPSOE\b/] },
  { party: "Junts", patterns: [/\bJUNTS\b/, /\bJXCAT\b/, /\bJPER\b/] },
  { party: "CUP", patterns: [/(?:^|[-\s])CUP(?:$|[-\s])/] },
  { party: "PP", patterns: [/^PP$/] },
  // PP: exact match ONLY — avoids "SpP-AM", "PPC", "IxSPP-AM"
  { party: "VOX", patterns: [/\bVOX\b/] },
  { party: "Comuns", patterns: [/\bCOMUNS\b/, /\bPODEM\b/, /\bEN\s*COMU\b/, /\bBCOMU\b/] },
  { party: "Cs", patterns: [/\bCIUTADANS\b/, /\bCIUDADANOS\b/] },
  // Cs: NOT /C'?S/ — too ambiguous
  { party: "CiU", patterns: [/\bCIU\b/] },
  { party: "PDeCAT", patterns: [/\bPDECAT\b/] },
  { party: "Aliança Catalana", patterns: [/\bALIAN[CÇ]A\s*CAT/i] },
];

export function matchParty(raw: string): { party: string; party_raw: string } {
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (!cleaned) return { party: "Independent", party_raw: "" };

  const upper = cleaned.toUpperCase();

  for (const { party, patterns } of NATIONAL_PARTIES) {
    if (patterns.some((p) => p.test(upper))) {
      return { party, party_raw: cleaned };
    }
  }

  // CM (Candidatura Municipal) and explicit independents → Independent
  if (/^CM$|^IND\b|^INDEPENDENT/i.test(upper)) {
    return { party: "Independent", party_raw: cleaned };
  }

  // Local candidature: preserve original name
  return { party: cleaned, party_raw: cleaned };
}
