class_name MinionUnit
extends BaseUnit
## Lane minion (MELEE, RANGED, or CANNON) marching along lane waypoints.

var minion_type: String = "MELEE"
var waypoints: Array[Vector2] = []
var _wp_idx: int = 0
var _target: BaseUnit = null
var _atk_cd: float = 0.0
var _bob: float = 0.0


func setup_minion(p_team: int, p_type: String, p_waypoints: Array[Vector2], match_minutes: float) -> void:
	team = p_team
	minion_type = p_type
	unit_kind = "MINION"
	waypoints = p_waypoints
	_wp_idx = 0
	if not waypoints.is_empty():
		global_position = waypoints[0] + Vector2(randf_range(-24.0, 24.0), randf_range(-24.0, 24.0))

	var scale_f := 1.0 + match_minutes * 0.06
	match p_type:
		"MELEE":
			max_hp = 380.0 * scale_f
			base_ad = 22.0 * scale_f
			attack_range = 75.0
			gold_bounty = 21
			xp_bounty = 45
			collision_radius = 16.0
		"RANGED":
			max_hp = 250.0 * scale_f
			base_ad = 30.0 * scale_f
			attack_range = 240.0
			gold_bounty = 15
			xp_bounty = 32
			collision_radius = 14.0
		"CANNON":
			max_hp = 720.0 * scale_f
			base_ad = 48.0 * scale_f
			attack_range = 270.0
			gold_bounty = 60
			xp_bounty = 85
			collision_radius = 22.0
	hp = max_hp
	base_move_speed = 215.0
	attack_speed = 0.85


func _process(delta: float) -> void:
	super._process(delta)
	if not is_alive:
		return
	if _atk_cd > 0.0:
		_atk_cd -= delta

	var arena := get_tree().get_first_node_in_group("battle_arena")
	if arena == null:
		return

	# Validate or acquire nearest enemy in aggro radius
	if _target == null or not is_instance_valid(_target) or not _target.is_alive or global_position.distance_to(_target.global_position) > 360.0:
		_target = arena.get_nearest_enemy(team, global_position, 320.0)

	var spd := get_effective_move_speed()
	if _target != null:
		var dist := global_position.distance_to(_target.global_position)
		facing_dir = (_target.global_position - global_position).normalized()
		if dist <= attack_range + _target.collision_radius:
			if _atk_cd <= 0.0 and not (status and status.is_stunned()):
				_attack(_target)
		elif spd > 0.0:
			global_position += facing_dir * spd * delta
			_bob += delta * 10.0
	elif _wp_idx < waypoints.size() and spd > 0.0:
		var wp := waypoints[_wp_idx]
		var diff := wp - global_position
		if diff.length() < 40.0:
			_wp_idx += 1
		else:
			facing_dir = diff.normalized()
			global_position += facing_dir * spd * delta
			_bob += delta * 10.0


func _attack(tgt: BaseUnit) -> void:
	_atk_cd = 1.0 / maxf(0.3, get_effective_attack_speed())
	if minion_type == "MELEE":
		tgt.take_damage(base_ad, "PHYS", self)
	else:
		var arena := get_tree().get_first_node_in_group("battle_arena")
		if arena:
			var proj := Projectile.new()
			proj.caster = self
			proj.team = team
			proj.global_position = global_position + Vector2(0, -8)
			proj.target_unit = tgt
			proj.speed = 780.0
			proj.raw_damage = base_ad
			proj.damage_type = "PHYS"
			proj.hit_radius = 16.0
			proj.vfx_color = Color(0.35, 0.78, 1.0) if team == GameConfig.TEAM_BLUE else Color(1.0, 0.42, 0.35)
			arena.spawn_effect_node(proj)


func _on_death(killer: Node) -> void:
	super._on_death(killer)
	queue_free()


var _minion_tex: Texture2D = null


func _draw() -> void:
	if not is_alive:
		return
	if _minion_tex == null:
		var t_str := "blue" if team == GameConfig.TEAM_BLUE else "red"
		var p := "res://assets/sprites/world/minion_%s_%s.png" % [t_str, minion_type.to_lower()]
		if ResourceLoader.exists(p):
			_minion_tex = load(p)
	var sz := 64.0 if minion_type == "CANNON" else 50.0
	var bob_y := -absf(sin(_bob)) * 3.5
	var flip := -1.0 if facing_dir.x < -0.1 else 1.0
	var tint := Color(1.3, 1.3, 1.3, 1.0) if _hit_flash > 0.15 else Color(1, 1, 1, 1)
	draw_circle(Vector2(0, 6), sz * 0.28, Color(0, 0, 0, 0.32))
	if _minion_tex != null:
		draw_texture_rect(_minion_tex, Rect2(-sz * 0.5 * flip, -sz + 14.0 + bob_y, sz * flip, sz), false, tint)
	draw_health_bar(34.0, 4.5, -sz + 8.0)
	draw_floating_texts()
