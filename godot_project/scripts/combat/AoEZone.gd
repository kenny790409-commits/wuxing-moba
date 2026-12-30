class_name AoEZone
extends Node2D
## Handles delayed ground circles (aoe_circle), persistent fields (zone),
## and summoned turrets/spirits (summon_turret) for all 200 heroes.

enum ZoneKind {
	DELAYED_BLAST,
	PERSISTENT_FIELD,
	SUMMON_TURRET,
}

var kind: ZoneKind = ZoneKind.DELAYED_BLAST
var caster: Node = null
var team: int = 0
var radius: float = 160.0
var duration: float = 0.5
var raw_damage: float = 100.0
var damage_type: String = "MAGIC"
var effect_tag: String = ""
var cc_duration: float = 0.0
var heal_amount: float = 0.0
var shield_amount: float = 0.0
var vfx_color: Color = Color(0.4, 0.8, 1.0)

var _elapsed: float = 0.0
var _tick_accum: float = 0.0
var _detonated: bool = false


func _process(delta: float) -> void:
	_elapsed += delta
	queue_redraw()

	match kind:
		ZoneKind.DELAYED_BLAST:
			if not _detonated and _elapsed >= duration:
				_detonated = true
				_trigger_blast()
			if _elapsed >= duration + 0.25:
				queue_free()
		ZoneKind.PERSISTENT_FIELD:
			_tick_accum += delta
			if _tick_accum >= 0.5:
				_tick_accum -= 0.5
				_trigger_field_tick()
			if _elapsed >= duration:
				queue_free()
		ZoneKind.SUMMON_TURRET:
			_tick_accum += delta
			if _tick_accum >= 0.9:
				_tick_accum -= 0.9
				_trigger_turret_shot()
			if _elapsed >= duration:
				queue_free()


func _trigger_blast() -> void:
	var arena := get_tree().get_first_node_in_group("battle_arena")
	if arena == null:
		return
	var valid_caster: Node = caster if (caster != null and is_instance_valid(caster)) else null

	if damage_type != "NONE":
		var enemies: Array = arena.get_enemy_units_in_radius(team, global_position, radius)
		for u in enemies:
			var dmg := raw_damage
			if effect_tag == "execute" and u.has_method("get_hp_ratio") and u.get_hp_ratio() < 0.35:
				dmg *= 1.45
			u.take_damage(dmg, damage_type, valid_caster)
			if effect_tag != "":
				u.apply_status(effect_tag, cc_duration if cc_duration > 0.0 else 2.0, dmg * 0.12, valid_caster)
			if effect_tag == "pull":
				u.global_position = u.global_position.lerp(global_position, 0.65)

	if heal_amount > 0.0 or shield_amount > 0.0:
		var allies: Array = arena.get_ally_units_in_radius(team, global_position, radius)
		for a in allies:
			if heal_amount > 0.0:
				a.heal(heal_amount)
			if shield_amount > 0.0:
				a.add_shield(shield_amount, 3.0)


func _trigger_field_tick() -> void:
	var arena := get_tree().get_first_node_in_group("battle_arena")
	if arena == null:
		return
	var valid_caster: Node = caster if (caster != null and is_instance_valid(caster)) else null

	if damage_type != "NONE":
		var enemies: Array = arena.get_enemy_units_in_radius(team, global_position, radius)
		var tick_dmg := raw_damage / maxf(2.0, duration * 2.0)
		for u in enemies:
			u.take_damage(tick_dmg, damage_type, valid_caster)
			if effect_tag != "":
				u.apply_status(effect_tag, 0.85, tick_dmg * 0.25, valid_caster)
			if effect_tag == "pull":
				u.global_position = u.global_position.lerp(global_position, 0.22)

	if heal_amount > 0.0 or effect_tag in ["heal", "ms_buff", "stealth", "invuln", "shield"]:
		var allies: Array = arena.get_ally_units_in_radius(team, global_position, radius)
		for a in allies:
			if heal_amount > 0.0:
				a.heal(heal_amount / maxf(2.0, duration * 2.0))
			if effect_tag in ["ms_buff", "stealth", "invuln"]:
				a.apply_status(effect_tag, 0.8, 0.0, valid_caster)
			if shield_amount > 0.0:
				a.add_shield(shield_amount * 0.25, 1.2)


func _trigger_turret_shot() -> void:
	var arena := get_tree().get_first_node_in_group("battle_arena")
	if arena == null:
		return
	var enemies: Array = arena.get_enemy_units_in_radius(team, global_position, radius + 240.0)
	if enemies.is_empty():
		return
	var target: Node2D = enemies[0]
	var proj := Projectile.new()
	proj.caster = caster
	proj.team = team
	proj.global_position = global_position + Vector2(0, -14)
	proj.target_unit = target
	proj.speed = 860.0
	proj.raw_damage = maxf(25.0, raw_damage * 0.42)
	proj.damage_type = damage_type if damage_type != "NONE" else "MAGIC"
	proj.effect_tag = effect_tag
	proj.cc_duration = cc_duration * 0.5
	proj.vfx_color = vfx_color
	arena.spawn_effect_node(proj)


func _draw() -> void:
	var alpha := 0.24
	if kind == ZoneKind.DELAYED_BLAST:
		var prog := clampf(_elapsed / maxf(0.05, duration), 0.0, 1.0)
		draw_circle(Vector2.ZERO, radius, Color(vfx_color.r, vfx_color.g, vfx_color.b, 0.16))
		draw_circle(Vector2.ZERO, radius * prog, Color(vfx_color.r, vfx_color.g, vfx_color.b, 0.34 if not _detonated else 0.65))
		draw_arc(Vector2.ZERO, radius, 0.0, TAU, 36, vfx_color, 3.0)
	elif kind == ZoneKind.PERSISTENT_FIELD:
		var pulse := 0.92 + 0.08 * sin(_elapsed * 6.0)
		draw_circle(Vector2.ZERO, radius * pulse, Color(vfx_color.r, vfx_color.g, vfx_color.b, alpha))
		draw_arc(Vector2.ZERO, radius, 0.0, TAU, 36, vfx_color.lightened(0.2), 2.5)
	elif kind == ZoneKind.SUMMON_TURRET:
		# Draw cute pixel totem / puppet turret
		draw_circle(Vector2.ZERO, 22.0, Color(0.12, 0.1, 0.16, 0.85))
		draw_circle(Vector2.ZERO, 17.0, vfx_color)
		draw_circle(Vector2(0, -10), 10.0, vfx_color.lightened(0.3))
		draw_arc(Vector2.ZERO, radius + 240.0, 0.0, TAU, 32, Color(vfx_color.r, vfx_color.g, vfx_color.b, 0.15), 1.5)
