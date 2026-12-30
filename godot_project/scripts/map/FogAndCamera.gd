class_name FogAndCamera
extends Camera2D
## League of Legends style isometric camera:
## - Smoothly locked on Android/mobile controls
## - Free edge-pan + WASD pan + Space recenter + Y lock toggle on Web/Desktop

var target_hero: Node2D = null
var is_locked: bool = true
var pan_speed: float = 900.0
var map_bounds: Vector2 = Vector2(4200, 4200)


func setup_camera(p_hero: Node2D, p_bounds: Vector2) -> void:
	target_hero = p_hero
	map_bounds = p_bounds
	is_locked = true
	limit_left = 0
	limit_top = 0
	limit_right = int(p_bounds.x)
	limit_bottom = int(p_bounds.y)
	if target_hero != null:
		global_position = target_hero.global_position


func _process(delta: float) -> void:
	if target_hero == null or not is_instance_valid(target_hero):
		return

	if Input.is_key_pressed(KEY_SPACE) or is_locked or GameConfig.is_mobile_controls():
		global_position = global_position.lerp(target_hero.global_position, minf(1.0, delta * 10.0))
	else:
		var pan := Vector2.ZERO
		if Input.is_key_pressed(KEY_UP):
			pan.y -= 1.0
		if Input.is_key_pressed(KEY_DOWN):
			pan.y += 1.0
		if Input.is_key_pressed(KEY_LEFT):
			pan.x -= 1.0
		if Input.is_key_pressed(KEY_RIGHT):
			pan.x += 1.0
		global_position += pan.normalized() * pan_speed * delta
		global_position.x = clampf(global_position.x, 320.0, map_bounds.x - 320.0)
		global_position.y = clampf(global_position.y, 200.0, map_bounds.y - 200.0)


func _unhandled_key_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_Y:
			is_locked = not is_locked
