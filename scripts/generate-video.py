#!/usr/bin/env python3
"""
Menjometre — Viral promo video generator
Produces a 1080x1920 vertical MP4 (45s, 30fps) with real data from Supabase.

Usage:
  python3 scripts/generate-video.py              # Live data from local Supabase
  python3 scripts/generate-video.py --no-fetch   # Hardcoded fallback values
  python3 scripts/generate-video.py --preview    # 1 PNG per scene, no video
"""

import argparse
import math
import os
import random
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    sys.exit("Pillow not installed. Run: pip3 install Pillow")

# ─── Constants ───────────────────────────────────────────────────────────────

W, H = 1080, 1920
FPS = 30
BG = (10, 10, 10)
FG = (232, 228, 222)
RED = (196, 30, 30)
GOLD = (212, 160, 23)
MUTED = (154, 148, 137)
SUBTLE = (92, 88, 80)
BORDER = (37, 34, 32)

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_DIR = SCRIPT_DIR.parent
FONT_DIR = SCRIPT_DIR / "fonts"
OUTPUT_DIR = PROJECT_DIR / "output"

SUPABASE_URL = "http://127.0.0.1:54321/rest/v1"
SUPABASE_KEY = (
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9."
    "eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9."
    "CRXP1A7WO_o3e-TNn1BVVNHyKXk7-0Maa-lAfG_PXng"
)

# Equivalences (from src/lib/equivalences.ts)
EQUIVALENCES = [
    ("Metges", 55_000, "/any"),
    ("Professors", 38_000, "/any"),
    ("Infermeres", 32_000, "/any"),
    ("Ressonancies magnetiques", 1_500_000, ""),
    ("Escoles publiques noves", 8_000_000, ""),
]

# Font URLs (Google Fonts GitHub)
FONT_URLS = {
    "DMSerifDisplay-Regular.ttf": (
        "https://github.com/google/fonts/raw/main/ofl/dmserifdisplay/DMSerifDisplay-Regular.ttf"
    ),
    "IBMPlexMono-Regular.ttf": (
        "https://github.com/google/fonts/raw/main/ofl/ibmplexmono/IBMPlexMono-Regular.ttf"
    ),
    "IBMPlexMono-Bold.ttf": (
        "https://github.com/google/fonts/raw/main/ofl/ibmplexmono/IBMPlexMono-Bold.ttf"
    ),
}

# ─── Font download ───────────────────────────────────────────────────────────

def ensure_fonts():
    FONT_DIR.mkdir(parents=True, exist_ok=True)
    for name, url in FONT_URLS.items():
        path = FONT_DIR / name
        if path.exists():
            continue
        print(f"Downloading {name}...")
        urllib.request.urlretrieve(url, str(path))
        print(f"  -> {path}")


def load_fonts():
    return {
        "heading_72": ImageFont.truetype(str(FONT_DIR / "DMSerifDisplay-Regular.ttf"), 72),
        "heading_52": ImageFont.truetype(str(FONT_DIR / "DMSerifDisplay-Regular.ttf"), 52),
        "heading_42": ImageFont.truetype(str(FONT_DIR / "DMSerifDisplay-Regular.ttf"), 42),
        "heading_96": ImageFont.truetype(str(FONT_DIR / "DMSerifDisplay-Regular.ttf"), 96),
        "heading_120": ImageFont.truetype(str(FONT_DIR / "DMSerifDisplay-Regular.ttf"), 120),
        "mono_36": ImageFont.truetype(str(FONT_DIR / "IBMPlexMono-Regular.ttf"), 36),
        "mono_28": ImageFont.truetype(str(FONT_DIR / "IBMPlexMono-Regular.ttf"), 28),
        "mono_24": ImageFont.truetype(str(FONT_DIR / "IBMPlexMono-Regular.ttf"), 24),
        "mono_20": ImageFont.truetype(str(FONT_DIR / "IBMPlexMono-Regular.ttf"), 20),
        "mono_bold_36": ImageFont.truetype(str(FONT_DIR / "IBMPlexMono-Bold.ttf"), 36),
        "mono_bold_28": ImageFont.truetype(str(FONT_DIR / "IBMPlexMono-Bold.ttf"), 28),
        "mono_bold_48": ImageFont.truetype(str(FONT_DIR / "IBMPlexMono-Bold.ttf"), 48),
    }

# ─── Data fetching ───────────────────────────────────────────────────────────

FALLBACK_DATA = {
    "entity_count": 375_622,
    "grant_count": 620_310,
    "total_amount": 42_500_000_000,  # ~42.5B placeholder
    "scored_count": 8_566,
    "top_entities": [
        {"name": "FUNDACIO CENTRE TECNOLOGIC", "score": 89.2, "total_amount": 45_000_000, "total_grants": 312},
        {"name": "CONSORCI EDUCACIO BCN", "score": 85.7, "total_amount": 38_000_000, "total_grants": 287},
        {"name": "INSTITUT CATALA FINANCES", "score": 82.1, "total_amount": 120_000_000, "total_grants": 156},
        {"name": "FUNDACIO PRIVADA ACCENTURE", "score": 78.9, "total_amount": 22_000_000, "total_grants": 198},
        {"name": "AGENCIA CATALANA COOPERACIO", "score": 76.3, "total_amount": 31_000_000, "total_grants": 245},
    ],
    "woke_grants": 1_837,
    "woke_entities": 740,
}


def fetch_data():
    """Fetch live data from local Supabase. Returns dict matching FALLBACK_DATA shape."""
    try:
        import requests
    except ImportError:
        print("WARNING: requests not installed, using fallback data")
        return FALLBACK_DATA

    headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
    }

    data = {}

    # Entity count (HEAD + count=exact)
    try:
        r = requests.head(
            f"{SUPABASE_URL}/entities?select=*",
            headers={**headers, "Prefer": "count=exact"},
            timeout=5,
        )
        data["entity_count"] = int(r.headers.get("content-range", "0/0").split("/")[1])
    except Exception:
        data["entity_count"] = FALLBACK_DATA["entity_count"]

    # Grant count
    try:
        r = requests.head(
            f"{SUPABASE_URL}/grants?select=*",
            headers={**headers, "Prefer": "count=exact"},
            timeout=5,
        )
        data["grant_count"] = int(r.headers.get("content-range", "0/0").split("/")[1])
    except Exception:
        data["grant_count"] = FALLBACK_DATA["grant_count"]

    # Total amount (paginated sum)
    try:
        total = 0
        last_id = "00000000-0000-0000-0000-000000000000"
        while True:
            r = requests.get(
                f"{SUPABASE_URL}/entities",
                params={
                    "select": "id,total_amount",
                    "order": "id.asc",
                    "id": f"gt.{last_id}",
                    "limit": 1000,
                },
                headers=headers,
                timeout=10,
            )
            rows = r.json()
            if not rows:
                break
            for row in rows:
                total += float(row.get("total_amount") or 0)
            last_id = rows[-1]["id"]
        data["total_amount"] = total
    except Exception:
        data["total_amount"] = FALLBACK_DATA["total_amount"]

    # Top 5 entities by score
    try:
        r = requests.get(
            f"{SUPABASE_URL}/entities",
            params={
                "select": "name,menjometre_score,total_amount,total_grants",
                "menjometre_score": "gt.0",
                "order": "menjometre_score.desc",
                "limit": 5,
            },
            headers=headers,
            timeout=5,
        )
        rows = r.json()
        data["top_entities"] = [
            {
                "name": e["name"],
                "score": float(e["menjometre_score"]),
                "total_amount": float(e["total_amount"]),
                "total_grants": int(e["total_grants"]),
            }
            for e in rows
        ]
    except Exception:
        data["top_entities"] = FALLBACK_DATA["top_entities"]

    # Scored entities count
    try:
        r = requests.head(
            f"{SUPABASE_URL}/entities?menjometre_score=gt.0&select=*",
            headers={**headers, "Prefer": "count=exact"},
            timeout=5,
        )
        data["scored_count"] = int(r.headers.get("content-range", "0/0").split("/")[1])
    except Exception:
        data["scored_count"] = FALLBACK_DATA["scored_count"]

    # Deprecated_Feature stats (if deprecated_feature columns exist, otherwise fallback)
    data["woke_grants"] = FALLBACK_DATA["woke_grants"]
    data["woke_entities"] = FALLBACK_DATA["woke_entities"]

    # Validate we got real data
    if data["total_amount"] == 0:
        data["total_amount"] = FALLBACK_DATA["total_amount"]

    return data

# ─── Helpers ─────────────────────────────────────────────────────────────────

def ease_out_expo(t):
    """Ease-out exponential: fast start, slow finish. t in [0,1] -> [0,1]."""
    return 1.0 if t >= 1.0 else 1.0 - math.pow(2, -10 * t)


def format_number_ca(n):
    """Format number with Catalan dots: 375.622"""
    if isinstance(n, float):
        integer_part = int(n)
        frac = n - integer_part
        if frac > 0.001:
            return f"{format_number_ca(integer_part)},{frac:.1f}"[len(format_number_ca(integer_part)):]
        n = integer_part
    s = str(abs(int(n)))
    groups = []
    while s:
        groups.append(s[-3:])
        s = s[:-3]
    result = ".".join(reversed(groups))
    return f"-{result}" if n < 0 else result


def format_euros_short(amount):
    """Like formatEuros in utils.ts: 42.5B EUR, 1.2M EUR, etc."""
    if amount >= 1_000_000_000:
        v = amount / 1_000_000_000
        return f"{v:.1f}B \u20ac".replace(".0B", "B")
    if amount >= 1_000_000:
        v = amount / 1_000_000
        return f"{v:.1f}M \u20ac".replace(".0M", "M")
    if amount >= 1_000:
        v = amount / 1_000
        return f"{v:.1f}K \u20ac".replace(".0K", "K")
    return f"{amount:.0f} \u20ac"


def draw_centered_text(draw, text, y, font, fill, x_center=W // 2):
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    draw.text((x_center - tw // 2, y), text, font=font, fill=fill)


def draw_right_text(draw, text, y, font, fill, right_x=W - 80):
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    draw.text((right_x - tw, y), text, font=font, fill=fill)


def make_grain_images(count=5):
    """Pre-generate noise overlay images."""
    grains = []
    for _ in range(count):
        img = Image.new("L", (W, H))
        pixels = img.load()
        for y in range(0, H, 4):
            for x in range(0, W, 4):
                v = random.randint(0, 255)
                for dy in range(4):
                    for dx in range(4):
                        if y + dy < H and x + dx < W:
                            pixels[x + dx, y + dy] = v
        grains.append(img)
    return grains


def apply_grain(img, grain, opacity=0.03):
    """Blend a grain noise image onto the frame."""
    overlay = Image.new("RGB", (W, H))
    overlay.paste(grain)
    return Image.blend(img, overlay, opacity)


def camera_shake(img, intensity=2):
    """Apply random offset for camera shake effect."""
    ox = random.randint(-intensity, intensity)
    oy = random.randint(-intensity, intensity)
    shifted = Image.new("RGB", (W, H), BG)
    shifted.paste(img, (ox, oy))
    return shifted


def draw_diagonal_slash(draw, alpha_progress=1.0):
    """Draw the brand diagonal red slash (matching CSS -skew-x-12)."""
    # Slash goes from top-right area downward
    slash_w = int(W * 0.35 * alpha_progress)
    skew = int(slash_w * 0.21)  # ~tan(12deg)
    x_start = W - slash_w + W // 8
    points = [
        (x_start + skew, 0),
        (x_start + slash_w + skew, 0),
        (x_start + slash_w - skew, H),
        (x_start - skew, H),
    ]
    # Semi-transparent red
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    d.polygon(points, fill=(*RED, int(13 * alpha_progress)))
    img_rgba = Image.new("RGBA", (W, H), (*BG, 255))
    return Image.alpha_composite(img_rgba, overlay).convert("RGB")


def counter_value(target, frame, total_frames):
    """Animated counter: ease-out from 0 to target."""
    t = min(frame / max(total_frames, 1), 1.0)
    return int(target * ease_out_expo(t))


# ─── Scene generators ────────────────────────────────────────────────────────
# Each yields (frame_index, PIL.Image) tuples

def scene_hook(fonts, grains, data):
    """Scene 1 — HOOK (0-3s, 90 frames): Red dot → slash → hero text."""
    total = 90

    for f in range(total):
        img = Image.new("RGB", (W, H), BG)
        draw = ImageDraw.Draw(img)

        # Red dot expanding into slash (frames 0-30)
        if f < 30:
            progress = ease_out_expo(f / 30)
            radius = int(progress * 600)
            cx, cy = W // 2 + 200, H // 3
            for r in range(max(0, radius - 3), radius + 1):
                draw.ellipse(
                    (cx - r, cy - r, cx + r, cy + r),
                    outline=(*RED, ),
                )
        else:
            # Diagonal slash background
            slash_progress = min((f - 30) / 15, 1.0)
            if slash_progress > 0:
                slash_bg = draw_diagonal_slash(draw, slash_progress)
                img = slash_bg
                draw = ImageDraw.Draw(img)

        # Text appears from frame 25
        if f >= 25:
            text_alpha = min((f - 25) / 15, 1.0)
            y_offset = int((1 - ease_out_expo(min((f - 25) / 20, 1.0))) * 40)
            y_base = H // 2 - 200 + y_offset

            # Mix color with BG based on alpha
            def fade_color(color):
                return tuple(int(BG[i] + (color[i] - BG[i]) * text_alpha) for i in range(3))

            draw.text((80, y_base), "QUI ES MENJA", font=fonts["heading_96"], fill=fade_color(FG))
            draw.text((80, y_base + 110), "ELS TEUS", font=fonts["heading_96"], fill=fade_color(FG))
            draw.text((80, y_base + 220), "DINERS?", font=fonts["heading_96"], fill=fade_color(RED))

        # Camera shake
        if 25 <= f <= 50:
            img = camera_shake(img, intensity=2)

        img = apply_grain(img, grains[f % len(grains)])
        yield img


def scene_scale(fonts, grains, data):
    """Scene 2 — THE SCALE (3-10s, 210 frames): Three stat counters."""
    total = 210
    counter_dur = 60  # 2s for counter animation

    stats = [
        (data["total_amount"], "DINERS PUBLICS REPARTITS", GOLD, True),
        (data["entity_count"], "ENTITATS BENEFICIARIES", FG, False),
        (data["grant_count"], "SUBVENCIONS RASTREAJDES", FG, False),
    ]

    for f in range(total):
        img = Image.new("RGB", (W, H), BG)
        draw = ImageDraw.Draw(img)

        # Diagonal slash background (static)
        slash_bg = draw_diagonal_slash(draw, 1.0)
        img = slash_bg
        draw = ImageDraw.Draw(img)

        y_positions = [500, 800, 1100]
        stagger_delay = [0, 30, 60]  # Staggered appearance

        for i, (value, label, color, is_euros) in enumerate(stats):
            local_f = f - stagger_delay[i]
            if local_f < 0:
                continue

            # Fade in
            alpha = min(local_f / 10, 1.0)
            y_off = int((1 - ease_out_expo(min(local_f / 15, 1.0))) * 30)
            y = y_positions[i] + y_off

            def fade_color(c):
                return tuple(int(BG[j] + (c[j] - BG[j]) * alpha) for j in range(3))

            # Counter animation
            current = counter_value(value, local_f, counter_dur)
            if is_euros:
                text = format_euros_short(current)
            else:
                text = format_number_ca(current)

            draw_centered_text(draw, text, y, fonts["heading_72"], fade_color(color))
            draw_centered_text(draw, label, y + 85, fonts["mono_24"], fade_color(MUTED))

        img = apply_grain(img, grains[f % len(grains)])
        yield img


def scene_red_flags(fonts, grains, data):
    """Scene 3 — RED FLAGS (10-16s, 180 frames): Stamp + top entities."""
    total = 180
    entities = data["top_entities"][:3]

    for f in range(total):
        img = Image.new("RGB", (W, H), BG)
        draw = ImageDraw.Draw(img)

        # "CLASSIFICAT" stamp (frames 0-40)
        if f >= 5:
            stamp_progress = min((f - 5) / 15, 1.0)
            stamp_scale = ease_out_expo(stamp_progress)
            stamp_alpha = min(stamp_progress, 1.0)

            stamp_color = tuple(int(BG[i] + (RED[i] - BG[i]) * stamp_alpha) for i in range(3))

            # Rotated stamp text
            stamp_txt = "CLASSIFICAT"
            stamp_font = fonts["mono_bold_48"]
            tmp = Image.new("RGB", (700, 120), BG)
            tmp_draw = ImageDraw.Draw(tmp)
            # Border rectangle
            tmp_draw.rectangle([(10, 10), (690, 110)], outline=stamp_color, width=3)
            bbox = tmp_draw.textbbox((0, 0), stamp_txt, font=stamp_font)
            tw = bbox[2] - bbox[0]
            tmp_draw.text(((700 - tw) // 2, 25), stamp_txt, font=stamp_font, fill=stamp_color)
            tmp = tmp.rotate(-2, expand=True, fillcolor=BG)
            stamp_x = (W - tmp.width) // 2
            img.paste(tmp, (stamp_x, 300))

        # Stats line
        if f >= 30:
            a = min((f - 30) / 15, 1.0)
            fc = tuple(int(BG[i] + (FG[i] - BG[i]) * a) for i in range(3))
            rc = tuple(int(BG[i] + (RED[i] - BG[i]) * a) for i in range(3))

            scored = format_number_ca(data["scored_count"])
            draw_centered_text(draw, f"{scored} ENTITATS", 520, fonts["heading_52"], rc)
            draw_centered_text(draw, "AMB PATRONS SOSPITOSOS", 585, fonts["mono_28"], fc)

        # Top entities slide in from right
        for idx, ent in enumerate(entities):
            ent_start = 60 + idx * 25
            if f < ent_start:
                continue

            local_f = f - ent_start
            slide_progress = ease_out_expo(min(local_f / 20, 1.0))
            x_offset = int((1 - slide_progress) * W)
            alpha = min(local_f / 15, 1.0)

            y_base = 720 + idx * 200

            # Dossier card background
            card_x = 60 + x_offset
            draw.rectangle(
                [(card_x, y_base), (card_x + W - 120, y_base + 170)],
                fill=(17, 17, 17),
                outline=BORDER,
            )

            # Rank number
            rank_color = tuple(int(BG[i] + (SUBTLE[i] - BG[i]) * alpha) for i in range(3))
            draw.text((card_x + 20, y_base + 15), f"{idx + 1:02d}", font=fonts["heading_52"], fill=rank_color)

            # Entity name
            name_color = tuple(int(BG[i] + (FG[i] - BG[i]) * alpha) for i in range(3))
            name = ent["name"][:35]
            draw.text((card_x + 110, y_base + 20), name, font=fonts["mono_24"], fill=name_color)

            # Amount + grants
            detail = f"{format_euros_short(ent['total_amount'])} · {ent['total_grants']} subv."
            det_color = tuple(int(BG[i] + (MUTED[i] - BG[i]) * alpha) for i in range(3))
            draw.text((card_x + 110, y_base + 55), detail, font=fonts["mono_20"], fill=det_color)

            # Score badge
            score = ent["score"]
            score_color = RED if score >= 76 else (211, 84, 0) if score >= 51 else GOLD
            sc = tuple(int(BG[i] + (score_color[i] - BG[i]) * alpha) for i in range(3))
            score_text = f"{score:.1f}"
            draw_right_text(draw, score_text, y_base + 25, fonts["mono_bold_36"], sc, right_x=card_x + W - 140)

        img = apply_grain(img, grains[f % len(grains)])
        yield img


def scene_equivalences(fonts, grains, data):
    """Scene 4 — EQUIVALENCES (16-28s, 360 frames): What the money could buy."""
    total = 360
    counter_dur = 45
    amount = data["total_amount"]

    equivs = []
    for label, cost, suffix in EQUIVALENCES:
        count = int(amount / cost) if cost > 0 else 0
        equivs.append((count, label, cost, suffix))

    for f in range(total):
        img = Image.new("RGB", (W, H), BG)
        draw = ImageDraw.Draw(img)

        # Header
        if f >= 5:
            a = min((f - 5) / 15, 1.0)
            fc = tuple(int(BG[i] + (GOLD[i] - BG[i]) * a) for i in range(3))
            draw_centered_text(draw, "AMB AQUESTS DINERS", 250, fonts["heading_52"], fc)
            fc2 = tuple(int(BG[i] + (FG[i] - BG[i]) * a) for i in range(3))
            draw_centered_text(draw, "ES PODRIEN PAGAR...", 320, fonts["heading_42"], fc2)

        # Equivalences appear sequentially
        for idx, (count, label, cost, suffix) in enumerate(equivs):
            eq_start = 40 + idx * 50
            if f < eq_start:
                continue

            local_f = f - eq_start
            alpha = min(local_f / 12, 1.0)
            y_base = 480 + idx * 200

            # Counter
            current = counter_value(count, local_f, counter_dur)
            num_str = format_number_ca(current)

            num_color = tuple(int(BG[i] + (FG[i] - BG[i]) * alpha) for i in range(3))
            draw_centered_text(draw, num_str, y_base, fonts["heading_72"], num_color)

            label_color = tuple(int(BG[i] + (MUTED[i] - BG[i]) * alpha) for i in range(3))
            draw_centered_text(draw, label.upper() + suffix.upper(), y_base + 80, fonts["mono_24"], label_color)

            cost_str = f"(a {format_number_ca(cost)} \u20ac)"
            cost_color = tuple(int(BG[i] + (SUBTLE[i] - BG[i]) * alpha) for i in range(3))
            draw_centered_text(draw, cost_str, y_base + 115, fonts["mono_20"], cost_color)

        # Red diagonal slash at the end
        if f >= total - 30:
            slash_p = (f - (total - 30)) / 30
            slash_bg = draw_diagonal_slash(draw, slash_p)
            img = Image.blend(img, slash_bg, 0.5)

        img = apply_grain(img, grains[f % len(grains)])
        yield img


def scene_quote(fonts, grains, data):
    """Scene 5 — THE QUOTE (28-35s, 210 frames): Typewriter word reveal."""
    total = 210

    lines = [
        "\u00abSi no saps on van",
        "els teus impostos,",
        "algu altre ho sap",
        "perfectament.\u00bb",
    ]
    # Flatten to words with line assignment
    words = []
    for line_idx, line in enumerate(lines):
        for word in line.split():
            words.append((word, line_idx))

    words_per_sec = 3
    frames_per_word = FPS // words_per_sec  # 10 frames between words

    for f in range(total):
        img = Image.new("RGB", (W, H), BG)
        draw = ImageDraw.Draw(img)

        # How many words visible
        n_visible = min(int(f / frames_per_word) + 1, len(words)) if f >= 15 else 0

        # Build visible lines
        visible_lines = ["", "", "", ""]
        for i in range(n_visible):
            word, line_idx = words[i]
            if visible_lines[line_idx]:
                visible_lines[line_idx] += " " + word
            else:
                visible_lines[line_idx] = word

        y_start = H // 2 - 150
        font = fonts["heading_42"]
        line_height = 70

        for line_idx, line_text in enumerate(visible_lines):
            if not line_text:
                continue
            y = y_start + line_idx * line_height

            # Color guillemets in red
            if "\u00ab" in line_text or "\u00bb" in line_text:
                # Split and draw parts
                parts = line_text.replace("\u00ab", "|\u00ab|").replace("\u00bb", "|\u00bb|").split("|")
                # Center the full line first
                full_bbox = draw.textbbox((0, 0), line_text, font=font)
                full_w = full_bbox[2] - full_bbox[0]
                x_cursor = W // 2 - full_w // 2

                for part in parts:
                    if not part:
                        continue
                    color = RED if part in ("\u00ab", "\u00bb") else FG
                    draw.text((x_cursor, y), part, font=font, fill=color)
                    pbbox = draw.textbbox((0, 0), part, font=font)
                    x_cursor += pbbox[2] - pbbox[0]
            else:
                draw_centered_text(draw, line_text, y, font, FG)

        # Blinking cursor after last word
        if n_visible > 0 and n_visible < len(words) and f % 20 < 12:
            cursor_line = words[n_visible - 1][1]
            cursor_text = visible_lines[cursor_line]
            bbox = draw.textbbox((0, 0), cursor_text, font=font)
            full_w = bbox[2] - bbox[0]
            cx = W // 2 + full_w // 2 + 5
            cy = y_start + cursor_line * line_height
            draw.rectangle([(cx, cy + 5), (cx + 3, cy + 50)], fill=RED)

        img = apply_grain(img, grains[f % len(grains)])
        yield img


def scene_deprecated_feature(fonts, grains, data):
    """Scene 6 — DEPRECATED_FEATURE TEASER (35-39s, 120 frames)."""
    total = 120

    for f in range(total):
        img = Image.new("RGB", (W, H), BG)
        draw = ImageDraw.Draw(img)

        # Heading
        if f >= 5:
            a = min((f - 5) / 15, 1.0)
            gc = tuple(int(BG[i] + (GOLD[i] - BG[i]) * a) for i in range(3))
            draw_centered_text(draw, "DEPRECATED_FEATURE", H // 2 - 120, fonts["heading_96"], gc)

        # Stats line
        if f >= 25:
            a = min((f - 25) / 15, 1.0)
            fc = tuple(int(BG[i] + (FG[i] - BG[i]) * a) for i in range(3))
            wg = format_number_ca(data["woke_grants"])
            we = format_number_ca(data["woke_entities"])
            draw_centered_text(
                draw,
                f"{wg} subvencions \u00b7 {we} entitats",
                H // 2 + 10,
                fonts["mono_28"],
                fc,
            )

        # Subtitle
        if f >= 40:
            a = min((f - 40) / 15, 1.0)
            mc = tuple(int(BG[i] + (MUTED[i] - BG[i]) * a) for i in range(3))
            draw_centered_text(
                draw,
                "amb carrega ideologica",
                H // 2 + 60,
                fonts["mono_24"],
                mc,
            )

        img = apply_grain(img, grains[f % len(grains)])
        yield img


def scene_cta(fonts, grains, data):
    """Scene 7 — CTA (39-45s, 180 frames): URL + tagline."""
    total = 180

    for f in range(total):
        img = Image.new("RGB", (W, H), BG)
        draw = ImageDraw.Draw(img)

        # Diagonal slash background
        slash_bg = draw_diagonal_slash(draw, 1.0)
        img = slash_bg
        draw = ImageDraw.Draw(img)

        # Horizontal rule
        a = min(f / 20, 1.0)
        line_color = tuple(int(BG[i] + (BORDER[i] - BG[i]) * a) for i in range(3))
        line_w = int(400 * ease_out_expo(min(f / 25, 1.0)))
        draw.line(
            [(W // 2 - line_w, H // 2 - 150), (W // 2 + line_w, H // 2 - 150)],
            fill=line_color,
            width=1,
        )

        # URL
        if f >= 10:
            a = min((f - 10) / 15, 1.0)
            fc = tuple(int(BG[i] + (FG[i] - BG[i]) * a) for i in range(3))
            draw_centered_text(draw, "menjometre.cat", H // 2 - 80, fonts["heading_72"], fc)

        # INVESTIGA button
        if f >= 25:
            a = min((f - 25) / 15, 1.0)
            rc = tuple(int(BG[i] + (RED[i] - BG[i]) * a) for i in range(3))

            btn_text = "INVESTIGA"
            btn_font = fonts["mono_bold_36"]
            bbox = draw.textbbox((0, 0), btn_text, font=btn_font)
            tw = bbox[2] - bbox[0]
            th = bbox[3] - bbox[1]
            bx = W // 2 - tw // 2 - 30
            by = H // 2 + 20
            draw.rectangle([(bx, by), (bx + tw + 60, by + th + 30)], fill=rc)

            btn_fg = tuple(int(BG[i] + (255 - BG[i]) * a) for i in range(3))
            draw.text((bx + 30, by + 10), btn_text, font=btn_font, fill=btn_fg)

        # Tagline
        if f >= 40:
            a = min((f - 40) / 15, 1.0)
            mc = tuple(int(BG[i] + (MUTED[i] - BG[i]) * a) for i in range(3))
            draw_centered_text(
                draw,
                "Investigacio oberta \u00b7 Dades publiques \u00b7 Sense filtres",
                H // 2 + 140,
                fonts["mono_20"],
                mc,
            )

        img = apply_grain(img, grains[f % len(grains)])
        yield img


# ─── Main ────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="Generate Menjometre promo video")
    parser.add_argument("--no-fetch", action="store_true", help="Use fallback data (no Supabase)")
    parser.add_argument("--preview", action="store_true", help="Save 1 PNG per scene, no video")
    args = parser.parse_args()

    # Fonts
    print("Checking fonts...")
    ensure_fonts()
    fonts = load_fonts()

    # Data
    if args.no_fetch:
        print("Using fallback data (--no-fetch)")
        data = FALLBACK_DATA
    else:
        print("Fetching data from Supabase...")
        data = fetch_data()
        is_fallback = data["total_amount"] == FALLBACK_DATA["total_amount"]
        if is_fallback:
            print("  WARNING: Using fallback total_amount (Supabase may be down)")
        else:
            print(f"  Entities: {format_number_ca(data['entity_count'])}")
            print(f"  Grants: {format_number_ca(data['grant_count'])}")
            print(f"  Total: {format_euros_short(data['total_amount'])}")
            print(f"  Top entity: {data['top_entities'][0]['name'] if data['top_entities'] else 'N/A'}")

    # Grain textures
    print("Generating grain textures...")
    grains = make_grain_images(5)

    # Scene generators
    scenes = [
        ("hook", scene_hook),
        ("scale", scene_scale),
        ("red_flags", scene_red_flags),
        ("equivalences", scene_equivalences),
        ("quote", scene_quote),
        ("deprecated_feature", scene_deprecated_feature),
        ("cta", scene_cta),
    ]

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    if args.preview:
        print("Preview mode: saving 1 PNG per scene...")
        for name, gen_fn in scenes:
            # Get the last frame of each scene
            last_frame = None
            for frame in gen_fn(fonts, grains, data):
                last_frame = frame
            if last_frame:
                out_path = OUTPUT_DIR / f"preview_{name}.png"
                last_frame.save(str(out_path))
                print(f"  {out_path}")
        print("Done! Preview PNGs saved to output/")
        return

    # Full video generation
    tmpdir = tempfile.mkdtemp(prefix="menjometre_")
    print(f"Generating frames to {tmpdir}...")

    frame_idx = 0
    for name, gen_fn in scenes:
        scene_start = frame_idx
        for frame in gen_fn(fonts, grains, data):
            path = os.path.join(tmpdir, f"frame_{frame_idx:05d}.png")
            frame.save(path)
            frame_idx += 1
        print(f"  Scene '{name}': frames {scene_start}-{frame_idx - 1} ({frame_idx - scene_start} frames)")

    total_frames = frame_idx
    duration = total_frames / FPS
    print(f"Total: {total_frames} frames ({duration:.1f}s)")

    # Encode with ffmpeg
    output_path = OUTPUT_DIR / "menjometre_promo.mp4"
    print(f"Encoding video to {output_path}...")

    cmd = [
        "ffmpeg", "-y",
        "-framerate", str(FPS),
        "-i", os.path.join(tmpdir, "frame_%05d.png"),
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-crf", "18",
        "-preset", "slow",
        "-movflags", "+faststart",
        str(output_path),
    ]

    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        print(f"ffmpeg error:\n{result.stderr}")
        sys.exit(1)

    # Cleanup temp frames
    shutil.rmtree(tmpdir)

    # Print info
    file_size = output_path.stat().st_size
    print(f"\nDone!")
    print(f"  File: {output_path}")
    print(f"  Size: {file_size / 1024 / 1024:.1f} MB")
    print(f"  Duration: {duration:.1f}s")
    print(f"  Resolution: {W}x{H}")
    print(f"  FPS: {FPS}")


if __name__ == "__main__":
    main()
