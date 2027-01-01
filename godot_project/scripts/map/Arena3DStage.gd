extends Node3D
class_name Arena3DStage
## 《五行靈域：百將亂鬥》 Godot 4.3+ Native 3D Arena Stage (2.5D HD-Chibi over Blender .glb 3D Worlds)
## Loads Blender-authored map_3lane_rift.glb / map_aram_bridge.glb and turret/nexus .glb models,
## sets up League-of-Legends 53° isometric Camera3D, warm directional sun + shadows, and Sprite3D hero billboards.

const MAP_MODELS := {
	"THREE_LANE": "res://assets/models/map_3lane_rift.glb",
	"ARAM": "res://assets/models/map_aram_bridge.glb",
}
const STRUCT_MODELS := {
	"turret_blue": "res://assets/models/turret_blue.glb",
	"turret_red":  "res://assets/models/turret_red.glb",
	"nexus_blue":  "res://assets/models/nexus_blue.glb",
	"nexus_red":   "res://assets/models/nexus_red.glb",
}

@export var map_mode: String = "THREE_LANE"
@export var camera_distance: float = 18.8
@export var camera_pitch_deg: float = 53.0

var cam3d: Camera3D
var sun_light: DirectionalLight3D
var world_env: WorldEnvironment
var map_root: Node3D
var structures_root: Node3D
var units_root: Node3D
var world_scale: float = 2.4
var map_half_w: float = 50.4
var map_half_h: float = 50.4
var target_pos: Vector3 = Vector3.ZERO


func _ready() -> void:
	_setup_environment_and_lights()
	_setup_camera()
	map_root = Node3D.new()
	map_root.name = "MapModels"
	structures_root = Node3D.new()
	structures_root.name = "Structures3D"
	units_root = Node3D.new()
	units_root.name = "BillboardUnits"
	add_child(map_root)
	add_child(structures_root)
	add_child(units_root)
	load_arena(map_mode)


func _setup_environment_and_lights() -> void:
	world_env = WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.08, 0.16, 0.22)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.45, 0.62, 0.78)
	env.ambient_light_energy = 0.75
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.fog_enabled = true
	env.fog_light_color = Color(0.11, 0.20, 0.28)
	env.fog_density = 0.0040
	world_env.environment = env
	add_child(world_env)

	sun_light = DirectionalLight3D.new()
	sun_light.light_color = Color(1.0, 0.91, 0.76)
	sun_light.light_energy = 2.0
	sun_light.shadow_enabled = true
	sun_light.rotation_degrees = Vector3(-46.0, 32.0, 0.0)
	add_child(sun_light)


func _setup_camera() -> void:
	cam3d = Camera3D.new()
	cam3d.fov = 40.0
	cam3d.near = 0.5
	cam3d.far = 260.0
	add_child(cam3d)
	cam3d.make_current()
	_update_camera_transform()


func load_arena(mode: String) -> void:
	map_mode = mode
	world_scale = 2.2 if mode == "ARAM" else 2.4
	map_half_w = (18.0 if mode == "ARAM" else 21.0) * world_scale
	map_half_h = (10.125 if mode == "ARAM" else 21.0) * world_scale

	for c in map_root.get_children():
		c.queue_free()
	for c in structures_root.get_children():
		c.queue_free()

	var model_path: String = MAP_MODELS.get(mode, MAP_MODELS["THREE_LANE"])
	if ResourceLoader.exists(model_path):
		var packed: PackedScene = load(model_path)
		if packed:
			var inst: Node3D = packed.instantiate()
			inst.scale = Vector3(world_scale, world_scale, world_scale)
			map_root.add_child(inst)

	# Adjust mood for ARAM twilight skybridge vs 3-Lane sunlit rift
	if world_env and world_env.environment:
		if mode == "ARAM":
			world_env.environment.background_color = Color(0.04, 0.09, 0.16)
			world_env.environment.fog_light_color = Color(0.06, 0.12, 0.22)
			sun_light.light_color = Color(0.88, 0.93, 1.0)
		else:
			world_env.environment.background_color = Color(0.09, 0.17, 0.23)
			world_env.environment.fog_light_color = Color(0.11, 0.20, 0.26)
			sun_light.light_color = Color(1.0, 0.91, 0.76)


func gameplay_to_world3d(gx: float, gy: float, elev: float = 0.08) -> Vector3:
	var ground_y := 0.06 * world_scale + elev
	return Vector3(gx / 100.0 - map_half_w, ground_y, gy / 100.0 - map_half_h)


func spawn_structure_3d(struct_key: String, gx: float, gy: float, is_nexus: bool = false) -> Node3D:
	var path: String = STRUCT_MODELS.get(struct_key, STRUCT_MODELS["turret_blue"])
	if not ResourceLoader.exists(path):
		return null
	var packed: PackedScene = load(path)
	if not packed:
		return null
	var inst: Node3D = packed.instantiate()
	inst.position = gameplay_to_world3d(gx, gy, 0.24 if is_nexus else 0.04)
	var sc := 1.38 if is_nexus else 1.05
	inst.scale = Vector3(sc, sc, sc)
	structures_root.add_child(inst)
	return inst


func create_chibi_billboard(tex_path: String, gx: float, gy: float, height_m: float = 1.6) -> Sprite3D:
	var sp := Sprite3D.new()
	if ResourceLoader.exists(tex_path):
		sp.texture = load(tex_path)
	sp.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	sp.alpha_cut = SpriteBase3D.ALPHA_CUT_DISCARD
	sp.pixel_size = height_m / 128.0
	sp.position = gameplay_to_world3d(gx, gy, height_m * 0.48 + 0.08)
	units_root.add_child(sp)
	return sp


func focus_camera_on_gameplay(gx: float, gy: float, delta: float = 0.016) -> void:
	var desired := gameplay_to_world3d(gx, gy, 0.2)
	target_pos = target_pos.lerp(desired, minf(1.0, delta * 9.0))
	_update_camera_transform()


func screen_to_gameplay(screen_pos: Vector2) -> Vector2:
	var ray_orig := cam3d.project_ray_origin(screen_pos)
	var ray_dir := cam3d.project_ray_normal(screen_pos)
	if absf(ray_dir.y) < 0.0001:
		return Vector2((target_pos.x + map_half_w) * 100.0, (target_pos.z + map_half_h) * 100.0)
	var t := (0.08 - ray_orig.y) / ray_dir.y
	var hit := ray_orig + ray_dir * t
	return Vector2((hit.x + map_half_w) * 100.0, (hit.z + map_half_h) * 100.0)


func _update_camera_transform() -> void:
	if not cam3d:
		return
	var pitch := deg_to_rad(camera_pitch_deg)
	var yaw := deg_to_rad(36.0) if map_mode == "ARAM" else 0.0
	var cam_y := sin(pitch) * camera_distance
	var cam_back := cos(pitch) * camera_distance
	var off_x := -sin(yaw) * cam_back
	var off_z := cos(yaw) * cam_back
	cam3d.position = Vector3(target_pos.x + off_x, cam_y, target_pos.z + off_z)
	cam3d.look_at(target_pos, Vector3.UP)
