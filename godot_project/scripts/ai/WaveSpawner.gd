class_name WaveSpawner
extends Node
## Spawns lane minion waves for 3-Lane Rift (Top/Mid/Bot every 30s)
## and ARAM Skybridge (Single Mid every 22s + ARAM Healing Relics).

var arena: Node = null
var _wave_timer: float = 4.0
var _wave_number: int = 0
var _match_time: float = 0.0
var _relic_timer: float = 25.0


func setup(p_arena: Node) -> void:
	arena = p_arena
	_wave_timer = 3.0


func _process(delta: float) -> void:
	if arena == null or not arena.match_running:
		return
	_match_time += delta
	_wave_timer -= delta
	if _wave_timer <= 0.0:
		_wave_number += 1
		var interval := 22.0 if GameConfig.game_mode == GameConfig.GameMode.ARAM else 30.0
		_wave_timer = interval
		_spawn_all_lanes()

	# ARAM Healing Relics spawn periodically on the bridge!
	if GameConfig.game_mode == GameConfig.GameMode.ARAM:
		_relic_timer -= delta
		if _relic_timer <= 0.0:
			_relic_timer = 40.0
			_spawn_aram_healing_relics()


func _spawn_all_lanes() -> void:
	var lanes: Array[String] = ["MID"] if GameConfig.game_mode == GameConfig.GameMode.ARAM else ["TOP", "MID", "BOT"]
	var spawn_cannon := (_wave_number % 3 == 0)
	var mins := _match_time / 60.0

	for team in [GameConfig.TEAM_BLUE, GameConfig.TEAM_RED]:
		for lane in lanes:
			var wps: Array[Vector2] = arena.get_lane_waypoints(team, lane)
			if wps.is_empty():
				continue
			# 3 Melee + 2 Ranged (+ 1 Cannon every 3rd wave)
			for i in range(3):
				_create_minion(team, "MELEE", wps, mins)
			for i in range(2):
				_create_minion(team, "RANGED", wps, mins)
			if spawn_cannon:
				_create_minion(team, "CANNON", wps, mins)


func _create_minion(team: int, mtype: String, wps: Array[Vector2], mins: float) -> void:
	var m := MinionUnit.new()
	m.setup_minion(team, mtype, wps, mins)
	arena.register_minion(m)


func _spawn_aram_healing_relics() -> void:
	# Spawns two glowing lotus healing circles on the ARAM bridge
	for pos in [Vector2(1400, 550), Vector2(2200, 550)]:
		var z := AoEZone.new()
		z.kind = AoEZone.ZoneKind.PERSISTENT_FIELD
		z.team = GameConfig.TEAM_BLUE
		z.global_position = pos
		z.radius = 120.0
		z.duration = 6.0
		z.damage_type = "NONE"
		z.effect_tag = "heal"
		z.heal_amount = 220.0
		z.vfx_color = Color(0.35, 1.0, 0.65)
		arena.spawn_effect_node(z)
