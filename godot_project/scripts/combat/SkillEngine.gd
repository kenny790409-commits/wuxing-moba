class_name SkillEngine
extends RefCounted
## Data-driven Skill Engine executing ALL 1,000 abilities across all 200 heroes
## directly from heroes.json definitions!

static func cast_skill(
	caster: Node2D,
	skill: Dictionary,
	aim_world_pos: Vector2,
	skill_rank: int = 1
) -> bool:
	if caster == null or not is_instance_valid(caster):
		return false
	var arena := caster.get_tree().get_first_node_in_group("battle_arena")
	if arena == null:
		return false

	var pattern: String = skill.get("pattern", "skillshot")
	var dmg_type: String = skill.get("damage_type", "MAGIC")
	var effect_tag: String = skill.get("effect", "")
	var s_range: float = float(skill.get("range", 500.0))
	var s_radius: float = float(skill.get("radius", 140.0))
	var cc_dur: float = float(skill.get("cc_duration", 0.0))
	var dur: float = float(skill.get("duration", 3.0))
	var vfx_col := Color.html(str(skill.get("vfx_color", "#64b5f6")))
	var raw_dmg := DamageSystem.compute_skill_raw_damage(skill, caster, skill_rank)
	var heal_amt := float(skill.get("heal_amount", 0.0)) + caster.get_total_ap() * 0.35
	var shield_amt := float(skill.get("shield_amount", 0.0)) + caster.get_total_ap() * 0.30

	var to_aim := aim_world_pos - caster.global_position
	var dir := to_aim.normalized() if to_aim.length() > 1.0 else caster.facing_dir
	var clamped_target := caster.global_position + dir * minf(to_aim.length(), maxf(s_range, 100.0))

	match pattern:
		"skillshot", "hook_pull", "global_strike":
			var proj := Projectile.new()
			proj.caster = caster
			proj.team = caster.team
			proj.global_position = caster.global_position
			proj.direction = dir
			proj.speed = float(skill.get("projectile_speed", 1000.0))
			proj.max_range = s_range
			proj.hit_radius = maxf(32.0, s_radius)
			proj.raw_damage = raw_dmg
			proj.damage_type = dmg_type
			proj.effect_tag = effect_tag
			proj.cc_duration = cc_dur
			proj.pierce = (pattern == "global_strike" or skill.get("slot", "") == "R")
			proj.is_hook = (pattern == "hook_pull")
			proj.vfx_color = vfx_col
			arena.spawn_effect_node(proj)

		"homing":
			var enemies: Array = arena.get_enemy_units_in_radius(caster.team, clamped_target, 280.0)
			if enemies.is_empty():
				enemies = arena.get_enemy_units_in_radius(caster.team, caster.global_position, s_range)
			if enemies.is_empty():
				return false
			var max_targets := 3 if skill.get("slot", "") == "R" else 1
			for i in range(min(max_targets, enemies.size())):
				var proj := Projectile.new()
				proj.caster = caster
				proj.team = caster.team
				proj.global_position = caster.global_position
				proj.target_unit = enemies[i]
				proj.speed = float(skill.get("projectile_speed", 900.0))
				proj.raw_damage = raw_dmg
				proj.damage_type = dmg_type
				proj.effect_tag = effect_tag
				proj.cc_duration = cc_dur
				proj.vfx_color = vfx_col
				arena.spawn_effect_node(proj)

		"cone":
			var enemies: Array = arena.get_enemy_units_in_radius(caster.team, caster.global_position, maxf(s_range, s_radius))
			for u in enemies:
				var u_dir := (u.global_position - caster.global_position).normalized()
				if u_dir.dot(dir) >= 0.35 or u.global_position.distance_to(caster.global_position) < 90.0:
					u.take_damage(raw_dmg, dmg_type, caster)
					if effect_tag != "":
						u.apply_status(effect_tag, cc_dur if cc_dur > 0.0 else 2.0, raw_dmg * 0.12, caster)
					if effect_tag == "knockback":
						u.global_position += dir * 110.0
			_spawn_instant_ring(arena, caster.global_position + dir * 70.0, s_radius * 0.75, vfx_col)

		"aoe_circle":
			var z := AoEZone.new()
			z.kind = AoEZone.ZoneKind.DELAYED_BLAST
			z.caster = caster
			z.team = caster.team
			z.global_position = clamped_target
			z.radius = s_radius
			z.duration = clampf(dur, 0.25, 0.75)
			z.raw_damage = raw_dmg
			z.damage_type = dmg_type
			z.effect_tag = effect_tag
			z.cc_duration = cc_dur
			z.heal_amount = heal_amt if effect_tag == "heal" else 0.0
			z.shield_amount = shield_amt if effect_tag == "shield" else 0.0
			z.vfx_color = vfx_col
			arena.spawn_effect_node(z)

		"aoe_self":
			var enemies: Array = arena.get_enemy_units_in_radius(caster.team, caster.global_position, s_radius)
			for u in enemies:
				if dmg_type != "NONE":
					var dmg := raw_dmg
					if effect_tag == "execute" and u.has_method("get_hp_ratio") and u.get_hp_ratio() < 0.35:
						dmg *= 1.45
					u.take_damage(dmg, dmg_type, caster)
				if effect_tag != "":
					u.apply_status(effect_tag, cc_dur if cc_dur > 0.0 else 2.0, raw_dmg * 0.12, caster)
				if effect_tag == "pull":
					u.global_position = u.global_position.lerp(caster.global_position, 0.6)
				elif effect_tag == "knockback":
					var push := (u.global_position - caster.global_position).normalized()
					u.global_position += push * 130.0
			if shield_amt > 0.0 and effect_tag == "shield":
				caster.add_shield(shield_amt, 3.5)
			if heal_amt > 0.0 and effect_tag in ["heal", "lifesteal"]:
				caster.heal(heal_amt)
			_spawn_instant_ring(arena, caster.global_position, s_radius, vfx_col)

		"zone":
			var z := AoEZone.new()
			z.kind = AoEZone.ZoneKind.PERSISTENT_FIELD
			z.caster = caster
			z.team = caster.team
			z.global_position = clamped_target if s_range > 0.0 else caster.global_position
			z.radius = s_radius
			z.duration = maxf(2.5, dur)
			z.raw_damage = raw_dmg
			z.damage_type = dmg_type
			z.effect_tag = effect_tag
			z.cc_duration = cc_dur
			z.heal_amount = heal_amt if effect_tag == "heal" else 0.0
			z.shield_amount = shield_amt if effect_tag == "shield" else 0.0
			z.vfx_color = vfx_col
			arena.spawn_effect_node(z)

		"dash":
			var dist := float(skill.get("dash_distance", 320.0))
			var dest := caster.global_position + dir * dist
			dest = arena.clamp_to_map(dest)
			caster.global_position = dest
			if dmg_type != "NONE":
				var enemies: Array = arena.get_enemy_units_in_radius(caster.team, dest, maxf(100.0, s_radius))
				for u in enemies:
					u.take_damage(raw_dmg, dmg_type, caster)
					if effect_tag != "":
						u.apply_status(effect_tag, cc_dur if cc_dur > 0.0 else 1.5, raw_dmg * 0.1, caster)
			if effect_tag in ["stealth", "ms_buff", "as_buff", "invuln"]:
				caster.apply_status(effect_tag, maxf(2.0, dur), 0.0, caster)
			if shield_amt > 0.0 and effect_tag == "shield":
				caster.add_shield(shield_amt, 3.0)
			_spawn_instant_ring(arena, dest, 85.0, vfx_col)

		"dash_target":
			var enemies: Array = arena.get_enemy_units_in_radius(caster.team, clamped_target, 260.0)
			if enemies.is_empty():
				enemies = arena.get_enemy_units_in_radius(caster.team, caster.global_position, s_range)
			if enemies.is_empty():
				return false
			var tgt: Node2D = enemies[0]
			var offset := (caster.global_position - tgt.global_position).normalized() * 48.0
			caster.global_position = arena.clamp_to_map(tgt.global_position + offset)
			if dmg_type != "NONE":
				var dmg := raw_dmg
				if effect_tag == "execute" and tgt.has_method("get_hp_ratio") and tgt.get_hp_ratio() < 0.35:
					dmg *= 1.5
				tgt.take_damage(dmg, dmg_type, caster)
			if effect_tag != "":
				tgt.apply_status(effect_tag, cc_dur if cc_dur > 0.0 else 1.5, raw_dmg * 0.12, caster)
			if shield_amt > 0.0 and effect_tag == "shield":
				caster.add_shield(shield_amt, 3.0)
			_spawn_instant_ring(arena, tgt.global_position, 95.0, vfx_col)

		"buff_self":
			if shield_amt > 0.0:
				caster.add_shield(shield_amt, maxf(3.0, dur))
			if heal_amt > 0.0 and effect_tag in ["heal", "lifesteal"]:
				caster.heal(heal_amt)
			var eff := effect_tag if effect_tag != "" else "as_buff"
			caster.apply_status(eff, maxf(3.5, dur), 0.0, caster)
			_spawn_instant_ring(arena, caster.global_position, 90.0, vfx_col)

		"ally_support":
			var allies: Array = arena.get_ally_units_in_radius(caster.team, clamped_target, maxf(240.0, s_radius))
			if allies.is_empty():
				allies = [caster]
			var is_global_ult: bool = (skill.get("slot", "") == "R")
			if is_global_ult:
				allies = arena.get_all_allied_heroes(caster.team)
			for a in allies:
				if heal_amt > 0.0 or effect_tag == "heal":
					a.heal(maxf(95.0, heal_amt))
				if shield_amt > 0.0 or effect_tag == "shield":
					a.add_shield(maxf(105.0, shield_amt), 3.5)
				if effect_tag in ["ms_buff", "as_buff", "invuln", "stealth"]:
					a.apply_status(effect_tag, maxf(2.5, dur), 0.0, caster)
				if effect_tag == "heal" and a.has_method("cleanse_cc"):
					a.cleanse_cc()
			_spawn_instant_ring(arena, clamped_target, s_radius, vfx_col)

		"summon_turret":
			var z := AoEZone.new()
			z.kind = AoEZone.ZoneKind.SUMMON_TURRET
			z.caster = caster
			z.team = caster.team
			z.global_position = clamped_target
			z.radius = s_radius
			z.duration = maxf(6.5, dur)
			z.raw_damage = raw_dmg
			z.damage_type = dmg_type
			z.effect_tag = effect_tag
			z.cc_duration = cc_dur
			z.vfx_color = vfx_col
			arena.spawn_effect_node(z)

		"channel_beam":
			# Fires 3 staggered high-velocity piercing bolts along aim direction
			for i in range(3):
				var spread := (i - 1) * 0.11
				var proj := Projectile.new()
				proj.caster = caster
				proj.team = caster.team
				proj.global_position = caster.global_position + dir.rotated(spread) * (18.0 * i)
				proj.direction = dir.rotated(spread)
				proj.speed = 1180.0
				proj.max_range = s_range
				proj.hit_radius = 48.0
				proj.raw_damage = raw_dmg * 0.48
				proj.damage_type = dmg_type
				proj.effect_tag = effect_tag
				proj.cc_duration = cc_dur
				proj.pierce = true
				proj.vfx_color = vfx_col
				arena.spawn_effect_node(proj)

	caster.on_skill_cast_passive(skill)
	return true


static func _spawn_instant_ring(arena: Node, pos: Vector2, rad: float, col: Color) -> void:
	var z := AoEZone.new()
	z.kind = AoEZone.ZoneKind.DELAYED_BLAST
	z.global_position = pos
	z.radius = rad
	z.duration = 0.05
	z.damage_type = "NONE"
	z.vfx_color = col
	arena.spawn_effect_node(z)
