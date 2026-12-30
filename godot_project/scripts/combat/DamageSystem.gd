class_name DamageSystem
extends RefCounted
## Standard LoL-style MOBA damage calculation:
## Physical mitigated by Armor, Magic mitigated by MR, True unmitigated.

static func compute_damage(
	raw_amount: float,
	damage_type: String,
	attacker: Node,
	target: Node
) -> float:
	if raw_amount <= 0.0 or target == null or not is_instance_valid(target):
		return 0.0

	if target.has_method("is_invulnerable") and target.is_invulnerable():
		return 0.0

	var final_dmg := raw_amount
	match damage_type:
		"PHYS":
			var armor: float = target.get_effective_armor() if target.has_method("get_effective_armor") else 0.0
			var pen: float = attacker.get_armor_pen() if (attacker and attacker.has_method("get_armor_pen")) else 0.0
			armor = maxf(0.0, armor * (1.0 - pen))
			final_dmg = raw_amount * (100.0 / (100.0 + armor))
		"MAGIC":
			var mr: float = target.get_effective_mr() if target.has_method("get_effective_mr") else 0.0
			var mpen: float = attacker.get_magic_pen() if (attacker and attacker.has_method("get_magic_pen")) else 0.0
			mr = maxf(0.0, mr * (1.0 - mpen))
			final_dmg = raw_amount * (100.0 / (100.0 + mr))
		"TRUE":
			final_dmg = raw_amount
		_:
			return 0.0

	return maxf(1.0, final_dmg)


static func compute_skill_raw_damage(skill: Dictionary, caster: Node, skill_rank: int = 1) -> float:
	var dmg_type: String = skill.get("damage_type", "NONE")
	if dmg_type == "NONE":
		return 0.0
	var base: float = float(skill.get("base_damage", 0.0)) * (1.0 + 0.16 * float(max(0, skill_rank - 1)))
	var ad: float = caster.get_total_ad() if caster.has_method("get_total_ad") else 60.0
	var ap: float = caster.get_total_ap() if caster.has_method("get_total_ap") else 0.0
	return base + ad * float(skill.get("ad_ratio", 0.0)) + ap * float(skill.get("ap_ratio", 0.0))
