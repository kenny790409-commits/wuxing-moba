#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Generates complete data-driven MOBA databases for 《五行靈域：百將亂鬥》:
- godot_project/data/heroes.json   (200 unique heroes, 1,000 skills)
- godot_project/data/factions.json (8 factions with lore & palettes)
- godot_project/data/items.json    (30 balanced MOBA shop items)
- docs/HERO_ROSTER_200.md          (Readable encyclopedia of all 200 heroes)
"""

import json
import os
import random
from pathlib import Path

from factions_1_2 import FACTION_1_METAL, FACTION_2_WATER
from factions_3_4 import FACTION_3_WOOD, FACTION_4_FIRE
from factions_5_6 import FACTION_5_EARTH, FACTION_6_MORTAL
from factions_7_8 import FACTION_7_ABYSS, FACTION_8_CELESTIAL

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "godot_project" / "data"
DOCS_DIR = ROOT / "docs"

FACTIONS_META = [
    {
        "id": "metal_snowblade",
        "cn_name": "金・雪劍宗",
        "en_name": "Snowblade Peak",
        "element": "金",
        "region": "西方雪劍高峰",
        "color": "#7be3ff",
        "secondary_color": "#4a6b8a",
        "description": "矗立著千年巨劍的極西雪峰，匯聚劍仙、玄鐵鍛師與極寒刺客。"
    },
    {
        "id": "water_pagoda",
        "cn_name": "水・青蓮水閣",
        "en_name": "Azure Pagoda Lake",
        "element": "水",
        "region": "北方青蓮仙湖",
        "color": "#29b6f6",
        "secondary_color": "#01579b",
        "description": "湖心寶塔矗立的北方仙境，擅長水墨法術、靈露治癒與迷霧身法。"
    },
    {
        "id": "wood_worldtree",
        "cn_name": "木・古樹靈森",
        "en_name": "Worldtree Grove",
        "element": "木",
        "region": "東方世界巨樹",
        "color": "#4caf50",
        "secondary_color": "#1b5e20",
        "description": "遮天蔽日的東方世界古樹，孕育樹靈、毒藥師、百花精靈與林間遊俠。"
    },
    {
        "id": "fire_caldera",
        "cn_name": "火・赤焰熔域",
        "en_name": "Crimson Caldera",
        "element": "火",
        "region": "南方赤炎火山",
        "color": "#ff5722",
        "secondary_color": "#b71c1c",
        "description": "熔岩奔流的南方火山地帶，盛產炎魔、火鳳法師、神爐鐵匠與火藥砲手。"
    },
    {
        "id": "earth_pyramid",
        "cn_name": "土・黃金古殿",
        "en_name": "Golden Ziggurat",
        "element": "土",
        "region": "中央黃沙金殿",
        "color": "#f9a825",
        "secondary_color": "#5d4037",
        "description": "大陸正中的古老階梯砂岩神殿，沉睡著沙皇、陶俑軍陣與流沙守護者。"
    },
    {
        "id": "mortal_citadel",
        "cn_name": "人・青瓦古城",
        "en_name": "Jade-Tile Citadel",
        "element": "人",
        "region": "西南古城梯田",
        "color": "#e91e63",
        "secondary_color": "#37474f",
        "description": "煙火鼎盛的西南青瓦皇城與稻田，臥虎藏龍——從御前侍衛到浣衣局總管皆為高手。"
    },
    {
        "id": "abyss_maelstrom",
        "cn_name": "溟・滄溟漩渦",
        "en_name": "Abyssal Maelstrom",
        "element": "溟",
        "region": "東北無盡漩渦",
        "color": "#00bcd4",
        "secondary_color": "#1a237e",
        "description": "東北狂暴海域的巨型漩渦，龍皇、幽靈艦隊、雷鯊與深海巨怪稱霸此地。"
    },
    {
        "id": "celestial_mystic",
        "cn_name": "玄・天機散修",
        "en_name": "Celestial Wanderers",
        "element": "玄",
        "region": "雲海天機秘境",
        "color": "#ab47bc",
        "secondary_color": "#311b92",
        "description": "超脫五行之外的符籙道君、陰陽雙子、機關偶童與天庭神將。"
    },
]

FACTION_BY_ID = {f["id"]: f for f in FACTIONS_META}

ROLE_CN = {
    "TANK": "坦克",
    "FIGHTER": "戰士",
    "ASSASSIN": "刺客",
    "MAGE": "法師",
    "MARKSMAN": "射手",
    "SUPPORT": "輔助",
}

ROLE_BASE_STATS = {
    "TANK":     {"hp": 660, "hp_lvl": 98, "ad": 62, "ad_lvl": 3.4, "ap": 0,  "armor": 38, "armor_lvl": 4.4, "mr": 34, "mr_lvl": 2.1, "ms": 340, "as": 0.66},
    "FIGHTER":  {"hp": 610, "hp_lvl": 92, "ad": 66, "ad_lvl": 3.8, "ap": 0,  "armor": 34, "armor_lvl": 3.9, "mr": 32, "mr_lvl": 1.9, "ms": 345, "as": 0.72},
    "ASSASSIN": {"hp": 560, "hp_lvl": 82, "ad": 64, "ad_lvl": 3.6, "ap": 0,  "armor": 28, "armor_lvl": 3.3, "mr": 31, "mr_lvl": 1.8, "ms": 355, "as": 0.76},
    "MAGE":     {"hp": 530, "hp_lvl": 78, "ad": 52, "ad_lvl": 2.6, "ap": 15, "armor": 23, "armor_lvl": 3.1, "mr": 30, "mr_lvl": 1.3, "ms": 335, "as": 0.65},
    "MARKSMAN": {"hp": 545, "hp_lvl": 80, "ad": 61, "ad_lvl": 3.5, "ap": 0,  "armor": 25, "armor_lvl": 3.2, "mr": 29, "mr_lvl": 1.3, "ms": 335, "as": 0.78},
    "SUPPORT":  {"hp": 555, "hp_lvl": 82, "ad": 54, "ad_lvl": 2.8, "ap": 12, "armor": 27, "armor_lvl": 3.4, "mr": 31, "mr_lvl": 1.5, "ms": 340, "as": 0.66},
}

ITEMS_DATA = [
    # Starting Items (4)
    {"id": "iron_blade", "cn_name": "雪鐵短刃", "category": "START", "cost": 450, "stats": {"ad": 10, "hp": 80, "lifesteal": 0.03}, "desc": "開局物理必備，提供攻擊與基礎吸血。"},
    {"id": "jade_ring", "cn_name": "青蓮靈戒", "category": "START", "cost": 450, "stats": {"ap": 18, "hp": 70, "mana_regen": 1.5}, "desc": "開局法師飾品，強化法強與回魔。"},
    {"id": "bark_shield", "cn_name": "古樹圓盾", "category": "START", "cost": 450, "stats": {"hp": 120, "armor": 6, "hp_regen": 2.0}, "desc": "坦克對線神器，大幅提升抗壓續航。"},
    {"id": "coin_pouch", "cn_name": "古城招財袋", "category": "START", "cost": 400, "stats": {"ap": 10, "hp": 60, "gold_per_10": 4}, "desc": "輔助專屬，持續產生額外金幣。"},

    # Boots (5)
    {"id": "swift_boots", "cn_name": "疾風草鞋", "category": "BOOTS", "cost": 900, "stats": {"ms": 55}, "desc": "高機動跑線神靴。"},
    {"id": "steel_greaves", "cn_name": "玄鐵戰靴", "category": "BOOTS", "cost": 1100, "stats": {"ms": 45, "armor": 22}, "desc": "有效抵禦敵方射手與物理刺客。"},
    {"id": "lotus_sandals", "cn_name": "清蓮法履", "category": "BOOTS", "cost": 1100, "stats": {"ms": 45, "mr": 25, "tenacity": 0.25}, "desc": "縮短受控時間並提升魔抗。"},
    {"id": "thunder_boots", "cn_name": "迅雷攻速靴", "category": "BOOTS", "cost": 1100, "stats": {"ms": 45, "as_pct": 0.30}, "desc": "射手與普攻型戰士必出。"},
    {"id": "mystic_boots", "cn_name": "天機法穿靴", "category": "BOOTS", "cost": 1100, "stats": {"ms": 45, "ap": 20, "cdr": 0.12}, "desc": "縮短技能冷卻並提升爆發法傷。"},

    # Physical / AD Items (7)
    {"id": "snow_infinity", "cn_name": "雪峰無盡巨劍", "category": "AD", "cost": 3400, "stats": {"ad": 75, "crit": 0.25}, "desc": "暴擊輸出核心，普攻暴擊威力倍增。"},
    {"id": "crimson_cleaver", "cn_name": "赤焰破甲戰斧", "category": "AD", "cost": 3000, "stats": {"ad": 50, "hp": 350, "cdr": 0.15, "armor_pen": 0.20}, "desc": "戰士核心裝，兼顧坦度與破甲。"},
    {"id": "blood_gourd", "cn_name": "嗜血酒葫蘆", "category": "AD", "cost": 3200, "stats": {"ad": 65, "lifesteal": 0.18, "crit": 0.20}, "desc": "高額物理吸血，團戰續航無雙。"},
    {"id": "shadow_dagger", "cn_name": "錦衣繡春影刃", "category": "AD", "cost": 2900, "stats": {"ad": 62, "armor_pen": 0.25, "ms": 20, "cdr": 0.15}, "desc": "刺客秒殺後排必備高穿透利刃。"},
    {"id": "bamboo_bow", "cn_name": "翠竹連珠神弓", "category": "AD", "cost": 2800, "stats": {"ad": 40, "as_pct": 0.45, "crit": 0.25, "ms": 15}, "desc": "大幅強化攻速與拉打機動性。"},
    {"id": "dragon_halberd", "cn_name": "滄溟破軍戟", "category": "AD", "cost": 3100, "stats": {"ad": 70, "hp": 250, "as_pct": 0.25}, "desc": "對低血目標造成額外斬殺壓制力。"},
    {"id": "golden_pickaxe", "cn_name": "古殿裂甲神鎬", "category": "AD", "cost": 3000, "stats": {"ad": 55, "armor_pen": 0.35, "crit": 0.20}, "desc": "專剋高護甲重裝坦克的破甲神器。"},

    # Magic / AP Items (6)
    {"id": "celestial_crown", "cn_name": "鴻蒙法神冠", "category": "AP", "cost": 3600, "stats": {"ap": 135}, "desc": "極致法術強度增幅，法師終極大件。"},
    {"id": "pagoda_staff", "cn_name": "青蓮回音寶杖", "category": "AP", "cost": 3000, "stats": {"ap": 85, "mana": 450, "cdr": 0.20}, "desc": "技能清兵與爆發消耗兩相宜。"},
    {"id": "volcano_mask", "cn_name": "熔岩灼魂面具", "category": "AP", "cost": 3100, "stats": {"ap": 75, "hp": 300, "magic_pen": 0.18}, "desc": "持續灼燒敵軍，專燒高血量坦克。"},
    {"id": "ice_hourglass", "cn_name": "寒玉凝時沙漏", "category": "AP", "cost": 2900, "stats": {"ap": 70, "armor": 40, "cdr": 0.15}, "desc": "法師保命神器，抵禦刺客切入。"},
    {"id": "abyss_orb", "cn_name": "深淵虛空法球", "category": "AP", "cost": 2800, "stats": {"ap": 75, "magic_pen": 0.35}, "desc": "瓦解敵方高額魔防的穿透法寶。"},
    {"id": "ink_scroll", "cn_name": "山河疾行畫卷", "category": "AP", "cost": 2700, "stats": {"ap": 80, "ms": 25, "hp": 200}, "desc": "游走支援型法師首選。"},

    # Tank / Defense Items (5)
    {"id": "sunfire_armor", "cn_name": "炎嶽日炎神鎧", "category": "TANK", "cost": 2800, "stats": {"hp": 450, "armor": 50, "cdr": 0.10}, "desc": "持續灼燒周圍敵人並大幅提升物防。"},
    {"id": "turtle_shell", "cn_name": "玄武鎮海重甲", "category": "TANK", "cost": 2900, "stats": {"hp": 500, "mr": 60, "hp_regen": 5.0}, "desc": "極致魔法防禦與強力回血被動。"},
    {"id": "thorn_carapace", "cn_name": "棘甲反傷背心", "category": "TANK", "cost": 2700, "stats": {"hp": 350, "armor": 70}, "desc": "反彈物理普攻並克制高吸血英雄。"},
    {"id": "worldtree_heart", "cn_name": "世界樹不滅心", "category": "TANK", "cost": 3100, "stats": {"hp": 850, "hp_regen": 8.0, "cdr": 0.10}, "desc": "海量生命值，脫戰迅速滿血（ARAM神裝！）。"},
    {"id": "sand_aegis", "cn_name": "黃金古殿石盾", "category": "TANK", "cost": 3000, "stats": {"hp": 400, "armor": 45, "mr": 45}, "desc": "雙防均衡，團戰吸收海量集火傷害。"},

    # Support Items (3)
    {"id": "lotus_censer", "cn_name": "百草祈福香爐", "category": "SUPPORT", "cost": 2300, "stats": {"ap": 50, "cdr": 0.15, "mana_regen": 4.0}, "desc": "治療與護盾強化隊友攻速與輸出。"},
    {"id": "imperial_bell", "cn_name": "乾清淨化金鈴", "category": "SUPPORT", "cost": 2300, "stats": {"hp": 250, "mr": 35, "cdr": 0.15, "mana_regen": 3.5}, "desc": "保護後排核心免遭控制集火。"},
    {"id": "lantern_ward", "cn_name": "暖燈守護靈籠", "category": "SUPPORT", "cost": 2400, "stats": {"hp": 320, "armor": 30, "mr": 30, "cdr": 0.15}, "desc": "為周圍隊友提供額外護盾與雙防光環。"},

    # Jungle Items (3)
    {"id": "hunter_knife", "cn_name": "靈林狩獵短刀", "category": "JUNGLE", "cost": 450, "stats": {"ad": 12, "lifesteal": 0.08, "ms": 15}, "desc": "打野起手神器，清野吸血並強化重擊傷害。"},
    {"id": "frost_smite_blade", "cn_name": "雪峰追獵寒刃", "category": "JUNGLE", "cost": 2650, "stats": {"ad": 55, "as_pct": 0.25, "cdr": 0.15, "ms": 20}, "desc": "強化重擊可偷取移速，適合抓人型打野。"},
    {"id": "ember_smite_blade", "cn_name": "赤焰焚野重刃", "category": "JUNGLE", "cost": 2700, "stats": {"ad": 48, "hp": 320, "lifesteal": 0.12, "armor_pen": 0.15}, "desc": "強化打野單挑與對小龍／聖獸的斬殺能力。"},
]


def build_skill_object(slot, raw_skill, role, faction_color, accent_color, rng):
    if slot == "P":
        name, pattern, effect, desc = raw_skill
        return {
            "slot": "P",
            "name": name,
            "pattern": pattern,
            "damage_type": "NONE",
            "effect": effect,
            "description": desc,
            "cooldown": 0.0,
            "cost": 0,
            "range": 0,
            "radius": 180 if "aura" in pattern else 0,
            "base_damage": 25,
            "ad_ratio": 0.25 if role in ("FIGHTER", "ASSASSIN", "MARKSMAN") else 0.0,
            "ap_ratio": 0.25 if role in ("MAGE", "SUPPORT") else 0.0,
            "cc_duration": 0.6 if effect in ("stun", "root", "slow") else 0.0,
            "duration": 3.0,
            "vfx_color": accent_color,
        }

    name, pattern, dmg_type, effect, desc = raw_skill
    is_ult = (slot == "R")

    # Cooldowns & costs scaled by slot and pattern
    if is_ult:
        cd = round(rng.uniform(42.0, 62.0), 1)
        cost = 100
        base_dmg = rng.randint(210, 310) if dmg_type != "NONE" else 0
        ratio = round(rng.uniform(0.75, 1.05), 2) if dmg_type != "NONE" else 0.0
    else:
        slot_cd = {"Q": (5.0, 8.0), "W": (7.5, 12.0), "E": (9.0, 14.0)}[slot]
        cd = round(rng.uniform(*slot_cd), 1)
        cost = {"Q": 40, "W": 55, "E": 65}[slot]
        base_dmg = rng.randint(75, 130) if dmg_type != "NONE" else 0
        ratio = round(rng.uniform(0.45, 0.72), 2) if dmg_type != "NONE" else 0.0

    # Targeting & geometry by pattern
    pattern_defaults = {
        "skillshot":     {"range": 620, "radius": 44,  "speed": 980,  "dash": 0,   "dur": 0.0},
        "homing":        {"range": 520, "radius": 36,  "speed": 880,  "dash": 0,   "dur": 0.0},
        "cone":          {"range": 260, "radius": 180, "speed": 0,    "dash": 0,   "dur": 0.25},
        "aoe_circle":    {"range": 560, "radius": 160, "speed": 0,    "dash": 0,   "dur": 0.45},
        "aoe_self":      {"range": 0,   "radius": 220, "speed": 0,    "dash": 0,   "dur": 0.35},
        "zone":          {"range": 520, "radius": 185, "speed": 0,    "dash": 0,   "dur": 4.0},
        "dash":          {"range": 380, "radius": 95,  "speed": 1100, "dash": 340, "dur": 0.28},
        "dash_target":   {"range": 480, "radius": 100, "speed": 1250, "dash": 440, "dur": 0.25},
        "buff_self":     {"range": 0,   "radius": 120, "speed": 0,    "dash": 0,   "dur": 4.5},
        "ally_support":  {"range": 540, "radius": 200, "speed": 0,    "dash": 0,   "dur": 3.5},
        "hook_pull":     {"range": 640, "radius": 42,  "speed": 1080, "dash": 0,   "dur": 0.4},
        "summon_turret": {"range": 420, "radius": 110, "speed": 0,    "dash": 0,   "dur": 8.0},
        "channel_beam":  {"range": 680, "radius": 120, "speed": 1200, "dash": 0,   "dur": 2.2},
        "global_strike": {"range": 1800,"radius": 210, "speed": 1250, "dash": 0,   "dur": 0.8},
    }
    pd = pattern_defaults[pattern]
    s_range = int(pd["range"] * (1.2 if is_ult and pd["range"] > 0 else 1.0))
    s_radius = int(pd["radius"] * (1.3 if is_ult else 1.0))

    cc_durations = {
        "stun": 1.35 if is_ult else 0.95,
        "knockup": 1.2 if is_ult else 0.85,
        "root": 1.6 if is_ult else 1.15,
        "silence": 1.6 if is_ult else 1.1,
        "fear": 1.4 if is_ult else 1.0,
        "taunt": 1.5 if is_ult else 1.1,
        "slow": 2.4 if is_ult else 1.8,
        "blind": 2.0 if is_ult else 1.5,
        "knockback": 0.5,
        "pull": 0.65,
    }
    cc_dur = cc_durations.get(effect, 0.0)

    shield_amt = (220 if is_ult else 115) if effect in ("shield", "invuln") else 0
    heal_amt = (240 if is_ult else 110) if effect in ("heal", "lifesteal") else 0

    ad_ratio = ratio if dmg_type == "PHYS" else (round(ratio * 0.5, 2) if dmg_type == "TRUE" and role in ("FIGHTER", "ASSASSIN", "MARKSMAN", "TANK") else 0.0)
    ap_ratio = ratio if dmg_type == "MAGIC" else (round(ratio * 0.6, 2) if dmg_type == "TRUE" and role in ("MAGE", "SUPPORT") else 0.0)
    if dmg_type == "TRUE" and ad_ratio == 0.0 and ap_ratio == 0.0:
        ad_ratio = round(ratio * 0.5, 2)

    return {
        "slot": slot,
        "name": name,
        "pattern": pattern,
        "damage_type": dmg_type,
        "effect": effect,
        "description": desc,
        "cooldown": cd,
        "cost": cost,
        "range": s_range,
        "radius": s_radius,
        "base_damage": base_dmg,
        "ad_ratio": ad_ratio,
        "ap_ratio": ap_ratio,
        "cc_duration": cc_dur,
        "dash_distance": pd["dash"],
        "projectile_speed": pd["speed"],
        "shield_amount": shield_amt,
        "heal_amount": heal_amt,
        "duration": pd["dur"] if pd["dur"] > 0 else (3.5 if effect in ("as_buff", "ms_buff", "stealth", "burn", "poison", "bleed") else 0.0),
        "vfx_color": accent_color if is_ult else faction_color,
    }


def main():
    all_raw = (
        FACTION_1_METAL
        + FACTION_2_WATER
        + FACTION_3_WOOD
        + FACTION_4_FIRE
        + FACTION_5_EARTH
        + FACTION_6_MORTAL
        + FACTION_7_ABYSS
        + FACTION_8_CELESTIAL
    )

    assert len(all_raw) == 200, f"Expected 200 heroes, got {len(all_raw)}"

    seen_ids = set()
    seen_cn = set()
    seen_en = set()
    heroes_out = []
    role_counts = {r: 0 for r in ROLE_CN}
    faction_counts = {f["id"]: 0 for f in FACTIONS_META}

    for entry in all_raw:
        hid, cn_name, title, en_name, faction_id, role, range_type, resource, visual, lore, skills_5 = entry
        assert hid not in seen_ids, f"Duplicate hero ID: {hid}"
        assert cn_name not in seen_cn, f"Duplicate Chinese name: {cn_name}"
        assert en_name not in seen_en, f"Duplicate English name: {en_name}"
        assert faction_id in FACTION_BY_ID, f"Invalid faction: {faction_id}"
        assert role in ROLE_BASE_STATS, f"Invalid role: {role}"
        assert len(skills_5) == 5, f"Hero {hid} must have 5 skills"

        seen_ids.add(hid)
        seen_cn.add(cn_name)
        seen_en.add(en_name)
        role_counts[role] += 1
        faction_counts[faction_id] += 1

        rng = random.Random(hid * 10007 + 42)
        base = ROLE_BASE_STATS[role]
        hat, weapon, c_pri, c_sec, c_acc = visual
        f_color = FACTION_BY_ID[faction_id]["color"]

        atk_range = rng.randint(430, 520) if range_type == "RANGED" else rng.randint(115, 165)
        if role == "MARKSMAN":
            atk_range = rng.randint(490, 560)

        res_max = {"MANA": 420, "ENERGY": 200, "RAGE": 100, "NONE": 0}[resource]

        stats = {
            "hp": int(base["hp"] + rng.randint(-25, 30)),
            "hp_per_lvl": base["hp_lvl"],
            "resource_type": resource,
            "resource_max": res_max,
            "ad": int(base["ad"] + rng.randint(-4, 5)),
            "ad_per_lvl": base["ad_lvl"],
            "ap": base["ap"],
            "armor": int(base["armor"] + rng.randint(-3, 3)),
            "armor_per_lvl": base["armor_lvl"],
            "mr": int(base["mr"] + rng.randint(-2, 3)),
            "mr_per_lvl": base["mr_lvl"],
            "move_speed": int(base["ms"] + rng.randint(-5, 10)),
            "attack_range": atk_range,
            "attack_speed": round(base["as"] + rng.uniform(-0.03, 0.04), 2),
        }

        slots = ["P", "Q", "W", "E", "R"]
        skills = [
            build_skill_object(slots[i], skills_5[i], role, f_color, c_acc, rng)
            for i in range(5)
        ]
        # Zero out mana cost for energy/rage/none heroes appropriately
        for sk in skills[1:]:
            if resource == "ENERGY":
                sk["cost"] = 50 if sk["slot"] != "R" else 0
            elif resource in ("RAGE", "NONE"):
                sk["cost"] = 0

        heroes_out.append({
            "id": hid,
            "code": f"hero_{hid:03d}",
            "cn_name": cn_name,
            "title": title,
            "en_name": en_name,
            "faction": faction_id,
            "faction_cn": FACTION_BY_ID[faction_id]["cn_name"],
            "role": role,
            "role_cn": ROLE_CN[role],
            "range_type": range_type,
            "lore": lore,
            "sprite_path": f"res://assets/sprites/heroes/hero_{hid:03d}.png",
            "visual": {
                "hat": hat,
                "weapon": weapon,
                "primary_color": c_pri,
                "secondary_color": c_sec,
                "accent_color": c_acc,
            },
            "stats": stats,
            "skills": skills,
        })

    assert seen_ids == set(range(1, 201)), "IDs must be contiguous 1..200"

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    DOCS_DIR.mkdir(parents=True, exist_ok=True)

    with open(DATA_DIR / "factions.json", "w", encoding="utf-8") as f:
        json.dump({"factions": FACTIONS_META}, f, ensure_ascii=False, indent=2)

    with open(DATA_DIR / "items.json", "w", encoding="utf-8") as f:
        json.dump({"items": ITEMS_DATA}, f, ensure_ascii=False, indent=2)

    with open(DATA_DIR / "heroes.json", "w", encoding="utf-8") as f:
        json.dump({
            "version": "1.0.0",
            "total_heroes": len(heroes_out),
            "role_summary": role_counts,
            "faction_summary": faction_counts,
            "heroes": heroes_out,
        }, f, ensure_ascii=False, indent=2)

    # Generate human-readable Markdown Encyclopedia
    md_lines = [
        "# 《五行靈域：百將亂鬥》200 位英雄完整技能圖鑑",
        "",
        "本圖鑑對應專案資料庫 [`heroes.json`](../godot_project/data/heroes.json)，共收錄 **200 位獨特英雄** 與 **1,000 個可執行技能**（每位英雄均具備 被動 P + Q + W + E + 大絕 R，由 `SkillEngine.gd` 數據驅動直接載入執行）。",
        "",
        "## 陣營與定位分佈統計",
        "",
        "| 定位 | 數量 | 佔比 |",
        "| :--- | ---: | ---: |",
    ]
    for r_key, r_cn in ROLE_CN.items():
        cnt = role_counts[r_key]
        md_lines.append(f"| {r_cn} (`{r_key}`) | {cnt} | {cnt / 2:.1f}% |")
    md_lines.append(f"| **總計** | **200** | **100.0%** |")
    md_lines.append("")

    for fm in FACTIONS_META:
        fid = fm["id"]
        md_lines.append(f"---")
        md_lines.append(f"## {fm['cn_name']}（{fm['en_name']}）— {fm['region']}")
        md_lines.append(f"> {fm['description']}")
        md_lines.append("")
        md_lines.append("| # | 英雄 | 稱號 | 定位 | 距離 | 資源 | 被動 (P) | Q 技能 | W 技能 | E 技能 | R 大絕 |")
        md_lines.append("| :-: | :--- | :--- | :-: | :-: | :-: | :--- | :--- | :--- | :--- | :--- |")
        for h in [x for x in heroes_out if x["faction"] == fid]:
            p, q, w, e, r = h["skills"]
            rng_cn = "近戰" if h["range_type"] == "MELEE" else "遠程"
            res_cn = {"MANA": "魔力", "ENERGY": "能量", "RAGE": "怒氣", "NONE": "無"}[h["stats"]["resource_type"]]
            md_lines.append(
                f"| {h['id']:03d} | **{h['cn_name']}** | {h['title']} | {h['role_cn']} | {rng_cn} | {res_cn} "
                f"| **{p['name']}**：{p['description']} "
                f"| **{q['name']}**（{q['cooldown']}s）：{q['description']} "
                f"| **{w['name']}**（{w['cooldown']}s）：{w['description']} "
                f"| **{e['name']}**（{e['cooldown']}s）：{e['description']} "
                f"| **{r['name']}**（{r['cooldown']}s）：{r['description']} |"
            )
        md_lines.append("")

    with open(DOCS_DIR / "HERO_ROSTER_200.md", "w", encoding="utf-8") as f:
        f.write("\n".join(md_lines))

    print(f"SUCCESS: Generated {len(heroes_out)} heroes, {len(heroes_out)*5} skills, {len(ITEMS_DATA)} items!")
    print("Role distribution:", role_counts)
    print("Faction distribution:", faction_counts)


if __name__ == "__main__":
    main()
