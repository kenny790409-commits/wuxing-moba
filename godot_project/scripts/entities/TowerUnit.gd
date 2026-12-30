class_name TowerUnit
extends BaseUnit
## Pagoda-style Defensive Turret & Main Nexus Crystal with LoL-accurate targeting priority:
## 1) Enemy hero who damages an allied hero within turret range
## 2) Nearest enemy minion
## 3) Nearest enemy hero

var is_nexus: bool = false
var lane_id: String = "MID"
var tier: int = 1
var current_target: BaseUnit = null
var _fire_cd: float = 0.0
var _aggro_hero: BaseUnit = null
var _aggro_timer: float = 0.0


func setup_structure(p_team: int, p_pos: Vector2, p_is_nexus: bool, p_lane: String = "MID", p_tier: int = 1) -> void:
	team = p_team
	global_position = p_pos
	is_nexus = p_is_nexus
	lane_id = p_lane
	tier = p_tier
	unit_kind = "NEXUS" if p_is_nexus else "TOWER"
	unit_name = ("主堡水晶" if p_is_nexus else "%s路 %d塔" % [p_lane, p_tier])
	collision_radius = 64.0 if p_is_nexus else 42.0
	max_hp = 4500.0 if p_is_nexus else (2600.0 + p_tier * 350.0)
	hp = max_hp
	base_armor = 65.0
	base_mr = 65.0
	base_ad = 145.0 + p_tier * 22.0
	attack_range = 430.0
	attack_speed = 0.85
	gold_bounty = 250


func alert_hero_aggro(attacker_hero: BaseUnit) -> void:
	if is_nexus or not is_alive:
		return
	if global_position.distance_to(attacker_hero.global_position) <= attack_range:
		_aggro_hero = attacker_hero
		_aggro_timer = 3.0
		current_target = attacker_hero


func _process(delta: float) -> void:
	super._process(delta)
	if not is_alive or is_nexus:
		return
	if _fire_cd > 0.0:
		_fire_cd -= delta
	if _aggro_timer > 0.0:
		_aggro_timer -= delta
		if _aggro_timer <= 0.0:
			_aggro_hero = null

	if current_target == null or not is_instance_valid(current_target) or not current_target.is_alive or global_position.distance_to(current_target.global_position) > attack_range:
		current_target = _acquire_target()

	if current_target != null and _fire_cd <= 0.0:
		_fire_at(current_target)


func _acquire_target() -> BaseUnit:
	if _aggro_hero != null and is_instance_valid(_aggro_hero) and _aggro_hero.is_alive and global_position.distance_to(_aggro_hero.global_position) <= attack_range:
		return _aggro_hero
	var arena := get_tree().get_first_node_in_group("battle_arena")
	if arena == null:
		return null
	var enemies: Array = arena.get_enemy_units_in_radius(team, global_position, attack_range)
	var nearest_minion: BaseUnit = null
	var nearest_hero: BaseUnit = null
	var m_dist := INF
	var h_dist := INF
	for u in enemies:
		var d := global_position.distance_to(u.global_position)
		if u.unit_kind == "MINION" and d < m_dist:
			m_dist = d
			nearest_minion = u
		elif u.unit_kind == "HERO" and d < h_dist:
			h_dist = d
			nearest_hero = u
	return nearest_minion if nearest_minion != null else nearest_hero


func _fire_at(tgt: BaseUnit) -> void:
	_fire_cd = 1.0 / attack_speed
	var arena := get_tree().get_first_node_in_group("battle_arena")
	if arena == null:
		return
	var proj := Projectile.new()
	proj.caster = self
	proj.team = team
	proj.global_position = global_position + Vector2(0, -48)
	proj.target_unit = tgt
	proj.speed = 920.0
	proj.raw_damage = base_ad
	proj.damage_type = "PHYS"
	proj.hit_radius = 22.0
	proj.vfx_color = Color(0.35, 0.85, 1.0) if team == GameConfig.TEAM_BLUE else Color(1.0, 0.45, 0.25)
	arena.spawn_effect_node(proj)


func _on_death(killer: Node) -> void:
	super._on_death(killer)
	if is_nexus:
		var arena := get_tree().get_first_node_in_group("battle_arena")
		if arena and arena.has_method("on_nexus_destroyed"):
			arena.on_nexus_destroyed(team)
	else:
		queue_free()


func _draw() -> void:
	if not is_alive:
		return
	var base_col := Color(0.22, 0.56, 0.88) if team == GameConfig.TEAM_BLUE else Color(0.86, 0.26, 0.26)
	var accent := Color(0.55, 0.92, 1.0) if team == GameConfig.TEAM_BLUE else Color(1.0, 0.72, 0.28)
	if _hit_flash > 0.15:
		base_col = base_col.lightened(0.35)

	# Attack range indicator ring when targeting
	if not is_nexus:
		var r_alpha := 0.22 if current_target != null else 0.08
		draw_arc(Vector2.ZERO, attack_range, 0.0, TAU, 48, Color(base_col.r, base_col.g, base_col.b, r_alpha), 2.0)

	if is_nexus:
		# Five Elements Main Crystal Pagoda Base
		draw_circle(Vector2(0, 12), 68.0, Color(0.1, 0.1, 0.15, 0.75))
		draw_circle(Vector2(0, 8), 58.0, Color(0.75, 0.72, 0.65))
		draw_circle(Vector2(0, 4), 44.0, base_col)
		var pts := PackedVector2Array([Vector2(0, -56), Vector2(26, -12), Vector2(0, 18), Vector2(-26, -12)])
		draw_colored_polygon(pts, accent)
		draw_polyline(pts + PackedVector2Array([pts[0]]), Color(0.12, 0.1, 0.18), 3.0)
		draw_health_bar(120.0, 11.0, -76.0)
	else:
		# East Asian Stone Pagoda Turret (matching concept art!)
		draw_circle(Vector2(0, 16), 40.0, Color(0.08, 0.08, 0.12, 0.4))
		draw_rect(Rect2(-24, -26, 48, 44), Color(0.66, 0.64, 0.58))
		draw_rect(Rect2(-24, -26, 48, 44), Color(0.14, 0.12, 0.18), false, 3.0)
		# Pagoda roof eaves
		var roof := PackedVector2Array([Vector2(-34, -24), Vector2(34, -24), Vector2(22, -40), Vector2(-22, -40)])
		draw_colored_polygon(roof, base_col)
		draw_polyline(roof + PackedVector2Array([roof[0]]), Color(0.14, 0.12, 0.18), 2.5)
		# Glowing elemental crystal top
		draw_circle(Vector2(0, -50), 12.0, accent)
		draw_circle(Vector2(0, -50), 6.0, Color(1, 1, 1, 0.9))
		if current_target != null and is_instance_valid(current_target):
			draw_line(Vector2(0, -50), current_target.global_position - global_position, Color(1.0, 0.25, 0.2, 0.45), 2.0)
		draw_health_bar(80.0, 8.0, -72.0)

	draw_floating_texts()
