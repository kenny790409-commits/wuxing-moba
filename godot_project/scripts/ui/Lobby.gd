extends Control
## Pre-Match Room & 200-Hero Champion Select Lobby.
## Supports:
## - Full 200-hero browser with 8-Faction filter, 6-Role filter, and instant search
## - Detailed 5-skill preview (Passive + Q + W + E + R) & Q-chibi sprite
## - ARAM mode: Random hero assignment, 2 Rerolls, and Team Bench swapping!
## - Online WebSocket Room code display, Mode switch (3-Lane / ARAM), and AI bot backfill!

var _faction_filter: String = "ALL"
var _role_filter: String = "ALL"
var _search_input: LineEdit
var _hero_grid: GridContainer
var _detail_sprite: TextureRect
var _detail_title: Label
var _detail_skills: RichTextLabel
var _slots_box: VBoxContainer
var _header_lbl: Label
var _aram_rerolls: int = 2
var _aram_bench: Array[int] = []
var _aram_bench_box: HBoxContainer
var _reroll_btn: Button


func _ready() -> void:
	_build_ui()
	_refresh_slots()
	_refresh_hero_grid()
	_show_hero_details(int(GameConfig.match_roster[GameConfig.local_slot_index]["hero_id"]))
	NetworkManager.room_updated.connect(func(_s): _refresh_slots())
	NetworkManager.match_started.connect(func(_s): get_tree().change_scene_to_file("res://scenes/BattleArena.tscn"))


func _build_ui() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	var bg := ColorRect.new()
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.color = Color(0.09, 0.12, 0.17)
	add_child(bg)

	var root := MarginContainer.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.add_theme_constant_override("margin_left", 20)
	root.add_theme_constant_override("margin_right", 20)
	root.add_theme_constant_override("margin_top", 16)
	root.add_theme_constant_override("margin_bottom", 16)
	add_child(root)

	var vbox := VBoxContainer.new()
	vbox.add_theme_constant_override("separation", 10)
	root.add_child(vbox)

	# Top Bar
	var top_bar := HBoxContainer.new()
	top_bar.add_theme_constant_override("separation", 14)
	vbox.add_child(top_bar)

	var btn_back := Button.new()
	btn_back.text = "← 返回主選單"
	btn_back.pressed.connect(func():
		NetworkManager.disconnect_from_relay()
		get_tree().change_scene_to_file("res://scenes/MainMenu.tscn")
	)
	top_bar.add_child(btn_back)

	_header_lbl = Label.new()
	_header_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_header_lbl.add_theme_font_size_override("font_size", 20)
	_header_lbl.add_theme_color_override("font_color", Color(1.0, 0.92, 0.65))
	top_bar.add_child(_header_lbl)

	var btn_mode := Button.new()
	btn_mode.text = "切換 3路 / ARAM"
	btn_mode.pressed.connect(_on_toggle_mode)
	top_bar.add_child(btn_mode)

	var btn_start := Button.new()
	btn_start.text = "▶ 開始對戰！"
	btn_start.custom_minimum_size = Vector2(150, 40)
	btn_start.pressed.connect(_on_start_match)
	top_bar.add_child(btn_start)

	# Main 3-Column Body
	var body := HBoxContainer.new()
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation", 14)
	vbox.add_child(body)

	# Column 1: 5v5 Team Slots (Blue vs Red + AI indicators)
	var slots_panel := PanelContainer.new()
	slots_panel.custom_minimum_size = Vector2(270, 0)
	body.add_child(slots_panel)
	_slots_box = VBoxContainer.new()
	_slots_box.add_theme_constant_override("separation", 6)
	slots_panel.add_child(_slots_box)

	# Column 2: 200-Hero Selector or ARAM Reroll Bench
	var center_col := VBoxContainer.new()
	center_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	center_col.add_theme_constant_override("separation", 8)
	body.add_child(center_col)

	# ARAM bar (shown when mode == ARAM)
	var aram_row := HBoxContainer.new()
	aram_row.name = "ARAMBar"
	aram_row.add_theme_constant_override("separation", 8)
	center_col.add_child(aram_row)

	_reroll_btn = Button.new()
	_reroll_btn.text = "🎲 ARAM 重骰英雄（剩餘 2 次）"
	_reroll_btn.pressed.connect(_on_aram_reroll)
	aram_row.add_child(_reroll_btn)

	_aram_bench_box = HBoxContainer.new()
	_aram_bench_box.add_theme_constant_override("separation", 6)
	aram_row.add_child(_aram_bench_box)

	# Filter Row (Search + Faction + Role)
	var filter_row := HBoxContainer.new()
	filter_row.add_theme_constant_override("separation", 8)
	center_col.add_child(filter_row)

	_search_input = LineEdit.new()
	_search_input.placeholder_text = "搜尋 200 位英雄名稱 / 編號..."
	_search_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_search_input.text_changed.connect(func(_t): _refresh_hero_grid())
	filter_row.add_child(_search_input)

	var fac_opt := OptionButton.new()
	fac_opt.add_item("全 8 陣營 (200)", 0)
	for i in range(HeroDatabase.factions.size()):
		fac_opt.add_item(HeroDatabase.factions[i]["cn_name"], i + 1)
	fac_opt.item_selected.connect(func(idx):
		_faction_filter = "ALL" if idx == 0 else HeroDatabase.factions[idx - 1]["id"]
		_refresh_hero_grid()
	)
	filter_row.add_child(fac_opt)

	var role_opt := OptionButton.new()
	var roles := [["ALL", "全部定位"], ["TANK", "坦克"], ["FIGHTER", "戰士"], ["ASSASSIN", "刺客"], ["MAGE", "法師"], ["MARKSMAN", "射手"], ["SUPPORT", "輔助"]]
	for i in range(roles.size()):
		role_opt.add_item(roles[i][1], i)
	role_opt.item_selected.connect(func(idx):
		_role_filter = roles[idx][0]
		_refresh_hero_grid()
	)
	filter_row.add_child(role_opt)

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	center_col.add_child(scroll)

	_hero_grid = GridContainer.new()
	_hero_grid.columns = 6
	_hero_grid.add_theme_constant_override("h_separation", 8)
	_hero_grid.add_theme_constant_override("v_separation", 8)
	scroll.add_child(_hero_grid)

	# Column 3: Selected Hero Detail & 5-Skill Preview
	var detail_panel := PanelContainer.new()
	detail_panel.custom_minimum_size = Vector2(320, 0)
	body.add_child(detail_panel)
	var d_vbox := VBoxContainer.new()
	d_vbox.add_theme_constant_override("separation", 8)
	detail_panel.add_child(d_vbox)

	_detail_sprite = TextureRect.new()
	_detail_sprite.custom_minimum_size = Vector2(128, 128)
	_detail_sprite.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	d_vbox.add_child(_detail_sprite)

	_detail_title = Label.new()
	_detail_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_detail_title.add_theme_font_size_override("font_size", 18)
	_detail_title.add_theme_color_override("font_color", Color(1.0, 0.92, 0.6))
	d_vbox.add_child(_detail_title)

	_detail_skills = RichTextLabel.new()
	_detail_skills.bbcode_enabled = true
	_detail_skills.size_flags_vertical = Control.SIZE_EXPAND_FILL
	d_vbox.add_child(_detail_skills)

	_update_header_and_aram_bar()


func _update_header_and_aram_bar() -> void:
	var room_info := (" | 房間代碼: %s" % NetworkManager.room_code) if NetworkManager.room_code != "" else " | 離線 AI 對戰"
	_header_lbl.text = "%s | %s%s" % [GameConfig.get_mode_display_name(), GameConfig.get_difficulty_display_name(), room_info]
	var aram_bar := find_child("ARAMBar", true, false)
	if aram_bar:
		aram_bar.visible = (GameConfig.game_mode == GameConfig.GameMode.ARAM)


func _refresh_slots() -> void:
	for c in _slots_box.get_children():
		c.queue_free()

	for team_idx in [GameConfig.TEAM_BLUE, GameConfig.TEAM_RED]:
		var th := Label.new()
		th.text = "🔵 藍方陣營（五行守衛）" if team_idx == GameConfig.TEAM_BLUE else "🔴 紅方陣營（赤炎聯盟）"
		th.add_theme_color_override("font_color", Color(0.45, 0.8, 1.0) if team_idx == GameConfig.TEAM_BLUE else Color(1.0, 0.5, 0.45))
		_slots_box.add_child(th)

		var start := 0 if team_idx == GameConfig.TEAM_BLUE else 5
		for i in range(start, start + 5):
			var s: Dictionary = GameConfig.match_roster[i]
			var h := HeroDatabase.get_hero(int(s["hero_id"]))
			var row := HBoxContainer.new()
			var ico := TextureRect.new()
			ico.texture = HeroDatabase.get_hero_texture(int(s["hero_id"]))
			ico.custom_minimum_size = Vector2(36, 36)
			ico.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
			row.add_child(ico)

			var lbl := Label.new()
			var tag := "★ 你" if i == GameConfig.local_slot_index else ("🤖 AI" if s.get("is_ai", true) else "👤 玩家")
			lbl.text = "%s | %s (%s)" % [tag, h.get("cn_name", ""), h.get("role_cn", "")]
			lbl.add_theme_font_size_override("font_size", 13)
			row.add_child(lbl)
			_slots_box.add_child(row)


func _refresh_hero_grid() -> void:
	for c in _hero_grid.get_children():
		c.queue_free()
	var list := HeroDatabase.filter_heroes(_faction_filter, _role_filter, _search_input.text)
	var is_aram := (GameConfig.game_mode == GameConfig.GameMode.ARAM)

	for h in list:
		var hid := int(h["id"])
		var btn := Button.new()
		btn.custom_minimum_size = Vector2(88, 92)
		btn.tooltip_text = "#%03d %s・%s (%s)" % [hid, h["title"], h["cn_name"], h["role_cn"]]
		var vb := VBoxContainer.new()
		vb.set_anchors_preset(Control.PRESET_FULL_RECT)
		vb.alignment = BoxContainer.ALIGNMENT_CENTER
		var ico := TextureRect.new()
		ico.texture = HeroDatabase.get_hero_texture(hid)
		ico.custom_minimum_size = Vector2(52, 52)
		ico.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		ico.mouse_filter = Control.MOUSE_FILTER_IGNORE
		vb.add_child(ico)
		var l := Label.new()
		l.text = "%03d %s" % [hid, h["cn_name"]]
		l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		l.add_theme_font_size_override("font_size", 11)
		l.mouse_filter = Control.MOUSE_FILTER_IGNORE
		vb.add_child(l)
		btn.add_child(vb)

		btn.pressed.connect(func():
			_show_hero_details(hid)
			if not is_aram:
				_pick_local_hero(hid)
		)
		_hero_grid.add_child(btn)


func _pick_local_hero(hid: int) -> void:
	GameConfig.match_roster[GameConfig.local_slot_index]["hero_id"] = hid
	if NetworkManager.is_connected_ws:
		NetworkManager.request_pick_hero(hid)
	_refresh_slots()


func _show_hero_details(hid: int) -> void:
	var h := HeroDatabase.get_hero(hid)
	_detail_sprite.texture = HeroDatabase.get_hero_texture(hid)
	_detail_title.text = "#%03d %s・%s" % [hid, h.get("title", ""), h.get("cn_name", "")]

	var st: Dictionary = h.get("stats", {})
	var bb := "[color=#a6d8ff]%s | %s | %s[/color]\n" % [h.get("faction_cn", ""), h.get("role_cn", ""), "近戰" if h.get("range_type", "") == "MELEE" else "遠程"]
	bb += "[color=#cccccc]%s[/color]\n\n" % h.get("lore", "")
	bb += "[color=#ffe082]基礎屬性：[/color]HP %d | AD %d | 護甲 %d | 魔防 %d | 跑速 %d\n\n" % [
		int(st.get("hp", 0)), int(st.get("ad", 0)), int(st.get("armor", 0)), int(st.get("mr", 0)), int(st.get("move_speed", 0))
	]
	for sk in h.get("skills", []):
		bb += "[b][color=#ffd54f][%s] %s[/color][/b]" % [sk.get("slot", ""), sk.get("name", "")]
		if float(sk.get("cooldown", 0)) > 0:
			bb += " [color=#80deea](CD %.1fs)[/color]" % float(sk.get("cooldown", 0))
		bb += "\n%s\n\n" % sk.get("description", "")
	_detail_skills.text = bb


func _on_toggle_mode() -> void:
	if GameConfig.game_mode == GameConfig.GameMode.THREE_LANE:
		GameConfig.game_mode = GameConfig.GameMode.ARAM
		var pool := HeroDatabase.roll_aram_pool(10)
		for i in range(10):
			GameConfig.match_roster[i]["hero_id"] = pool[i]
		_aram_rerolls = 2
		_aram_bench.clear()
		_refresh_aram_bench()
	else:
		GameConfig.game_mode = GameConfig.GameMode.THREE_LANE
	_update_header_and_aram_bar()
	_refresh_slots()
	_refresh_hero_grid()
	_show_hero_details(int(GameConfig.match_roster[GameConfig.local_slot_index]["hero_id"]))


func _on_aram_reroll() -> void:
	if _aram_rerolls <= 0:
		return
	_aram_rerolls -= 1
	var old_hid := int(GameConfig.match_roster[GameConfig.local_slot_index]["hero_id"])
	_aram_bench.append(old_hid)
	var used: Array = _aram_bench.duplicate()
	for s in GameConfig.match_roster:
		used.append(int(s["hero_id"]))
	var next_roll := HeroDatabase.roll_aram_pool(1, used)
	if not next_roll.is_empty():
		_pick_local_hero(next_roll[0])
		_show_hero_details(next_roll[0])
	_reroll_btn.text = "🎲 ARAM 重骰英雄（剩餘 %d 次）" % _aram_rerolls
	_refresh_aram_bench()


func _refresh_aram_bench() -> void:
	for c in _aram_bench_box.get_children():
		c.queue_free()
	for hid in _aram_bench:
		var h := HeroDatabase.get_hero(hid)
		var b := Button.new()
		b.text = "換回 %s" % h.get("cn_name", "")
		b.pressed.connect(func():
			var cur := int(GameConfig.match_roster[GameConfig.local_slot_index]["hero_id"])
			_aram_bench.erase(hid)
			_aram_bench.append(cur)
			_pick_local_hero(hid)
			_show_hero_details(hid)
			_refresh_aram_bench()
		)
		_aram_bench_box.add_child(b)


func _on_start_match() -> void:
	if NetworkManager.is_connected_ws:
		NetworkManager.request_start_match()
	else:
		get_tree().change_scene_to_file("res://scenes/BattleArena.tscn")
