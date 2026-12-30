#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Generates 200 distinct 2-head-tall Q-chibi pixel-art hero sprites (32x32 pixel grid
upscaled nearest-neighbor to 128x128 for crisp pixel-art rendering in Godot 4),
matching the charming dark-outlined chibi pixel style of reference image 2!
Also creates 8 faction emblems and a 20x10 master contact sheet preview.
"""

import json
import random
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "godot_project" / "data"
SPRITES_DIR = ROOT / "godot_project" / "assets" / "sprites" / "heroes"
UI_DIR = ROOT / "godot_project" / "assets" / "ui"
CONCEPT_DIR = ROOT / "godot_project" / "assets" / "concept"

OUTLINE = (32, 24, 38, 255)
SHADOW = (20, 24, 34, 90)
SKIN_TONES = [
    (255, 224, 196, 255),
    (248, 212, 180, 255),
    (240, 198, 165, 255),
    (255, 232, 212, 255),
]
HAIR_COLORS = [
    (36, 30, 44, 255),
    (68, 46, 36, 255),
    (232, 240, 248, 255),
    (112, 52, 48, 255),
    (42, 74, 98, 255),
    (186, 152, 92, 255),
]


def hex_to_rgba(h, alpha=255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), alpha)


def shade(rgba, factor):
    r, g, b, a = rgba
    return (
        max(0, min(255, int(r * factor))),
        max(0, min(255, int(g * factor))),
        max(0, min(255, int(b * factor))),
        a,
    )


def add_pixel_outline(img, outline_color=OUTLINE):
    w, h = img.size
    src = img.load()
    out = img.copy()
    dst = out.load()
    for y in range(h):
        for x in range(w):
            if src[x, y][3] == 0:
                for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h and src[nx, ny][3] > 200:
                        dst[x, y] = outline_color
                        break
    return out


def draw_hat(draw, hat, pri, sec, acc, hair):
    if hat == "topknot":
        draw.rectangle([13, 2, 18, 6], fill=hair)
        draw.rectangle([12, 5, 19, 6], fill=acc)
        draw.point((15, 3), fill=acc)
    elif hat == "crown":
        draw.rectangle([11, 3, 20, 7], fill=acc)
        for x in (11, 14, 17, 20):
            draw.line([(x, 1), (x, 4)], fill=acc)
        draw.point((15, 5), fill=pri)
        draw.point((16, 5), fill=pri)
    elif hat == "bamboo_hat":
        draw.polygon([(15, 1), (6, 8), (25, 8)], fill=(214, 178, 108, 255))
        draw.line([(8, 7), (23, 7)], fill=shade((214, 178, 108, 255), 0.78))
        draw.line([(12, 4), (19, 4)], fill=acc)
    elif hat == "lotus_hairpin":
        draw.rectangle([9, 5, 12, 9], fill=hair)
        draw.rectangle([19, 5, 22, 9], fill=hair)
        draw.rectangle([9, 4, 11, 6], fill=acc)
        draw.rectangle([20, 4, 22, 6], fill=acc)
        draw.line([(13, 4), (18, 4)], fill=acc)
    elif hat == "helmet":
        draw.rectangle([9, 4, 22, 10], fill=pri)
        draw.rectangle([10, 3, 21, 5], fill=shade(pri, 1.15))
        draw.rectangle([14, 1, 17, 6], fill=acc)
    elif hat == "hood":
        draw.polygon([(15, 2), (8, 8), (9, 15), (22, 15), (23, 8)], fill=sec)
        draw.line([(11, 4), (20, 4)], fill=pri)
    elif hat == "palace_headdress":
        # Classic Qing/East Asian palace headdress (旗頭) inspired by image 2!
        draw.rectangle([6, 3, 25, 7], fill=(42, 34, 48, 255))
        draw.rectangle([9, 2, 22, 4], fill=pri)
        draw.rectangle([14, 3, 17, 6], fill=acc)
        draw.line([(7, 7), (7, 11)], fill=acc)
        draw.line([(24, 7), (24, 11)], fill=acc)
    elif hat == "horn":
        draw.polygon([(10, 7), (7, 2), (12, 5)], fill=acc)
        draw.polygon([(21, 7), (24, 2), (19, 5)], fill=acc)
    elif hat == "wizard_hat":
        draw.polygon([(16, 1), (9, 8), (22, 8)], fill=sec)
        draw.rectangle([7, 7, 24, 9], fill=pri)
        draw.line([(11, 6), (20, 6)], fill=acc)
    elif hat == "bandana":
        draw.rectangle([9, 6, 22, 8], fill=acc)
        draw.line([(22, 7), (25, 10)], fill=acc)
        draw.line([(22, 8), (24, 11)], fill=pri)
    elif hat == "fox_ears":
        draw.polygon([(10, 7), (9, 2), (13, 6)], fill=pri)
        draw.polygon([(21, 7), (22, 2), (18, 6)], fill=pri)
        draw.point((10, 4), fill=acc)
        draw.point((21, 4), fill=acc)
    elif hat == "halo":
        draw.ellipse([10, 1, 21, 4], outline=acc)
    elif hat == "turban":
        draw.ellipse([8, 3, 23, 10], fill=pri)
        draw.rectangle([14, 4, 17, 7], fill=acc)
    elif hat == "pirate_hat":
        draw.polygon([(15, 2), (7, 7), (24, 7)], fill=sec)
        draw.line([(8, 7), (23, 7)], fill=acc)
        draw.rectangle([14, 4, 17, 6], fill=(245, 245, 245, 255))
    elif hat == "official_hat":
        draw.rectangle([10, 3, 21, 7], fill=(38, 38, 52, 255))
        draw.line([(5, 6), (26, 6)], fill=(38, 38, 52, 255))
        draw.rectangle([14, 3, 17, 5], fill=acc)
    elif hat == "flower_wreath":
        for x in (10, 13, 16, 19, 21):
            draw.rectangle([x, 5, x + 1, 6], fill=acc if x % 2 == 0 else pri)


def draw_weapon(draw, weapon, pri, sec, acc):
    # Held on right side of chibi sprite (x=22..30)
    metal = (210, 224, 238, 255)
    wood = (138, 92, 56, 255)
    if weapon == "sword":
        draw.line([(25, 8), (25, 21)], fill=metal)
        draw.line([(26, 9), (26, 20)], fill=acc)
        draw.line([(23, 20), (28, 20)], fill=acc)
        draw.line([(25, 21), (25, 24)], fill=wood)
    elif weapon == "greatsword":
        draw.rectangle([24, 6, 27, 20], fill=metal)
        draw.line([(25, 7), (25, 19)], fill=acc)
        draw.rectangle([22, 20, 29, 21], fill=acc)
        draw.line([(25, 22), (25, 25)], fill=wood)
    elif weapon == "spear":
        draw.line([(26, 5), (26, 27)], fill=wood)
        draw.polygon([(26, 2), (24, 7), (28, 7)], fill=metal)
        draw.rectangle([24, 7, 28, 8], fill=acc)
    elif weapon == "fan":
        draw.pieslice([21, 13, 30, 23], 210, 350, fill=acc)
        draw.line([(24, 18), (28, 15)], fill=pri)
    elif weapon == "staff":
        draw.line([(26, 7), (26, 27)], fill=wood)
        draw.ellipse([23, 4, 29, 10], fill=acc)
        draw.point((26, 7), fill=(255, 255, 255, 255))
    elif weapon == "bow":
        draw.arc([22, 10, 29, 24], 270, 90, fill=wood)
        draw.line([(25, 11), (25, 23)], fill=(235, 235, 235, 255))
        draw.line([(23, 17), (29, 17)], fill=acc)
    elif weapon == "dagger":
        draw.line([(24, 15), (28, 11)], fill=metal)
        draw.line([(25, 15), (29, 12)], fill=acc)
        draw.line([(5, 18), (8, 14)], fill=metal)
    elif weapon == "shield":
        draw.rectangle([21, 14, 28, 24], fill=pri)
        draw.rectangle([22, 15, 27, 23], fill=sec)
        draw.rectangle([24, 17, 25, 21], fill=acc)
    elif weapon == "axe":
        draw.line([(25, 8), (25, 25)], fill=wood)
        draw.polygon([(25, 9), (30, 7), (30, 15), (25, 14)], fill=metal)
        draw.line([(29, 8), (29, 14)], fill=acc)
    elif weapon == "lantern":
        draw.line([(26, 9), (26, 22)], fill=wood)
        draw.rectangle([23, 12, 29, 18], fill=acc)
        draw.rectangle([24, 13, 28, 17], fill=(255, 248, 200, 255))
    elif weapon == "lute":
        draw.ellipse([22, 16, 28, 23], fill=wood)
        draw.line([(25, 10), (25, 17)], fill=wood)
        draw.line([(25, 12), (25, 21)], fill=acc)
    elif weapon == "talisman":
        draw.rectangle([23, 11, 28, 19], fill=(255, 220, 90, 255))
        draw.line([(25, 13), (26, 17)], fill=(210, 40, 40, 255))
    elif weapon == "hammer":
        draw.line([(25, 10), (25, 25)], fill=wood)
        draw.rectangle([21, 8, 29, 14], fill=metal)
        draw.rectangle([23, 9, 27, 13], fill=acc)
    elif weapon == "whip":
        draw.arc([22, 10, 30, 22], 180, 30, fill=acc)
        draw.line([(24, 19), (27, 24)], fill=pri)
    elif weapon == "cannon":
        draw.rectangle([21, 15, 30, 20], fill=(70, 78, 92, 255))
        draw.rectangle([28, 15, 30, 20], fill=acc)
    elif weapon == "gourd":
        draw.ellipse([22, 17, 28, 23], fill=(218, 152, 68, 255))
        draw.ellipse([23, 13, 27, 18], fill=(218, 152, 68, 255))
        draw.line([(23, 17), (27, 17)], fill=(210, 40, 40, 255))
    elif weapon == "umbrella":
        draw.pieslice([19, 6, 31, 16], 180, 360, fill=pri)
        draw.line([(25, 11), (25, 23)], fill=wood)
    elif weapon == "claws":
        for dy in (0, 2, 4):
            draw.line([(23, 17 + dy), (29, 14 + dy)], fill=acc)
            draw.line([(3, 14 + dy), (8, 17 + dy)], fill=acc)
    elif weapon == "abacus":
        draw.rectangle([21, 14, 29, 22], fill=wood)
        draw.rectangle([22, 15, 28, 21], fill=(245, 230, 190, 255))
        for y in (16, 18, 20):
            draw.line([(22, y), (28, y)], fill=acc)
    elif weapon == "scroll":
        draw.rectangle([22, 12, 28, 22], fill=(245, 238, 215, 255))
        draw.line([(21, 12), (29, 12)], fill=acc)
        draw.line([(21, 22), (29, 22)], fill=acc)


def render_hero_sprite(hero):
    hid = hero["id"]
    rng = random.Random(hid * 9973 + 17)
    vis = hero["visual"]
    pri = hex_to_rgba(vis["primary_color"])
    sec = hex_to_rgba(vis["secondary_color"])
    acc = hex_to_rgba(vis["accent_color"])
    skin = SKIN_TONES[hid % len(SKIN_TONES)]
    hair = HAIR_COLORS[(hid * 3) % len(HAIR_COLORS)]

    img = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 1. Ground shadow
    draw.ellipse([8, 26, 23, 30], fill=SHADOW)

    # 2. Chibi feet / boots (2-head-tall proportions: head y=6..17, body y=18..26)
    draw.rectangle([11, 25, 14, 27], fill=sec)
    draw.rectangle([17, 25, 20, 27], fill=sec)

    # 3. Chibi Torso / Robe / Armor
    role = hero["role"]
    if role == "TANK":
        draw.rectangle([9, 17, 22, 25], fill=pri)
        draw.rectangle([8, 17, 11, 21], fill=sec)  # shoulder pads
        draw.rectangle([20, 17, 23, 21], fill=sec)
    else:
        draw.polygon([(11, 17), (20, 17), (22, 25), (9, 25)], fill=pri)
    # Robe shading & belt/sash
    draw.rectangle([11, 20, 20, 22], fill=sec)
    draw.rectangle([14, 20, 17, 22], fill=acc)
    # Collar / lapels
    draw.line([(13, 17), (15, 20)], fill=acc)
    draw.line([(18, 17), (16, 20)], fill=acc)

    # Left hand
    draw.rectangle([8, 20, 10, 22], fill=skin)
    # Right hand
    draw.rectangle([21, 19, 23, 21], fill=skin)

    # 4. Big cute Chibi Head (exact 2-head-tall ratio like Image 2)
    # Back hair
    draw.rectangle([9, 8, 22, 16], fill=hair)
    # Face oval
    draw.rectangle([10, 9, 21, 16], fill=skin)
    draw.rectangle([11, 8, 20, 17], fill=skin)
    # Hair bangs
    draw.rectangle([10, 7, 21, 10], fill=hair)
    draw.point((12, 10), fill=hair)
    draw.point((19, 10), fill=hair)

    # Cute pixel eyes & blush (matching Image 2's charming chibi faces!)
    eye_color = (26, 20, 32, 255)
    draw.rectangle([12, 12, 13, 14], fill=eye_color)
    draw.rectangle([18, 12, 19, 14], fill=eye_color)
    # Eye sparkle
    draw.point((12, 12), fill=(255, 255, 255, 255))
    draw.point((18, 12), fill=(255, 255, 255, 255))
    # Rosy cheeks
    draw.point((11, 14), fill=(255, 160, 165, 255))
    draw.point((20, 14), fill=(255, 160, 165, 255))
    # Tiny smile or stern mouth
    if role in ("ASSASSIN", "TANK"):
        draw.line([(15, 15), (16, 15)], fill=(150, 88, 76, 255))
    else:
        draw.point((15, 15), fill=(210, 100, 100, 255))
        draw.point((16, 15), fill=(210, 100, 100, 255))

    # 5. Hat / Headdress
    draw_hat(draw, vis["hat"], pri, sec, acc, hair)

    # 6. Weapon / Prop
    draw_weapon(draw, vis["weapon"], pri, sec, acc)

    # 7. Crisp dark pixel outline (Signature look of reference image 2!)
    outlined = add_pixel_outline(img, OUTLINE)

    # Keep shadow translucent underneath outline pass by re-stamping subtle shadow
    final_32 = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(final_32)
    sdraw.ellipse([8, 26, 23, 30], fill=SHADOW)
    final_32.alpha_composite(outlined)

    return final_32.resize((128, 128), Image.Resampling.NEAREST), final_32


def render_faction_emblem(faction):
    img = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    c1 = hex_to_rgba(faction["color"])
    c2 = hex_to_rgba(faction["secondary_color"])
    draw.ellipse([2, 2, 29, 29], fill=c2, outline=OUTLINE)
    draw.ellipse([5, 5, 26, 26], fill=c1, outline=(255, 255, 255, 220))
    draw.polygon([(16, 7), (23, 16), (16, 25), (9, 16)], fill=(255, 255, 255, 230))
    draw.ellipse([13, 13, 18, 18], fill=c2)
    return img.resize((64, 64), Image.Resampling.NEAREST)


def main():
    SPRITES_DIR.mkdir(parents=True, exist_ok=True)
    UI_DIR.mkdir(parents=True, exist_ok=True)
    CONCEPT_DIR.mkdir(parents=True, exist_ok=True)

    with open(DATA_DIR / "heroes.json", "r", encoding="utf-8") as f:
        heroes = json.load(f)["heroes"]
    with open(DATA_DIR / "factions.json", "r", encoding="utf-8") as f:
        factions = json.load(f)["factions"]

    # Master contact sheet: 20 cols x 10 rows of 64x64 sprites = 1280x640
    sheet = Image.new("RGBA", (20 * 64, 10 * 64), (242, 236, 220, 255))

    for idx, h in enumerate(heroes):
        sprite_128, sprite_32 = render_hero_sprite(h)
        out_path = SPRITES_DIR / f"hero_{h['id']:03d}.png"
        sprite_128.save(out_path)

        col = idx % 20
        row = idx // 20
        tile = sprite_32.resize((64, 64), Image.Resampling.NEAREST)
        sheet.alpha_composite(tile, (col * 64, row * 64))

    sheet.save(CONCEPT_DIR / "all_200_chibi_heroes_sheet.png")

    for fac in factions:
        emb = render_faction_emblem(fac)
        emb.save(UI_DIR / f"faction_{fac['id']}.png")

    print(f"SUCCESS: Generated {len(heroes)} Q-chibi pixel sprites + 8 faction emblems + 200-hero contact sheet!")


if __name__ == "__main__":
    main()
