class_name InputAdapter
extends Node
## Bridges Android Virtual Twin-Stick & Web/Desktop LoL Mouse+QWER seamlessly,
## supports Smite (F), Tactical Pings (G=Attack, V=Retreat, Z=Missing, C=OMW),
## and syncs player actions through NetworkManager to the authoritative server!

var arena: Node = null
var player_hero: HeroUnit = null
var _net_sync_timer: float = 0.0


func setup(p_arena: Node, p_hero: HeroUnit) -> void:
	arena = p_arena
	player_hero = p_hero


func _process(delta: float) -> void:
	if player_hero == null or not is_instance_valid(player_hero) or not player_hero.is_alive:
		return
	if NetworkManager.is_online_match:
		_net_sync_timer += delta
		if _net_sync_timer >= 0.05: # 20Hz authoritative sync
			_net_sync_timer = 0.0
			NetworkManager.broadcast_player_action({
				"cmd": "pos",
				"x": player_hero.global_position.x,
				"y": player_hero.global_position.y,
				"fx": player_hero.facing_dir.x,
				"fy": player_hero.facing_dir.y,
			})


func _unhandled_input(event: InputEvent) -> void:
	if player_hero == null or not is_instance_valid(player_hero) or not player_hero.is_alive:
		return
	if GameConfig.is_mobile_controls():
		return

	# LoL-style Right-Click Move or Attack Target (heroes, minions, towers, jungle monsters!)
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_RIGHT:
		var world_pos := player_hero.get_global_mouse_position()
		var clicked_enemy: BaseUnit = arena.get_nearest_enemy(player_hero.team, world_pos, 72.0)
		if clicked_enemy == null and arena.has_method("get_nearest_jungle_monster"):
			clicked_enemy = arena.get_nearest_jungle_monster(world_pos, 72.0)
		if clicked_enemy != null:
			player_hero.attack_target = clicked_enemy
			player_hero.has_move_target = false
		else:
			player_hero.attack_target = null
			player_hero.move_target = arena.clamp_to_map(world_pos)
			player_hero.has_move_target = true
			if arena.has_method("show_move_click_ping"):
				arena.show_move_click_ping(world_pos)

	# Q/W/E/R Smart-cast, F Smite, B Recall, A Attack-Move, G/V/Z/C Tactical Pings
	if event is InputEventKey and event.pressed and not event.echo:
		var world_pos := player_hero.get_global_mouse_position()
		match event.keycode:
			KEY_Q:
				trigger_skill(1, world_pos)
			KEY_W:
				trigger_skill(2, world_pos)
			KEY_E:
				trigger_skill(3, world_pos)
			KEY_R:
				trigger_skill(4, world_pos)
			KEY_F:
				trigger_smite()
			KEY_B:
				player_hero.start_recall()
			KEY_A:
				trigger_auto_attack_nearest()
			KEY_G:
				trigger_ping("ATTACK", world_pos)
			KEY_V:
				trigger_ping("RETREAT", world_pos)
			KEY_Z:
				trigger_ping("MISSING", world_pos)
			KEY_C:
				trigger_ping("OMW", world_pos)


func set_joystick_vector(vec: Vector2) -> void:
	if player_hero != null and is_instance_valid(player_hero):
		player_hero.velocity_input = vec


func trigger_auto_attack_nearest() -> void:
	if player_hero == null or not is_instance_valid(player_hero) or not player_hero.is_alive:
		return
	var tgt: BaseUnit = arena.get_nearest_enemy(player_hero.team, player_hero.global_position, player_hero.attack_range + 260.0)
	if tgt == null and arena.has_method("get_nearest_jungle_monster"):
		tgt = arena.get_nearest_jungle_monster(player_hero.global_position, player_hero.attack_range + 260.0)
	if tgt != null:
		player_hero.attack_target = tgt
		player_hero.has_move_target = false


func trigger_smite() -> void:
	if player_hero == null or not is_instance_valid(player_hero) or not player_hero.is_alive:
		return
	if player_hero.try_cast_smite():
		if NetworkManager.is_online_match:
			NetworkManager.broadcast_player_action({"cmd": "smite"})


func trigger_ping(ping_type: String, explicit_pos: Vector2 = Vector2.INF) -> void:
	if arena == null or arena.ping_system == null or player_hero == null:
		return
	var pos := explicit_pos if explicit_pos != Vector2.INF else player_hero.global_position
	arena.ping_system.emit_ping(ping_type, pos, GameConfig.player_name, true)


func trigger_skill(skill_idx: int, explicit_aim: Vector2 = Vector2.INF) -> void:
	if player_hero == null or not is_instance_valid(player_hero) or not player_hero.is_alive:
		return
	var aim := explicit_aim
	if aim == Vector2.INF:
		var sk: Dictionary = player_hero.skills[skill_idx]
		var s_range := maxf(320.0, float(sk.get("range", 500.0)))
		if sk.get("pattern", "") == "ally_support":
			var allies: Array = arena.get_ally_units_in_radius(player_hero.team, player_hero.global_position, s_range)
			var lowest: BaseUnit = player_hero
			for a in allies:
				if a.unit_kind == "HERO" and a.get_hp_ratio() < lowest.get_hp_ratio():
					lowest = a
			aim = lowest.global_position
		else:
			var enemy: BaseUnit = arena.get_nearest_enemy(player_hero.team, player_hero.global_position, s_range)
			if enemy == null and arena.has_method("get_nearest_jungle_monster"):
				enemy = arena.get_nearest_jungle_monster(player_hero.global_position, s_range)
			aim = enemy.global_position if enemy != null else (player_hero.global_position + player_hero.facing_dir * 320.0)

	if player_hero.try_cast_skill(skill_idx, aim):
		if NetworkManager.is_online_match:
			NetworkManager.broadcast_player_action({
				"cmd": "cast",
				"skill": skill_idx,
				"ax": aim.x,
				"ay": aim.y,
			})
