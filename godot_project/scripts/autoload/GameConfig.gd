extends Node
## Global configuration, platform detection (Android APK vs Web vs Desktop),
## and active match setup state for 《五行靈域：百將亂鬥》.

enum GameMode {
	THREE_LANE,
	ARAM,
}

enum MatchType {
	SOLO_AI,      ## Offline 1 Human + 4 AI vs 5 AI
	COOP_AI,      ## Friends on Blue Team vs 5 Red AI via WebSocket room
	PVP_ROOM,     ## Friends split Blue/Red with optional AI backfill
}

enum AIDifficulty {
	EASY,
	NORMAL,
	MASTER,
}

enum InputScheme {
	DESKTOP_MOBA,       ## Right-click move/attack + Q/W/E/R + Mouse aim (Web/PC)
	MOBILE_TWIN_STICK,  ## Virtual left thumbstick + right skill aim pads (Android)
}

const TEAM_BLUE := 0
const TEAM_RED := 1
const TEAM_NEUTRAL := 2

## Match settings configured from MainMenu / Lobby
var game_mode: GameMode = GameMode.THREE_LANE
var match_type: MatchType = MatchType.SOLO_AI
var ai_difficulty: AIDifficulty = AIDifficulty.NORMAL
var input_scheme: InputScheme = InputScheme.DESKTOP_MOBA

## Server endpoint (override in Lobby UI for LAN or deployed wss:// relay)
var server_url: String = "ws://127.0.0.1:8765"
var player_name: String = "靈域召喚師"
var local_slot_index: int = 0  ## 0..4 = Blue, 5..9 = Red

## 10-slot match roster: each slot is a Dictionary:
## { "slot": 0..9, "team": 0|1, "is_ai": bool, "peer_id": String, "name": String, "hero_id": int, "ready": bool }
var match_roster: Array[Dictionary] = []


func _ready() -> void:
	detect_platform_input()
	reset_default_roster()


func detect_platform_input() -> void:
	if OS.has_feature("android") or OS.has_feature("ios") or DisplayServer.is_touchscreen_available():
		input_scheme = InputScheme.MOBILE_TWIN_STICK
	else:
		input_scheme = InputScheme.DESKTOP_MOBA


func is_mobile_controls() -> bool:
	return input_scheme == InputScheme.MOBILE_TWIN_STICK


func toggle_input_scheme() -> void:
	if input_scheme == InputScheme.MOBILE_TWIN_STICK:
		input_scheme = InputScheme.DESKTOP_MOBA
	else:
		input_scheme = InputScheme.MOBILE_TWIN_STICK


func get_mode_display_name() -> String:
	return "五行峽谷 (標準3路)" if game_mode == GameMode.THREE_LANE else "天橋單中 (ARAM大亂鬥)"


func get_difficulty_display_name() -> String:
	match ai_difficulty:
		AIDifficulty.EASY:
			return "新手 AI"
		AIDifficulty.NORMAL:
			return "標準 AI"
		AIDifficulty.MASTER:
			return "宗師 AI"
	return "標準 AI"


func get_ai_reaction_interval() -> float:
	match ai_difficulty:
		AIDifficulty.EASY:
			return 0.55
		AIDifficulty.NORMAL:
			return 0.28
		AIDifficulty.MASTER:
			return 0.14
	return 0.28


func get_ai_skill_accuracy() -> float:
	match ai_difficulty:
		AIDifficulty.EASY:
			return 0.55
		AIDifficulty.NORMAL:
			return 0.78
		AIDifficulty.MASTER:
			return 0.94
	return 0.78


func reset_default_roster() -> void:
	match_roster.clear()
	var default_blue := [1, 26, 51, 76, 126]
	var default_red := [101, 151, 176, 81, 127]
	for i in range(10):
		var team := TEAM_BLUE if i < 5 else TEAM_RED
		var is_local := (i == 0)
		var hid := default_blue[i] if i < 5 else default_red[i - 5]
		match_roster.append({
			"slot": i,
			"team": team,
			"is_ai": not is_local,
			"peer_id": "local" if is_local else "",
			"name": player_name if is_local else ("藍方AI-%d" % (i + 1) if team == TEAM_BLUE else "紅方AI-%d" % (i - 4)),
			"hero_id": hid,
			"ready": not is_local,
		})
	local_slot_index = 0
