class_name Projectile
extends Node2D
## Universal MOBA projectile supporting linear skillshots, homing auto-attacks/spells,
## hook-pulls, piercing beams, and cross-map global ultimates.

var caster: Node = null
var team: int = 0
var direction: Vector2 = Vector2.RIGHT
var target_unit: Node2D = null
var speed: float = 950.0
var max_range: float = 650.0
var hit_radius: float = 34.0
var raw_damage: float = 60.0
var damage_type: String = "PHYS"
var effect_tag: String = ""
var cc_duration: float = 0.0
var pierce: bool = false
var is_hook: bool = false
var vfx_color: Color = Color(0.5, 0.85, 1.0)
var is_auto_attack: bool = false

var _traveled: float = 0.0
var _hit_units: Array[int] = []


func _process(delta: float) -> void:
	if target_unit != null:
		if not is_instance_valid(target_unit) or not target_unit.is_alive:
			queue_free()
			return
		var to_target := target_unit.global_position - global_position
		var dist := to_target.length()
		if dist <= speed * delta + hit_radius * 0.5:
			_apply_hit(target_unit)
			queue_free()
			return
		direction = to_target.normalized()
		global_position += direction * speed * delta
		queue_redraw()
		return

	var step := speed * delta
	global_position += direction * step
	_traveled += step
	_check_linear_hits()
	queue_redraw()

	if _traveled >= max_range:
		queue_free()


func _check_linear_hits() -> void:
	var arena := get_tree().get_first_node_in_group("battle_arena")
	if arena == null or not arena.has_method("get_enemy_units_in_radius"):
		return
	var hits: Array = arena.get_enemy_units_in_radius(team, global_position, hit_radius)
	for unit in hits:
		var uid := unit.get_instance_id()
		if _hit_units.has(uid):
			continue
		_hit_units.append(uid)
		_apply_hit(unit)
		if not pierce:
			queue_free()
			return


func _apply_hit(unit: Node2D) -> void:
	if unit == null or not is_instance_valid(unit) or not unit.is_alive:
		return
	var valid_caster: Node = caster if (caster != null and is_instance_valid(caster)) else null

	# Execute bonus on low HP targets
	var final_raw := raw_damage
	if effect_tag == "execute" and unit.has_method("get_hp_ratio") and unit.get_hp_ratio() < 0.35:
		final_raw *= 1.45

	if unit.has_method("take_damage"):
		unit.take_damage(final_raw, damage_type, valid_caster)

	if effect_tag != "" and unit.has_method("apply_status"):
		var dur := cc_duration if cc_duration > 0.0 else 2.2
		unit.apply_status(effect_tag, dur, final_raw * 0.12, valid_caster)

	if is_hook and valid_caster != null and valid_caster is Node2D:
		var pull_pos: Vector2 = valid_caster.global_position + (unit.global_position - valid_caster.global_position).normalized() * 75.0
		unit.global_position = unit.global_position.lerp(pull_pos, 0.82)
	elif effect_tag == "knockback" and valid_caster != null and valid_caster is Node2D:
		var push_dir := (unit.global_position - valid_caster.global_position).normalized()
		unit.global_position += push_dir * 110.0

	if is_auto_attack and valid_caster != null and valid_caster.has_method("on_auto_attack_hit"):
		valid_caster.on_auto_attack_hit(unit, final_raw)


func _draw() -> void:
	# Crisp pixel-art glowing orb/bolt matching Q-chibi style
	var r := clampf(hit_radius * 0.36, 7.0, 18.0)
	draw_circle(Vector2.ZERO, r + 2.5, Color(0.12, 0.09, 0.15, 0.85))
	draw_circle(Vector2.ZERO, r, vfx_color)
	draw_circle(-direction * r * 0.6, r * 0.65, vfx_color.lightened(0.35))
	draw_circle(Vector2.ZERO, r * 0.45, Color(1, 1, 1, 0.9))
