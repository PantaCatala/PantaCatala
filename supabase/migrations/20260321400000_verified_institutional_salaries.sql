-- Verified institutional salaries from official public sources
-- Each amount has a cited, verifiable source

-- Congrés dels Diputats: 77,418 EUR/any (2026)
-- Source: congreso.es/cem/regecodip + sueldospublicos.com
-- Calculation: Base 3,366.99€/mes × 14 pagues (47,137.86) + indemnització no-Madrid 2,162.85€/mes × 14 (30,279.90)
-- Both components pay 14 monthly installments (confirmed by sueldospublicos.com)
-- This is the MINIMUM for a non-Madrid deputy with no commission/Mesa positions.
-- Real range: 77,418 (raso) to 134,288 (Rufián, portaveu 3 comissions) — source: Infobae
UPDATE politician_positions SET salary_eur = 77418
WHERE institution = 'Congrés dels Diputats' AND (salary_eur IS NULL OR salary_eur = 0);

-- Senat d'Espanya: 96,348 EUR/any (2025/2026)
-- Source: newtral.es/sueldo-senadores-subida-salarial-2026/20260318
-- Note: 97% of senators receive this amount (base + indemnització + complement portaveu comissió)
UPDATE politician_positions SET salary_eur = 96348
WHERE institution = 'Senat d''Espanya' AND (salary_eur IS NULL OR salary_eur = 0);

-- Parlament Europeu: 135,063 EUR/any (2025)
-- Source: europarl.europa.eu (official) + newtral.es/sueldo-eurodiputados-subida/20250909
-- Calculation: 11,255.26€/mes × 12 mesos. Fixed at 38.5% of CJEU judge salary.
UPDATE politician_positions SET salary_eur = 135063
WHERE institution = 'Parlament Europeu' AND (salary_eur IS NULL OR salary_eur = 0);

-- Govern d'Espanya (ministres): 87,547 EUR/any (2024/2025)
-- Source: cronista.com — verified from public declarations
-- Range: 81,794 (Grande-Marlaska) to 96,074 (Bolaños). Median: Yolanda Díaz 87,547.
UPDATE politician_positions SET salary_eur = 87547
WHERE institution = 'Govern d''Espanya' AND (salary_eur IS NULL OR salary_eur = 0);
