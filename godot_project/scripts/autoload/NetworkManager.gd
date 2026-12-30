extends Node
## Cross-platform WebSocket multiplayer client for Android APK + Web HTML5.
## Supports Server-Authoritative 20Hz State Snapshots, Tactical Pings, Quick Chat,
## and 6-character Room Code matchmaking (Co-op vs AI or PvP + AI backfill).

signal connected_to_server
signal disconnected_from_server
signal connection_error(reason: String)
signal room_updated(room_state: Dictionary)
signal match_started(room_state: Dictionary)
signal remote_action_received(sender_slot: int, action: Dictionary)
signal authoritative_snapshot_received(snapshot: Dictionary)
signal tactical_ping_received(sender_name: String, ping_type: String, x: float, y: float)
signal chat_received(sender_name: String, message: String)

var _socket := WebSocketPeer.new()
var is_connected_ws: bool = false
var is_online_match: bool = false
var is_room_host: bool = false
var room_code: String = ""
var local_peer_id: String = ""

var _was_open: bool = false
var _heartbeat_timer: float = 0.0


func _process(delta: float) -> void:
	var state := _socket.get_ready_state()
	if state == WebSocketPeer.STATE_CLOSED:
		if _was_open:
			_was_open = false
			is_connected_ws = false
			emit_signal("disconnected_from_server")
		return

	_socket.poll()
	state = _socket.get_ready_state()

	if state == WebSocketPeer.STATE_OPEN:
		if not _was_open:
			_was_open = true
			is_connected_ws = true
			emit_signal("connected_to_server")
		while _socket.get_available_packet_count() > 0:
			var raw := _socket.get_packet().get_string_from_utf8()
			_handle_packet(raw)
		_heartbeat_timer += delta
		if _heartbeat_timer >= 10.0:
			_heartbeat_timer = 0.0
			send_json({"type": "ping"})


func connect_to_relay(url: String = "") -> void:
	var target_url := url if url != "" else GameConfig.server_url
	GameConfig.server_url = target_url
	disconnect_from_relay()
	_socket = WebSocketPeer.new()
	var err := _socket.connect_to_url(target_url)
	if err != OK:
		emit_signal("connection_error", "無法連線至中繼伺服器 (%s)" % target_url)


func disconnect_from_relay() -> void:
	if _socket.get_ready_state() == WebSocketPeer.STATE_OPEN or _socket.get_ready_state() == WebSocketPeer.STATE_CONNECTING:
		_socket.close()
	_was_open = false
	is_connected_ws = false
	is_online_match = false
	room_code = ""


func send_json(payload: Dictionary) -> void:
	if _socket.get_ready_state() != WebSocketPeer.STATE_OPEN:
		return
	_socket.send_text(JSON.stringify(payload))


func create_room(player_name: String, game_mode: String, match_type: String, ai_diff: String) -> void:
	send_json({
		"type": "create_room",
		"player_name": player_name,
		"game_mode": game_mode,
		"match_type": match_type,
		"ai_difficulty": ai_diff,
	})


func join_room(code: String, player_name: String) -> void:
	send_json({
		"type": "join_room",
		"room_code": code.strip_edges().to_upper(),
		"player_name": player_name,
	})


func request_pick_hero(hero_id: int) -> void:
	send_json({"type": "pick_hero", "hero_id": hero_id})


func request_switch_slot(target_slot: int) -> void:
	send_json({"type": "switch_slot", "slot": target_slot})


func request_toggle_ready(is_ready: bool) -> void:
	send_json({"type": "set_ready", "ready": is_ready})


func request_update_room_settings(game_mode: String, ai_diff: String, fill_ai: bool) -> void:
	send_json({
		"type": "update_settings",
		"game_mode": game_mode,
		"ai_difficulty": ai_diff,
		"fill_ai": fill_ai,
	})


func request_start_match() -> void:
	send_json({"type": "start_match"})


func send_chat(text: String) -> void:
	send_json({"type": "chat", "message": text})


func send_tactical_ping(ping_type: String, x: float, y: float) -> void:
	if not is_online_match or not is_connected_ws:
		return
	send_json({
		"type": "tactical_ping",
		"ping_type": ping_type,
		"x": x,
		"y": y,
	})


func broadcast_player_action(action: Dictionary) -> void:
	if not is_online_match or not is_connected_ws:
		return
	send_json({
		"type": "game_action",
		"slot": GameConfig.local_slot_index,
		"action": action,
	})


func _handle_packet(raw: String) -> void:
	var parsed = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return
	var msg: Dictionary = parsed
	var msg_type: String = msg.get("type", "")
	match msg_type:
		"welcome":
			local_peer_id = str(msg.get("peer_id", ""))
		"room_state":
			var state: Dictionary = msg.get("room", {})
			room_code = str(state.get("room_code", ""))
			is_room_host = (str(state.get("host_id", "")) == local_peer_id)
			_apply_room_state_to_config(state)
			emit_signal("room_updated", state)
		"match_start":
			var state: Dictionary = msg.get("room", {})
			is_online_match = true
			_apply_room_state_to_config(state)
			emit_signal("match_started", state)
		"game_action":
			var sender_slot := int(msg.get("slot", -1))
			var act: Dictionary = msg.get("action", {})
			emit_signal("remote_action_received", sender_slot, act)
		"state_snapshot":
			emit_signal("authoritative_snapshot_received", msg)
		"tactical_ping":
			emit_signal(
				"tactical_ping_received",
				str(msg.get("sender", "")),
				str(msg.get("ping_type", "ATTACK")),
				float(msg.get("x", 0.0)),
				float(msg.get("y", 0.0))
			)
		"chat":
			emit_signal("chat_received", str(msg.get("sender", "")), str(msg.get("message", "")))
		"error":
			emit_signal("connection_error", str(msg.get("message", "Unknown server error")))


func _apply_room_state_to_config(state: Dictionary) -> void:
	if state.get("game_mode", "THREE_LANE") == "ARAM":
		GameConfig.game_mode = GameConfig.GameMode.ARAM
	else:
		GameConfig.game_mode = GameConfig.GameMode.THREE_LANE

	match state.get("ai_difficulty", "NORMAL"):
		"EASY":
			GameConfig.ai_difficulty = GameConfig.AIDifficulty.EASY
		"MASTER":
			GameConfig.ai_difficulty = GameConfig.AIDifficulty.MASTER
		_:
			GameConfig.ai_difficulty = GameConfig.AIDifficulty.NORMAL

	var slots: Array = state.get("slots", [])
	if slots.size() == 10:
		GameConfig.match_roster.clear()
		for s in slots:
			GameConfig.match_roster.append(s)
			if str(s.get("peer_id", "")) == local_peer_id and local_peer_id != "":
				GameConfig.local_slot_index = int(s["slot"])
