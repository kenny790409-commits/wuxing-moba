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
var leash_radius: float = 420.0
var aggro_target: BaseUnit = null
var _atk_cd: float = 0.0
var _pulse: float = 0.0


func setup_monster(p_camp_id: String, p_kind: String, p_pos: Vector2, match_minutes: float) -> void:
	camp_id = p_camp_id
	monster_kind = p_kind
	team = GameConfig.TEAM_NEUTRAL
	unit_kind = "JUNGLE"
	home_pos = p_pos
	global_position = p_pos
	var sf := 1.0 + match_minutes * 0.09

	match p_kind:
		"BLUE_BUFF":
			unit_name = "寒玉白虎 (藍Buff)"
			max_hp = 1450.0 * sf
			base_ad = 62.0 * sf
			base_armor = 32.0
			attack_range = 120.0
			collision_radius = 34.0
			gold_bounty = 110
			xp_bounty = 180
		"RED_BUFF":
			unit_name = "炎陽朱雀 (紅Buff)"
			max_hp = 1450.0 * sf
			base_ad = 68.0 * sf
			base_armor = 32.0
			attack_range = 140.0
			collision_radius = 34.0
			gold_bounty = 110
			xp_bounty = 180
		"ELEMENTAL_DRAKE":
			unit_name = "五行靈龍 (小龍)"
			max_hp = 3800.0 * sf
			base_ad = 110.0 * sf
			base_armor = 45.0
			base_mr = 40.0
			attack_range = 240.0
			collision_radius = 48.0
			gold_bounty = 250
			xp_bounty = 320
		"BARON_BEAST":
			unit_name = "鴻蒙聖獸 (巴龍)"
			max_hp = 6800.0 * sf
			base_ad = 165.0 * sf
			base_armor = 65.0
			base_mr = 55.0
			attack_range = 290.0
			collision_radius = 58.0
			gold_bounty = 400
			xp_bounty = 500
		_:
			unit_name = "靈森妖狼"
			max_hp = 780.0 * sf
			base_ad = 42.0 * sf
			base_armor = 20.0
			attack_range = 100.0
			collision_radius = 24.0
			gold_bounty = 75
			xp_bounty = 120

	hp = max_hp
	base_move_speed = 250.0
	attack_speed = 0.72


func take_damage(raw_amount: float, damage_type: String, attacker: Node = null) -> float:
	if attacker != null and attacker is BaseUnit and attacker.is_alive:
		aggro_target = attacker
	return super.take_damage(raw_amount, damage_type, attacker)


func _process(delta: float) -> void:
	super._process(delta)
	if not is_alive:
		return
	_pulse += delta * 3.0
	if _atk_cd > 0.0:
		_atk_cd -= delta

	# Leash back home if pulled too far or target died
	if aggro_target != null:
		if not is_instance_valid(aggro_target) or not aggro_target.is_alive or global_position.distance_to(home_pos) > leash_radius:
			aggro_target = null

	if aggro_target != null:
		var dist := global_position.distance_to(aggro_target.global_position)
		facing_dir = (aggro_target.global_position - global_position).normalized()
		if dist <= attack_range + aggro_target.collision_radius:
			if _atk_cd <= 0.0 and not (status and status.is_stunned()):
				_atk_cd = 1.0 / attack_speed
				var dmg_type := "MAGIC" if monster_kind in ["ELEMENTAL_DRAKE", "BARON_BEAST"] else "PHYS"
				aggro_target.take_damage(base_ad, dmg_type, self)
		elif monster_kind != "BARON_BEAST":
			global_position += facing_dir * get_effective_move_speed() * delta
	else:
		# Return home and softly regen
		var d_home := home_pos - global_position
		if d_home.length() > 10.0:
			global_position += d_home.normalized() * base_move_speed * delta
		elif hp < max_hp:
			hp = minf(max_hp, hp + max_hp * 0.08 * delta)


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
