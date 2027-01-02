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
var _heat_target: BaseUnit = null
var _heat_stacks: int = 0


func setup_structure(p_team: int, p_pos: Vector2, p_is_nexus: bool, p_lane: String = "MID", p_tier: int = 1) -> void:
	team = p_team
	global_position = p_pos
	is_nexus = p_is_nexus
	lane_id = p_lane
	tier = p_tier
	unit_kind = "NEXUS" if p_is_nexus else "TOWER"
	unit_name = ("主堡水晶" if p_is_nexus else "%s路 %d塔" % [p_lane, p_tier])
	collision_radius = 64.0 if p_is_nexus else 44.0
	max_hp = 6500.0 if p_is_nexus else (3300.0 + p_tier * 520.0)
	hp = max_hp
	base_armor = 75.0
	base_mr = 75.0
	base_ad = 165.0 + p_tier * 20.0
	attack_range = 430.0
	attack_speed = 0.89
	gold_bounty = 250


func take_damage(raw_amount: float, damage_type: String, attacker: Node = null) -> float:
	if attacker != null and attacker is BaseUnit and attacker.unit_kind == "HERO":
		var arena := get_tree().get_first_node_in_group("battle_arena")
		if arena:
			var near := arena.get_enemy_units_in_radius(team, global_position, 520.0)
			var has_minions := false
			for u in near:
				if u.unit_kind == "MINION":
					has_minions = true
					break
			if not has_minions:
				raw_amount *= 0.35
	return super.take_damage(raw_amount, damage_type, attacker)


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

	if _aggro_hero != null and is_instance_valid(_aggro_hero) and _aggro_hero.is_alive and global_position.distance_to(_aggro_hero.global_position) <= attack_range:
		if current_target != _aggro_hero:
			current_target = _aggro_hero
	elif current_target == null or not is_instance_valid(current_target) or not current_target.is_alive or global_position.distance_to(current_target.global_position) > attack_range:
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
	var best_minion: BaseUnit = null
	var best_m_rank := 99
	var best_m_dist := INF
	var nearest_hero: BaseUnit = null
	var h_dist := INF
	for u in enemies:
		var d := global_position.distance_to(u.global_position)
		if u.unit_kind == "MINION":
			var m_rank := 1
			if "minion_type" in u:
				m_rank = 0 if u.minion_type == "CANNON" else (1 if u.minion_type == "MELEE" else 2)
			if m_rank < best_m_rank or (m_rank == best_m_rank and d < best_m_dist):
				best_m_rank = m_rank
				best_m_dist = d
				best_minion = u
		elif u.unit_kind == "HERO" and d < h_dist:
			h_dist = d
			nearest_hero = u
	return best_minion if best_minion != null else nearest_hero


func _fire_at(tgt: BaseUnit) -> void:
	_fire_cd = 1.0 / attack_speed
	var arena := get_tree().get_first_node_in_group("battle_arena")
	if arena == null:
		return
	var shot_dmg := base_ad
	if tgt.unit_kind == "HERO":
		if _heat_target == tgt:
			_heat_stacks = mini(4, _heat_stacks + 1)
		else:
			_heat_target = tgt
			_heat_stacks = 0
		shot_dmg = base_ad * (1.0 + float(_heat_stacks) * 0.35)
	else:
		_heat_target = null
		_heat_stacks = 0
	var proj := Projectile.new()
	proj.caster = self
	proj.team = team
	proj.global_position = global_position + Vector2(0, -48)
	proj.target_unit = tgt
	proj.speed = 920.0
	proj.raw_damage = shot_dmg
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


var _struct_tex: Texture2D = null


func _load_struct_tex() -> void:
	if _struct_tex != null:
		return
	var p := ""
	if is_nexus:
		p = "res://assets/sprites/world/nexus_blue.png" if team == GameConfig.TEAM_BLUE else "res://assets/sprites/world/nexus_red.png"
	else:
		p = "res://assets/sprites/world/turret_blue.png" if team == GameConfig.TEAM_BLUE else "res://assets/sprites/world/turret_red.png"
	if ResourceLoader.exists(p):
		_struct_tex = load(p)


func _draw() -> void:
	if not is_alive:
		return
	_load_struct_tex()
	var base_col := Color(0.22, 0.56, 0.88) if team == GameConfig.TEAM_BLUE else Color(0.86, 0.26, 0.26)
	var tint := Color(1.3, 1.3, 1.3, 1.0) if _hit_flash > 0.15 else Color(1, 1, 1, 1)

	if not is_nexus:
		var r_alpha := 0.28 if current_target != null else 0.08
		draw_arc(Vector2.ZERO, attack_range, 0.0, TAU, 48, Color(base_col.r, base_col.g, base_col.b, r_alpha), 2.5)

	var sz := 176.0 if is_nexus else 136.0
	draw_circle(Vector2(0, 10), 54.0 if is_nexus else 36.0, Color(0.05, 0.08, 0.12, 0.42))
	if _struct_tex != null:
		draw_texture_rect(_struct_tex, Rect2(-sz * 0.5, -sz + 26.0, sz, sz), false, tint)
	if not is_nexus and current_target != null and is_instance_valid(current_target):
		draw_line(Vector2(0, -92), current_target.global_position - global_position, Color(1.0, 0.28, 0.22, 0.55), 3.0)
	draw_health_bar(120.0 if is_nexus else 82.0, 9.0, -142.0 if is_nexus else -114.0)
	draw_floating_texts()
