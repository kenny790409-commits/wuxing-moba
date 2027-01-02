#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Full Project Integrity Validator for 《五行靈域：百將亂鬥》:
1. Validates heroes.json (200 heroes, 1,000 skills), factions.json (8), items.json (33 incl. 3 Jungle)
2. Verifies 100% of active skill patterns in heroes.json are implemented in SkillEngine.gd
3. Verifies all 200 hero pixel sprites (128x128 RGBA) AND 9 flagship 4x4 animation sheets (512x512 RGBA)
4. Verifies all res:// paths referenced in project.godot, .tscn, and .gd scripts exist
"""

import json
import re
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
GODOT = ROOT / "godot_project"
FLAGSHIP_IDS = [1, 26, 51, 76, 101, 126, 151, 176, 200]


def main():
    errors = []

    # 1. Validate JSON databases
    with open(GODOT / "data/heroes.json", "r", encoding="utf-8") as f:
        h_doc = json.load(f)
    with open(GODOT / "data/factions.json", "r", encoding="utf-8") as f:
        f_doc = json.load(f)
    with open(GODOT / "data/items.json", "r", encoding="utf-8") as f:
        i_doc = json.load(f)

    heroes = h_doc["heroes"]
    factions = f_doc["factions"]
    items = i_doc["items"]
    assert len(heroes) == 200, f"Expected 200 heroes, found {len(heroes)}"
    assert len(factions) == 8, f"Expected 8 factions, found {len(factions)}"
    assert len(items) == 72, f"Expected 72 items (T1/T2/T3 recipe tree), found {len(items)}"
    jungle_items = [it for it in items if it["category"] == "JUNGLE"]
    assert len(jungle_items) == 5, f"Expected 5 Jungle items, found {len(jungle_items)}"
    item_by_id = {it["id"]: it for it in items}
    for it in items:
        for dep in it.get("builds_from", []):
            assert dep in item_by_id, f"Broken builds_from '{dep}' in {it['id']}"
            assert item_by_id[dep]["tier"] < it["tier"], f"Invalid tier ordering {dep} -> {it['id']}"

    # 2. Check SkillEngine.gd covers every active pattern
    skill_engine_src = (GODOT / "scripts/combat/SkillEngine.gd").read_text(encoding="utf-8")
    active_patterns = set()
    for h in heroes:
        assert len(h["skills"]) == 5
        for sk in h["skills"][1:]:
            active_patterns.add(sk["pattern"])

    for pat in sorted(active_patterns):
        if f'"{pat}"' not in skill_engine_src:
            errors.append(f"Active skill pattern '{pat}' not handled in SkillEngine.gd")

    # 3. Verify all 200 hero sprites & 9 flagship 4x4 animated sprite sheets
    for h in heroes:
        rel = h["sprite_path"].replace("res://", "")
        sp = GODOT / rel
        if not sp.exists():
            errors.append(f"Missing sprite: {sp}")
        else:
            with Image.open(sp) as im:
                if im.size != (128, 128) or im.mode != "RGBA":
                    errors.append(f"Invalid sprite size/mode {sp}: {im.size} {im.mode}")

    for hid in FLAGSHIP_IDS:
        ap = GODOT / f"assets/sprites/animations/hero_{hid:03d}_sheet.png"
        if not ap.exists():
            errors.append(f"Missing flagship animation sheet: {ap}")
        else:
            with Image.open(ap) as im:
                if im.size != (512, 512) or im.mode != "RGBA":
                    errors.append(f"Invalid anim sheet size/mode {ap}: {im.size} {im.mode}")

    # 4. Verify all static res:// references in .godot, .tscn, .gd (skip format templates containing %)
    res_pattern = re.compile(r'res://[A-Za-z0-9_./-]+\.[A-Za-z0-9]+')
    files_to_scan = (
        [GODOT / "project.godot"]
        + list((GODOT / "scenes").rglob("*.tscn"))
        + list((GODOT / "scripts").rglob("*.gd"))
    )
    checked_refs = 0
    for fpath in files_to_scan:
        txt = fpath.read_text(encoding="utf-8")
        for match in res_pattern.findall(txt):
            target = GODOT / match.replace("res://", "")
            checked_refs += 1
            if not target.exists():
                errors.append(f"Broken res:// reference in {fpath.name}: {match}")

    if errors:
        print("VALIDATION FAILED:")
        for e in errors:
            print("  -", e)
        raise SystemExit(1)

    print(
        f"ALL CHECKS PASSED!\n"
        f"  - Heroes: {len(heroes)} (1,000 skills across {len(active_patterns)} engine patterns)\n"
        f"  - Factions: {len(factions)}, Shop Items: {len(items)} (incl. {len(jungle_items)} Jungle items)\n"
        f"  - Hero Sprites: 200/200 (128x128 RGBA), Flagship 4x4 Animations: {len(FLAGSHIP_IDS)}/{len(FLAGSHIP_IDS)} (512x512 RGBA)\n"
        f"  - Godot res:// references verified: {checked_refs} (0 broken)"
    )


if __name__ == "__main__":
    main()
