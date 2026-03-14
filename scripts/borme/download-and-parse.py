#!/usr/bin/env python3
"""
Download and parse BORME PDFs for Catalan provinces.

Downloads official BORME Section A PDFs from BOE, parses them with
bormeparser, and extracts governance data (nombramientos, ceses, etc.).

NOTE: BORME Section A PDFs do NOT contain NIF/CIF. Company names are
extracted and the sync-borme.ts script resolves NIF by matching company
names to entities via slug.

Usage:
    pip install bormeparser
    python scripts/borme/download-and-parse.py [--start=2020-01-01] [--end=2026-03-14] [--province=08]

    --start/--end: Date range (default: 2020-01-01 to today)
    --province: Specific province code (08, 17, 25, 43). Default: all 4

Output: data/borme/{province_code}_{province_name}.json files
"""

from __future__ import annotations

import json
import os
import sys
import argparse
import time
import requests
from datetime import date, datetime, timedelta
from pathlib import Path
from lxml import html

try:
    from bormeparser.parser import parse as borme_parse
    from bormeparser import SECCION
except ImportError:
    print("ERROR: bormeparser not installed. Run: pip install bormeparser")
    sys.exit(1)

# Catalan provinces: INE code -> name
PROVINCES = {
    "08": "Barcelona",
    "17": "Girona",
    "25": "Lleida",
    "43": "Tarragona",
}

# Acto types that contain role-person mappings (BormeActoCargo)
ROLE_ACTOS = {
    "Nombramientos",
    "Ceses/Dimisiones",
    "Revocaciones",
    "Cancelaciones de oficio de nombramientos",
}

DATA_DIR = Path(__file__).parent.parent.parent / "data" / "borme"
PDF_DIR = DATA_DIR / "pdfs"

session = requests.Session()
session.headers.update({"User-Agent": "Menjometre/1.0 (observatory)"})


def get_borme_pdf_url(day: date, province_code: str) -> str | None:
    """
    Get BORME PDF URL for a given date and province by scraping the daily index page.
    Returns None if no BORME was published that day.
    """
    url = f"https://www.boe.es/borme/dias/{day.year}/{day.month:02d}/{day.day:02d}/"
    try:
        r = session.get(url, timeout=15)
        if r.status_code == 404:
            return None
        r.raise_for_status()

        tree = html.fromstring(r.content)
        items = tree.xpath('//li[contains(@class, "dispo")]')

        for item in items:
            links = item.xpath('.//a[contains(@href, ".pdf")]/@href')
            for link in links:
                # BORME-A-{year}-{issue}-{province_code}.pdf
                filename = link.split("/")[-1]
                if f"-{province_code}." in filename and "BORME-A-" in filename:
                    return f"https://www.boe.es{link}"

        return None
    except Exception:
        return None


def download_pdf(url: str, output_path: Path) -> bool:
    """Download a PDF file, return True on success."""
    try:
        r = session.get(url, timeout=30)
        r.raise_for_status()
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(r.content)
        return True
    except Exception as e:
        print(f"  WARNING: Download failed: {e}")
        return False


def parse_borme_pdf(pdf_path: Path, borme_date: date, province_code: str) -> list:
    """Parse a BORME PDF and extract structured governance data."""
    entries = []

    try:
        borme = borme_parse(str(pdf_path), SECCION.A)
    except Exception as e:
        print(f"  WARNING: Parse failed for {pdf_path.name}: {e}")
        return entries

    borme_id = f"BORME-A-{borme.num}-{province_code}" if hasattr(borme, "num") else f"BORME-{borme_date.isoformat()}-{province_code}"

    for anuncio in borme.get_anuncios():
        empresa = anuncio.empresa
        if not empresa:
            continue

        actos_structured = {}
        for acto in anuncio.actos:
            acto_name = acto.name

            if acto_name in ROLE_ACTOS and hasattr(acto, "cargos"):
                # BormeActoCargo: cargos = {role: {person1, person2, ...}}
                roles_dict = {}
                for role, persons in acto.cargos.items():
                    roles_dict[role] = sorted(persons) if isinstance(persons, (set, list)) else [str(persons)]
                if roles_dict:
                    actos_structured[acto_name] = roles_dict

        # Only include entries that have governance-relevant actos
        if not actos_structured:
            continue

        entry = {
            "empresa": empresa,
            "nif": None,  # BORME Section A does NOT contain NIF
            "provincia": PROVINCES.get(province_code, province_code),
            "actos": actos_structured,
            "borme_id": borme_id,
            "borme_date": borme_date.isoformat(),
        }
        entries.append(entry)

    return entries


def process_province(province_code: str, start_date: date, end_date: date) -> list:
    """Process all BORMEs for a province in the date range."""
    province_name = PROVINCES[province_code]
    print(f"\n--- {province_name} (province {province_code}) ---")

    all_entries = []
    current = start_date
    days_processed = 0
    days_skipped = 0
    errors = 0

    while current <= end_date:
        # Skip weekends (BORME not published)
        if current.weekday() >= 5:
            current += timedelta(days=1)
            continue

        # Check if PDF already downloaded
        pdf_name = f"{province_code}_{current.isoformat()}.pdf"
        pdf_path = PDF_DIR / pdf_name

        if pdf_path.exists():
            # Parse cached PDF
            entries = parse_borme_pdf(pdf_path, current, province_code)
            if entries:
                all_entries.extend(entries)
                days_processed += 1
        else:
            # Get PDF URL from daily index
            pdf_url = get_borme_pdf_url(current, province_code)
            if pdf_url:
                if download_pdf(pdf_url, pdf_path):
                    entries = parse_borme_pdf(pdf_path, current, province_code)
                    if entries:
                        all_entries.extend(entries)
                    days_processed += 1
                else:
                    errors += 1
                # Rate limit: 200ms between requests
                time.sleep(0.2)
            else:
                days_skipped += 1  # Holiday or no BORME published

        if days_processed > 0 and days_processed % 50 == 0:
            print(f"  {current}: {len(all_entries)} entries from {days_processed} days")

        current += timedelta(days=1)

    print(f"  Done: {len(all_entries)} governance entries from {days_processed} days ({days_skipped} skipped, {errors} errors)")
    return all_entries


def main():
    parser = argparse.ArgumentParser(description="Download and parse Catalan BORME PDFs")
    parser.add_argument("--start", default="2020-01-01", help="Start date (YYYY-MM-DD)")
    parser.add_argument("--end", default=date.today().isoformat(), help="End date (YYYY-MM-DD)")
    parser.add_argument("--province", default=None, help="Province code (08, 17, 25, 43)")
    args = parser.parse_args()

    start_date = datetime.strptime(args.start, "%Y-%m-%d").date()
    end_date = datetime.strptime(args.end, "%Y-%m-%d").date()
    provinces = [args.province] if args.province else list(PROVINCES.keys())

    print(f"=== BORME Download & Parse ===")
    print(f"Date range: {start_date} to {end_date}")
    print(f"Provinces: {', '.join(PROVINCES[p] for p in provinces)}")

    # Create directories
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    PDF_DIR.mkdir(parents=True, exist_ok=True)

    # Process each province
    total_entries = 0

    for province_code in provinces:
        province_name = PROVINCES[province_code]
        entries = process_province(province_code, start_date, end_date)

        # Write output file
        output_file = DATA_DIR / f"{province_code}_{province_name.lower()}.json"
        with open(output_file, "w", encoding="utf-8") as f:
            json.dump(entries, f, ensure_ascii=False, indent=2)

        print(f"  Output: {output_file} ({len(entries)} entries)")
        total_entries += len(entries)

    print(f"\n=== Complete ===")
    print(f"Total: {total_entries} governance entries")
    print(f"Output: {DATA_DIR}/")


if __name__ == "__main__":
    main()
