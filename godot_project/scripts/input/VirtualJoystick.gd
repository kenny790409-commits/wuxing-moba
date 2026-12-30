class_name VirtualJoystick
extends Control
## Touch-friendly virtual thumbstick for Android APK (Wild Rift / AoV style).
## Also usable via mouse drag when testing mobile layout in Web browsers.

signal vector_changed(vec: Vector2)

@export var max_radius: float = 64.0

var output_vector: Vector2 = Vector2.ZERO
var _touch_index: int = -1
var _knob_offset: Vector2 = Vector2.ZERO


func _ready() -> void:
	custom_minimum_size = Vector2(max_radius * 2.4, max_radius * 2.4)
	mouse_filter = Control.MOUSE_FILTER_STOP


func _gui_input(event: InputEvent) -> void:
	var center := size * 0.5
	if event is InputEventScreenTouch:
		if event.pressed and _touch_index == -1:
			_touch_index = event.index
			_update_knob(event.position - center)
		elif not event.pressed and event.index == _touch_index:
			_reset()
	elif event is InputEventScreenDrag and event.index == _touch_index:
		_update_knob(event.position - center)
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			_touch_index = 99
			_update_knob(event.position - center)
		else:
			_reset()
	elif event is InputEventMouseMotion and _touch_index == 99:
		_update_knob(event.position - center)


func _update_knob(delta_pos: Vector2) -> void:
	var clamped := delta_pos.limit_length(max_radius)
	_knob_offset = clamped
	output_vector = clamped / maxf(1.0, max_radius)
	emit_signal("vector_changed", output_vector)
	queue_redraw()


func _reset() -> void:
	_touch_index = -1
	_knob_offset = Vector2.ZERO
	output_vector = Vector2.ZERO
	emit_signal("vector_changed", Vector2.ZERO)
	queue_redraw()


func _draw() -> void:
	var c := size * 0.5
	draw_circle(c, max_radius, Color(0.1, 0.14, 0.2, 0.48))
	draw_arc(c, max_radius, 0.0, TAU, 36, Color(0.65, 0.85, 1.0, 0.65), 3.0)
	draw_circle(c + _knob_offset, max_radius * 0.42, Color(0.85, 0.94, 1.0, 0.82))
	draw_arc(c + _knob_offset, max_radius * 0.42, 0.0, TAU, 24, Color(0.12, 0.16, 0.24), 2.5)
