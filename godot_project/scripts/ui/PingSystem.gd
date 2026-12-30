class_name PingSystem
extends Node2D
## League-of-Legends-style Tactical Ping & Quick-Chat Voice Callout System.
## Supports 4 visual pings on both world map and minimap:
## - ATTACK (進攻!) - Red sword pulse
## - RETREAT (撤退!) - Yellow warning pulse
## - MISSING (敵人消失?) - Blue question pulse
## - OMW (正在路上!) - Green arrow pulse
## Synthesizes crisp procedural audio tones via AudioStreamGenerator (zero external WAV assets!).

signal quick_callout_posted(sender: String, text: String, col: Color)

const PING_META := {
	"ATTACK":  {"label": "⚔️ 進攻！",     "color": Color(1.0, 0.30, 0.25), "freq": 660.0},
	"RETREAT": {"label": "⚠️ 撤退！",     "color": Color(1.0, 0.82, 0.20), "freq": 420.0},
	"MISSING": {"label": "❓ 敵人消失！", "color": Color(0.35, 0.80, 1.0), "freq": 520.0},
	"OMW":     {"label": "🏃 正在路上！", "color": Color(0.32, 0.96, 0.55), "freq": 780.0},
}

var active_pings: Array[Dictionary] = []
var _audio_player: AudioStreamPlayer = null
var _audio_gen: AudioStreamGenerator = null


func _ready() -> void:
	z_index = 90
	_audio_player = AudioStreamPlayer.new()
	_audio_gen = AudioStreamGenerator.new()
	_audio_gen.mix_rate = 22050.0
	_audio_gen.buffer_length = 0.2
	_audio_player.stream = _audio_gen
	_audio_player.volume_db = -10.0
	add_child(_audio_player)


func emit_ping(ping_type: String, world_pos: Vector2, sender_name: String, broadcast_net: bool = true) -> void:
	var meta: Dictionary = PING_META.get(ping_type, PING_META["ATTACK"])
	active_pings.append({
		"type": ping_type,
		"pos": world_pos,
		"label": meta["label"],
		"color": meta["color"],
		"sender": sender_name,
		"age": 0.0,
		"duration": 2.8,
	})
	_play_synth_chime(float(meta["freq"]))
	emit_signal("quick_callout_posted", sender_name, meta["label"], meta["color"])
	if broadcast_net and NetworkManager.is_online_match:
		NetworkManager.send_tactical_ping(ping_type, world_pos.x, world_pos.y)


func emit_quick_voice(callout_text: String, sender_name: String, broadcast_net: bool = true) -> void:
	_play_synth_chime(587.0)
	emit_signal("quick_callout_posted", sender_name, "📢 " + callout_text, Color(1.0, 0.92, 0.55))
	if broadcast_net and NetworkManager.is_online_match:
		NetworkManager.send_chat("📢 " + callout_text)


func _play_synth_chime(freq_hz: float) -> void:
	if _audio_player == null:
		return
	if not _audio_player.playing:
		_audio_player.play()
	var pb := _audio_player.get_stream_playback() as AudioStreamGeneratorPlayback
	if pb == null:
		return
	var frames := int(min(pb.get_frames_available(), 2600))
	var sr := 22050.0
	for i in range(frames):
		var t := float(i) / sr
		var env := exp(-t * 16.0)
		var sample := sin(TAU * freq_hz * t) * 0.45 * env
		pb.push_frame(Vector2(sample, sample))


func _process(delta: float) -> void:
	for i in range(active_pings.size() - 1, -1, -1):
		active_pings[i]["age"] += delta
		if active_pings[i]["age"] >= active_pings[i]["duration"]:
			active_pings.remove_at(i)
	if not active_pings.is_empty():
		queue_redraw()


func _draw() -> void:
	var font := ThemeDB.fallback_font
	for p in active_pings:
		var prog: float = p["age"] / p["duration"]
		var alpha := clampf(1.0 - prog, 0.0, 1.0)
		var col: Color = p["color"]
		var pos: Vector2 = p["pos"]

		# Double expanding sonar ring
		var r1 := 24.0 + fmod(p["age"] * 120.0, 86.0)
		var r2 := 16.0 + fmod(p["age"] * 120.0 + 42.0, 86.0)
		draw_arc(pos, r1, 0.0, TAU, 32, Color(col.r, col.g, col.b, alpha * 0.85), 3.5)
		draw_arc(pos, r2, 0.0, TAU, 32, Color(col.r, col.g, col.b, alpha * 0.45), 2.0)
		draw_circle(pos, 10.0, Color(col.r, col.g, col.b, alpha * 0.9))

		if font:
			draw_string(font, pos + Vector2(-46, -24 - prog * 18.0), "%s" % p["label"], HORIZONTAL_ALIGNMENT_CENTER, 92, 14, Color(col.r, col.g, col.b, alpha))
