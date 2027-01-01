class_name JungleMonster
extends BaseUnit
## Neutral Jungle Camps & Epic Five-Elements Objectives for 3-Lane Rift:
## - BLUE_BUFF (寒玉白虎): Grants Mana Regen + 20% CDR
## - RED_BUFF (炎陽朱雀): Grants Burn + Slow on attacks + HP Regen
## - WOLF_CAMP (靈森妖狼): Standard gold/XP farm camp
## - ELEMENTAL_DRAKE (五行靈龍): Team-wide permanent stacking elemental soul buff!
## - BARON_BEAST (鴻蒙聖獸): Team-wide massive AD/AP + empowered minions!

var camp_id: String = ""
var monster_kind: String = "WOLF_CAMP"
var home_pos: Vector2 = Vector2.ZERO
var leash_radius: float = 540.0
var immune_cc: bool = false
var aggro_target: BaseUnit = null
var _atk_cd: float = 0.0
var _slam_cd: float = 4.0
var _pulse: float = 0.0


func setup_monster(p_camp_id: String, p_kind: String, p_pos: Vector2, match_minutes: float) -> void:
	camp_id = p_camp_id
	monster_kind = p_kind
	team = GameConfig.TEAM_NEUTRAL
	unit_kind = "JUNGLE"
	home_pos = p_pos
	global_position = p_pos
	immune_cc = false

	match p_kind:
		"BLUE_BUFF":
			unit_name = "寒玉白虎 (藍Buff)"
			max_hp = 1950.0 + match_minutes * 95.0
			base_ad = 78.0 + match_minutes * 5.0
			base_armor = 45.0
			base_mr = 40.0
			attack_range = 230.0
			leash_radius = 540.0
			collision_radius = 46.0
			gold_bounty = 115
			xp_bounty = 190
		"RED_BUFF":
			unit_name = "炎陽朱雀 (紅Buff)"
			max_hp = 1950.0 + match_minutes * 95.0
			base_ad = 82.0 + match_minutes * 5.0
			base_armor = 45.0
			base_mr = 40.0
			attack_range = 230.0
			leash_radius = 540.0
			collision_radius = 46.0
			gold_bounty = 115
			xp_bounty = 190
		"ELEMENTAL_DRAKE":
			unit_name = "五行靈龍 (小龍)"
			max_hp = 5200.0 + match_minutes * 260.0
			base_ad = 135.0 + match_minutes * 10.0
			base_armor = 68.0
			base_mr = 58.0
			attack_range = 480.0
			leash_radius = 620.0
			immune_cc = true
			collision_radius = 62.0
			gold_bounty = 250
			xp_bounty = 340
		"BARON_BEAST":
			unit_name = "鴻蒙聖獸 (巴龍)"
			max_hp = 12000.0 + match_minutes * 480.0
			base_ad = 215.0 + match_minutes * 14.0
			base_armor = 125.0
			base_mr = 75.0
			attack_range = 760.0
			leash_radius = 780.0
			immune_cc = true
			collision_radius = 74.0
			gold_bounty = 450
			xp_bounty = 600
		_:
			unit_name = "靈森妖狼"
			max_hp = 980.0 + match_minutes * 50.0
			base_ad = 52.0 + match_minutes * 3.0
			base_armor = 26.0
			base_mr = 24.0
			attack_range = 190.0
			leash_radius = 500.0
			collision_radius = 36.0
			gold_bounty = 80
			xp_bounty = 130

	hp = max_hp
	base_move_speed = 250.0
	attack_speed = 0.87 if p_kind == "BARON_BEAST" else 0.80


func take_damage(raw_amount: float, damage_type: String, attacker: Node = null) -> float:
	if attacker != null and attacker is BaseUnit and attacker.is_alive:
		if monster_kind in ["BARON_BEAST", "ELEMENTAL_DRAKE"]:
			var max_hit := 780.0 if monster_kind == "BARON_BEAST" else 540.0
			if global_position.distance_to(attacker.global_position) > max_hit:
				return 0.0
		aggro_target = attacker
		if monster_kind == "BARON_BEAST" and damage_type != "TRUE":
			var arena := get_tree().get_first_node_in_group("battle_arena")
			if arena:
				var near := arena.get_enemy_units_in_radius(GameConfig.TEAM_NEUTRAL, global_position, 860.0)
				var hero_cnt := 0
				for u in near:
					if u.unit_kind == "HERO" and u.team == attacker.team:
						hero_cnt += 1
				if hero_cnt <= 1:
					raw_amount *= 0.55
				elif hero_cnt == 2:
					raw_amount *= 0.78
	return super.take_damage(raw_amount, damage_type, attacker)


func _process(delta: float) -> void:
	super._process(delta)
	if not is_alive:
		return
	_pulse += delta * 3.0
	if _atk_cd > 0.0:
		_atk_cd -= delta
	if _slam_cd > 0.0:
		_slam_cd -= delta

	# Leash back home if pulled too far or target died
	if aggro_target != null:
		if not is_instance_valid(aggro_target) or not aggro_target.is_alive or global_position.distance_to(home_pos) > leash_radius or global_position.distance_to(aggro_target.global_position) > leash_radius + 180.0:
			aggro_target = null

	if aggro_target != null:
		var dist := global_position.distance_to(aggro_target.global_position)
		facing_dir = (aggro_target.global_position - global_position).normalized()
		if dist <= attack_range + aggro_target.collision_radius:
			if _atk_cd <= 0.0 and (immune_cc or not (status and status.is_stunned())):
				_atk_cd = 1.0 / attack_speed
				var dmg_type := "MAGIC" if monster_kind in ["ELEMENTAL_DRAKE", "BARON_BEAST"] else "PHYS"
				var bonus := aggro_target.max_hp * (0.045 if monster_kind == "BARON_BEAST" else (0.03 if monster_kind == "ELEMENTAL_DRAKE" else 0.0))
				aggro_target.take_damage(base_ad + bonus, dmg_type, self)
			if monster_kind == "BARON_BEAST" and _slam_cd <= 0.0:
				_slam_cd = 5.2
				aggro_target.take_damage(250.0, "MAGIC", self)
		elif monster_kind != "BARON_BEAST":
			global_position += facing_dir * get_effective_move_speed() * delta
	else:
		# Return home and softly regen
		var d_home := home_pos - global_position
		if d_home.length() > 10.0:
			global_position += d_home.normalized() * base_move_speed * delta
		elif hp < max_hp:
			hp = minf(max_hp, hp + max_hp * 0.12 * delta)


func _on_death(killer: Node) -> void:
	super._on_death(killer)
	queue_free()


var _mon_tex: Texture2D = null


func _draw() -> void:
	if not is_alive:
		return
	if _mon_tex == null:
		var m_map := {
			"BLUE_BUFF": "res://assets/sprites/world/monster_blue_buff.png",
			"RED_BUFF": "res://assets/sprites/world/monster_red_buff.png",
			"WOLF_CAMP": "res://assets/sprites/world/monster_wolf.png",
			"ELEMENTAL_DRAKE": "res://assets/sprites/world/monster_drake.png",
			"BARON_BEAST": "res://assets/sprites/world/monster_baron.png",
		}
		var p: String = m_map.get(monster_kind, "res://assets/sprites/world/monster_wolf.png")
		if ResourceLoader.exists(p):
			_mon_tex = load(p)

	var sz := 164.0 if monster_kind == "BARON_BEAST" else (148.0 if monster_kind == "ELEMENTAL_DRAKE" else (96.0 if monster_kind == "WOLF_CAMP" else 122.0))
	var bob := sin(_pulse) * 5.0
	var tint := Color(1.3, 1.3, 1.3, 1.0) if _hit_flash > 0.15 else Color(1, 1, 1, 1)
	draw_circle(Vector2(0, 10), sz * 0.30, Color(0, 0, 0, 0.35))
	if _mon_tex != null:
		draw_texture_rect(_mon_tex, Rect2(-sz * 0.5, -sz + 20.0 + bob, sz, sz), false, tint)
	var bar_w := 105.0 if monster_kind in ["ELEMENTAL_DRAKE", "BARON_BEAST"] else 74.0
	draw_health_bar(bar_w, 8.0, -sz + 14.0 + bob)
	var font := ThemeDB.fallback_font
	if font:
		draw_string(font, Vector2(-bar_w * 0.5, -sz + 8.0 + bob), unit_name, HORIZONTAL_ALIGNMENT_CENTER, int(bar_w), 11, Color(1.0, 0.92, 0.55))
	draw_floating_texts()
