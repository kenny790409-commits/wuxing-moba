extends CanvasLayer
## Adaptive MOBA HUD supporting:
## - Android APK: Left Virtual Joystick + Right Attack, Smite [F], Q/W/E/R & Ping buttons
## - Web / Desktop: Bottom LoL skill bar, Smite [F], Shop (P), Scoreboard, Tactical Ping & Quick-Voice bar,
##   and live Minimap showing Heroes, Towers, Jungle Camps (Blue/Red/Drake/Baron), and Active Pings!

var arena: Node = null
var player: HeroUnit = null
var input_adapter: InputAdapter = null

var _score_lbl: Label
var _kill_feed_lbl: Label
var _hp_bar: ProgressBar
var _mp_bar: ProgressBar
var _gold_lbl: Label
var _kda_lbl: Label
var _smite_btn: Button
var _skill_buttons: Array[Button] = []
var _mobile_layer: Control
var _shop_panel: PanelContainer
var _end_overlay: ColorRect
var _minimap: Control


func setup(p_arena: Node, p_player: HeroUnit, p_input: InputAdapter) -> void:
	arena = p_arena
	player = p_player
	input_adapter = p_input
	_build_hud()
	arena.kill_feed_event.connect(_on_kill_feed)
	arena.match_ended.connect(_on_match_ended)
	if arena.ping_system:
		arena.ping_system.quick_callout_posted.connect(func(sender, txt, _col):
			_kill_feed_lbl.text = "%s：%s" % [sender, txt]
		)


func _build_hud() -> void:
	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)

	# Top Scoreboard Bar
	var top_panel := PanelContainer.new()
	top_panel.anchor_left = 0.5
	top_panel.anchor_right = 0.5
	top_panel.offset_left = -240
	top_panel.offset_right = 240
	top_panel.offset_top = 8
	top_panel.offset_bottom = 48
	root.add_child(top_panel)

	var top_h := HBoxContainer.new()
	top_h.alignment = BoxContainer.ALIGNMENT_CENTER
	top_h.add_theme_constant_override("separation", 16)
	top_panel.add_child(top_h)

	_score_lbl = Label.new()
	_score_lbl.text = "藍 0 : 0 紅 | 00:00"
	_score_lbl.add_theme_font_size_override("font_size", 18)
	top_h.add_child(_score_lbl)

	_kda_lbl = Label.new()
	_kda_lbl.text = "K/D/A 0/0/0 | CS 0"
	_kda_lbl.add_theme_font_size_override("font_size", 14)
	_kda_lbl.add_theme_color_override("font_color", Color(1.0, 0.9, 0.55))
	top_h.add_child(_kda_lbl)

	# Top-right quick utility buttons (Shop, Control Switch, Exit)
	var util_h := HBoxContainer.new()
	util_h.anchor_left = 1.0
	util_h.anchor_right = 1.0
	util_h.offset_left = -330
	util_h.offset_right = -12
	util_h.offset_top = 8
	util_h.offset_bottom = 44
	util_h.add_theme_constant_override("separation", 8)
	root.add_child(util_h)

	var btn_shop := Button.new()
	btn_shop.text = "🛒 商店 (P)"
	btn_shop.pressed.connect(func(): _shop_panel.visible = not _shop_panel.visible)
	util_h.add_child(btn_shop)

	var btn_ctrl := Button.new()
	btn_ctrl.text = "🎮 雙搖桿/鍵鼠"
	btn_ctrl.pressed.connect(func():
		GameConfig.toggle_input_scheme()
		_mobile_layer.visible = GameConfig.is_mobile_controls()
	)
	util_h.add_child(btn_ctrl)

	var btn_exit := Button.new()
	btn_exit.text = "退出"
	btn_exit.pressed.connect(func(): get_tree().change_scene_to_file("res://scenes/MainMenu.tscn"))
	util_h.add_child(btn_exit)

	# Top-Left Tactical Ping & Quick-Voice Callout Bar (Android + Web touch/click friendly!)
	var ping_v := VBoxContainer.new()
	ping_v.offset_left = 12
	ping_v.offset_top = 12
	ping_v.add_theme_constant_override("separation", 5)
	root.add_child(ping_v)

	var ping_row := HBoxContainer.new()
	ping_row.add_theme_constant_override("separation", 4)
	ping_v.add_child(ping_row)
	for p_spec in [["ATTACK", "⚔️進攻(G)"], ["RETREAT", "⚠️撤退(V)"], ["MISSING", "❓消失(Z)"], ["OMW", "🏃支援(C)"]]:
		var pb := Button.new()
		pb.text = p_spec[1]
		pb.add_theme_font_size_override("font_size", 11)
		var ptype: String = p_spec[0]
		pb.pressed.connect(func(): input_adapter.trigger_ping(ptype))
		ping_row.add_child(pb)

	var voice_row := HBoxContainer.new()
	voice_row.add_theme_constant_override("separation", 4)
	ping_v.add_child(voice_row)
	for callout in ["集結打龍！", "小心埋伏！", "快推中塔！", "漂亮團戰！"]:
		var vb := Button.new()
		vb.text = "📢" + callout
		vb.add_theme_font_size_override("font_size", 11)
		var ctxt: String = callout
		vb.pressed.connect(func():
			if arena.ping_system:
				arena.ping_system.emit_quick_voice(ctxt, GameConfig.player_name, true)
		)
		voice_row.add_child(vb)

	# Kill feed / Callout banner
	_kill_feed_lbl = Label.new()
	_kill_feed_lbl.anchor_left = 0.5
	_kill_feed_lbl.anchor_right = 0.5
	_kill_feed_lbl.offset_left = -300
	_kill_feed_lbl.offset_right = 300
	_kill_feed_lbl.offset_top = 56
	_kill_feed_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_kill_feed_lbl.add_theme_font_size_override("font_size", 16)
	_kill_feed_lbl.add_theme_color_override("font_color", Color(1.0, 0.85, 0.35))
	root.add_child(_kill_feed_lbl)

	# Bottom Center Hero Status & Q/W/E/R + Smite [F] + Recall [B] Bar
	var bot_panel := PanelContainer.new()
	bot_panel.anchor_left = 0.5
	bot_panel.anchor_right = 0.5
	bot_panel.anchor_top = 1.0
	bot_panel.anchor_bottom = 1.0
	bot_panel.offset_left = -335
	bot_panel.offset_right = 335
	bot_panel.offset_top = -126
	bot_panel.offset_bottom = -8
	root.add_child(bot_panel)

	var bot_h := HBoxContainer.new()
	bot_h.add_theme_constant_override("separation", 10)
	bot_panel.add_child(bot_h)

	var portrait := TextureRect.new()
	portrait.texture = HeroDatabase.get_hero_texture(player.hero_id)
	portrait.custom_minimum_size = Vector2(76, 76)
	portrait.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	bot_h.add_child(portrait)

	var mid_v := VBoxContainer.new()
	mid_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	mid_v.add_theme_constant_override("separation", 6)
	bot_h.add_child(mid_v)

	var skill_row := HBoxContainer.new()
	skill_row.add_theme_constant_override("separation", 6)
	mid_v.add_child(skill_row)

	var slot_labels := ["Q", "W", "E", "R"]
	for i in range(4):
		var sk: Dictionary = player.skills[i + 1]
		var sb := Button.new()
		sb.custom_minimum_size = Vector2(88, 50)
		sb.text = "[%s]\n%s" % [slot_labels[i], str(sk.get("name", "")).left(5)]
		sb.tooltip_text = "%s\n%s" % [sk.get("name", ""), sk.get("description", "")]
		var skill_idx := i + 1
		sb.pressed.connect(func(): input_adapter.trigger_skill(skill_idx))
		skill_row.add_child(sb)
		_skill_buttons.append(sb)

	_smite_btn = Button.new()
	_smite_btn.custom_minimum_size = Vector2(64, 50)
	_smite_btn.text = "[F]\n⚡重擊"
	_smite_btn.tooltip_text = "對野怪／五行靈龍／巴龍／小兵造成高額真實傷害並回血"
	_smite_btn.pressed.connect(func(): input_adapter.trigger_smite())
	skill_row.add_child(_smite_btn)

	var btn_recall := Button.new()
	btn_recall.custom_minimum_size = Vector2(54, 50)
	btn_recall.text = "[B]\n回城"
	btn_recall.pressed.connect(func(): player.start_recall())
	skill_row.add_child(btn_recall)

	_hp_bar = ProgressBar.new()
	_hp_bar.custom_minimum_size = Vector2(0, 16)
	_hp_bar.show_percentage = false
	mid_v.add_child(_hp_bar)

	_mp_bar = ProgressBar.new()
	_mp_bar.custom_minimum_size = Vector2(0, 12)
	_mp_bar.show_percentage = false
	mid_v.add_child(_mp_bar)

	_gold_lbl = Label.new()
	_gold_lbl.text = "💰 500 金幣 | 裝備: 0/6"
	_gold_lbl.add_theme_font_size_override("font_size", 13)
	_gold_lbl.add_theme_color_override("font_color", Color(1.0, 0.88, 0.35))
	mid_v.add_child(_gold_lbl)

	# Bottom-Left Live Minimap (shows Jungle Monsters + Pings too!)
	_minimap = MinimapControl.new()
	_minimap.arena = arena
	_minimap.anchor_top = 1.0
	_minimap.anchor_bottom = 1.0
	_minimap.offset_left = 14
	_minimap.offset_right = 184
	_minimap.offset_top = -184
	_minimap.offset_bottom = -14
	root.add_child(_minimap)

	# Android Virtual Twin-Stick Overlay
	_mobile_layer = Control.new()
	_mobile_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	_mobile_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_mobile_layer.visible = GameConfig.is_mobile_controls()
	root.add_child(_mobile_layer)

	var joy := VirtualJoystick.new()
	joy.anchor_top = 1.0
	joy.anchor_bottom = 1.0
	joy.offset_left = 200
	joy.offset_top = -200
	joy.vector_changed.connect(func(v): input_adapter.set_joystick_vector(v))
	_mobile_layer.add_child(joy)

	var btn_atk := Button.new()
	btn_atk.text = "⚔️\n普攻"
	btn_atk.anchor_left = 1.0
	btn_atk.anchor_right = 1.0
	btn_atk.anchor_top = 1.0
	btn_atk.anchor_bottom = 1.0
	btn_atk.offset_left = -124
	btn_atk.offset_right = -24
	btn_atk.offset_top = -124
	btn_atk.offset_bottom = -24
	btn_atk.pressed.connect(func(): input_adapter.trigger_auto_attack_nearest())
	_mobile_layer.add_child(btn_atk)

	# Interactive 33-Item Shop Panel (includes 3 Jungle Items!)
	_build_shop_panel(root)

	# Victory / Defeat Overlay
	_end_overlay = ColorRect.new()
	_end_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_end_overlay.color = Color(0.05, 0.07, 0.12, 0.85)
	_end_overlay.visible = false
	root.add_child(_end_overlay)


func _build_shop_panel(parent: Control) -> void:
	_shop_panel = PanelContainer.new()
	_shop_panel.anchor_left = 0.5
	_shop_panel.anchor_right = 0.5
	_shop_panel.anchor_top = 0.5
	_shop_panel.anchor_bottom = 0.5
	_shop_panel.offset_left = -360
	_shop_panel.offset_right = 360
	_shop_panel.offset_top = -240
	_shop_panel.offset_bottom = 240
	_shop_panel.visible = false
	parent.add_child(_shop_panel)

	var vb := VBoxContainer.new()
	_shop_panel.add_child(vb)

	var top := HBoxContainer.new()
	vb.add_child(top)
	var title := Label.new()
	title.text = "🛒 五行寶庫裝備商店（33 件含打野裝，最多 6 格；需在溫泉或復活中購買）"
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(title)
	var close_b := Button.new()
	close_b.text = "關閉"
	close_b.pressed.connect(func(): _shop_panel.visible = false)
	top.add_child(close_b)

	var sc := ScrollContainer.new()
	sc.size_flags_vertical = Control.SIZE_EXPAND_FILL
	vb.add_child(sc)
	var grid := GridContainer.new()
	grid.columns = 3
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	sc.add_child(grid)

	for it in HeroDatabase.items:
		var b := Button.new()
		b.custom_minimum_size = Vector2(220, 62)
		b.text = "[%s] %s (%dG)\n%s" % [it["category"], it["cn_name"], int(it["cost"]), str(it["desc"]).left(16)]
		b.tooltip_text = it["desc"]
		var iid: String = it["id"]
		b.pressed.connect(func(): player.buy_item(iid))
		grid.add_child(b)


func _unhandled_key_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_P:
		_shop_panel.visible = not _shop_panel.visible


func _process(_delta: float) -> void:
	if arena == null or player == null or not is_instance_valid(player):
		return
	var mins := int(arena.match_elapsed) / 60
	var secs := int(arena.match_elapsed) % 60
	_score_lbl.text = "藍 %d : %d 紅 | %02d:%02d" % [arena.blue_kills, arena.red_kills, mins, secs]
	_kda_lbl.text = "Lv.%d | %d/%d/%d | CS %d | 龍魂x%d" % [player.level, player.kills, player.deaths, player.assists, player.cs, player.drake_soul_stacks]

	_hp_bar.max_value = maxf(1.0, player.max_hp)
	_hp_bar.value = player.hp
	_mp_bar.max_value = maxf(1.0, player.resource_max)
	_mp_bar.value = player.resource
	var buff_tags := ""
	if player.blue_buff_timer > 0.0:
		buff_tags += " [藍Buff]"
	if player.red_buff_timer > 0.0:
		buff_tags += " [紅Buff]"
	if player.baron_buff_timer > 0.0:
		buff_tags += " [巴龍]"
	_gold_lbl.text = "💰 %d 金幣 | 裝備: %d/6 | AD %d / AP %d%s" % [player.gold, player.items.size(), int(player.get_total_ad()), int(player.get_total_ap()), buff_tags]

	var slot_labels := ["Q", "W", "E", "R"]
	for i in range(4):
		var idx := i + 1
		var cd := player.skill_cooldowns[idx]
		var sk: Dictionary = player.skills[idx]
		if idx == 4 and player.level < 6:
			_skill_buttons[i].text = "[R]\nLv.6解鎖"
			_skill_buttons[i].disabled = true
		elif cd > 0.0:
			_skill_buttons[i].text = "[%s]\n%.1fs" % [slot_labels[i], cd]
			_skill_buttons[i].disabled = true
		else:
			_skill_buttons[i].text = "[%s]\n%s" % [slot_labels[i], str(sk.get("name", "")).left(5)]
			_skill_buttons[i].disabled = false

	if player.smite_cooldown > 0.0:
		_smite_btn.text = "[F]\n%.1fs" % player.smite_cooldown
		_smite_btn.disabled = true
	else:
		_smite_btn.text = "[F]\n⚡重擊"
		_smite_btn.disabled = false

	if _minimap:
		_minimap.queue_redraw()


func _on_kill_feed(txt: String) -> void:
	_kill_feed_lbl.text = txt


func _on_match_ended(winner_team: int) -> void:
	_end_overlay.visible = true
	var won := (winner_team == player.team)
	var vb := VBoxContainer.new()
	vb.set_anchors_preset(Control.PRESET_CENTER)
	vb.alignment = BoxContainer.ALIGNMENT_CENTER
	vb.add_theme_constant_override("separation", 18)
	_end_overlay.add_child(vb)

	var lbl := Label.new()
	lbl.text = "🏆 勝利 VICTORY！" if won else "💔 敗北 DEFEAT"
	lbl.add_theme_font_size_override("font_size", 46)
	lbl.add_theme_color_override("font_color", Color(1.0, 0.88, 0.32) if won else Color(1.0, 0.42, 0.42))
	vb.add_child(lbl)

	var stats_l := Label.new()
	stats_l.text = "最終戰績：%d 殺 / %d 死 / %d 助攻 | 團隊比數 藍 %d : %d 紅" % [
		player.kills, player.deaths, player.assists, arena.blue_kills, arena.red_kills
	]
	stats_l.add_theme_font_size_override("font_size", 20)
	vb.add_child(stats_l)

	var btn := Button.new()
	btn.text = "返回主選單"
	btn.custom_minimum_size = Vector2(200, 48)
	btn.pressed.connect(func(): get_tree().change_scene_to_file("res://scenes/MainMenu.tscn"))
	vb.add_child(btn)


class MinimapControl extends Control:
	var arena: Node = null

	func _draw() -> void:
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.08, 0.12, 0.16, 0.88))
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.85, 0.72, 0.42, 0.85), false, 2.0)
		if arena == null or arena.map_gen == null:
			return
		var ms: Vector2 = arena.map_gen.map_size

		# Jungle Monsters & Epic Beasts on Minimap!
		for jm in arena.jungle_monsters:
			if is_instance_valid(jm) and jm.is_alive:
				var pt := Vector2(jm.global_position.x / ms.x * size.x, jm.global_position.y / ms.y * size.y)
				var col := Color(0.95, 0.78, 0.22)
				var r := 3.0
				if jm.monster_kind == "BARON_BEAST":
					col = Color(0.88, 0.35, 1.0)
					r = 5.0
				elif jm.monster_kind == "ELEMENTAL_DRAKE":
					col = Color(0.25, 0.96, 0.65)
					r = 4.5
				elif jm.monster_kind == "BLUE_BUFF":
					col = Color(0.35, 0.75, 1.0)
				elif jm.monster_kind == "RED_BUFF":
					col = Color(1.0, 0.42, 0.25)
				draw_circle(pt, r, col)

		for t in arena.towers:
			if is_instance_valid(t) and t.is_alive:
				var pt := Vector2(t.global_position.x / ms.x * size.x, t.global_position.y / ms.y * size.y)
				var col := Color(0.3, 0.7, 1.0) if t.team == GameConfig.TEAM_BLUE else Color(1.0, 0.35, 0.35)
				draw_rect(Rect2(pt - Vector2(3, 3), Vector2(6, 6)), col)

		for h in arena.heroes:
			if is_instance_valid(h) and h.is_alive:
				var pt := Vector2(h.global_position.x / ms.x * size.x, h.global_position.y / ms.y * size.y)
				var col := Color(1.0, 0.95, 0.3) if h.is_player_controlled else (Color(0.2, 0.9, 0.5) if h.team == GameConfig.TEAM_BLUE else Color(1.0, 0.2, 0.25))
				draw_circle(pt, 4.5 if h.is_player_controlled else 3.5, col)

		# Active Tactical Pings pulsing on Minimap!
		if arena.ping_system:
			for p in arena.ping_system.active_pings:
				var pt := Vector2(p["pos"].x / ms.x * size.x, p["pos"].y / ms.y * size.y)
				var col: Color = p["color"]
				var r := 4.0 + fmod(p["age"] * 18.0, 10.0)
				draw_arc(pt, r, 0.0, TAU, 16, col, 2.0)
