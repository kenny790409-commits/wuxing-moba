class_name JungleSpawner
extends Node
## Manages all 3-Lane Jungle Camps & Epic River Objectives (disabled in ARAM).

var arena: Node = null
var camp_defs: Array[Dictionary] = []
var respawn_timers: Dictionary = {}
var active_monsters: Dictionary = {}


func setup(p_arena: Node) -> void:
	arena = p_arena
	if GameConfig.game_mode != GameConfig.GameMode.THREE_LANE:
		return

	camp_defs = [
		{"id": "blue_side_blue", "kind": "BLUE_BUFF", "pos": Vector2(1092, 2352) * 2.4, "initial": 12.0, "respawn": 110.0},
		{"id": "blue_side_red",  "kind": "RED_BUFF",  "pos": Vector2(2142, 3108) * 2.4, "initial": 12.0, "respawn": 110.0},
		{"id": "blue_wolves",    "kind": "WOLF_CAMP", "pos": Vector2(1638, 3276) * 2.4, "initial": 10.0, "respawn": 70.0},
		{"id": "red_side_blue",  "kind": "BLUE_BUFF", "pos": Vector2(3066, 1890) * 2.4, "initial": 12.0, "respawn": 110.0},
		{"id": "red_side_red",   "kind": "RED_BUFF",  "pos": Vector2(2016, 1050) * 2.4, "initial": 12.0, "respawn": 110.0},
		{"id": "red_wolves",     "kind": "WOLF_CAMP", "pos": Vector2(2562, 924)  * 2.4, "initial": 10.0, "respawn": 70.0},
		{"id": "drake_pit",      "kind": "ELEMENTAL_DRAKE", "pos": Vector2(2814, 2940) * 2.4, "initial": 90.0,  "respawn": 150.0},
		{"id": "baron_pit",      "kind": "BARON_BEAST",     "pos": Vector2(1386, 1302) * 2.4, "initial": 300.0, "respawn": 210.0},
	]
	for c in camp_defs:
		respawn_timers[c["id"]] = float(c["initial"])


func _process(delta: float) -> void:
	if arena == null or not arena.match_running or camp_defs.is_empty():
		return

	for c in camp_defs:
		var cid: String = c["id"]
		if active_monsters.has(cid) and is_instance_valid(active_monsters[cid]) and active_monsters[cid].is_alive:
			continue
		if respawn_timers.has(cid):
			respawn_timers[cid] -= delta
			if respawn_timers[cid] <= 0.0:
				_spawn_camp(c)
				respawn_timers.erase(cid)


func _spawn_camp(c: Dictionary) -> void:
	var m := JungleMonster.new()
	m.setup_monster(c["id"], c["kind"], c["pos"], arena.match_elapsed / 60.0)
	active_monsters[c["id"]] = m
	arena.register_jungle_monster(m)
	if c["kind"] in ["ELEMENTAL_DRAKE", "BARON_BEAST"]:
		arena.emit_signal("kill_feed_event", "🐉 %s 已降臨河道巢穴！" % m.unit_name)


func on_monster_killed(monster: JungleMonster) -> void:
	active_monsters.erase(monster.camp_id)
	for c in camp_defs:
		if c["id"] == monster.camp_id:
			respawn_timers[c["id"]] = float(c["respawn"])
			break
