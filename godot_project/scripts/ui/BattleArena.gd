extends Node2D
## Core Battle Arena orchestrating:
## - Dynamic 3-Lane Five Elements Rift or ARAM Skybridge map
## - 10 HeroUnits (Human players + HeroAI tactical bots + dedicated Jungler in 3-Lane)
## - Minion WaveSpawner + JungleSpawner (Blue/Red Buffs, Drake, Baron) + TowerUnits
## - Tactical PingSystem + Quick-Chat Callouts + Server-Authoritative 20Hz Snapshot Sync

signal kill_feed_event(text: String)
signal match_ended(winner_team: int)

var map_gen: MapGenerator = null
var wave_spawner: WaveSpawner = null
var jungle_spawner: JungleSpawner = null
var ping_system: PingSystem = null
var camera_ctrl: FogAndCamera = null
var input_adapter: InputAdapter = null
var hud: CanvasLayer = null

var heroes: Array[HeroUnit] = []
var hero_by_slot: Dictionary = {}
var minions: Array[MinionUnit] = []
var jungle_monsters: Array[JungleMonster] = []
var towers: Array[TowerUnit] = []
var player_hero: HeroUnit = null

var match_running: bool = true
var match_elapsed: float = 0.0
var blue_kills: int = 0
var red_kills: int = 0
var _gold_tick: float = 0.0
var _click_pings: Array[Dictionary] = []

var _world_layer: Node2D = null
var _vfx_layer: Node2D = null


func _ready() -> void:
	add_to_group("battle_arena")
	_build_battlefield()
	NetworkManager.remote_action_received.connect(_on_remote_action)
	NetworkManager.authoritative_snapshot_received.connect(_on_authoritative_snapshot)
	NetworkManager.tactical_ping_received.connect(_on_remote_ping)
	NetworkManager.chat_received.connect(_on_remote_chat)


func _build_battlefield() -> void:
	map_gen = MapGenerator.new()
	map_gen.name = "MapGenerator"
	add_child(map_gen)
	map_gen.build_map(GameConfig.game_mode)

	_world_layer = Node2D.new()
	_world_layer.name = "WorldUnits"
	_world_layer.y_sort_enabled = true
	add_child(_world_layer)

	_vfx_layer = Node2D.new()
	_vfx_layer.name = "VFXLayer"
	add_child(_vfx_layer)

	ping_system = PingSystem.new()
	ping_system.name = "PingSystem"
	add_child(ping_system)

	# Spawn Towers & Nexus Crystals
	for spec in map_gen.tower_specs:
		var t := TowerUnit.new()
		t.setup_structure(int(spec["team"]), spec["pos"], bool(spec["nexus"]), str(spec["lane"]), int(spec["tier"]))
		t.unit_died.connect(_on_unit_died)
		_world_layer.add_child(t)
		towers.append(t)

	# Spawn 10 Heroes (5 Blue vs 5 Red; Slot 1 in each team is dedicated JUNGLE in 3-Lane!)
	var lanes_order := ["TOP", "JUNGLE", "MID", "BOT", "BOT"]
	for i in range(GameConfig.match_roster.size()):
		var entry: Dictionary = GameConfig.match_roster[i]
		var team := int(entry["team"])
		var idx_in_team := i % 5
		var base_spawn := map_gen.blue_spawn if team == GameConfig.TEAM_BLUE else map_gen.red_spawn
		var offset := Vector2((idx_in_team - 2) * 58.0, (idx_in_team % 2) * 48.0 - 24.0)
		var is_local := (i == GameConfig.local_slot_index)
		var is_ai := bool(entry.get("is_ai", not is_local))

		var h := HeroUnit.new()
		h.setup_hero(i, team, int(entry["hero_id"]), str(entry["name"]), is_local, is_ai, base_spawn + offset)
		h.lane_assignment = "MID" if GameConfig.game_mode == GameConfig.GameMode.ARAM else lanes_order[idx_in_team]
		h.unit_died.connect(_on_unit_died)
		_world_layer.add_child(h)
		heroes.append(h)
		hero_by_slot[i] = h
		if is_local:
			player_hero = h

	# Camera
	camera_ctrl = FogAndCamera.new()
	camera_ctrl.name = "FogAndCamera"
	add_child(camera_ctrl)
	camera_ctrl.setup_camera(player_hero, map_gen.map_size)
	camera_ctrl.make_current()

	# Input Adapter
	input_adapter = InputAdapter.new()
	input_adapter.name = "InputAdapter"
	add_child(input_adapter)
	input_adapter.setup(self, player_hero)

	# Minion Wave Spawner & 3-Lane Jungle Spawner
	wave_spawner = WaveSpawner.new()
	wave_spawner.name = "WaveSpawner"
	add_child(wave_spawner)
	wave_spawner.setup(self)

	jungle_spawner = JungleSpawner.new()
	jungle_spawner.name = "JungleSpawner"
	add_child(jungle_spawner)
	jungle_spawner.setup(self)

	# Adaptive HUD (Android Twin-Stick + Web QWER + Smite + Ping Wheel + Shop + Minimap)
	var hud_script := load("res://scripts/ui/HUD.gd")
	hud = hud_script.new()
	hud.name = "HUD"
	add_child(hud)
	hud.setup(self, player_hero, input_adapter)


func _process(delta: float) -> void:
	if not match_running:
		return
	match_elapsed += delta
	_gold_tick += delta
	if _gold_tick >= 1.0:
		_gold_tick -= 1.0
		var gps := 6 if GameConfig.game_mode == GameConfig.GameMode.ARAM else 3
		var xps := 14.0 if GameConfig.game_mode == GameConfig.GameMode.ARAM else 5.0
		for h in heroes:
			if is_instance_valid(h):
				h.gain_gold(gps)
				if h.is_alive:
					h.gain_xp(xps)

	for i in range(_click_pings.size() - 1, -1, -1):
		_click_pings[i]["age"] += delta
		if _click_pings[i]["age"] >= 0.4:
			_click_pings.remove_at(i)
	queue_redraw()


func _draw() -> void:
	for p in _click_pings:
		var t: float = p["age"] / 0.4
		draw_arc(p["pos"], 12.0 + t * 22.0, 0.0, TAU, 24, Color(0.35, 1.0, 0.55, 1.0 - t), 2.5)


func show_move_click_ping(world_pos: Vector2) -> void:
	_click_pings.append({"pos": world_pos, "age": 0.0})


func clamp_to_map(pos: Vector2) -> Vector2:
	return map_gen.clamp_pos(pos) if map_gen else pos


func spawn_effect_node(node: Node2D) -> void:
	if _vfx_layer:
		_vfx_layer.add_child(node)


func register_minion(m: MinionUnit) -> void:
	m.unit_died.connect(_on_unit_died)
	_world_layer.add_child(m)
	minions.append(m)


func register_jungle_monster(m: JungleMonster) -> void:
	m.unit_died.connect(_on_unit_died)
	_world_layer.add_child(m)
	jungle_monsters.append(m)


func get_lane_waypoints(team: int, lane: String) -> Array[Vector2]:
	var src: Dictionary = map_gen.blue_waypoints if team == GameConfig.TEAM_BLUE else map_gen.red_waypoints
	var raw: Array = src.get(lane, src.get("MID", []))
	var out: Array[Vector2] = []
	for pt in raw:
		out.append(pt)
	return out


func get_enemy_units_in_radius(my_team: int, center: Vector2, radius: float) -> Array:
	var out: Array = []
	for h in heroes:
		if is_instance_valid(h) and h.is_alive and h.team != my_team and h.global_position.distance_to(center) <= radius + h.collision_radius:
			out.append(h)
	for m in minions:
		if is_instance_valid(m) and m.is_alive and m.team != my_team and m.global_position.distance_to(center) <= radius + m.collision_radius:
			out.append(m)
	for t in towers:
		if is_instance_valid(t) and t.is_alive and t.team != my_team and t.global_position.distance_to(center) <= radius + t.collision_radius:
			out.append(t)
	# Include aggroed or nearby neutral jungle monsters in skill AoEs
	for jm in jungle_monsters:
		if is_instance_valid(jm) and jm.is_alive and jm.global_position.distance_to(center) <= radius + jm.collision_radius:
			if jm.aggro_target != null or radius <= 320.0:
				out.append(jm)
	return out


func get_ally_units_in_radius(my_team: int, center: Vector2, radius: float) -> Array:
	var out: Array = []
	for h in heroes:
		if is_instance_valid(h) and h.is_alive and h.team == my_team and h.global_position.distance_to(center) <= radius + h.collision_radius:
			out.append(h)
	for m in minions:
		if is_instance_valid(m) and m.is_alive and m.team == my_team and m.global_position.distance_to(center) <= radius + m.collision_radius:
			out.append(m)
	return out


func get_all_allied_heroes(my_team: int) -> Array:
	var out: Array = []
	for h in heroes:
		if is_instance_valid(h) and h.is_alive and h.team == my_team:
			out.append(h)
	return out


func get_enemy_towers(my_team: int) -> Array:
	var out: Array = []
	for t in towers:
		if is_instance_valid(t) and t.is_alive and t.team != my_team:
			out.append(t)
	return out


func get_nearest_enemy(my_team: int, center: Vector2, max_dist: float) -> BaseUnit:
	var enemies := get_enemy_units_in_radius(my_team, center, max_dist)
	var nearest: BaseUnit = null
	var best_d := INF
	for u in enemies:
		if u.unit_kind == "JUNGLE":
			continue
		var d := center.distance_to(u.global_position)
		if d < best_d:
			best_d = d
			nearest = u
	return nearest


func get_nearest_jungle_monster(center: Vector2, max_dist: float) -> BaseUnit:
	var nearest: BaseUnit = null
	var best_d := INF
	for jm in jungle_monsters:
		if is_instance_valid(jm) and jm.is_alive:
			var d := center.distance_to(jm.global_position)
			if d <= max_dist + jm.collision_radius and d < best_d:
				best_d = d
				nearest = jm
	return nearest


func get_nearest_jungle_or_minion(my_team: int, center: Vector2, max_dist: float) -> BaseUnit:
	# Smite prioritizes Epic Beasts / Jungle Monsters first, then enemy Minions!
	var jm := get_nearest_jungle_monster(center, max_dist)
	if jm != null:
		return jm
	var best: BaseUnit = null
	var best_d := INF
	for m in minions:
		if is_instance_valid(m) and m.is_alive and m.team != my_team:
			var d := center.distance_to(m.global_position)
			if d <= max_dist and d < best_d:
				best_d = d
				best = m
	return best


func notify_hero_damaged_by_hero(victim: BaseUnit, attacker: BaseUnit) -> void:
	for t in towers:
		if is_instance_valid(t) and t.is_alive and t.team == victim.team:
			t.alert_hero_aggro(attacker)


func _on_unit_died(unit: BaseUnit, killer: Node) -> void:
	if unit.unit_kind == "MINION":
		minions.erase(unit)
		if killer != null and killer is HeroUnit:
			killer.gain_gold(unit.gold_bounty)
			killer.cs += 1
		for h in heroes:
			if is_instance_valid(h) and h.is_alive and h.team != unit.team and h.global_position.distance_to(unit.global_position) <= 680.0:
				h.gain_xp(unit.xp_bounty)

	elif unit.unit_kind == "JUNGLE" and unit is JungleMonster:
		jungle_monsters.erase(unit)
		if jungle_spawner:
			jungle_spawner.on_monster_killed(unit)
		if killer != null and killer is HeroUnit:
			killer.gain_gold(unit.gold_bounty)
			killer.gain_xp(unit.xp_bounty)
			killer.cs += 4
			if unit.monster_kind in ["BLUE_BUFF", "RED_BUFF"]:
				killer.grant_jungle_buff(unit.monster_kind)
				emit_signal("kill_feed_event", "🐯 %s 擊殺了 %s！" % [killer.hero_data.get("cn_name", ""), unit.unit_name])
			elif unit.monster_kind in ["ELEMENTAL_DRAKE", "BARON_BEAST"]:
				for ally in get_all_allied_heroes(killer.team):
					ally.grant_jungle_buff(unit.monster_kind)
					ally.gain_gold(200)
				emit_signal("kill_feed_event", "🐉 %s 隊伍擊殺了 %s！全隊獲得史詩增益！" % ["藍方" if killer.team == GameConfig.TEAM_BLUE else "紅方", unit.unit_name])

	elif unit.unit_kind == "HERO":
		if unit.team == GameConfig.TEAM_RED:
			blue_kills += 1
		else:
			red_kills += 1
		var killer_name := "防禦塔"
		if killer != null and killer is HeroUnit:
			killer.kills += 1
			killer.gain_gold(unit.gold_bounty)
			killer.gain_xp(unit.xp_bounty)
			killer_name = killer.hero_data.get("cn_name", "英雄")
		for h in heroes:
			if is_instance_valid(h) and h.is_alive and h.team != unit.team and h != killer and h.global_position.distance_to(unit.global_position) <= 720.0:
				h.assists += 1
				h.gain_gold(150)
				h.gain_xp(90.0)
		emit_signal("kill_feed_event", "⚔️ %s 擊殺了 %s！" % [killer_name, unit.hero_data.get("cn_name", "英雄")])

	elif unit.unit_kind == "TOWER":
		towers.erase(unit)
		emit_signal("kill_feed_event", "🏯 %s 已被摧毀！全隊獲得 250 金幣！" % unit.unit_name)
		for h in heroes:
			if is_instance_valid(h) and h.team != unit.team:
				h.gain_gold(250)


func on_nexus_destroyed(loser_team: int) -> void:
	if not match_running:
		return
	match_running = false
	var winner := GameConfig.TEAM_RED if loser_team == GameConfig.TEAM_BLUE else GameConfig.TEAM_BLUE
	emit_signal("match_ended", winner)


func _on_remote_action(sender_slot: int, action: Dictionary) -> void:
	if sender_slot == GameConfig.local_slot_index:
		return
	if not hero_by_slot.has(sender_slot):
		return
	var h: HeroUnit = hero_by_slot[sender_slot]
	if not is_instance_valid(h) or not h.is_alive:
		return
	match str(action.get("cmd", "")):
		"cast":
			h.try_cast_skill(int(action.get("skill", 1)), Vector2(float(action.get("ax", 0)), float(action.get("ay", 0))))
		"smite":
			h.try_cast_smite()


func _on_authoritative_snapshot(snapshot: Dictionary) -> void:
	## Reconciles remote players (and corrects illegal local drift) from 20Hz server authority!
	for ent in snapshot.get("entities", []):
		var slot := int(ent.get("slot", -1))
		if not hero_by_slot.has(slot):
			continue
		var h: HeroUnit = hero_by_slot[slot]
		if not is_instance_valid(h) or not h.is_alive:
			continue
		var auth_pos := Vector2(float(ent.get("x", h.global_position.x)), float(ent.get("y", h.global_position.y)))
		if slot == GameConfig.local_slot_index:
			# Client prediction reconciliation: only snap if server diverged significantly (>180px)
			if h.global_position.distance_to(auth_pos) > 180.0:
				h.global_position = h.global_position.lerp(auth_pos, 0.5)
		else:
			h.global_position = h.global_position.lerp(auth_pos, 0.65)
			h.facing_dir = Vector2(float(ent.get("fx", 1)), float(ent.get("fy", 0))).normalized()


func _on_remote_ping(sender_name: String, ping_type: String, x: float, y: float) -> void:
	if ping_system:
		ping_system.emit_ping(ping_type, Vector2(x, y), sender_name, false)


func _on_remote_chat(sender_name: String, message: String) -> void:
	emit_signal("kill_feed_event", "💬 %s：%s" % [sender_name, message])
