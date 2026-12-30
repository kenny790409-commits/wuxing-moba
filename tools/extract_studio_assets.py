#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Studio-Grade Asset Extractor & Background Keying Pipeline for 《五行靈域：百將亂鬥》:
- Uses BFS edge-seeded flood-fill background removal (preserves white robes, eyes, snow, highlights!)
- Extracts all 24 world/structure/minion/monster/prop sprites into godot_project/assets/sprites/world/
- Extracts all 9 flagship HD heroes & studio 4x4 animation sheets into heroes/ and animations/
"""

from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
GODOT = ROOT / "godot_project"
WORLD_DIR = GODOT / "assets" / "sprites" / "world"
HEROES_DIR = GODOT / "assets" / "sprites" / "heroes"
ANIM_DIR = GODOT / "assets" / "sprites" / "animations"
BRAIN_DIR = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/ba086358-86a4-43e5-8b78-a1fdd3c21cbf")


def remove_bg_floodfill(img: Image.Image, tolerance: int = 34) -> Image.Image:
    """Removes exterior uniform background via edge-seeded BFS while preserving interior white/cream pixels."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    # Sample average background color from the 4 corners
    corners = [px[2, 2], px[w - 3, 2], px[2, h - 3], px[w - 3, h - 3]]
    bg_r = sum(c[0] for c in corners) / 4.0
    bg_g = sum(c[1] for c in corners) / 4.0
    bg_b = sum(c[2] for c in corners) / 4.0

    def is_bg(r, g, b):
        return (abs(r - bg_r) + abs(g - bg_g) + abs(b - bg_b)) <= tolerance * 3

    visited = bytearray(w * h)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            if not visited[idx] and is_bg(*px[x, y][:3]):
                visited[idx] = 1
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            idx = y * w + x
            if not visited[idx] and is_bg(*px[x, y][:3]):
                visited[idx] = 1
                q.append((x, y))

    while q:
        x, y = q.popleft()
        px[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                nidx = ny * w + nx
                if not visited[nidx]:
                    r, g, b, a = px[nx, ny]
                    if is_bg(r, g, b):
                        visited[nidx] = 1
                        q.append((nx, ny))

    # Defringe 1px semi-white halo pixels adjacent to transparency
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = px[x, y]
            if a > 0 and (abs(r - bg_r) + abs(g - bg_g) + abs(b - bg_b)) <= (tolerance + 26) * 3:
                if (
                    px[x - 1, y][3] == 0
                    or px[x + 1, y][3] == 0
                    or px[x, y - 1][3] == 0
                    or px[x, y + 1][3] == 0
                ):
                    px[x, y] = (r, g, b, 60)

    return rgba


def fit_to_square(img: Image.Image, size: int, pad: int = 6) -> Image.Image:
    bbox = img.getbbox()
    if not bbox:
        return Image.new("RGBA", (size, size), (0, 0, 0, 0))
    cropped = img.crop(bbox)
    cw, ch = cropped.size
    avail = size - pad * 2
    scale = min(avail / max(1, cw), avail / max(1, ch))
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(resized, ((size - nw) // 2, size - pad - nh))
    return canvas


def slice_grid(src_path: Path, rows: int, cols: int, names: list[str], out_dir: Path, out_size: int = 192):
    im = Image.open(src_path).convert("RGBA")
    W, H = im.size
    cw, ch = W / cols, H / rows
    for idx, name in enumerate(names):
        r, c = divmod(idx, cols)
        cell = im.crop((int(c * cw), int(r * ch), int((c + 1) * cw), int((r + 1) * ch)))
        keyed = remove_bg_floodfill(cell, tolerance=30)
        fitted = fit_to_square(keyed, out_size, pad=6)
        fitted.save(out_dir / f"{name}.png")


def make_animated_sheet_from_single(base_128: Image.Image, accent_rgba=(120, 220, 255, 220)) -> Image.Image:
    """Creates a lively 4x4 (512x512) Idle/Walk/Attack/Cast sprite sheet from an extracted studio hero PNG."""
    sheet = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
    for row in range(4):
        for col in range(4):
            frame = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
            dx, dy, sy, angle = 0, 0, 1.0, 0.0
            if row == 0:  # IDLE breathing
                sy = [1.0, 0.97, 0.95, 0.98][col]
                dy = [0, 2, 3, 1][col]
            elif row == 1:  # WALK stride + tilt
                dy = [0, -7, 0, -7][col]
                angle = [-6, 0, 6, 0][col]
            elif row == 2:  # ATTACK lunge + slash arc
                dx = [-6, 8, 12, 2][col]
                angle = [10, -8, -14, -2][col]
            elif row == 3:  # CAST levitate + elemental aura
                dy = [-2, -8, -11, -4][col]
                sy = [0.98, 1.03, 1.05, 1.0][col]

            # Magic circle under hero on Cast row
            if row == 3:
                d = ImageDraw.Draw(frame)
                rr = [22, 34, 46, 36][col]
                d.ellipse([64 - rr, 108 - rr // 3, 64 + rr, 118 + rr // 3], outline=accent_rgba, width=3)

            nh = max(1, int(128 * sy))
            transformed = base_128.resize((128, nh), Image.Resampling.LANCZOS)
            if angle != 0:
                transformed = transformed.rotate(angle, resample=Image.Resampling.BICUBIC, expand=False)
            frame.alpha_composite(transformed, (dx, 128 - nh + dy))

            # Attack slash ribbon
            if row == 2 and col in (1, 2):
                d = ImageDraw.Draw(frame)
                d.arc([58, 22, 122, 98], 280, 75, fill=(255, 255, 255, 235), width=6)
                d.arc([54, 24, 120, 96], 285, 70, fill=accent_rgba, width=3)

            sheet.alpha_composite(frame, (col * 128, row * 128))
    return sheet


def extract_flagship_heroes():
    # 1. Extract the 8 flagship heroes from chibi_heroes_concept
    concept_8 = Image.open(BRAIN_DIR / "chibi_heroes_concept_1798607814856.jpg").convert("RGBA")
    W, H = concept_8.size
    # Trim grass strip slightly at bottom while keeping characters cleanly separated in 8 columns
    flag8_ids = [1, 26, 51, 76, 101, 126, 151, 176]
    flag8_accents = {
        1: (123, 227, 255, 230),
        26: (80, 220, 255, 230),
        51: (120, 240, 140, 230),
        76: (255, 130, 50, 230),
        101: (255, 215, 80, 230),
        126: (140, 215, 255, 230),
        151: (60, 220, 255, 230),
        176: (255, 220, 110, 230),
    }
    x_margin = int(W * 0.015)
    usable_w = W - x_margin * 2
    col_w = usable_w / 8.0
    y_top, y_bot = int(H * 0.21), int(H * 0.72)

    for i, hid in enumerate(flag8_ids):
        x0 = int(x_margin + i * col_w)
        x1 = int(x_margin + (i + 1) * col_w)
        cell = concept_8.crop((x0, y_top, x1, y_bot))
        keyed = remove_bg_floodfill(cell, tolerance=32)
        # Clean any residual bottom sandy strip touching the very bottom edge
        w_c, h_c = keyed.size
        px = keyed.load()
        for y in range(h_c - 10, h_c):
            for x in range(w_c):
                r, g, b, a = px[x, y]
                if a > 0 and r > 180 and g > 155 and b < 165:
                    px[x, y] = (0, 0, 0, 0)
        hero_128 = fit_to_square(keyed, 128, pad=4)
        hero_128.save(HEROES_DIR / f"hero_{hid:03d}.png")
        anim = make_animated_sheet_from_single(hero_128, flag8_accents[hid])
        anim.save(ANIM_DIR / f"hero_{hid:03d}_sheet.png")

    # 2. Extract dedicated studio 4-pose art for #001, #026, #126, #200!
    pose_src = Image.open(BRAIN_DIR / "flagship_animations_concept_1798609394048.jpg").convert("RGBA")
    PW, PH = pose_src.size
    pose_heroes = [1, 26, 126, 200]
    row_h = PH / 4.0
    col_w = PW / 4.0

    for r_idx, hid in enumerate(pose_heroes):
        poses = []
        for c_idx in range(4):
            cell = pose_src.crop((int(c_idx * col_w), int(r_idx * row_h), int((c_idx + 1) * col_w), int((r_idx + 1) * row_h)))
            keyed = remove_bg_floodfill(cell, tolerance=28)
            poses.append(fit_to_square(keyed, 128, pad=4))

        # Save #200 HongMeng's crisp Idle pose as hero_200.png!
        if hid == 200:
            poses[0].save(HEROES_DIR / "hero_200.png")

        # Build true 4x4 animation sheet where each row uses its dedicated studio pose + 4-frame smooth motion!
        sheet = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
        for st_row in range(4):
            base_pose = poses[st_row]
            for f_col in range(4):
                frame = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
                dx, dy, sy, ang = 0, 0, 1.0, 0.0
                if st_row == 0:
                    sy = [1.0, 0.97, 0.95, 0.98][f_col]
                    dy = [0, 2, 3, 1][f_col]
                elif st_row == 1:
                    dy = [0, -7, -2, -7][f_col]
                    ang = [-5, 0, 5, 0][f_col]
                elif st_row == 2:
                    dx = [-6, 6, 10, 2][f_col]
                    ang = [8, -4, -10, 0][f_col]
                elif st_row == 3:
                    dy = [-2, -8, -11, -4][f_col]
                    sy = [0.98, 1.03, 1.05, 1.0][f_col]

                nh = max(1, int(128 * sy))
                tf = base_pose.resize((128, nh), Image.Resampling.LANCZOS)
                if ang != 0:
                    tf = tf.rotate(ang, resample=Image.Resampling.BICUBIC, expand=False)
                frame.alpha_composite(tf, (dx, 128 - nh + dy))
                sheet.alpha_composite(frame, (f_col * 128, st_row * 128))
        sheet.save(ANIM_DIR / f"hero_{hid:03d}_sheet.png")


def main():
    WORLD_DIR.mkdir(parents=True, exist_ok=True)
    HEROES_DIR.mkdir(parents=True, exist_ok=True)
    ANIM_DIR.mkdir(parents=True, exist_ok=True)

    # Extract 12 Structures & Minions
    slice_grid(
        BRAIN_DIR / "structures_minions_sheet_1798613479065.jpg",
        3,
        4,
        [
            "turret_blue", "turret_red", "nexus_blue", "nexus_red",
            "minion_blue_melee", "minion_blue_ranged", "minion_blue_cannon", "shrine_lotus",
            "minion_red_melee", "minion_red_ranged", "minion_red_cannon", "prop_lantern",
        ],
        WORLD_DIR,
        out_size=192,
    )

    # Extract 12 Jungle Monsters, Epic Bosses & Five-Elements Props
    slice_grid(
        BRAIN_DIR / "monsters_props_sheet_1798613536231.jpg",
        3,
        4,
        [
            "monster_blue_buff", "monster_red_buff", "monster_wolf", "monster_drake",
            "monster_baron", "prop_pine", "prop_sakura", "prop_worldtree",
            "prop_sword", "prop_pyramid", "prop_volcano", "prop_bush",
        ],
        WORLD_DIR,
        out_size=224,
    )

    # Extract 9 studio-grade flagship heroes & 4x4 animations
    extract_flagship_heroes()
    print("SUCCESS: Extracted 24 studio world/tower/minion/monster sprites + 9 flagship HD heroes & 4x4 animations!")


if __name__ == "__main__":
    main()
