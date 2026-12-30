class_name BaseUnit
extends Node2D
## Shared combat base class for Heroes, Minions, Turrets, and Nexus Crystals.

signal unit_died(unit: BaseUnit, killer: Node)
signal health_changed(current_hp: float, max_hp: float, shield: float)

@export var team: int = 0
@export var unit_name: String = "Unit"
@export var unit_kind: String = "MINION" ## HERO, MINION, TOWER, NEXUS
@export var collision_radius: float = 26.0

var max_hp: float = 500.0
var hp: float = 500.0
var shield_hp: float = 0.0
var shield_timer: float = 0.0

var base_ad: float = 50.0
var base_ap: float = 0.0
var base_armor: float = 25.0
var base_mr: float = 25.0
var base_move_speed: float = 330.0
var attack_range: float = 150.0
var attack_speed: float = 0.75

var is_alive: bool = true
var facing_dir: Vector2 = Vector2.RIGHT
var status: StatusEffects = null
var gold_bounty: int = 25
var xp_bounty: int = 40

var _hit_flash: float = 0.0
var _floating_texts: Array[Dictionary] = []


func _ready() -> void:
	status = StatusEffects.new()
	status.name = "StatusEffects"
	add_child(status)
	status.setup(self)


func _process(delta: float) -> void:
	if shield_timer > 0.0:
		shield_timer -= delta
		if shield_timer <= 0.0:
			shield_hp = 0.0
			emit_signal("health_changed", hp, max_hp, shield_hp)
	if _hit_flash > 0.0:
		_hit_flash = maxf(0.0, _hit_flash - delta * 4.0)
	for i in range(_floating_texts.size() - 1, -1, -1):
		_floating_texts[i]["age"] += delta
		_floating_texts[i]["pos"].y -= 36.0 * delta
		if _floating_texts[i]["age"] >= 0.85:
			_floating_texts.remove_at(i)
	queue_redraw()


func get_total_ad() -> float:
	return base_ad


func get_total_ap() -> float:
	return base_ap


func get_effective_armor() -> float:
	return base_armor * (status.get_armor_multiplier() if status else 1.0)


func get_effective_mr() -> float:
	return base_mr * (status.get_mr_multiplier() if status else 1.0)


func get_effective_move_speed() -> float:
	if status and status.is_rooted():
		return 0.0
	return base_move_speed * (status.get_move_speed_multiplier() if status else 1.0)


func get_effective_attack_speed() -> float:
	return attack_speed * (1.0 + (status.get_attack_speed_bonus() if status else 0.0))


func get_armor_pen() -> float:
	return 0.0


func get_magic_pen() -> float:
	return 0.0


func get_tenacity() -> float:
	return 0.0


func is_invulnerable() -> bool:
	return status != null and status.is_invulnerable()


func get_hp_ratio() -> float:
	return hp / maxf(1.0, max_hp)


func apply_status(effect_type: String, duration: float, magnitude: float = 0.0, source: Node = null) -> void:
	if not is_alive or status == null:
		return
	if unit_kind in ["TOWER", "NEXUS"]:
		return
	status.apply_effect(effect_type, duration, magnitude, source)


func cleanse_cc() -> void:
	if status:
		status.cleanse_cc()


func add_shield(amount: float, duration: float = 3.0) -> void:
	if not is_alive or amount <= 0.0:
		return
	shield_hp = maxf(shield_hp, amount)
	shield_timer = maxf(shield_timer, duration)
	emit_signal("health_changed", hp, max_hp, shield_hp)


func heal(amount: float) -> void:
	if not is_alive or amount <= 0.0:
		return
	var before := hp
	hp = minf(max_hp, hp + amount)
	var gained := hp - before
	if gained >= 5.0:
		spawn_floating_text("+%d" % int(gained), Color(0.35, 1.0, 0.55))
	emit_signal("health_changed", hp, max_hp, shield_hp)


func take_damage(raw_amount: float, damage_type: String, attacker: Node = null) -> float:
	if not is_alive:
		return 0.0
	var dmg := DamageSystem.compute_damage(raw_amount, damage_type, attacker, self)
	if dmg <= 0.0:
		return 0.0

	_hit_flash = 1.0

	# Notify nearby allied towers if an enemy hero hits an allied hero!
	if unit_kind == "HERO" and attacker != null and attacker is BaseUnit and attacker.unit_kind == "HERO":
		var arena := get_tree().get_first_node_in_group("battle_arena")
		if arena and arena.has_method("notify_hero_damaged_by_hero"):
			arena.notify_hero_damaged_by_hero(self, attacker)

	var remaining := dmg
	if shield_hp > 0.0:
		var absorbed := minf(shield_hp, remaining)
		shield_hp -= absorbed
		remaining -= absorbed

	hp = maxf(0.0, hp - remaining)
	var col := Color(1.0, 0.45, 0.35) if damage_type == "PHYS" else (Color(0.55, 0.72, 1.0) if damage_type == "MAGIC" else Color(1.0, 1.0, 1.0))
	if dmg >= 10.0:
		spawn_floating_text("-%d" % int(dmg), col)

	emit_signal("health_changed", hp, max_hp, shield_hp)

	if hp <= 0.0:
		_on_death(attacker)
	return dmg


func spawn_floating_text(txt: String, col: Color) -> void:
	_floating_texts.append({
		"text": txt,
		"color": col,
		"pos": Vector2(randf_range(-16.0, 16.0), -46.0),
		"age": 0.0,
	})


func _on_death(killer: Node) -> void:
	if not is_alive:
		return
	is_alive = false
	emit_signal("unit_died", self, killer)


func draw_health_bar(bar_w: float, bar_h: float, offset_y: float) -> void:
	var bg_rect := Rect2(-bar_w * 0.5, offset_y, bar_w, bar_h)
	draw_rect(bg_rect.grow(1.5), Color(0.08, 0.08, 0.12, 0.9))
	draw_rect(bg_rect, Color(0.18, 0.18, 0.22, 0.95))
	var fill_col := Color(0.24, 0.78, 0.42) if team == GameConfig.TEAM_BLUE else Color(0.92, 0.28, 0.28)
	var ratio := clampf(hp / maxf(1.0, max_hp), 0.0, 1.0)
	draw_rect(Rect2(bg_rect.position, Vector2(bar_w * ratio, bar_h)), fill_col)
	if shield_hp > 0.0:
		var s_ratio := clampf(shield_hp / maxf(1.0, max_hp), 0.0, 1.0)
		draw_rect(Rect2(bg_rect.position + Vector2(bar_w * maxf(0.0, ratio - s_ratio), 0), Vector2(bar_w * s_ratio, bar_h)), Color(0.85, 0.95, 1.0, 0.85))


func draw_floating_texts() -> void:
	var font := ThemeDB.fallback_font
	if font == null:
		return
	for ft in _floating_texts:
		var a := clampf(1.0 - (ft["age"] / 0.85), 0.0, 1.0)
		var col: Color = ft["color"]
		col.a = a
		draw_string(font, ft["pos"], ft["text"], HORIZONTAL_ALIGNMENT_CENTER, -1, 14, col)
