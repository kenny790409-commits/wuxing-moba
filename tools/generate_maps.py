#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
High-Detail Pre-Baked MOBA Map Generator for 《五行靈域：百將亂鬥》:
Generates Summoner's Rift / Howling Abyss caliber painterly+HD-pixel battlefield maps:
  1) godot_project/assets/maps/map_3lane_rift.jpg   (2100x2100 -> rendered 2x to 4200x4200 world)
  2) godot_project/assets/maps/map_aram_bridge.jpg  (1800x550  -> rendered 2x to 3600x1100 world)
Following Riot's official visual clarity hierarchy:
  - Desaturated, rich organic terrain with painterly mottling & biome transitions
  - 3D extruded isometric rock cliffs separating 3 lanes & jungle corridors + Dragon/Baron pits
  - Flagstone paved lanes with curbstones, mid-lane dragon medallion, and arched river bridges
  - Shimmering azure river with banks, ripples, lily pads, and glowing lotus flowers
  - Studio-extracted trees, cherry blossoms, world tree, giant snow sword, pyramid & volcano!
"""

import math
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
GODOT = ROOT / "godot_project"
WORLD_DIR = GODOT / "assets" / "sprites" / "world"
MAPS_DIR = GODOT / "assets" / "maps"


def load_prop(name: str, target_w: int) -> Image.Image:
    im = Image.open(WORLD_DIR / f"{name}.png").convert("RGBA")
    w, h = im.size
    th = max(1, int(round(h * (target_w / max(1, w)))))
    return im.resize((target_w, th), Image.Resampling.LANCZOS)


def paste_prop_with_shadow(canvas: Image.Image, prop: Image.Image, cx: int, bottom_y: int):
    w, h = prop.size
    # Soft isometric drop shadow
    sh = Image.new("RGBA", (w, int(h * 0.35) + 8), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.ellipse([int(w * 0.12), 4, int(w * 0.88), sh.size[1] - 4], fill=(12, 18, 24, 95))
    sh = sh.filter(ImageFilter.GaussianBlur(3))
    canvas.alpha_composite(sh, (cx - w // 2, bottom_y - sh.size[1] // 2))
    canvas.alpha_composite(prop, (cx - w // 2, bottom_y - h + 6))


def draw_organic_ground_texture(img: Image.Image, base_rgb, variation=16, seed=7):
    """Paints rich painterly mottled grass/stone noise so no flat plastic colors remain."""
    rng = random.Random(seed)
    w, h = img.size
    overlay = Image.new("RGBA", (w // 4, h // 4), (*base_rgb, 255))
    d = ImageDraw.Draw(overlay)
    for _ in range(3800):
        x = rng.randint(0, overlay.size[0] - 1)
        y = rng.randint(0, overlay.size[1] - 1)
        r = rng.randint(4, 22)
        dv = rng.randint(-variation, variation)
        c = (
            max(0, min(255, base_rgb[0] + dv)),
            max(0, min(255, base_rgb[1] + dv + rng.randint(-4, 6))),
            max(0, min(255, base_rgb[2] + dv)),
            135,
        )
        d.ellipse([x - r, y - r, x + r, y + r], fill=c)
    overlay = overlay.filter(ImageFilter.GaussianBlur(4)).resize((w, h), Image.Resampling.BILINEAR)
    img.alpha_composite(overlay)

    # Fine grass blade / pebble stipple
    fd = ImageDraw.Draw(img)
    for _ in range(6500):
        x = rng.randint(0, w - 1)
        y = rng.randint(0, h - 1)
        dv = rng.randint(-22, 18)
        col = (
            max(0, min(255, base_rgb[0] + dv)),
            max(0, min(255, base_rgb[1] + dv + 6)),
            max(0, min(255, base_rgb[2] + dv)),
            90,
        )
        fd.rectangle([x, y, x + 2, y + 3], fill=col)


def draw_cliff_block(canvas: Image.Image, pts: list[tuple[int, int]], top_col=(52, 74, 58), cliff_col=(58, 66, 74), rim_col=(86, 112, 82)):
    """Draws a 3D isometric elevated Summoner's Rift cliff wall with drop shadow, vertical rock face, and mossy plateau."""
    shadow_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow_layer)
    sh_pts = [(x + 14, y + 26) for (x, y) in pts]
    sd.polygon(sh_pts, fill=(10, 16, 20, 130))
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(8))
    canvas.alpha_composite(shadow_layer)

    d = ImageDraw.Draw(canvas)
    # Extruded vertical rock cliff face (shifted down by 20px)
    cliff_pts = [(x, y + 20) for (x, y) in pts]
    d.polygon(cliff_pts, fill=(*cliff_col, 255))
    # Connect vertical sides with rock strata lines
    for i in range(len(pts)):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % len(pts)]
        d.polygon([(x1, y1), (x2, y2), (x2, y2 + 20), (x1, y1 + 20)], fill=(*cliff_col, 255))
        d.line([(x1, y1), (x1, y1 + 20)], fill=(34, 40, 48, 220), width=2)
    d.polygon(cliff_pts, outline=(28, 34, 42, 230), width=3)

    # Raised mossy plateau top
    d.polygon(pts, fill=(*top_col, 255), outline=(*rim_col, 255), width=4)
    # Inner subtle highlight
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    inner = [(int(cx + (x - cx) * 0.78), int(cy + (y - cy) * 0.78)) for (x, y) in pts]
    d.polygon(inner, fill=(min(255, top_col[0] + 10), min(255, top_col[1] + 14), min(255, top_col[2] + 8), 160))


def draw_stone_lane(canvas: Image.Image, path_pts: list[tuple[int, int]], width: int, seed: int = 1):
    """Draws carved stone cobblestone lane with weathered curb borders and paving cracks."""
    rng = random.Random(seed)
    d = ImageDraw.Draw(canvas)
    # Soft earthy dirt transition shoulder
    d.line(path_pts, fill=(84, 78, 58, 175), width=width + 34, joint="curve")
    # Dark stone curb trim
    d.line(path_pts, fill=(76, 74, 68, 255), width=width + 14, joint="curve")
    # Main warm desaturated flagstone road (follows Riot clarity palette!)
    d.line(path_pts, fill=(146, 138, 118, 255), width=width, joint="curve")
    # Center worn light stone strip
    d.line(path_pts, fill=(164, 156, 134, 185), width=int(width * 0.58), joint="curve")

    # Individual stone paving joints & subtle tile tone variation along each segment
    for i in range(len(path_pts) - 1):
        x1, y1 = path_pts[i]
        x2, y2 = path_pts[i + 1]
        seg_len = math.hypot(x2 - x1, y2 - y1)
        ux, uy = (x2 - x1) / max(1, seg_len), (y2 - y1) / max(1, seg_len)
        nx, ny = -uy, ux
        steps = int(seg_len / 26)
        for s in range(steps):
            t = (s + 0.5) / max(1, steps)
            px, py = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
            for off in (-0.32, 0.0, 0.32):
                ox = px + nx * (off * width + rng.uniform(-5, 5))
                oy = py + ny * (off * width + rng.uniform(-5, 5))
                dv = rng.randint(-14, 12)
                tile_c = (148 + dv, 140 + dv, 120 + dv, 140)
                d.rectangle([ox - 10, oy - 7, ox + 10, oy + 7], fill=tile_c, outline=(102, 96, 82, 110), width=1)


def build_3lane_rift():
    # Baked at 2100x2100 (exact 1:2 scale of 4200x4200 gameplay coordinates!)
    S = 2100
    img = Image.new("RGBA", (S, S), (58, 86, 62, 255))
    draw_organic_ground_texture(img, (60, 88, 62), variation=18, seed=101)

    # 1. Soft painterly Five-Elements Biome Tints (desaturated so heroes & spells pop!)
    biome = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    bd = ImageDraw.Draw(biome)
    # NW Snowblade frost tint
    bd.ellipse([-220, -220, 960, 960], fill=(168, 194, 214, 130))
    # NE Abyssal dark-teal tint
    bd.ellipse([1160, -220, 2320, 960], fill=(38, 74, 96, 120))
    # SE Crimson caldera volcanic basalt tint
    bd.ellipse([1180, 1180, 2320, 2320], fill=(108, 52, 44, 135))
    # Center Golden Ziggurat warm sandstone plaza tint
    bd.ellipse([760, 760, 1340, 1340], fill=(182, 152, 96, 105))
    biome = biome.filter(ImageFilter.GaussianBlur(48))
    img.alpha_composite(biome)

    # Subtle glowing lava fissures in SE volcanic corner
    ld = ImageDraw.Draw(img)
    for crack in [
        [(1620, 1740), (1710, 1690), (1790, 1750), (1860, 1705)],
        [(1720, 1620), (1780, 1680), (1880, 1660)],
        [(1560, 1840), (1650, 1810), (1720, 1875)],
    ]:
        ld.line(crack, fill=(220, 76, 28, 170), width=7)
        ld.line(crack, fill=(255, 195, 72, 220), width=2)

    # 2. Shimmering Azure Lotus River (diagonal NW -> SE)
    riv = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    rd = ImageDraw.Draw(riv)
    river_pts = [(110, 110), (540, 560), (880, 860), (1050, 1050), (1240, 1220), (1560, 1540), (1990, 1990)]
    rd.line(river_pts, fill=(92, 96, 80, 230), width=148, joint="curve")     # Rocky bank
    rd.line(river_pts, fill=(38, 112, 146, 245), width=122, joint="curve")   # Deep water
    rd.line(river_pts, fill=(58, 152, 186, 220), width=80, joint="curve")    # Mid stream
    rd.line(river_pts, fill=(108, 198, 224, 150), width=34, joint="curve")   # Shimmer highlight

    # Dragon Pit (SE river ~1460,1460) & Baron Pit (NW river ~640,640) pools
    for px, py in [(640, 640), (1460, 1460)]:
        rd.ellipse([px - 108, py - 95, px + 108, py + 95], fill=(82, 84, 72, 245))
        rd.ellipse([px - 92, py - 80, px + 92, py + 80], fill=(42, 104, 134, 240))
    # Lily pads & pink lotus flowers along river
    rng_r = random.Random(303)
    for _ in range(36):
        t = rng_r.uniform(0.12, 0.88)
        lx = int(160 + t * 1780 + rng_r.randint(-38, 38))
        ly = int(160 + t * 1780 + rng_r.randint(-38, 38))
        rd.ellipse([lx - 9, ly - 6, lx + 9, ly + 6], fill=(56, 138, 76, 230), outline=(28, 74, 42, 230))
        if rng_r.random() < 0.42:
            rd.ellipse([lx - 4, ly - 4, lx + 4, ly + 4], fill=(248, 162, 196, 255))
            rd.point((lx, ly), fill=(255, 236, 140, 255))
    img.alpha_composite(riv)

    # 3. Three Paved Cobblestone Lanes (1:2 coordinates of 4200x4200)
    draw_stone_lane(img, [(210, 1800), (210, 260), (260, 210), (1800, 210)], width=116, seed=11)
    draw_stone_lane(img, [(300, 1890), (1840, 1890), (1890, 1840), (1890, 300)], width=116, seed=22)
    draw_stone_lane(img, [(260, 1840), (1050, 1050), (1840, 260)], width=124, seed=33)

    # Ornate Mid-Lane Stone Bridge & Carved Dragon Medallion over River!
    d = ImageDraw.Draw(img)
    d.ellipse([955, 955, 1145, 1145], fill=(162, 152, 128, 255), outline=(92, 84, 68, 255), width=6)
    d.ellipse([975, 975, 1125, 1125], outline=(206, 174, 104, 210), width=3)
    d.ellipse([1005, 1005, 1095, 1095], outline=(112, 102, 82, 180), width=2)
    # Stone bridge parapets crossing Mid river
    for dx, dy in [(-62, -62), (62, 62)]:
        d.line([(970 + dx, 1130 + dy), (1130 + dx, 970 + dy)], fill=(198, 192, 178, 255), width=12)
        d.line([(970 + dx, 1130 + dy), (1130 + dx, 970 + dy)], fill=(72, 68, 62, 255), width=3)

    # 4. Ornate Blue Base Courtyard (SW: 280,1820) & Red Base Courtyard (NE: 1820,280)
    for bx, by, base_c, rim_c, accent_c in [
        (280, 1820, (86, 108, 124), (132, 176, 206), (72, 198, 245)),
        (1820, 280, (112, 76, 74), (192, 112, 98), (248, 102, 78)),
    ]:
        d.ellipse([bx - 275, by - 275, bx + 275, by + 275], fill=(54, 58, 64, 255), outline=(32, 34, 40, 255), width=6)
        d.ellipse([bx - 255, by - 255, bx + 255, by + 255], fill=(*base_c, 255), outline=(*rim_c, 255), width=5)
        # Radial courtyard stonework lines
        for deg in range(0, 360, 30):
            ang = math.radians(deg)
            d.line([(bx, by), (bx + int(math.cos(ang) * 250), by + int(math.sin(ang) * 250))], fill=(46, 52, 60, 95), width=2)
        d.ellipse([bx - 130, by - 130, bx + 130, by + 130], outline=(*accent_c, 180), width=4)

    # Spawn Fountain Altars
    for fx, fy, fc in [(170, 1930, (70, 210, 255)), (1930, 170, (255, 105, 85))]:
        d.ellipse([fx - 82, fy - 82, fx + 82, fy + 82], fill=(*fc, 75), outline=(*fc, 220), width=4)
        d.ellipse([fx - 46, fy - 46, fx + 46, fy + 46], fill=(255, 255, 255, 90), outline=(*fc, 255), width=3)

    # 5. Sculpted 3D Isometric Jungle Cliffs (Summoner's Rift signature terrain framing!)
    cliffs = [
        # Blue-side Top Jungle cliffs
        ([(330, 740), (500, 700), (540, 940), (350, 980)], (64, 84, 92), (56, 68, 82), (118, 146, 166)),
        ([(410, 1180), (620, 1120), (660, 1300), (430, 1340)], (54, 78, 60), (54, 62, 68), (88, 118, 86)),
        # Blue-side Bot Jungle cliffs
        ([(820, 1520), (1050, 1480), (1060, 1690), (840, 1720)], (52, 76, 56), (52, 60, 66), (86, 116, 82)),
        ([(1260, 1590), (1480, 1560), (1500, 1720), (1280, 1740)], (68, 62, 56), (62, 50, 48), (112, 92, 78)),
        # Red-side Top Jungle cliffs
        ([(600, 360), (820, 340), (840, 500), (620, 520)], (70, 90, 100), (58, 70, 84), (126, 156, 176)),
        ([(1040, 380), (1260, 360), (1270, 560), (1050, 590)], (48, 72, 64), (48, 58, 66), (82, 112, 96)),
        # Red-side Bot Jungle cliffs
        ([(1440, 760), (1660, 740), (1680, 940), (1460, 970)], (48, 76, 56), (50, 58, 64), (82, 118, 86)),
        ([(1560, 1120), (1740, 1100), (1760, 1340), (1580, 1360)], (78, 52, 48), (64, 44, 44), (132, 76, 62)),
        # Baron & Drake Pit curved cliff rims
        ([(510, 560), (610, 490), (740, 520), (700, 575), (575, 595)], (68, 86, 98), (52, 64, 78), (118, 146, 168)),
        ([(1390, 1530), (1520, 1505), (1590, 1590), (1485, 1625), (1370, 1595)], (78, 54, 48), (62, 44, 44), (128, 76, 62)),
    ]
    for pts, tc, cc, rc in cliffs:
        draw_cliff_block(img, pts, tc, cc, rc)

    # 6. Place Real Studio-Extracted Landmarks, Trees, Lanterns & Bushes!
    pine = load_prop("prop_pine", 118)
    sakura = load_prop("prop_sakura", 116)
    worldtree = load_prop("prop_worldtree", 170)
    sword = load_prop("prop_sword", 145)
    pyramid = load_prop("prop_pyramid", 150)
    volcano = load_prop("prop_volcano", 155)
    lantern = load_prop("prop_lantern", 52)
    bush = load_prop("prop_bush", 76)

    # Iconic Five-Elements Landmarks on cliff plateaus (never blocking lanes!)
    paste_prop_with_shadow(img, sword, 435, 860)       # NW Snowblade Giant Sword!
    paste_prop_with_shadow(img, worldtree, 1560, 880)  # East World Tree!
    paste_prop_with_shadow(img, volcano, 1660, 1260)   # SE Crimson Volcano!
    paste_prop_with_shadow(img, pyramid, 940, 1630)    # Golden Pyramid Shrine!

    # Lush forest tree clusters perched atop jungle cliffs & map borders
    tree_spots = [
        (pine, 370, 770), (pine, 495, 790), (sakura, 525, 1220), (pine, 445, 1270),
        (pine, 860, 1570), (sakura, 1020, 1600), (pine, 1340, 1640), (pine, 1450, 1660),
        (pine, 670, 420), (sakura, 780, 450), (pine, 1110, 440), (pine, 1220, 490),
        (sakura, 1490, 820), (pine, 1625, 830), (pine, 1630, 1150),
        # Perimeter framing trees
        (pine, 95, 680), (sakura, 95, 1140), (pine, 95, 1540),
        (pine, 720, 95), (sakura, 1180, 95), (pine, 1520, 95),
        (pine, 2010, 660), (sakura, 2010, 1120), (pine, 2010, 1560),
        (pine, 740, 2010), (sakura, 1180, 2010), (pine, 1580, 2010),
    ]
    for prop_im, tx, ty in sorted(tree_spots, key=lambda item: item[2]):
        paste_prop_with_shadow(img, prop_im, tx, ty)

    # Ornate Stone Lanterns lining Mid Bridge & Base Entrances
    for lx, ly in [(940, 1050), (1160, 1050), (500, 1660), (1600, 440)]:
        paste_prop_with_shadow(img, lantern, lx, ly)

    # Lush MOBA Bush Clumps at the exact gameplay bush rectangles!
    for bx, by in [(900, 945), (940, 955), (1195, 1165), (1235, 1175), (305, 550), (315, 610), (1540, 1795), (1595, 1805)]:
        paste_prop_with_shadow(img, bush, bx, by)

    MAPS_DIR.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(MAPS_DIR / "map_3lane_rift.jpg", quality=90)
    print("SUCCESS: Baked high-detail 2100x2100 map_3lane_rift.jpg!")


def build_aram_bridge():
    # Baked at 1800x550 (exact 1:2 scale of 3600x1100 ARAM Skybridge!)
    W, H = 1800, 550
    img = Image.new("RGBA", (W, H), (22, 38, 60, 255))
    d = ImageDraw.Draw(img)

    # Deep Howling-Abyss / Celestial Cloud Chasm backdrop
    for y in range(H):
        t = abs(y - H / 2) / (H / 2)
        c = (int(28 - t * 14), int(52 - t * 22), int(84 - t * 32), 255)
        d.line([(0, y), (W, y)], fill=c)

    # Billowing soft clouds drifting below the bridge
    clouds = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    cd = ImageDraw.Draw(clouds)
    rng = random.Random(88)
    for _ in range(42):
        cx = rng.randint(0, W)
        cy = rng.choice([rng.randint(10, 115), rng.randint(435, 540)])
        rx = rng.randint(60, 150)
        ry = rng.randint(24, 52)
        cd.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(168, 204, 232, 46))
    clouds = clouds.filter(ImageFilter.GaussianBlur(14))
    img.alpha_composite(clouds)

    # Heavy 3D stone bridge under-structure & drop shadow
    d.rectangle([45, 415, W - 45, 456], fill=(38, 44, 56, 255))
    for arch_x in range(120, W - 120, 180):
        d.pieslice([arch_x - 70, 415, arch_x + 70, 488], 180, 360, fill=(18, 30, 48, 255))

    # Main carved stone bridge deck (y=128..422 -> exact 256..844 gameplay walkable width!)
    deck = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dd = ImageDraw.Draw(deck)
    dd.rectangle([42, 112, W - 42, 434], fill=(64, 70, 82, 255), outline=(28, 34, 44, 255), width=4)
    dd.rectangle([50, 128, W - 50, 420], fill=(136, 134, 124, 255))

    # Textured weathered flagstones across the bridge!
    for gx in range(56, W - 56, 36):
        for gy in range(132, 416, 32):
            dv = rng.randint(-14, 12)
            col = (138 + dv, 136 + dv, 126 + dv, 215)
            dd.rectangle([gx + 1, gy + 1, gx + 34, gy + 30], fill=col, outline=(86, 86, 80, 135), width=1)

    # Five Elements inlaid stone medallions along bridge center
    elem_cols = [(115, 206, 248), (64, 178, 232), (82, 194, 112), (242, 108, 68), (242, 196, 76)]
    for i, ec in enumerate(elem_cols):
        mx = 340 + i * 280
        my = 275
        dd.ellipse([mx - 64, my - 64, mx + 64, my + 64], fill=(*ec, 42), outline=(*ec, 195), width=3)
        dd.ellipse([mx - 42, my - 42, mx + 42, my + 42], outline=(235, 230, 210, 145), width=2)

    # Ornate top & bottom stone parapets / railings
    for py in (110, 416):
        dd.rectangle([42, py, W - 42, py + 18], fill=(92, 96, 108, 255), outline=(34, 38, 48, 255), width=2)
        for bx in range(60, W - 60, 72):
            dd.rectangle([bx, py - 4, bx + 20, py + 20], fill=(122, 126, 138, 255), outline=(34, 38, 48, 255), width=2)

    # Blue (West) & Red (East) Fountain Plazas
    dd.ellipse([58, 195, 208, 355], fill=(64, 185, 245, 70), outline=(105, 215, 255, 220), width=4)
    dd.ellipse([W - 208, 195, W - 58, 355], fill=(245, 92, 78, 70), outline=(255, 125, 105, 220), width=4)

    img.alpha_composite(deck)

    # Place Stone Lanterns along bridge railings & Bushes at ARAM bush spots!
    lantern = load_prop("prop_lantern", 44)
    bush = load_prop("prop_bush", 68)
    for lx in range(220, W - 200, 260):
        paste_prop_with_shadow(img, lantern, lx, 122)
        paste_prop_with_shadow(img, lantern, lx, 428)

    for bx, by in [(745, 188), (795, 190), (1010, 188), (1060, 190), (865, 398), (925, 400)]:
        paste_prop_with_shadow(img, bush, bx, by)

    MAPS_DIR.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(MAPS_DIR / "map_aram_bridge.jpg", quality=90)
    print("SUCCESS: Baked high-detail 1800x550 map_aram_bridge.jpg!")


if __name__ == "__main__":
    build_3lane_rift()
    build_aram_bridge()
