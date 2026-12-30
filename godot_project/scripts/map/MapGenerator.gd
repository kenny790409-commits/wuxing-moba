class_name MapGenerator
extends Node2D
## Renders the vibrant Five Elements Eastern Fantasy battlefield for BOTH modes:
## 1) THREE_LANE (4200x4200): Snow/Water Top-Left, Worldtree/Volcano Jungle, Golden Mid Plaza,
##    Jade-Tile Blue Base (SW) vs Abyss/Crimson Red Base (NE), 3 Lanes + River + 11 Towers/side.
## 2) ARAM (3600x1100): Single-lane Five-Elements Skybridge with side bushes, Healing Relics,
##    and 2 Lane Towers + 2 Nexus Towers + Nexus per side.

var map_size: Vector2 = Vector2(4200, 4200)
var blue_spawn: Vector2 = Vector2(360, 3840)
var red_spawn: Vector2 = Vector2(3840, 360)

var blue_waypoints: Dictionary = {}
var red_waypoints: Dictionary = {}
var tower_specs: Array[Dictionary] = []
var bushes: Array[Rect2] = []


func build_map(mode: GameConfig.GameMode) -> void:
	tower_specs.clear()
	bushes.clear()

	if mode == GameConfig.GameMode.ARAM:
		_build_aram_layout()
	else:
		_build_three_lane_layout()
	queue_redraw()


func _build_three_lane_layout() -> void:
	map_size = Vector2(4200, 4200)
	blue_spawn = Vector2(340, 3860)
	red_spawn = Vector2(3860, 340)

	blue_waypoints = {
		"TOP": [Vector2(420, 3200), Vector2(420, 1800), Vector2(480, 520), Vector2(1800, 420), Vector2(3450, 420), Vector2(3700, 520)],
		"MID": [Vector2(850, 3350), Vector2(1500, 2700), Vector2(2100, 2100), Vector2(2700, 1500), Vector2(3350, 850), Vector2(3680, 520)],
		"BOT": [Vector2(1000, 3780), Vector2(2400, 3780), Vector2(3720, 3680), Vector2(3780, 2400), Vector2(3780, 1000), Vector2(3680, 520)],
	}
	red_waypoints = {}
	for lane in blue_waypoints.keys():
		var rev: Array[Vector2] = []
		var src: Array = blue_waypoints[lane]
		for i in range(src.size() - 1, -1, -1):
			rev.append(src[i])
		red_waypoints[lane] = rev

	# Blue Structures (SW)
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(560, 3640), "nexus": true, "lane": "BASE", "tier": 4})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(420, 1450), "nexus": false, "lane": "TOP", "tier": 1})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(420, 2450), "nexus": false, "lane": "TOP", "tier": 2})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(1520, 2680), "nexus": false, "lane": "MID", "tier": 1})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(1050, 3150), "nexus": false, "lane": "MID", "tier": 2})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(2750, 3780), "nexus": false, "lane": "BOT", "tier": 1})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(1750, 3780), "nexus": false, "lane": "BOT", "tier": 2})

	# Red Structures (NE)
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(3640, 560), "nexus": true, "lane": "BASE", "tier": 4})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(1450, 420), "nexus": false, "lane": "TOP", "tier": 1})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(2450, 420), "nexus": false, "lane": "TOP", "tier": 2})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(2680, 1520), "nexus": false, "lane": "MID", "tier": 1})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(3150, 1050), "nexus": false, "lane": "MID", "tier": 2})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(3780, 2750), "nexus": false, "lane": "BOT", "tier": 1})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(3780, 1750), "nexus": false, "lane": "BOT", "tier": 2})

	bushes = [
		Rect2(1720, 1820, 160, 120),
		Rect2(2320, 2260, 160, 120),
		Rect2(540, 1000, 130, 180),
		Rect2(3000, 3520, 180, 130),
	]


func _build_aram_layout() -> void:
	map_size = Vector2(3600, 1100)
	blue_spawn = Vector2(240, 550)
	red_spawn = Vector2(3360, 550)

	var mid_wps: Array[Vector2] = [
		Vector2(480, 550), Vector2(1150, 550), Vector2(1800, 550),
		Vector2(2450, 550), Vector2(3120, 550)
	]
	var red_wps: Array[Vector2] = mid_wps.duplicate()
	red_wps.reverse()
	blue_waypoints = {"MID": mid_wps, "TOP": mid_wps, "BOT": mid_wps}
	red_waypoints = {"MID": red_wps, "TOP": red_wps, "BOT": red_wps}

	# Blue side (West)
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(460, 550), "nexus": true, "lane": "MID", "tier": 4})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(820, 440), "nexus": false, "lane": "MID", "tier": 3})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(820, 660), "nexus": false, "lane": "MID", "tier": 3})
	tower_specs.append({"team": GameConfig.TEAM_BLUE, "pos": Vector2(1300, 550), "nexus": false, "lane": "MID", "tier": 1})

	# Red side (East)
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(3140, 550), "nexus": true, "lane": "MID", "tier": 4})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(2780, 440), "nexus": false, "lane": "MID", "tier": 3})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(2780, 660), "nexus": false, "lane": "MID", "tier": 3})
	tower_specs.append({"team": GameConfig.TEAM_RED, "pos": Vector2(2300, 550), "nexus": false, "lane": "MID", "tier": 1})

	bushes = [
		Rect2(1420, 290, 240, 100),
		Rect2(1940, 290, 240, 100),
		Rect2(1650, 710, 300, 100),
	]


func clamp_pos(p: Vector2) -> Vector2:
	if GameConfig.game_mode == GameConfig.GameMode.ARAM:
		return Vector2(clampf(p.x, 120.0, map_size.x - 120.0), clampf(p.y, 260.0, map_size.y - 260.0))
	return Vector2(clampf(p.x, 140.0, map_size.x - 140.0), clampf(p.y, 140.0, map_size.y - 140.0))


func _draw() -> void:
	if GameConfig.game_mode == GameConfig.GameMode.ARAM:
		_draw_aram_bridge()
	else:
		_draw_three_lane_rift()


func _draw_three_lane_rift() -> void:
	# Five Elements themed terrain quadrants echoing Reference Image 1!
	draw_rect(Rect2(Vector2.ZERO, map_size), Color(0.24, 0.44, 0.27))
	# NW Snowblade mountains (Metal)
	draw_rect(Rect2(0, 0, 1650, 1650), Color(0.80, 0.87, 0.93, 0.55))
	# NE Worldtree + Abyssal swirl zone (Wood/Abyss)
	draw_rect(Rect2(2550, 0, 1650, 1650), Color(0.14, 0.32, 0.42, 0.45))
	# SE Crimson Caldera lava biome (Fire)
	draw_rect(Rect2(2550, 2550, 1650, 1650), Color(0.55, 0.20, 0.16, 0.55))
	# Center Golden Ziggurat plaza (Earth)
	draw_circle(Vector2(2100, 2100), 680.0, Color(0.84, 0.68, 0.36, 0.55))

	# Diagonal Azure Pagoda Lotus River (Water)
	draw_line(Vector2(300, 300), Vector2(3900, 3900), Color(0.16, 0.56, 0.78, 0.82), 210.0)
	draw_line(Vector2(300, 300), Vector2(3900, 3900), Color(0.36, 0.78, 0.92, 0.55), 110.0)

	# Stone Paved Lanes (Top, Mid, Bot)
	var road_col := Color(0.76, 0.71, 0.58)
	var road_edge := Color(0.45, 0.40, 0.32)
	# Top lane
	draw_polyline(PackedVector2Array([Vector2(420, 3600), Vector2(420, 420), Vector2(3600, 420)]), road_edge, 290.0)
	draw_polyline(PackedVector2Array([Vector2(420, 3600), Vector2(420, 420), Vector2(3600, 420)]), road_col, 250.0)
	# Bot lane
	draw_polyline(PackedVector2Array([Vector2(600, 3780), Vector2(3780, 3780), Vector2(3780, 600)]), road_edge, 290.0)
	draw_polyline(PackedVector2Array([Vector2(600, 3780), Vector2(3780, 3780), Vector2(3780, 600)]), road_col, 250.0)
	# Mid lane
	draw_line(Vector2(520, 3680), Vector2(3680, 520), road_edge, 310.0)
	draw_line(Vector2(520, 3680), Vector2(3680, 520), road_col, 270.0)

	# Blue Jade-Tile Base (SW) & Red Crimson Citadel Base (NE)
	draw_circle(Vector2(540, 3660), 540.0, Color(0.28, 0.46, 0.62, 0.85))
	draw_circle(blue_spawn, 180.0, Color(0.35, 0.82, 1.0, 0.45))
	draw_circle(Vector2(3660, 540), 540.0, Color(0.58, 0.24, 0.24, 0.85))
	draw_circle(red_spawn, 180.0, Color(1.0, 0.42, 0.35, 0.45))

	# Stepped isometric grid lines for crisp pixel-art depth feel
	for x in range(0, int(map_size.x), 240):
		draw_line(Vector2(x, 0), Vector2(x, map_size.y), Color(0, 0, 0, 0.04), 1.0)
	for y in range(0, int(map_size.y), 240):
		draw_line(Vector2(0, y), Vector2(map_size.x, y), Color(0, 0, 0, 0.04), 1.0)

	# Bushes
	for b in bushes:
		draw_rect(b, Color(0.14, 0.46, 0.22, 0.88))
		draw_rect(b, Color(0.08, 0.26, 0.12), false, 4.0)


func _draw_aram_bridge() -> void:
	# Celestial Clouds & Abyssal Sea surrounding the Five-Elements Skybridge
	draw_rect(Rect2(Vector2.ZERO, map_size), Color(0.11, 0.24, 0.38))
	for i in range(18):
		draw_circle(Vector2(200 * i + 100, 120 + (i % 3) * 35), 90.0, Color(0.85, 0.92, 0.98, 0.14))
		draw_circle(Vector2(200 * i + 160, 960 - (i % 3) * 35), 95.0, Color(0.85, 0.92, 0.98, 0.14))

	# Main Stone Bridge Deck
	draw_rect(Rect2(80, 230, map_size.x - 160, map_size.y - 460), Color(0.35, 0.34, 0.38))
	draw_rect(Rect2(100, 260, map_size.x - 200, map_size.y - 520), Color(0.74, 0.72, 0.66))

	# Five-Elements inlaid stone medallions along center bridge
	var elem_colors := [Color(0.55, 0.85, 1.0), Color(0.22, 0.68, 0.92), Color(0.32, 0.74, 0.38), Color(0.92, 0.38, 0.22), Color(0.92, 0.74, 0.24)]
	for i in range(5):
		var cx := 680.0 + i * 560.0
		draw_circle(Vector2(cx, 550.0), 115.0, Color(elem_colors[i].r, elem_colors[i].g, elem_colors[i].b, 0.22))
		draw_arc(Vector2(cx, 550.0), 115.0, 0.0, TAU, 32, elem_colors[i], 3.0)

	# Blue & Red Spawn Platforms
	draw_circle(blue_spawn, 150.0, Color(0.25, 0.70, 1.0, 0.4))
	draw_circle(red_spawn, 150.0, Color(1.0, 0.35, 0.30, 0.4))

	# Side Bushes
	for b in bushes:
		draw_rect(b, Color(0.15, 0.50, 0.26, 0.9))
		draw_rect(b, Color(0.08, 0.28, 0.14), false, 4.0)
