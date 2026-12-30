#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Generates 4x4 Multi-Frame Pixel Art Sprite Sheets (512x512 RGBA; 4 rows x 4 cols of 128x128 frames)
for the 9 Flagship Heroes of 《五行靈域：百將亂鬥》:
  #001 白無痕, #026 蘇青瓷, #051 蒼老, #076 赤炎桀, #101 玄磧,
  #126 田嬤嬤, #151 敖玄, #176 墨玄子, #200 創世五靈・鴻蒙

Row 0: IDLE   (breathing, blink, subtle elemental glint)
Row 1: WALK   (4-frame chibi leg stride + bob + weapon swing)
Row 2: ATTACK (windup -> lunge -> elemental slash arc -> recover)
Row 3: CAST   (charge -> magic circle -> elemental burst -> release)
"""

import json
import math
from pathlib import Path
from PIL import Image, ImageDraw

from generate_sprites import (
    OUTLINE,
    SHADOW,
    SKIN_TONES,
    HAIR_COLORS,
    hex_to_rgba,
    shade,
    add_pixel_outline,
    draw_hat,
    draw_weapon,
)

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "godot_project" / "data"
ANIM_DIR = ROOT / "godot_project" / "assets" / "sprites" / "animations"
CONCEPT_DIR = ROOT / "godot_project" / "assets" / "concept"

FLAGSHIP_IDS = [1, 26, 51, 76, 101, 126, 151, 176, 200]


def render_anim_frame(hero, row_state, frame_idx):
    """Renders one 32x32 crisp chibi pixel animation frame and upscales to 128x128."""
    hid = hero["id"]
    vis = hero["visual"]
    pri = hex_to_rgba(vis["primary_color"])
    sec = hex_to_rgba(vis["secondary_color"])
    acc = hex_to_rgba(vis["accent_color"])
    skin = SKIN_TONES[hid % len(SKIN_TONES)]
    hair = HAIR_COLORS[(hid * 3) % len(HAIR_COLORS)]

    img = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Frame motion offsets
    body_dy = 0
    body_dx = 0
    left_foot_dx, left_foot_dy = 0, 0
    right_foot_dx, right_foot_dy = 0, 0
    blink = False
    weapon_dx, weapon_dy = 0, 0

    if row_state == 0:  # IDLE
        body_dy = -1 if frame_idx in (1, 2) else 0
        blink = (frame_idx == 2)
    elif row_state == 1:  # WALK
        walk_bob = [0, -2, 0, -2][frame_idx]
        body_dy = walk_bob
        left_foot_dx = [-2, 0, 2, 0][frame_idx]
        right_foot_dx = [2, 0, -2, 0][frame_idx]
        left_foot_dy = [-1, 0, 0, 0][frame_idx]
        right_foot_dy = [0, 0, -1, 0][frame_idx]
        weapon_dy = [-1, 0, 1, 0][frame_idx]
    elif row_state == 2:  # ATTACK
        body_dx = [-1, 2, 3, 1][frame_idx]
        body_dy = [0, -1, 0, 0][frame_idx]
        weapon_dx = [-2, 2, 3, 0][frame_idx]
        weapon_dy = [-2, -1, 2, 0][frame_idx]
    elif row_state == 3:  # CAST
        body_dy = [-1, -2, -3, -1][frame_idx]
        weapon_dy = [-2, -3, -3, -1][frame_idx]

    # Feet
    draw.rectangle([11 + left_foot_dx + body_dx, 25 + left_foot_dy, 14 + left_foot_dx + body_dx, 27 + left_foot_dy], fill=sec)
    draw.rectangle([17 + right_foot_dx + body_dx, 25 + right_foot_dy, 20 + right_foot_dx + body_dx, 27 + right_foot_dy], fill=sec)

    # Torso / Robe
    by = body_dy
    bx = body_dx
    if hero["role"] == "TANK":
        draw.rectangle([9 + bx, 17 + by, 22 + bx, 25 + by], fill=pri)
        draw.rectangle([8 + bx, 17 + by, 11 + bx, 21 + by], fill=sec)
        draw.rectangle([20 + bx, 17 + by, 23 + bx, 21 + by], fill=sec)
    else:
        draw.polygon([(11 + bx, 17 + by), (20 + bx, 17 + by), (22 + bx, 25 + by), (9 + bx, 25 + by)], fill=pri)
    draw.rectangle([11 + bx, 20 + by, 20 + bx, 22 + by], fill=sec)
    draw.rectangle([14 + bx, 20 + by, 17 + bx, 22 + by], fill=acc)
    draw.line([(13 + bx, 17 + by), (15 + bx, 20 + by)], fill=acc)
    draw.line([(18 + bx, 17 + by), (16 + bx, 20 + by)], fill=acc)

    # Hands (raised during Cast!)
    hand_lift = -3 if row_state == 3 else 0
    draw.rectangle([8 + bx, 20 + by + hand_lift, 10 + bx, 22 + by + hand_lift], fill=skin)
    draw.rectangle([21 + bx, 19 + by + hand_lift, 23 + bx, 21 + by + hand_lift], fill=skin)

    # Chibi Head (drawn on temp canvas shifted by bx, by so hat aligns perfectly)
    head_layer = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    hd = ImageDraw.Draw(head_layer)
    hd.rectangle([9, 8, 22, 16], fill=hair)
    hd.rectangle([10, 9, 21, 16], fill=skin)
    hd.rectangle([11, 8, 20, 17], fill=skin)
    hd.rectangle([10, 7, 21, 10], fill=hair)
    hd.point((12, 10), fill=hair)
    hd.point((19, 10), fill=hair)

    eye_c = (26, 20, 32, 255)
    if blink:
        hd.line([(12, 13), (13, 13)], fill=eye_c)
        hd.line([(18, 13), (19, 13)], fill=eye_c)
    else:
        hd.rectangle([12, 12, 13, 14], fill=eye_c)
        hd.rectangle([18, 12, 19, 14], fill=eye_c)
        hd.point((12, 12), fill=(255, 255, 255, 255))
        hd.point((18, 12), fill=(255, 255, 255, 255))
    hd.point((11, 14), fill=(255, 160, 165, 255))
    hd.point((20, 14), fill=(255, 160, 165, 255))
    if row_state in (2, 3) and frame_idx in (1, 2):
        # Excited battle/cast mouth!
        hd.rectangle([15, 15, 16, 16], fill=(220, 95, 95, 255))
    else:
        hd.line([(15, 15), (16, 15)], fill=(180, 96, 88, 255))

    draw_hat(hd, vis["hat"], pri, sec, acc, hair)
    img.alpha_composite(head_layer, (bx, by))

    # Weapon layer shifted for swing/cast animation
    weap_layer = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    wd = ImageDraw.Draw(weap_layer)
    draw_weapon(wd, vis["weapon"], pri, sec, acc)
    img.alpha_composite(weap_layer, (bx + weapon_dx, by + weapon_dy))

    outlined = add_pixel_outline(img, OUTLINE)

    # Final composition with shadow + attack slash / cast elemental VFX
    final_32 = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    fd = ImageDraw.Draw(final_32)
    fd.ellipse([8 + bx, 26, 23 + bx, 30], fill=SHADOW)

    # Cast magic circle under hero (Row 3)
    if row_state == 3:
        r_ring = [6, 9, 12, 10][frame_idx]
        ring_col = (acc[0], acc[1], acc[2], 180)
        fd.ellipse([16 - r_ring, 24 - r_ring // 3, 16 + r_ring, 29 + r_ring // 3], outline=ring_col)
        if frame_idx in (1, 2):
            for ang in range(0, 360, 60):
                px = int(16 + math.cos(math.radians(ang + frame_idx * 30)) * 12)
                py = int(14 + math.sin(math.radians(ang + frame_idx * 30)) * 10)
                if 0 <= px < 32 and 0 <= py < 32:
                    fd.rectangle([px, py, min(31, px + 1), min(31, py + 1)], fill=(255, 255, 240, 230))

    final_32.alpha_composite(outlined)

    # Attack elemental slash arc overlay (Row 2, frames 1 & 2)
    if row_state == 2 and frame_idx in (1, 2):
        ad = ImageDraw.Draw(final_32)
        if frame_idx == 1:
            ad.arc([16, 6, 31, 24], 290, 60, fill=(255, 255, 255, 235), width=2)
            ad.arc([15, 7, 30, 23], 290, 60, fill=acc, width=1)
        else:
            ad.arc([18, 8, 31, 26], 310, 85, fill=acc, width=2)
            ad.arc([19, 9, 31, 25], 320, 75, fill=(255, 255, 255, 240), width=1)

    return final_32.resize((128, 128), Image.Resampling.NEAREST)


def main():
    ANIM_DIR.mkdir(parents=True, exist_ok=True)
    CONCEPT_DIR.mkdir(parents=True, exist_ok=True)

    with open(DATA_DIR / "heroes.json", "r", encoding="utf-8") as f:
        heroes = {h["id"]: h for h in json.load(f)["heroes"]}

    # Also build a preview collage of 4 flagship heroes x 4 states (showing frame 2 of each)
    showcase = Image.new("RGBA", (4 * 128, 4 * 128), (242, 236, 220, 255))
    showcase_ids = [1, 26, 126, 200]

    for hid in FLAGSHIP_IDS:
        h = heroes[hid]
        sheet = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
        for row_state in range(4):
            for col_frame in range(4):
                frame = render_anim_frame(h, row_state, col_frame)
                sheet.alpha_composite(frame, (col_frame * 128, row_state * 128))
        out_path = ANIM_DIR / f"hero_{hid:03d}_sheet.png"
        sheet.save(out_path)

        if hid in showcase_ids:
            s_row = showcase_ids.index(hid)
            for st in range(4):
                f_sample = render_anim_frame(h, st, 2)
                showcase.alpha_composite(f_sample, (st * 128, s_row * 128))

    showcase.save(CONCEPT_DIR / "flagship_4x4_pixel_animations_preview.png")
    print(f"SUCCESS: Generated {len(FLAGSHIP_IDS)} flagship 4x4 animated sprite sheets (512x512 RGBA, 16 frames each)!")


if __name__ == "__main__":
    main()
