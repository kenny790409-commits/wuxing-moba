class_name MapGenerator
extends Node2D
## Renders the studio hand-painted Five Elements 3-Lane Rift (4200x4200)
## and ARAM Celestial Skybridge (3600x2025) maps with pixel-aligned lanes, towers, and camps!

var map_size: Vector2 = Vector2(4200, 4200)
var blue_spawn: Vector2 = Vector2(280, 3920)
var red_spawn: Vector2 = Vector2(3910, 330)

var blue_waypoints: Dictionary = {}
var red_waypoints: Dictionary = {}
var tower_specs: Array[Dictionary] = []
var bushes: Array[Rect2] = []
var _map_tex: Texture2D = null


func build_map(mode: GameConfig.GameMode) -> void:
	tower_specs.clear()
	bushes.clear()

	if mode == GameConfig.GameMode.ARAM:
		_build_aram_layout()
		if ResourceLoader.exists("res://assets/maps/map_aram_bridge.jpg"):
			_map_tex = load("res://assets/maps/map_aram_bridge.jpg")
	else:
		_build_three_lane_layout()
		if ResourceLoader.exists("res://assets/maps/map_3lane_rift.jpg"):
			_map_tex = load("res://assets/maps/map_3lane_rift.jpg")
	queue_redraw()


func _build_three_lane_layout() -> void:
	map_size = Vector2(4200, 4200)
	blue_spawn = Vector2(280, 3920)
	red_spawn = Vector2(3910, 330)

	blue_waypoints = {
		"TOP": [Vector2(399, 3100), Vector2(399, 1512), Vector2(450, 630), Vector2(750, 395), Vector2(1850, 395), Vector2(3250, 420), Vector2(3612, 588)],
		"MID": [Vector2(960, 3240), Vector2(1659, 2541), Vector2(2100, 2100), Vector2(2541, 1659), Vector2(3240, 960), Vector2(3612, 588)],
		"BOT": [Vector2(1180, 3843), Vector2(2688, 3843), Vector2(3560, 3760), Vector2(3810, 3380), Vector2(3822, 2150), Vector2(3810, 1080), Vector2(3612, 588)],
	}
	red_waypoints = {}
	for lane in blue_waypoints.keys():
		var rev: Array[Vector2] = []
		var src: Array = blue_waypoints[lane]
		for i in range(src.size() - 1, -1, -1):
			rev.append(src[i])
		red_waypoints[lane] = rev

	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(525, 3675), "nexus": true, "lane": "BASE", "tier": 4})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(399, 1512), "nexus": false, "lane": "TOP", "tier": 1})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(399, 2352), "nexus": false, "lane": "TOP", "tier": 2})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(1659, 2541), "nexus": false, "lane": "MID", "tier": 1})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(1197, 3003), "nexus": false, "lane": "MID", "tier": 2})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(2688, 3843), "nexus": false, "lane": "BOT", "tier": 1})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(1764, 3843), "nexus": false, "lane": "BOT", "tier": 2})

	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(3612, 588), "nexus": true, "lane": "BASE", "tier": 4})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(1386, 378), "nexus": false, "lane": "TOP", "tier": 1})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(2310, 399), "nexus": false, "lane": "TOP", "tier": 2})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(2541, 1659), "nexus": false, "lane": "MID", "tier": 1})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(2940, 1260), "nexus": false, "lane": "MID", "tier": 2})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(3822, 2688), "nexus": false, "lane": "BOT", "tier": 1})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(3822, 1806), "nexus": false, "lane": "BOT", "tier": 2})


func _build_aram_layout() -> void:
	map_size = Vector2(3600, 2025)
	blue_spawn = Vector2(210, 1012)
	red_spawn = Vector2(3390, 1012)

	var mid_wps: Array[Vector2] = [
		Vector2(420, 1012), Vector2(1120, 1012), Vector2(1800, 1012),
		Vector2(2480, 1012), Vector2(3180, 1012)
	]
	var red_wps: Array[Vector2] = mid_wps.duplicate()
	red_wps.reverse()
	blue_waypoints = {"MID": mid_wps, "TOP": mid_wps, "BOT": mid_wps}
	red_waypoints = {"MID": red_wps, "TOP": red_wps, "BOT": red_wps}

	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(420, 1012), "nexus": true, "lane": "MID", "tier": 4})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(820, 840), "nexus": false, "lane": "MID", "tier": 3})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(820, 1185), "nexus": false, "lane": "MID", "tier": 3})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(1290, 1012), "nexus": false, "lane": "MID", "tier": 1})

	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(3180, 1012), "nexus": true, "lane": "MID", "tier": 4})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(2780, 840), "nexus": false, "lane": "MID", "tier": 3})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(2780, 1185), "nexus": false, "lane": "MID", "tier": 3})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(2310, 1012), "nexus": false, "lane": "MID", "tier": 1})


func clamp_pos(p: Vector2) -> Vector2:
	if GameConfig.game_mode == GameConfig.GameMode.ARAM:
		return Vector2(clampf(p.x, 140.0, map_size.x - 140.0), clampf(p.y, 710.0, 1315.0))
	return Vector2(clampf(p.x, 160.0, map_size.x - 160.0), clampf(p.y, 160.0, map_size.y - 160.0))


func _draw() -> void:
	if _map_tex != null:
		draw_texture_rect(_map_tex, Rect2(Vector2.ZERO, map_size), false)
	else:
		draw_rect(Rect2(Vector2.ZERO, map_size), Color(0.18, 0.30, 0.22))
