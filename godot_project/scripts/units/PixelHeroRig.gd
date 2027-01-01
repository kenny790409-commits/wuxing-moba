extends Node3D
class_name PixelHeroRig
## 《五行靈域：百將亂鬥》 Godot 4.3+ Procedural Modular Pixel-Art Rig (HD-2D Edition)
## Generates crisp 48x48 nearest-neighbor pixel-art sprites with 1px dark-plum outlines (#1b121c),
## 4-tone cel shading, 8 faction palettes, modular headgear/back relics/weapons, and real-time
## skeletal animation directly onto a Sprite3D billboard (zero external hero PNG bloat for Android APK!).

const GRID_SIZE := 48
const OUTLINE_COL := Color("#1b121c")
const SKIN_RAMP := [Color("#b37252"), Color("#e3a682"), Color("#ffd0ad"), Color("#ffebdb")]
const GOLD_RAMP := [Color("#7a4f12"), Color("#c78b24"), Color("#f7ca48"), Color("#fff6b0")]
const STEEL_RAMP := [Color("#3d4a5c"), Color("#6c7f99"), Color("#a8bed9"), Color("#ebf5ff")]

const FACTION_PRIMARY := {
	"metal_snowblade": [Color("#2f4e70"), Color("#4b7aa8"), Color("#89bce6"), Color("#e0f4ff")],
	"water_pagoda":    [Color("#1c4e63"), Color("#2b829e"), Color("#5ec4db"), Color("#c6f4ff")],
	"wood_worldtree":  [Color("#1f4a27"), Color("#367d3d"), Color("#6ec25b"), Color("#c8f29e")],
	"fire_caldera":    [Color("#5c181d"), Color("#a6292e"), Color("#e65045"), Color("#ff9f7a")],
	"earth_pyramid":   [Color("#6e4c1a"), Color("#b8842c"), Color("#e8bc54"), Color("#fff0a8")],
	"mortal_citadel":  [Color("#253952"), Color("#3e5f85"), Color("#6a95bf"), Color("#b5d6f5")],
	"abyss_maelstrom": [Color("#1c2047"), Color("#343e82"), Color("#5c70c4"), Color("#a8baff")],
	"celestial_mystic":[Color("#4f4d6e"), Color("#8784ab"), Color("#c8c5e3"), Color("#f7f5ff")],
}

@export var hero_id: int = 1
@export var faction_id: String = "metal_snowblade"
@export var role_id: String = "FIGHTER"
@export var weapon_type: String = "sword"
@export var has_gold_halo: bool = true

var sprite3d: Sprite3D
var img: Image
var tex: ImageTexture
var anim_state: int = 0  # 0=IDLE, 1=WALK, 2=ATTACK, 3=CAST
var hit_flash: float = 0.0
var _accum: float = 0.0
var _time: float = 0.0


func _ready() -> void:
	img = Image.create(GRID_SIZE, GRID_SIZE, false, Image.FORMAT_RGBA8)
	tex = ImageTexture.create_from_image(img)
	sprite3d = Sprite3D.new()
	sprite3d.texture = tex
	sprite3d.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	sprite3d.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
	sprite3d.alpha_cut = SpriteBase3D.ALPHA_CUT_DISCARD
	sprite3d.pixel_size = 1.88 / float(GRID_SIZE)
	sprite3d.position = Vector3(0.0, 0.94, 0.0)
	add_child(sprite3d)
	_redraw_frame()


func configure_from_hero_dict(h: Dictionary) -> void:
	hero_id = int(h.get("id", 1))
	faction_id = String(h.get("faction", "metal_snowblade"))
	role_id = String(h.get("role", "FIGHTER"))
	var txt := "%s %s" % [String(h.get("cn_name", "")), String(h.get("title", ""))]
	if "槍" in txt or "戟" in txt:
		weapon_type = "spear"
	elif "扇" in txt:
		weapon_type = "fan"
	elif "弓" in txt or "箭" in txt:
		weapon_type = "bow"
	elif "杖" in txt or "法" in txt:
		weapon_type = "staff"
	else:
		weapon_type = "sword"
	has_gold_halo = (hero_id % 3 == 1) or ("仙" in txt) or ("道" in txt)
	if img != null:
		_redraw_frame()


func _process(delta: float) -> void:
	_time += delta
	_accum += delta
	if hit_flash > 0.0:
		hit_flash = maxf(0.0, hit_flash - delta * 4.0)
	if _accum >= 0.07:
		_accum = 0.0
		_redraw_frame()


func _px(x: int, y: int, col: Color) -> void:
	if x >= 0 and x < GRID_SIZE and y >= 0 and y < GRID_SIZE:
		img.set_pixel(x, y, col)


func _fill_ellipse(cx: float, cy: float, rx: float, ry: float, ramp: Array) -> void:
	for y in range(int(cy - ry - 1), int(cy + ry + 2)):
		if y < 0 or y >= GRID_SIZE:
			continue
		for x in range(int(cx - rx - 1), int(cx + rx + 2)):
			if x < 0 or x >= GRID_SIZE:
				continue
			var nx := (float(x) - cx) / maxf(0.5, rx)
			var ny := (float(y) - cy) / maxf(0.5, ry)
			if nx * nx + ny * ny <= 1.0:
				var l := -nx * 0.45 - ny * 0.65
				var idx := 3 if l > 0.58 else (2 if l > 0.14 else (0 if l < -0.32 else 1))
				img.set_pixel(x, y, ramp[idx])


func _fill_rect_shaded(x0: int, y0: int, w: int, h: int, ramp: Array) -> void:
	for dy in range(h):
		for dx in range(w):
			var idx := 1
			if dy == 0 or (dx == 0 and dy < h - 1):
				idx = 2
			if dy >= h - 1 or dx >= w - 1:
				idx = 0
			_px(x0 + dx, y0 + dy, ramp[idx])


func _apply_pixel_outline() -> void:
	var outline_pts: Array[Vector2i] = []
	for y in range(GRID_SIZE):
		for x in range(GRID_SIZE):
			if img.get_pixel(x, y).a > 0.1:
				continue
			var hit := false
			if x > 0 and img.get_pixel(x - 1, y).a > 0.1:
				hit = true
			elif x < GRID_SIZE - 1 and img.get_pixel(x + 1, y).a > 0.1:
				hit = true
			elif y > 0 and img.get_pixel(x, y - 1).a > 0.1:
				hit = true
			elif y < GRID_SIZE - 1 and img.get_pixel(x, y + 1).a > 0.1:
				hit = true
			if hit:
				outline_pts.append(Vector2i(x, y))
	for pt in outline_pts:
		img.set_pixel(pt.x, pt.y, OUTLINE_COL)


func _redraw_frame() -> void:
	img.fill(Color(0, 0, 0, 0))
	var robe: Array = FACTION_PRIMARY.get(faction_id, FACTION_PRIMARY["metal_snowblade"])
	var is_walk := anim_state == 1
	var is_atk := anim_state == 2
	var stride := int(round(sin(_time * 12.0) * 3.0)) if is_walk else 0
	var bounce := -absi(int(round(cos(_time * 12.0) * 1.6))) if is_walk else int(round(sin(_time * 3.4) * 0.8))
	var cx := 24 + (3 if is_atk else 0)
	var cy := 29 + bounce

	# Back Golden Floating Beads Halo
	if has_gold_halo:
		for i in range(7):
			var a := PI + (float(i) / 6.0) * PI + sin(_time * 2.2) * 0.14
			_fill_ellipse(float(cx) + cos(a) * 11.0, float(cy - 9) + sin(a) * 8.0, 1.8, 1.8, GOLD_RAMP)

	# Animated Legs
	_fill_rect_shaded(cx - 5 + stride, cy + 9, 4, 5, robe)
	_fill_rect_shaded(cx + 1 - stride, cy + 9, 4, 5, robe)

	# Torso Robe / Armor
	_fill_rect_shaded(cx - 6, cy - 1, 12, 11, robe)
	_fill_rect_shaded(cx - 6, cy + 5, 12, 2, GOLD_RAMP)

	# Cute 2-Head-Tall Chibi Head & Eyes
	_fill_ellipse(float(cx), float(cy - 9), 7.0, 6.2, SKIN_RAMP)
	_fill_ellipse(float(cx), float(cy - 13), 7.6, 4.2, GOLD_RAMP if hero_id % 4 == 0 else STEEL_RAMP)
	for dy in range(3):
		_px(cx - 4, cy - 10 + dy, Color("#191224"))
		_px(cx + 3, cy - 10 + dy, Color("#191224"))
	_px(cx - 4, cy - 10, Color.WHITE)
	_px(cx + 3, cy - 10, Color.WHITE)

	# Weapon
	var wx := cx + 7 + (4 if is_atk else 0)
	for k in range(12):
		_px(wx + k, cy + 1 - (k / 2 if weapon_type != "spear" else 0), STEEL_RAMP[2])
		_px(wx + k, cy - (k / 2 if weapon_type != "spear" else 0), STEEL_RAMP[3])

	_apply_pixel_outline()
	tex.update(img)
