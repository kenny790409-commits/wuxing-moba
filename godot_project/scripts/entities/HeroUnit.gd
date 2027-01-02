class_name HeroUnit
extends BaseUnit
## Full League-of-Legends-style Champion entity supporting ALL 200 heroes from heroes.json:
## Q/W/E/R + Passive, Level 1-18, 6-slot Item Shop, Gold/XP, Recall (disabled in ARAM),
## Respawn timer, KDA tracking, and crisp Q-chibi pixel sprite rendering!

signal stats_updated(hero: HeroUnit)

var slot_index: int = 0
var hero_id: int = 1
var hero_data: Dictionary = {}
var is_player_controlled: bool = false
var is_ai: bool = false
var lane_assignment: String = "MID" ## TOP, MID, BOT, JUNGLE

var level: int = 1
var xp: float = 0.0
var gold: int = 500
var kills: int = 0
var deaths: int = 0
var assists: int = 0
var cs: int = 0

var resource_type: String = "MANA"
var resource_max: float = 400.0
var resource: float = 400.0

## Skills: index 0=P, 1=Q, 2=W, 3=E, 4=R
var skills: Array[Dictionary] = []
var skill_cooldowns: Array[float] = [0.0, 0.0, 0.0, 0.0, 0.0]
var skill_ranks: Array[int] = [1, 1, 1, 1, 0]

## 6-slot item inventory
var items: Array[Dictionary] = []
var bonus_stats: Dictionary = {}

## Movement & Attack state
var move_target: Vector2 = Vector2.ZERO
var has_move_target: bool = false
var velocity_input: Vector2 = Vector2.ZERO ## Used by Android virtual joystick
var attack_target: BaseUnit = null
var _attack_cooldown: float = 0.0

## Recall & Respawn
var is_recalling: bool = false
var recall_timer: float = 0.0
var respawn_timer: float = 0.0
var spawn_pos: Vector2 = Vector2.ZERO

## Passive & Jungle Buff / Smite counters
var _passive_stacks: int = 0
var _passive_cd: float = 0.0
var _revive_used: bool = false
var _walk_bob: float = 0.0
var _sprite_tex: Texture2D = null
var _anim_sheet_tex: Texture2D = null
var _anim_state: int = 0 ## 0=IDLE, 1=WALK, 2=ATTACK, 3=CAST
var _anim_timer: float = 0.0
var _anim_action_lock: float = 0.0
var _ai_controller: Node = null

## Jungle Buffs & Smite (F)
var blue_buff_timer: float = 0.0
var red_buff_timer: float = 0.0
var baron_buff_timer: float = 0.0
var drake_soul_stacks: int = 0
var smite_cooldown: float = 0.0


func setup_hero(p_slot: int, p_team: int, p_hero_id: int, p_name: String, p_is_local: bool, p_is_ai: bool, p_spawn: Vector2) -> void:
	slot_index = p_slot
	team = p_team
	hero_id = p_hero_id
	hero_data = HeroDatabase.get_hero(hero_id)
	unit_name = "%s (%s)" % [hero_data.get("cn_name", "英雄"), p_name]
	unit_kind = "HERO"
	collision_radius = 28.0
	is_player_controlled = p_is_local
	is_ai = p_is_ai
	spawn_pos = p_spawn
	global_position = p_spawn
	gold_bounty = 300
	xp_bounty = 160

	skills.clear()
	for sk in hero_data.get("skills", []):
		skills.append(sk)
	while skills.size() < 5:
		skills.append({})

	_sprite_tex = HeroDatabase.get_hero_texture(hero_id)
	var anim_path := "res://assets/sprites/animations/hero_%03d_sheet.png" % hero_id
	if ResourceLoader.exists(anim_path):
		_anim_sheet_tex = load(anim_path)

	# ARAM starts at Level 3 with 1400 gold & all basic skills unlocked
	if GameConfig.game_mode == GameConfig.GameMode.ARAM:
		level = 3
		gold = 1400
		skill_ranks = [1, 1, 1, 1, 0]
	else:
		level = 1
		gold = 500
		skill_ranks = [1, 1, 1, 1, 0]

	_recalculate_stats(true)

	if is_ai:
		var ai_script := load("res://scripts/ai/HeroAI.gd")
		_ai_controller = ai_script.new()
		_ai_controller.name = "HeroAI"
		add_child(_ai_controller)
		_ai_controller.setup(self)


func _recalculate_stats(refill_hp: bool = false) -> void:
	var st: Dictionary = hero_data.get("stats", {})
	var lvl_delta := float(level - 1)

	bonus_stats = {
		"hp": 0.0, "ad": 0.0, "ap": 0.0, "armor": 0.0, "mr": 0.0,
		"ms": 0.0, "as_pct": 0.0, "crit": 0.0, "lifesteal": 0.0,
		"armor_pen": 0.0, "magic_pen": 0.0, "cdr": 0.0, "tenacity": 0.0,
		"mana": 0.0, "hp_regen": 0.0, "mana_regen": 0.0,
	}
	for it in items:
		var ist: Dictionary = it.get("stats", {})
		for k in ist.keys():
			bonus_stats[k] = float(bonus_stats.get(k, 0.0)) + float(ist[k])

	var prev_max := max_hp
	max_hp = float(st.get("hp", 580)) + float(st.get("hp_per_lvl", 85)) * lvl_delta + float(bonus_stats["hp"])
	resource_type = str(st.get("resource_type", "MANA"))
	resource_max = float(st.get("resource_max", 400)) + (float(bonus_stats["mana"]) if resource_type == "MANA" else 0.0)
	base_ad = float(st.get("ad", 60)) + float(st.get("ad_per_lvl", 3.4)) * lvl_delta + float(bonus_stats["ad"]) + float(drake_soul_stacks) * 6.0 + (35.0 if baron_buff_timer > 0.0 else 0.0)
	base_ap = float(st.get("ap", 0)) + float(bonus_stats["ap"]) + float(drake_soul_stacks) * 10.0 + (55.0 if baron_buff_timer > 0.0 else 0.0)
	base_armor = float(st.get("armor", 30)) + float(st.get("armor_per_lvl", 3.5)) * lvl_delta + float(bonus_stats["armor"]) + float(drake_soul_stacks) * 5.0
	base_mr = float(st.get("mr", 30)) + float(st.get("mr_per_lvl", 1.5)) * lvl_delta + float(bonus_stats["mr"]) + float(drake_soul_stacks) * 5.0
	base_move_speed = float(st.get("move_speed", 340)) + float(bonus_stats["ms"]) + float(drake_soul_stacks) * 6.0
	attack_range = float(st.get("attack_range", 150))
	attack_speed = float(st.get("attack_speed", 0.72)) * (1.0 + float(bonus_stats["as_pct"]))

	if refill_hp:
		hp = max_hp
		resource = resource_max
	elif max_hp > prev_max:
		hp = minf(max_hp, hp + (max_hp - prev_max))
	emit_signal("stats_updated", self)


func get_armor_pen() -> float:
	return clampf(float(bonus_stats.get("armor_pen", 0.0)), 0.0, 0.65)


func get_magic_pen() -> float:
	return clampf(float(bonus_stats.get("magic_pen", 0.0)), 0.0, 0.65)


func get_tenacity() -> float:
	return clampf(float(bonus_stats.get("tenacity", 0.0)), 0.0, 0.60)


func get_cdr() -> float:
	var blue_cdr := 0.20 if blue_buff_timer > 0.0 else 0.0
	return clampf(float(bonus_stats.get("cdr", 0.0)) + blue_cdr, 0.0, 0.50)


func grant_jungle_buff(buff_kind: String) -> void:
	match buff_kind:
		"BLUE_BUFF":
			blue_buff_timer = 110.0
			spawn_floating_text("獲得 藍Buff!", Color(0.35, 0.85, 1.0))
		"RED_BUFF":
			red_buff_timer = 110.0
			spawn_floating_text("獲得 紅Buff!", Color(1.0, 0.45, 0.28))
		"ELEMENTAL_DRAKE":
			drake_soul_stacks += 1
			spawn_floating_text("五行龍魂 x%d!" % drake_soul_stacks, Color(0.35, 1.0, 0.72))
		"BARON_BEAST":
			baron_buff_timer = 150.0
			spawn_floating_text("鴻蒙巴龍之賜!", Color(0.92, 0.45, 1.0))
	_recalculate_stats(false)


func try_cast_smite() -> bool:
	if not is_alive or smite_cooldown > 0.0:
		return false
	var arena := get_tree().get_first_node_in_group("battle_arena")
	if arena == null:
		return false
	var target: BaseUnit = arena.get_nearest_jungle_or_minion(team, global_position, 520.0)
	if target == null:
		return false
	var has_jungle_item := false
	for it in items:
		if it.get("category", "") == "JUNGLE":
			has_jungle_item = true
			break
	var dmg := 450.0 + float(level) * 55.0 + (220.0 if has_jungle_item else 0.0)
	smite_cooldown = 18.0
	_trigger_anim_action(3, 0.35)
	target.take_damage(dmg, "TRUE", self)
	heal(90.0 + max_hp * 0.08)
	spawn_floating_text("⚡重擊 -%d!" % int(dmg), Color(1.0, 0.92, 0.3))
	return true


func _trigger_anim_action(row_state: int, lock_dur: float) -> void:
	_anim_state = row_state
	_anim_timer = 0.0
	_anim_action_lock = lock_dur


func _process(delta: float) -> void:
	super._process(delta)

	if not is_alive:
		respawn_timer -= delta
		if respawn_timer <= 0.0:
			_respawn()
		return

	# Tick cooldowns & Jungle Buffs
	for i in range(1, 5):
		if skill_cooldowns[i] > 0.0:
			skill_cooldowns[i] = maxf(0.0, skill_cooldowns[i] - delta)
	if _attack_cooldown > 0.0:
		_attack_cooldown = maxf(0.0, _attack_cooldown - delta)
	if _passive_cd > 0.0:
		_passive_cd = maxf(0.0, _passive_cd - delta)
	if smite_cooldown > 0.0:
		smite_cooldown = maxf(0.0, smite_cooldown - delta)
	if blue_buff_timer > 0.0:
		blue_buff_timer = maxf(0.0, blue_buff_timer - delta)
	if red_buff_timer > 0.0:
		red_buff_timer = maxf(0.0, red_buff_timer - delta)
	if baron_buff_timer > 0.0:
		baron_buff_timer = maxf(0.0, baron_buff_timer - delta)
		if baron_buff_timer <= 0.0:
			_recalculate_stats(false)

	_anim_timer += delta
	if _anim_action_lock > 0.0:
		_anim_action_lock = maxf(0.0, _anim_action_lock - delta)

	# Passive HP / Resource regen & Fountain healing
	var in_fountain := global_position.distance_to(spawn_pos) < 220.0
	if in_fountain and GameConfig.game_mode == GameConfig.GameMode.THREE_LANE:
		hp = minf(max_hp, hp + max_hp * 0.14 * delta)
		resource = minf(resource_max, resource + resource_max * 0.20 * delta)
	else:
		var red_reg := (max_hp * 0.02) if red_buff_timer > 0.0 else 0.0
		var base_hp_reg := (3.5 + float(bonus_stats.get("hp_regen", 0.0)) + red_reg)
		hp = minf(max_hp, hp + base_hp_reg * delta)
		if resource_type == "MANA":
			var blue_reg := 22.0 if blue_buff_timer > 0.0 else 0.0
			resource = minf(resource_max, resource + (6.5 + float(bonus_stats.get("mana_regen", 0.0)) + blue_reg) * delta)
		elif resource_type == "ENERGY":
			resource = minf(resource_max, resource + (24.0 if blue_buff_timer > 0.0 else 16.0) * delta)

	# Handle Recall (B)
	if is_recalling:
		recall_timer -= delta
		if recall_timer <= 0.0:
			is_recalling = false
			global_position = spawn_pos
			has_move_target = false
			attack_target = null
			spawn_floating_text("回城!", Color(0.4, 0.85, 1.0))
		return

	_process_movement_and_combat(delta)
	_process_passive_tick(delta)


func _process_movement_and_combat(delta: float) -> void:
	var spd := get_effective_move_speed()
	var moved := false

	# 1. Direct stick movement (Android Twin-Stick)
	if velocity_input.length() > 0.12 and spd > 0.0:
		has_move_target = false
		attack_target = null
		facing_dir = velocity_input.normalized()
		var next_pos := global_position + facing_dir * spd * delta
		var arena := get_tree().get_first_node_in_group("battle_arena")
		global_position = arena.clamp_to_map(next_pos) if arena else next_pos
		moved = true

	# 2. Target chase / auto-attack
	elif attack_target != null:
		if not is_instance_valid(attack_target) or not attack_target.is_alive:
			attack_target = null
		else:
			var dist := global_position.distance_to(attack_target.global_position)
			facing_dir = (attack_target.global_position - global_position).normalized()
			if dist <= attack_range + attack_target.collision_radius:
				if _attack_cooldown <= 0.0 and not (status and status.is_stunned()):
					_perform_auto_attack(attack_target)
			elif spd > 0.0:
				var arena := get_tree().get_first_node_in_group("battle_arena")
				var next_pos := global_position + facing_dir * spd * delta
				global_position = arena.clamp_to_map(next_pos) if arena else next_pos
				moved = true

	# 3. Click-to-move destination (Web/PC & AI)
	elif has_move_target and spd > 0.0:
		var diff := move_target - global_position
		if diff.length() <= spd * delta + 4.0:
			global_position = move_target
			has_move_target = false
		else:
			facing_dir = diff.normalized()
			var arena := get_tree().get_first_node_in_group("battle_arena")
			var next_pos := global_position + facing_dir * spd * delta
			global_position = arena.clamp_to_map(next_pos) if arena else next_pos
			moved = true

	if moved:
		_walk_bob += delta * 12.0
		is_recalling = false
		if _anim_action_lock <= 0.0:
			_anim_state = 1
	else:
		_walk_bob = 0.0
		if _anim_action_lock <= 0.0:
			_anim_state = 0


func _perform_auto_attack(target: BaseUnit) -> void:
	_attack_cooldown = 1.0 / maxf(0.25, get_effective_attack_speed())
	_trigger_anim_action(2, 0.36)
	if status and status.is_blinded():
		spawn_floating_text("致盲!", Color(0.85, 0.85, 0.5))
		return

	var dmg := get_total_ad()
	var is_crit := randf() < float(bonus_stats.get("crit", 0.0))
	if is_crit:
		dmg *= 1.75

	if hero_data.get("range_type", "MELEE") == "RANGED":
		var arena := get_tree().get_first_node_in_group("battle_arena")
		if arena:
			var proj := Projectile.new()
			proj.caster = self
			proj.team = team
			proj.global_position = global_position + Vector2(0, -10)
			proj.target_unit = target
			proj.speed = 1150.0
			proj.raw_damage = dmg
			proj.damage_type = "PHYS"
			proj.is_auto_attack = true
			proj.vfx_color = Color.html(str(hero_data.get("visual", {}).get("accent_color", "#ffffff")))
			arena.spawn_effect_node(proj)
	else:
		var dealt := target.take_damage(dmg, "PHYS", self)
		on_auto_attack_hit(target, dealt)


func on_auto_attack_hit(target: BaseUnit, dealt: float) -> void:
	# Red Buff burn & slow on-hit!
	if red_buff_timer > 0.0 and is_instance_valid(target) and target.is_alive:
		target.apply_status("burn", 2.5, 16.0 + float(level) * 2.0, self)
		target.apply_status("slow", 1.5, 0.0, self)

	# Lifesteal
	var ls := float(bonus_stats.get("lifesteal", 0.0))
	if status and status.has_effect("lifesteal"):
		ls += 0.25
	if ls > 0.0 and dealt > 0.0:
		heal(dealt * ls)

	# Rage generation
	if resource_type == "RAGE":
		resource = minf(resource_max, resource + 10.0)

	# Passive on_hit_stack
	var passive := skills[0]
	if passive.get("pattern", "") == "on_hit_stack":
		_passive_stacks += 1
		if _passive_stacks >= 3:
			_passive_stacks = 0
			var eff: String = passive.get("effect", "slow")
			target.take_damage(25.0 + level * 6.0, "TRUE" if eff == "true_dmg" else "MAGIC", self)
			target.apply_status(eff, 1.5, 14.0, self)


func on_skill_cast_passive(skill: Dictionary) -> void:
	var passive := skills[0]
	if passive.get("pattern", "") == "on_cast_empower":
		var eff: String = passive.get("effect", "ms_buff")
		if eff == "shield":
			add_shield(60.0 + level * 8.0, 2.5)
		elif eff == "heal":
			heal(45.0 + level * 6.0)
		else:
			apply_status(eff, 2.2, 0.0, self)


func _process_passive_tick(_delta: float) -> void:
	if _passive_cd > 0.0:
		return
	var passive := skills[0]
	var pat: String = passive.get("pattern", "")
	if pat == "low_hp_shield" and get_hp_ratio() < 0.40:
		_passive_cd = 18.0
		add_shield(140.0 + level * 18.0, 4.0)
		spawn_floating_text(passive.get("name", "護盾"), Color(0.6, 0.9, 1.0))
	elif pat == "aura_ally":
		_passive_cd = 2.0
		var arena := get_tree().get_first_node_in_group("battle_arena")
		if arena:
			for a in arena.get_ally_units_in_radius(team, global_position, 260.0):
				if a.unit_kind == "HERO":
					a.heal(10.0 + level * 1.5)


func can_cast_skill(skill_index: int) -> bool:
	if not is_alive or skill_index < 1 or skill_index > 4:
		return false
	if status and status.is_silenced():
		return false
	if skill_index == 4 and level < 6:
		return false
	if skill_cooldowns[skill_index] > 0.0:
		return false
	var sk := skills[skill_index]
	var cost := float(sk.get("cost", 0))
	if resource_type in ["MANA", "ENERGY"] and resource < cost:
		return false
	return true


func try_cast_skill(skill_index: int, aim_pos: Vector2) -> bool:
	if not can_cast_skill(skill_index):
		return false
	var sk := skills[skill_index]
	is_recalling = false
	var ok := SkillEngine.cast_skill(self, sk, aim_pos, max(1, skill_ranks[skill_index]))
	if not ok:
		return false
	_trigger_anim_action(3, 0.42)
	var cost := float(sk.get("cost", 0))
	if resource_type in ["MANA", "ENERGY"]:
		resource = maxf(0.0, resource - cost)
	var cd := float(sk.get("cooldown", 6.0)) * (1.0 - get_cdr())
	skill_cooldowns[skill_index] = maxf(1.0, cd)
	spawn_floating_text(sk.get("name", ""), Color(1.0, 0.95, 0.6))
	return true


func start_recall() -> void:
	if not is_alive:
		return
	if GameConfig.game_mode == GameConfig.GameMode.ARAM:
		spawn_floating_text("ARAM禁止回城!", Color(1.0, 0.5, 0.4))
		return
	is_recalling = true
	recall_timer = 4.0
	has_move_target = false
	attack_target = null
	spawn_floating_text("回城中...", Color(0.45, 0.85, 1.0))


func gain_gold(amount: int) -> void:
	var bonus := 1.15 if skills[0].get("pattern", "") == "gold_bonus" else 1.0
	gold += int(round(amount * bonus))
	emit_signal("stats_updated", self)


func gain_xp(amount: float) -> void:
	if level >= 18:
		return
	xp += amount
	var needed := 180.0 + float(level - 1) * 95.0
	while xp >= needed and level < 18:
		xp -= needed
		level += 1
		if level == 6:
			skill_ranks[4] = 1
		else:
			var idx := (level % 3) + 1
			skill_ranks[idx] = min(5, skill_ranks[idx] + 1)
		_recalculate_stats(false)
		spawn_floating_text("升級 Lv.%d!" % level, Color(1.0, 0.9, 0.3))
		needed = 180.0 + float(level - 1) * 95.0


func can_buy_items() -> bool:
	if not is_alive:
		return true
	if GameConfig.game_mode == GameConfig.GameMode.ARAM:
		return global_position.distance_to(spawn_pos) < 320.0
	return global_position.distance_to(spawn_pos) < 360.0


func _collect_owned_components(item_id: String, used_indices: Dictionary) -> Dictionary:
	var it: Dictionary = HeroDatabase.item_by_id.get(item_id, {})
	var deps: Array = it.get("builds_from", [])
	var indices: Array[int] = []
	var discount := 0
	for dep_id in deps:
		var found := -1
		for i in range(items.size()):
			if not used_indices.has(i) and items[i].get("id", "") == dep_id:
				found = i
				break
		if found != -1:
			used_indices[found] = true
			indices.append(found)
			discount += int(items[found].get("cost", 0))
		else:
			var sub := _collect_owned_components(dep_id, used_indices)
			for idx in sub["indices"]:
				indices.append(idx)
			discount += int(sub["discount"])
	return {"indices": indices, "discount": discount}


func buy_item(item_id: String) -> bool:
	if not can_buy_items():
		return false
	var it: Dictionary = HeroDatabase.item_by_id.get(item_id, {})
	if it.is_empty():
		return false
	var plan := _collect_owned_components(item_id, {})
	var owned_indices: Array[int] = plan["indices"]
	if items.size() - owned_indices.size() + 1 > 6:
		return false
	var eff_cost := maxi(0, int(it.get("cost", 9999)) - int(plan["discount"]))
	if gold < eff_cost:
		return false
	owned_indices.sort()
	owned_indices.reverse()
	for idx in owned_indices:
		items.remove_at(idx)
	gold -= eff_cost
	items.append(it)
	_recalculate_stats(false)
	var verb := "合成" if not owned_indices.is_empty() else "購買"
	spawn_floating_text("%s %s" % [verb, it.get("cn_name", "")], Color(1.0, 0.88, 0.3))
	return true


func _on_death(killer: Node) -> void:
	# Revive passive check (e.g. Phoenix LiZhu / Clay Golem NiBa)
	if not _revive_used and skills[0].get("pattern", "") == "revive_once":
		_revive_used = true
		hp = max_hp * 0.55
		apply_status("invuln", 1.5, 0.0, self)
		spawn_floating_text("涅槃重生!", Color(1.0, 0.7, 0.2))
		return

	super._on_death(killer)
	deaths += 1
	is_recalling = false
	has_move_target = false
	attack_target = null
	respawn_timer = clampf(6.0 + float(level) * 1.4, 6.0, 32.0)
	if GameConfig.game_mode == GameConfig.GameMode.ARAM:
		respawn_timer *= 0.75
	visible = false


func _respawn() -> void:
	is_alive = true
	visible = true
	global_position = spawn_pos
	hp = max_hp
	resource = resource_max
	shield_hp = 0.0
	_revive_used = false
	if status:
		status.active_effects.clear()
	emit_signal("health_changed", hp, max_hp, shield_hp)
	emit_signal("stats_updated", self)


func _draw() -> void:
	if not is_alive:
		return

	var alpha := 0.42 if (status and status.is_stealthed()) else 1.0
	# Team ring + Jungle Buff aura rings on ground
	var ring_col := Color(0.2, 0.65, 1.0, 0.7) if team == GameConfig.TEAM_BLUE else Color(1.0, 0.3, 0.3, 0.7)
	if is_player_controlled:
		ring_col = Color(1.0, 0.92, 0.3, 0.95)
	draw_arc(Vector2(0, 14), 24.0, 0.0, TAU, 28, ring_col, 3.0)
	if blue_buff_timer > 0.0:
		draw_arc(Vector2(0, 14), 29.0, 0.0, TAU, 28, Color(0.28, 0.78, 1.0, 0.85), 2.5)
	if red_buff_timer > 0.0:
		draw_arc(Vector2(0, 14), 33.0, 0.0, TAU, 28, Color(1.0, 0.38, 0.18, 0.85), 2.5)
	if baron_buff_timer > 0.0:
		draw_arc(Vector2(0, 14), 37.0, 0.0, TAU, 28, Color(0.85, 0.35, 1.0, 0.9), 3.0)

	# Draw 4x4 multi-frame animated pixel sprite sheet (if flagship hero) OR single-frame sprite with walk bounce!
	var flip := -1.0 if facing_dir.x < -0.1 else 1.0
	var tint := Color(1.0, 0.65, 0.65, alpha) if _hit_flash > 0.15 else Color(1, 1, 1, alpha)
	if _anim_sheet_tex != null:
		var fps := 8.0 if _anim_state >= 1 else 4.0
		var frame_col := int(_anim_timer * fps) % 4
		var src_rect := Rect2(frame_col * 128.0, _anim_state * 128.0, 128.0, 128.0)
		var dst_rect := Rect2(-32.0 * flip, -42.0, 64.0 * flip, 64.0)
		draw_texture_rect_region(_anim_sheet_tex, dst_rect, src_rect, tint)
	elif _sprite_tex != null:
		var bob_y := -absf(sin(_walk_bob)) * 5.0
		var rect := Rect2(-32.0 * flip, -42.0 + bob_y, 64.0 * flip, 64.0)
		draw_texture_rect(_sprite_tex, rect, false, tint)
	else:
		draw_circle(Vector2(0, -10), 20.0, ring_col)

	# Recall progress ring
	if is_recalling:
		var p := 1.0 - (recall_timer / 4.0)
		draw_arc(Vector2(0, 14), 34.0, -PI * 0.5, -PI * 0.5 + TAU * p, 32, Color(0.35, 0.85, 1.0), 4.0)

	# Health + Resource bars & Level badge
	draw_health_bar(60.0, 7.0, -56.0)
	if resource_max > 0.0:
		var r_col := Color(0.22, 0.55, 1.0) if resource_type == "MANA" else (Color(1.0, 0.85, 0.2) if resource_type == "ENERGY" else Color(0.95, 0.3, 0.2))
		var rr := clampf(resource / resource_max, 0.0, 1.0)
		draw_rect(Rect2(-30.0, -48.0, 60.0, 3.5), Color(0.1, 0.1, 0.14, 0.9))
		draw_rect(Rect2(-30.0, -48.0, 60.0 * rr, 3.5), r_col)

	var font := ThemeDB.fallback_font
	if font:
		draw_string(font, Vector2(-38.0, -50.0), "Lv%d" % level, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color(1.0, 0.92, 0.6))
		var short_name: String = hero_data.get("cn_name", "英雄")
		draw_string(font, Vector2(-28.0, -61.0), short_name, HORIZONTAL_ALIGNMENT_CENTER, 56, 11, Color(1, 1, 1, 0.92))
		if status:
			var st_txt := status.get_status_text()
			if st_txt != "":
				draw_string(font, Vector2(-24.0, -75.0), st_txt, HORIZONTAL_ALIGNMENT_CENTER, 48, 12, Color(1.0, 0.85, 0.25))

	draw_floating_texts()
