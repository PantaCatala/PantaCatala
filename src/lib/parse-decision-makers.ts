export interface DecisionMaker {
  role: string;
  name: string;
  email: string | null;
  phone: string | null;
  isPrimary: boolean;
}

/**
 * Parse decision_makers string into structured array.
 * Format: "[PRIMARY] President: Name <email> [phone]; Vice: Name2"
 */
export function parseDecisionMakers(raw: string | null): DecisionMaker[] {
  if (!raw || !raw.trim()) return [];

  return raw.split(";").map((entry) => {
    let text = entry.trim();
    if (!text) return null;

    // Detect [PRIMARY] prefix
    const isPrimary = text.startsWith("[PRIMARY]");
    if (isPrimary) {
      text = text.replace("[PRIMARY]", "").trim();
    }

    // Split on first colon for role/rest
    const colonIdx = text.indexOf(":");
    let role = "Membre";
    let rest = text;
    if (colonIdx > 0) {
      role = text.substring(0, colonIdx).trim();
      rest = text.substring(colonIdx + 1).trim();
    }

    // Extract email <email>
    const emailMatch = rest.match(/<([^>]+)>/);
    const email = emailMatch ? emailMatch[1] : null;
    if (emailMatch) {
      rest = rest.replace(emailMatch[0], "").trim();
    }

    // Extract phone [phone]
    const phoneMatch = rest.match(/\[([^\]]+)\]/);
    const phone = phoneMatch ? phoneMatch[1] : null;
    if (phoneMatch) {
      rest = rest.replace(phoneMatch[0], "").trim();
    }

    const name = rest.trim();
    if (!name) return null;

    return { role, name, email, phone, isPrimary };
  }).filter(Boolean) as DecisionMaker[];
}
