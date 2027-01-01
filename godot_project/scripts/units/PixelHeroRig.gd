extends Node3D
class_name PixelHeroRig
## 《五行靈域：百將亂鬥》 Godot 4.3+ TRUE 3D Articulated Skeletal Pixel-Art Rig (`3D骨架像素`)
## Builds a hierarchical 3D bone tree (hips -> spine -> head/hat/back_relic + arm_l/arm_r/weapon + leg_l/leg_r)
## using stepped 3-band Toon StandardMaterial3D shading. Render inside a SubViewportContainer (stretch_shrink = 3)
## with res://assets/shaders/pixel_outline.gdshader for crisp 1px 3D pixel-art silhouettes on Android & Web!

const FACTION_COLOR := {
	"metal_snowblade": Color("#4b7aa8"),
	"water_pagoda":    Color("#2b829e"),
	"wood_worldtree":  Color("#367d3d"),
	"fire_caldera":    Color("#a6292e"),
	"earth_pyramid":   Color("#b8842c"),
	"mortal_citadel":  Color("#3e5f85"),
	"abyss_maelstrom": Color("#343e82"),
	"celestial_mystic":Color("#8784ab"),
}

@export var hero_id: int = 1
@export var faction_id: String = "metal_snowblade"
@export var weapon_type: String = "sword"
@export var has_gold_halo: bool = true

var body_pivot: Node3D
var hips: Node3D
var spine: Node3D
var head: Node3D
var arm_l: Node3D
var arm_r: Node3D
var leg_l: Node3D
var leg_r: Node3D
var back_relic: Node3D

var anim_state: int = 0 # 0=IDLE, 1=WALK, 2=ATTACK, 3=CAST
var hit_flash: float = 0.0
var _time: float = 0.0


func _ready() -> void:
	_build_3d_skeleton()


func configure_from_hero_dict(h: Dictionary) -> void:
	hero_id = int(h.get("id", 1))
	faction_id = String(h.get("faction", "metal_snowblade"))
	var txt := "%s %s" % [String(h.get("cn_name", "")), String(h.get("title", ""))]
	if "槍" in txt or "戟" in txt:
		weapon_type = "spear"
	elif "扇" in txt:
		weapon_type = "fan"
	elif "斧" in txt or "錘" in txt:
		weapon_type = "axe"
	else:
		weapon_type = "sword"
	has_gold_halo = (hero_id % 3 == 1) or ("仙" in txt) or ("道" in txt)
	if body_pivot:
		body_pivot.queue_free()
		_build_3d_skeleton()


func _make_toon_mat(col: Color, emit: bool = false) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.diffuse_mode = BaseMaterial3D.DIFFUSE_TOON
	m.specular_mode = BaseMaterial3D.SPECULAR_TOON
	m.roughness = 0.85
	if emit:
		m.emission_enabled = true
		m.emission = col
		m.emission_energy_multiplier = 0.65
	return m


func _add_box(parent: Node3D, sz: Vector3, pos: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = sz
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi


func _build_3d_skeleton() -> void:
	var primary: Color = FACTION_COLOR.get(faction_id, Color("#4b7aa8"))
	var m_robe := _make_toon_mat(primary)
	var m_gold := _make_toon_mat(Color("#f5c445"))
	var m_skin := _make_toon_mat(Color("#ffd2b0"))
	var m_hair := _make_toon_mat(Color("#dce6f5") if hero_id % 2 == 1 else Color("#2a273b"))
	var m_steel := _make_toon_mat(Color("#dceeff"), true)

	body_pivot = Node3D.new()
	add_child(body_pivot)
	hips = Node3D.new()
	hips.position = Vector3(0.0, 0.48, 0.0)
	body_pivot.add_child(hips)

	# Articulated 3D Legs
	leg_l = Node3D.new(); leg_l.position = Vector3(-0.18, 0.0, 0.0); hips.add_child(leg_l)
	leg_r = Node3D.new(); leg_r.position = Vector3( 0.18, 0.0, 0.0); hips.add_child(leg_r)
	_add_box(leg_l, Vector3(0.24, 0.44, 0.26), Vector3(0, -0.22, 0), m_robe)
	_add_box(leg_r, Vector3(0.24, 0.44, 0.26), Vector3(0, -0.22, 0), m_robe)

	# Spine + Torso + Gold Belt
	spine = Node3D.new(); hips.add_child(spine)
	_add_box(spine, Vector3(0.66, 0.64, 0.44), Vector3(0, 0.34, 0), m_robe)
	_add_box(spine, Vector3(0.70, 0.14, 0.48), Vector3(0, 0.16, 0), m_gold)

	# 3D Back Floating Golden Beads Halo
	back_relic = Node3D.new(); back_relic.position = Vector3(0, 1.05, -0.28); spine.add_child(back_relic)
	if has_gold_halo:
		for i in range(8):
			var a := (float(i) / 8.0) * TAU
			_add_box(back_relic, Vector3(0.18, 0.18, 0.18), Vector3(cos(a) * 0.58, sin(a) * 0.58, 0), m_gold)

	# Oversized Cute 3D Chibi Head + Hair
	head = Node3D.new(); head.position = Vector3(0, 0.72, 0); spine.add_child(head)
	_add_box(head, Vector3(0.76, 0.70, 0.72), Vector3(0, 0.36, 0), m_skin)
	_add_box(head, Vector3(0.84, 0.28, 0.80), Vector3(0, 0.64, -0.02), m_hair)

	# Articulated 3D Arms + Weapon
	arm_l = Node3D.new(); arm_l.position = Vector3(-0.44, 0.56, 0); spine.add_child(arm_l)
	arm_r = Node3D.new(); arm_r.position = Vector3( 0.44, 0.56, 0); spine.add_child(arm_r)
	_add_box(arm_l, Vector3(0.22, 0.44, 0.22), Vector3(0, -0.20, 0), m_robe)
	_add_box(arm_r, Vector3(0.22, 0.44, 0.22), Vector3(0, -0.20, 0), m_robe)
	var wep_len := 1.85 if weapon_type == "spear" else 1.20
	_add_box(arm_r, Vector3(0.12, wep_len, 0.10), Vector3(0, -0.35, wep_len * 0.45), m_steel)


func _process(delta: float) -> void:
	_time += delta
	if hit_flash > 0.0:
		hit_flash = maxf(0.0, hit_flash - delta * 4.0)
	if not hips:
		return

	var walk_w := sin(_time * 12.5) if anim_state == 1 else 0.0
	hips.position.y = 0.48 + (absf(cos(_time * 12.5)) * 0.11 if anim_state == 1 else sin(_time * 3.2) * 0.03)
	leg_l.rotation.x = walk_w * 0.72
	leg_r.rotation.x = -walk_w * 0.72
	back_relic.rotation.z = _time * 1.4

	if anim_state == 2:
		var p := fmod(_time * 3.6, 1.0)
		spine.rotation.y = -0.35 + sin(p * PI) * 0.85
		arm_r.rotation.x = -2.2 + p * 2.9
	elif anim_state == 3:
		arm_r.rotation.x = -2.35
		arm_l.rotation.x = -2.15
	else:
		spine.rotation.y = walk_w * 0.14
		arm_l.rotation.x = -walk_w * 0.55
		arm_r.rotation.x = -0.35 + walk_w * 0.45

	body_pivot.rotation.x = -0.32 if hit_flash > 0.14 else 0.0
