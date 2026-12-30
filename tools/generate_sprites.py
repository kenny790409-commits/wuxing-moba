#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Upgraded 64x64 HD Q-Chibi Pixel Art Sprite Generator (upscaled 2x nearest to 128x128)
for all 200 Heroes of 《五行靈域：百將亂鬥》.
Replaces the blocky 32x32 squares with smooth rounded chibi proportions, shaded silk robes,
expressive anime-pixel eyes, flowing hair locks, ornate hats & weapons, and soft dark outlines
matching Reference Image 2 & chibi_heroes_concept.jpg!
"""

import json
import math
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "godot_project" / "data"
SPRITES_DIR = ROOT / "godot_project" / "assets" / "sprites" / "heroes"
UI_DIR = ROOT / "godot_project" / "assets" / "ui"
CONCEPT_DIR = ROOT / "godot_project" / "assets" / "concept"

OUTLINE = (34, 26, 40, 255)
SHADOW = (18, 22, 32, 95)

SKIN_TONES = [
    (255, 226, 200, 255),
    (250, 214, 184, 255),
    (242, 200, 168, 255),
    (255, 234, 214, 255),
]
HAIR_COLORS = [
    (40, 34, 52, 255),
    (74, 48, 38, 255),
    (226, 236, 248, 255),
    (128, 46, 44, 255),
    (38, 72, 102, 255),
    (184, 146, 84, 255),
    (52, 86, 62, 255),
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


def blend(c1, c2, t):
    return tuple(int(c1[i] * (1 - t) + c2[i] * t) for i in range(4))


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
                    if 0 <= nx < w and 0 <= ny < h and src[nx, ny][3] > 210:
                        dst[x, y] = outline_color
                        break
    return out


def draw_hd_hat(draw, hat, pri, sec, acc, hair):
    acc_hi = shade(acc, 1.25)
    pri_sh = shade(pri, 0.78)
    hair_hi = shade(hair, 1.22)
    if hat == "topknot":
        draw.ellipse([26, 4, 38, 14], fill=hair)
        draw.ellipse([28, 5, 35, 9], fill=hair_hi)
        draw.rounded_rectangle([24, 11, 40, 15], radius=2, fill=acc)
        draw.rectangle([30, 7, 34, 10], fill=acc_hi)
        draw.line([(20, 13), (44, 13)], fill=acc)
    elif hat == "crown":
        draw.polygon([(20, 15), (22, 5), (27, 11), (32, 3), (37, 11), (42, 5), (44, 15)], fill=acc)
        draw.rectangle([20, 13, 44, 16], fill=shade(acc, 0.82))
        draw.ellipse([30, 9, 34, 13], fill=pri)
    elif hat == "bamboo_hat":
        draw.polygon([(32, 3), (10, 18), (54, 18)], fill=(218, 182, 112, 255))
        draw.polygon([(32, 5), (14, 17), (50, 17)], fill=(232, 198, 128, 255))
        draw.line([(12, 17), (52, 17)], fill=(158, 120, 62, 255), width=2)
        draw.rectangle([24, 11, 40, 14], fill=acc)
    elif hat == "lotus_hairpin":
        draw.ellipse([16, 10, 25, 20], fill=hair)
        draw.ellipse([39, 10, 48, 20], fill=hair)
        draw.ellipse([17, 9, 23, 15], fill=acc)
        draw.ellipse([41, 9, 47, 15], fill=acc)
        draw.arc([22, 7, 42, 16], 180, 360, fill=acc_hi, width=2)
    elif hat == "helmet":
        draw.pieslice([17, 7, 47, 26], 180, 360, fill=pri)
        draw.pieslice([20, 9, 44, 24], 180, 360, fill=shade(pri, 1.18))
        draw.rectangle([17, 16, 47, 19], fill=sec)
        draw.polygon([(32, 2), (28, 13), (36, 13)], fill=acc)
    elif hat == "hood":
        draw.polygon([(32, 5), (14, 17), (16, 34), (48, 34), (50, 17)], fill=sec)
        draw.arc([16, 8, 48, 24], 180, 360, fill=pri, width=3)
    elif hat == "palace_headdress":
        draw.rounded_rectangle([12, 6, 52, 15], radius=3, fill=(44, 34, 52, 255))
        draw.rounded_rectangle([18, 4, 46, 9], radius=2, fill=pri)
        draw.ellipse([28, 6, 36, 13], fill=acc)
        draw.line([(15, 15), (15, 24)], fill=acc, width=2)
        draw.line([(49, 15), (49, 24)], fill=acc, width=2)
    elif hat == "horn":
        draw.polygon([(20, 15), (12, 4), (25, 12)], fill=acc)
        draw.polygon([(44, 15), (52, 4), (39, 12)], fill=acc)
        draw.polygon([(19, 14), (14, 6), (23, 12)], fill=acc_hi)
        draw.polygon([(45, 14), (50, 6), (41, 12)], fill=acc_hi)
    elif hat == "wizard_hat":
        draw.polygon([(34, 2), (17, 17), (47, 17)], fill=sec)
        draw.ellipse([11, 14, 53, 21], fill=pri)
        draw.line([(20, 15), (44, 15)], fill=acc, width=2)
    elif hat == "bandana":
        draw.rounded_rectangle([17, 13, 47, 18], radius=2, fill=acc)
        draw.polygon([(46, 15), (56, 20), (52, 24), (44, 18)], fill=acc)
        draw.polygon([(46, 17), (53, 25), (49, 27), (44, 19)], fill=pri_sh)
    elif hat == "fox_ears":
        draw.polygon([(18, 16), (15, 4), (26, 12)], fill=pri)
        draw.polygon([(46, 16), (49, 4), (38, 12)], fill=pri)
        draw.polygon([(19, 14), (17, 7), (24, 12)], fill=acc)
        draw.polygon([(45, 14), (47, 7), (40, 12)], fill=acc)
    elif hat == "halo":
        draw.ellipse([18, 3, 46, 10], outline=acc_hi, width=2)
        draw.ellipse([20, 4, 44, 9], outline=(255, 255, 255, 210), width=1)
    elif hat == "turban":
        draw.ellipse([15, 6, 49, 21], fill=pri)
        draw.arc([17, 8, 47, 19], 200, 340, fill=shade(pri, 1.2), width=2)
        draw.ellipse([28, 9, 36, 16], fill=acc)
    elif hat == "pirate_hat":
        draw.polygon([(32, 4), (12, 16), (52, 16)], fill=sec)
        draw.line([(13, 16), (51, 16)], fill=acc, width=2)
        draw.ellipse([29, 9, 35, 14], fill=(245, 245, 245, 255))
    elif hat == "official_hat":
        draw.rounded_rectangle([19, 6, 45, 16], radius=3, fill=(38, 38, 52, 255))
        draw.rounded_rectangle([9, 12, 55, 16], radius=2, fill=(38, 38, 52, 255))
        draw.ellipse([29, 8, 35, 13], fill=acc)
    elif hat == "flower_wreath":
        for cx in (19, 25, 32, 39, 45):
            draw.ellipse([cx - 3, 11, cx + 3, 17], fill=acc if cx % 2 == 0 else pri)
            draw.point((cx, 14), fill=(255, 255, 220, 255))


def draw_hd_weapon(draw, weapon, pri, sec, acc):
    metal = (218, 232, 245, 255)
    metal_sh = (152, 172, 196, 255)
    wood = (144, 96, 56, 255)
    acc_hi = shade(acc, 1.25)

    if weapon == "sword":
        draw.polygon([(51, 14), (49, 42), (53, 42)], fill=metal)
        draw.line([(52, 16), (52, 41)], fill=acc_hi, width=2)
        draw.rounded_rectangle([46, 40, 56, 43], radius=1, fill=acc)
        draw.rectangle([50, 43, 52, 50], fill=wood)
    elif weapon == "greatsword":
        draw.polygon([(51, 10), (47, 40), (55, 40)], fill=metal)
        draw.line([(51, 13), (51, 39)], fill=acc_hi, width=2)
        draw.rounded_rectangle([44, 39, 58, 43], radius=1, fill=acc)
        draw.rectangle([49, 43, 53, 51], fill=wood)
    elif weapon == "spear":
        draw.line([(52, 12), (52, 55)], fill=wood, width=3)
        draw.polygon([(52, 4), (47, 16), (57, 16)], fill=metal)
        draw.polygon([(52, 6), (50, 15), (54, 15)], fill=acc_hi)
        draw.rectangle([48, 16, 56, 19], fill=acc)
    elif weapon == "fan":
        draw.pieslice([42, 26, 61, 46], 205, 355, fill=acc)
        draw.pieslice([45, 29, 59, 43], 215, 345, fill=pri)
        draw.line([(49, 37), (57, 30)], fill=acc_hi, width=2)
    elif weapon == "staff":
        draw.line([(52, 14), (52, 55)], fill=wood, width=3)
        draw.ellipse([46, 8, 58, 20], fill=acc)
        draw.ellipse([49, 10, 55, 16], fill=(255, 255, 255, 235))
    elif weapon == "bow":
        draw.arc([44, 18, 59, 48], 265, 95, fill=wood, width=3)
        draw.line([(51, 20), (51, 46)], fill=(235, 235, 235, 220), width=1)
        draw.line([(46, 33), (59, 33)], fill=acc_hi, width=2)
    elif weapon == "dagger":
        draw.polygon([(47, 32), (58, 22), (54, 34)], fill=metal)
        draw.line([(49, 31), (57, 23)], fill=acc_hi, width=1)
        draw.polygon([(16, 34), (6, 26), (11, 36)], fill=metal)
    elif weapon == "shield":
        draw.rounded_rectangle([42, 28, 57, 48], radius=5, fill=pri)
        draw.rounded_rectangle([45, 31, 54, 45], radius=3, fill=sec)
        draw.ellipse([47, 35, 52, 41], fill=acc_hi)
    elif weapon == "axe":
        draw.line([(50, 16), (50, 52)], fill=wood, width=3)
        draw.polygon([(50, 18), (61, 14), (60, 31), (50, 28)], fill=metal)
        draw.line([(59, 16), (59, 29)], fill=acc_hi, width=2)
    elif weapon == "lantern":
        draw.line([(52, 16), (52, 46)], fill=wood, width=2)
        draw.rounded_rectangle([46, 24, 58, 37], radius=3, fill=acc)
        draw.rounded_rectangle([48, 26, 56, 35], radius=2, fill=(255, 250, 205, 255))
    elif weapon == "lute":
        draw.ellipse([44, 32, 57, 47], fill=wood)
        draw.line([(50, 20), (50, 34)], fill=wood, width=3)
        draw.line([(50, 24), (50, 44)], fill=acc_hi, width=1)
    elif weapon == "talisman":
        draw.rounded_rectangle([46, 22, 57, 38], radius=2, fill=(255, 224, 102, 255))
        draw.line([(50, 25), (53, 35)], fill=(215, 42, 42, 255), width=2)
    elif weapon == "hammer":
        draw.line([(50, 20), (50, 52)], fill=wood, width=3)
        draw.rounded_rectangle([42, 16, 59, 28], radius=3, fill=metal_sh)
        draw.rounded_rectangle([44, 18, 57, 25], radius=2, fill=acc)
    elif weapon == "whip":
        draw.arc([44, 18, 61, 44], 180, 40, fill=acc_hi, width=2)
        draw.line([(48, 38), (54, 48)], fill=pri, width=2)
    elif weapon == "cannon":
        draw.rounded_rectangle([42, 30, 61, 40], radius=3, fill=(68, 76, 92, 255))
        draw.rectangle([56, 30, 61, 40], fill=acc)
    elif weapon == "gourd":
        draw.ellipse([44, 34, 57, 47], fill=(224, 158, 72, 255))
        draw.ellipse([46, 26, 55, 36], fill=(224, 158, 72, 255))
        draw.line([(46, 35), (55, 35)], fill=(212, 44, 44, 255), width=2)
    elif weapon == "umbrella":
        draw.pieslice([39, 12, 62, 32], 180, 360, fill=pri)
        draw.arc([40, 13, 61, 31], 180, 360, fill=acc_hi, width=2)
        draw.line([(50, 22), (50, 48)], fill=wood, width=2)
    elif weapon == "claws":
        for dy in (0, 4, 8):
            draw.line([(46, 34 + dy), (59, 28 + dy)], fill=acc_hi, width=2)
            draw.line([(6, 28 + dy), (17, 34 + dy)], fill=acc_hi, width=2)
    elif weapon == "abacus":
        draw.rounded_rectangle([42, 28, 59, 44], radius=2, fill=wood)
        draw.rectangle([44, 30, 57, 42], fill=(246, 234, 198, 255))
        for y in (32, 36, 40):
            draw.line([(44, y), (57, y)], fill=acc, width=2)
    elif weapon == "scroll":
        draw.rounded_rectangle([44, 24, 57, 44], radius=2, fill=(248, 240, 218, 255))
        draw.line([(42, 24), (59, 24)], fill=acc, width=2)
        draw.line([(42, 44), (59, 44)], fill=acc, width=2)


def render_hd_hero_sprite(hero):
    hid = hero["id"]
    vis = hero["visual"]
    pri = hex_to_rgba(vis["primary_color"])
    pri_sh = shade(pri, 0.78)
    pri_hi = shade(pri, 1.16)
    sec = hex_to_rgba(vis["secondary_color"])
    acc = hex_to_rgba(vis["accent_color"])
    skin = SKIN_TONES[hid % len(SKIN_TONES)]
    skin_sh = shade(skin, 0.90)
    hair = HAIR_COLORS[(hid * 3) % len(HAIR_COLORS)]
    hair_hi = shade(hair, 1.24)

    img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 1. Flowing back hair / cape
    draw.rounded_rectangle([18, 18, 46, 44], radius=8, fill=hair)

    # 2. Cute chibi boots
    draw.rounded_rectangle([22, 50, 29, 56], radius=2, fill=sec)
    draw.rounded_rectangle([35, 50, 42, 56], radius=2, fill=sec)

    # 3. Layered East Asian Robe / Armor (rounded, shaded!)
    role = hero["role"]
    if role == "TANK":
        draw.rounded_rectangle([18, 35, 46, 52], radius=5, fill=pri)
        draw.rounded_rectangle([18, 44, 46, 52], radius=3, fill=pri_sh)
        draw.ellipse([14, 34, 24, 44], fill=sec)
        draw.ellipse([40, 34, 50, 44], fill=sec)
    else:
        draw.polygon([(22, 35), (42, 35), (46, 52), (18, 52)], fill=pri)
        draw.polygon([(20, 46), (44, 46), (46, 52), (18, 52)], fill=pri_sh)
        # Wide flowing sleeves
        draw.polygon([(22, 36), (14, 45), (21, 47), (25, 41)], fill=pri_hi)
        draw.polygon([(42, 36), (50, 45), (43, 47), (39, 41)], fill=pri_hi)

    # Crossed Hanfu collar + sash belt + jade pendant
    draw.line([(25, 35), (33, 43)], fill=acc, width=2)
    draw.line([(39, 35), (31, 43)], fill=acc, width=2)
    draw.rectangle([21, 41, 43, 45], fill=sec)
    draw.rounded_rectangle([29, 41, 35, 46], radius=1, fill=acc)
    draw.line([(32, 46), (32, 51)], fill=acc, width=2)

    # Chibi hands
    draw.ellipse([15, 41, 21, 47], fill=skin)
    draw.ellipse([43, 39, 49, 45], fill=skin)

    # 4. Rounded Chibi Head (smooth 2-head-tall proportions like Image 2!)
    draw.ellipse([18, 14, 46, 37], fill=skin)
    draw.arc([19, 18, 45, 37], 20, 160, fill=skin_sh, width=2)

    # Layered Hair Bangs & side locks
    draw.pieslice([17, 12, 47, 32], 180, 360, fill=hair)
    draw.polygon([(18, 21), (22, 26), (26, 20), (31, 25), (36, 20), (41, 26), (46, 21), (45, 16), (19, 16)], fill=hair)
    draw.rounded_rectangle([17, 20, 21, 35], radius=2, fill=hair)
    draw.rounded_rectangle([43, 20, 47, 35], radius=2, fill=hair)
    draw.arc([22, 15, 42, 22], 195, 345, fill=hair_hi, width=2)

    # Expressive HD Pixel Eyes (sclera + dark iris + white catchlight + rosy blush!)
    eye_c = (28, 22, 38, 255)
    # Left eye
    draw.rounded_rectangle([23, 24, 28, 30], radius=2, fill=(255, 255, 255, 255))
    draw.rounded_rectangle([24, 24, 28, 30], radius=2, fill=eye_c)
    draw.rectangle([24, 25, 25, 26], fill=(255, 255, 255, 255))
    draw.point((27, 28), fill=acc)
    # Right eye
    draw.rounded_rectangle([36, 24, 41, 30], radius=2, fill=(255, 255, 255, 255))
    draw.rounded_rectangle([36, 24, 40, 30], radius=2, fill=eye_c)
    draw.rectangle([36, 25, 37, 26], fill=(255, 255, 255, 255))
    draw.point((39, 28), fill=acc)

    # Rosy cheeks & mouth
    draw.ellipse([20, 29, 24, 32], fill=(255, 166, 172, 200))
    draw.ellipse([40, 29, 44, 32], fill=(255, 166, 172, 200))
    if role in ("ASSASSIN", "TANK"):
        draw.line([(30, 32), (34, 32)], fill=(158, 92, 82, 255), width=1)
    else:
        draw.arc([29, 30, 35, 34], 15, 165, fill=(210, 96, 98, 255), width=1)

    # 5. Hat & Weapon
    draw_hd_hat(draw, vis["hat"], pri, sec, acc, hair)
    draw_hd_weapon(draw, vis["weapon"], pri, sec, acc)

    # 6. Crisp dark outline
    outlined = add_pixel_outline(img, OUTLINE)

    # Compose ground shadow softly underneath
    final_64 = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    sd = ImageDraw.Draw(final_64)
    sd.ellipse([16, 52, 48, 60], fill=SHADOW)
    final_64.alpha_composite(outlined)

    return final_64.resize((128, 128), Image.Resampling.NEAREST), final_64


def main():
    SPRITES_DIR.mkdir(parents=True, exist_ok=True)
    CONCEPT_DIR.mkdir(parents=True, exist_ok=True)

    with open(DATA_DIR / "heroes.json", "r", encoding="utf-8") as f:
        heroes = json.load(f)["heroes"]

    sheet = Image.new("RGBA", (20 * 64, 10 * 64), (242, 236, 220, 255))
    for idx, h in enumerate(heroes):
        sp128, sp64 = render_hd_hero_sprite(h)
        sp128.save(SPRITES_DIR / f"hero_{h['id']:03d}.png")
        col, row = idx % 20, idx // 20
        sheet.alpha_composite(sp64, (col * 64, row * 64))

    sheet.save(CONCEPT_DIR / "all_200_chibi_heroes_sheet.png")
    print(f"SUCCESS: Upgraded all {len(heroes)} hero sprites to crisp 64x64 HD Chibi Pixel Art!")


if __name__ == "__main__":
    main()
