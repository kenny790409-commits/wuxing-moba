extends Control
## Main Menu for 《五行靈域：百將亂鬥》 (WuXing Rift MOBA)
## Builds a clean, responsive UI usable on both Android landscape screens and Web browsers.

var _name_input: LineEdit
var _server_input: LineEdit
var _room_code_input: LineEdit
var _diff_opt: OptionButton
var _status_lbl: Label


func _ready() -> void:
	_build_ui()
	NetworkManager.connected_to_server.connect(_on_ws_connected)
	NetworkManager.connection_error.connect(_on_ws_error)
	NetworkManager.room_updated.connect(_on_room_joined)


var _pending_action: String = ""


func _build_ui() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)

	# Background concept artwork with subtle dark scrim
	var bg := ColorRect.new()
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.color = Color(0.08, 0.11, 0.16)
	add_child(bg)

	if ResourceLoader.exists("res://assets/concept/moba_battlefield_concept.jpg"):
		var tex_rect := TextureRect.new()
		tex_rect.texture = load("res://assets/concept/moba_battlefield_concept.jpg")
		tex_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
		tex_rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		tex_rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
		tex_rect.modulate = Color(0.45, 0.48, 0.55, 0.65)
		add_child(tex_rect)

	var margin := MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	margin.add_theme_constant_override("margin_left", 42)
	margin.add_theme_constant_override("margin_right", 42)
	margin.add_theme_constant_override("margin_top", 28)
	margin.add_theme_constant_override("margin_bottom", 28)
	add_child(margin)

	var root_vbox := VBoxContainer.new()
	root_vbox.add_theme_constant_override("separation", 18)
	margin.add_child(root_vbox)

	# Header
	var title_lbl := Label.new()
	title_lbl.text = "《五行靈域：百將亂鬥》 WuXing Rift MOBA"
	title_lbl.add_theme_font_size_override("font_size", 36)
	title_lbl.add_theme_color_override("font_color", Color(1.0, 0.93, 0.72))
	root_vbox.add_child(title_lbl)

	var sub_lbl := Label.new()
	sub_lbl.text = "200 位東方奇幻 Q 版像素英雄 | 標準 3 路五行峽谷 & ARAM 天橋單中 | 支援 AI 對戰與 Android / 網頁跨平台好友連線"
	sub_lbl.add_theme_font_size_override("font_size", 16)
	sub_lbl.add_theme_color_override("font_color", Color(0.84, 0.91, 0.98))
	root_vbox.add_child(sub_lbl)

	# Main split cards
	var hbox := HBoxContainer.new()
	hbox.size_flags_vertical = Control.SIZE_EXPAND_FILL
	hbox.add_theme_constant_override("separation", 24)
	root_vbox.add_child(hbox)

	# Left Panel: Solo vs AI (Instant Play!)
	var ai_panel := _make_card_panel("單人 vs AI 對戰（離線即時開打）")
	hbox.add_child(ai_panel)
	var ai_box: VBoxContainer = ai_panel.get_meta("content_box")

	var diff_row := HBoxContainer.new()
	ai_box.add_child(diff_row)
	var d_lbl := Label.new()
	d_lbl.text = "AI 強度："
	diff_row.add_child(d_lbl)
	_diff_opt = OptionButton.new()
	_diff_opt.add_item("新手 AI", 0)
	_diff_opt.add_item("標準 AI", 1)
	_diff_opt.add_item("宗師 AI", 2)
	_diff_opt.selected = 1
	_diff_opt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	diff_row.add_child(_diff_opt)

	var btn_3lane := _make_btn("⚔️ 五行峽谷 5v5（標準 3 路 vs AI）", Color(0.18, 0.48, 0.72))
	btn_3lane.pressed.connect(func(): _launch_solo_lobby(GameConfig.GameMode.THREE_LANE))
	ai_box.add_child(btn_3lane)

	var btn_aram := _make_btn("🌉 天橋單中 5v5（ARAM 隨機英雄 vs AI）", Color(0.55, 0.28, 0.68))
	btn_aram.pressed.connect(func(): _launch_solo_lobby(GameConfig.GameMode.ARAM))
	ai_box.add_child(btn_aram)

	var mode_hint := Label.new()
	mode_hint.text = "・目前操作模式：%s（進遊戲後隨時可一鍵切換）" % ("手機虛擬雙搖桿" if GameConfig.is_mobile_controls() else "鍵鼠右鍵 + QWER")
	mode_hint.autowrap_mode = TextServer.AUTOWRAP_WORD
	mode_hint.add_theme_font_size_override("font_size", 13)
	mode_hint.add_theme_color_override("font_color", Color(0.75, 0.85, 0.92))
	ai_box.add_child(mode_hint)

	var btn_toggle_input := _make_btn("切換操作模式（Android 雙搖桿 / 網頁鍵鼠）", Color(0.28, 0.34, 0.42))
	btn_toggle_input.pressed.connect(func():
		GameConfig.toggle_input_scheme()
		mode_hint.text = "・目前操作模式：%s（進遊戲後隨時可一鍵切換）" % ("手機虛擬雙搖桿" if GameConfig.is_mobile_controls() else "鍵鼠右鍵 + QWER")
	)
	ai_box.add_child(btn_toggle_input)

	# Right Panel: Friends Online Room (WebSocket Android + Web)
	var net_panel := _make_card_panel("好友跨平台房間（Android APK ↔ 網頁互通）")
	hbox.add_child(net_panel)
	var net_box: VBoxContainer = net_panel.get_meta("content_box")

	_name_input = _add_labeled_input(net_box, "玩家暱稱：", GameConfig.player_name)
	_server_input = _add_labeled_input(net_box, "中繼伺服器：", GameConfig.server_url)

	var create_row := HBoxContainer.new()
	create_row.add_theme_constant_override("separation", 10)
	net_box.add_child(create_row)

	var btn_create_coop := _make_btn("建立房間（好友合作打 AI）", Color(0.18, 0.56, 0.38))
	btn_create_coop.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	btn_create_coop.pressed.connect(func(): _connect_and_act("create_coop"))
	create_row.add_child(btn_create_coop)

	var btn_create_pvp := _make_btn("建立房間（好友內戰 PvP）", Color(0.72, 0.34, 0.22))
	btn_create_pvp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	btn_create_pvp.pressed.connect(func(): _connect_and_act("create_pvp"))
	create_row.add_child(btn_create_pvp)

	var join_row := HBoxContainer.new()
	join_row.add_theme_constant_override("separation", 10)
	net_box.add_child(join_row)
	_room_code_input = LineEdit.new()
	_room_code_input.placeholder_text = "輸入 6 碼房間代號（例：WX4829）"
	_room_code_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	join_row.add_child(_room_code_input)

	var btn_join := _make_btn("加入好友房間", Color(0.24, 0.44, 0.72))
	btn_join.pressed.connect(func(): _connect_and_act("join"))
	join_row.add_child(btn_join)

	_status_lbl = Label.new()
	_status_lbl.text = "已載入 %d 位英雄、%d 大陣營、%d 件商店裝備。" % [
		HeroDatabase.heroes.size(), HeroDatabase.factions.size(), HeroDatabase.items.size()
	]
	_status_lbl.add_theme_color_override("font_color", Color(0.62, 0.92, 0.75))
	net_box.add_child(_status_lbl)

	# Bottom showcase strip of flagship chibi heroes
	var preview_strip := HBoxContainer.new()
	preview_strip.alignment = BoxContainer.ALIGNMENT_CENTER
	preview_strip.add_theme_constant_override("separation", 18)
	root_vbox.add_child(preview_strip)
	for hid in [1, 26, 51, 76, 101, 126, 151, 176]:
		var h := HeroDatabase.get_hero(hid)
		var card := VBoxContainer.new()
		card.alignment = BoxContainer.ALIGNMENT_CENTER
		var icon := TextureRect.new()
		icon.texture = HeroDatabase.get_hero_texture(hid)
		icon.custom_minimum_size = Vector2(56, 56)
		icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		card.add_child(icon)
		var nl := Label.new()
		nl.text = h.get("cn_name", "")
		nl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		nl.add_theme_font_size_override("font_size", 12)
		card.add_child(nl)
		preview_strip.add_child(card)


func _make_card_panel(heading: String) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.10, 0.14, 0.20, 0.88)
	sb.border_color = Color(0.85, 0.72, 0.42, 0.75)
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(10)
	sb.set_content_margin_all(18)
	panel.add_theme_stylebox_override("panel", sb)

	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 12)
	panel.add_child(box)
	var lbl := Label.new()
	lbl.text = heading
	lbl.add_theme_font_size_override("font_size", 20)
	lbl.add_theme_color_override("font_color", Color(1.0, 0.90, 0.62))
	box.add_child(lbl)
	panel.set_meta("content_box", box)
	return panel


func _make_btn(txt: String, col: Color) -> Button:
	var btn := Button.new()
	btn.text = txt
	btn.custom_minimum_size = Vector2(0, 44)
	var sb := StyleBoxFlat.new()
	sb.bg_color = col
	sb.set_corner_radius_all(8)
	sb.set_content_margin_all(10)
	btn.add_theme_stylebox_override("normal", sb)
	return btn


func _add_labeled_input(parent: Control, label_txt: String, default_val: String) -> LineEdit:
	var row := HBoxContainer.new()
	parent.add_child(row)
	var l := Label.new()
	l.text = label_txt
	l.custom_minimum_size = Vector2(110, 0)
	row.add_child(l)
	var le := LineEdit.new()
	le.text = default_val
	le.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(le)
	return le


func _sync_common_fields() -> void:
	GameConfig.player_name = _name_input.text.strip_edges() if _name_input.text.strip_edges() != "" else "靈域召喚師"
	GameConfig.ai_difficulty = _diff_opt.selected as GameConfig.AIDifficulty


func _launch_solo_lobby(mode: GameConfig.GameMode) -> void:
	_sync_common_fields()
	NetworkManager.disconnect_from_relay()
	GameConfig.game_mode = mode
	GameConfig.match_type = GameConfig.MatchType.SOLO_AI
	GameConfig.reset_default_roster()

	# Roll balanced AI or ARAM random heroes
	if mode == GameConfig.GameMode.ARAM:
		var pool := HeroDatabase.roll_aram_pool(10)
		for i in range(10):
			GameConfig.match_roster[i]["hero_id"] = pool[i]
	else:
		var blue_ai := HeroDatabase.pick_balanced_ai_team([])
		var red_ai := HeroDatabase.pick_balanced_ai_team(blue_ai)
		for i in range(5):
			GameConfig.match_roster[i]["hero_id"] = blue_ai[i]
			GameConfig.match_roster[i + 5]["hero_id"] = red_ai[i]

	get_tree().change_scene_to_file("res://scenes/Lobby.tscn")


func _connect_and_act(action: String) -> void:
	_sync_common_fields()
	_pending_action = action
	_status_lbl.text = "正在連線至中繼伺服器 %s ..." % _server_input.text.strip_edges()
	NetworkManager.connect_to_relay(_server_input.text.strip_edges())


func _on_ws_connected() -> void:
	var diff_str := ["EASY", "NORMAL", "MASTER"][int(GameConfig.ai_difficulty)]
	match _pending_action:
		"create_coop":
			GameConfig.match_type = GameConfig.MatchType.COOP_AI
			NetworkManager.create_room(GameConfig.player_name, "THREE_LANE", "COOP_AI", diff_str)
		"create_pvp":
			GameConfig.match_type = GameConfig.MatchType.PVP_ROOM
			NetworkManager.create_room(GameConfig.player_name, "THREE_LANE", "PVP_ROOM", diff_str)
		"join":
			NetworkManager.join_room(_room_code_input.text, GameConfig.player_name)


func _on_room_joined(_state: Dictionary) -> void:
	get_tree().change_scene_to_file("res://scenes/Lobby.tscn")


func _on_ws_error(reason: String) -> void:
	_status_lbl.text = "連線提示：%s（請確認 server/server.js 已啟動，或直接點擊左側『單人 vs AI』遊玩）" % reason
