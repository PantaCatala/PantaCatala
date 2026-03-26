---
review_agents:
  - kieran-typescript-reviewer
  - security-sentinel
  - performance-oracle
  - code-simplicity-reviewer
---

## Review Context

This is **Menjometre**, an independent observatory of public grant subsidies in Catalonia.

- **Stack**: Next.js 16 + React 19 + Tailwind CSS 4 + Supabase (Postgres)
- **Language**: TypeScript (strict), UI text in Catalan
- **Key concerns**: GDPR compliance (no personal NIF/DNI), performance (75% mobile traffic), data correctness (scoring credibility)
- **No accusatory legal terms** in copy (corrupció, irregularitat, frau) — scores are statistical patterns, not judgments
- **Never store personal data** that isn't already public and serving the platform's transparency purpose
