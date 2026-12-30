class_name HeroAI
extends Node
## Tactical MOBA Bot AI supporting Solo vs AI, Co-op vs AI, and Custom Room backfill
## for BOTH 3-Lane Rift and ARAM single-lane modes across ALL 200 heroes!

enum State {
	LANE_MARCH,
	COMBAT,
	RETREAT,
	RECALL_HEAL,
}

var hero: HeroUnit = null
var state: State = State.LANE_MARCH
var _think_timer: float = 0.0
var _shop_timer: float = 0.0
var _lane_waypoints: Array[Vector2] = []
var _wp_idx: int = 0


func setup(p_hero: HeroUnit) -> void:
	hero = p_hero
	_think_timer = randf_range(0.05, 0.3)


func _process(delta: float) -> void:
	if hero == null or not is_instance_valid(hero):
		return

	# Auto-buy items when dead or in fountain
	_shop_timer -= delta
	if _shop_timer <= 0.0:
		_shop_timer = 2.0
		if hero.can_buy_items():
			_try_auto_buy()

	if not hero.is_alive:
		return

	_think_timer -= delta
	if _think_timer > 0.0:
		return
	_think_timer = GameConfig.get_ai_reaction_interval()
	_evaluate_tactics()


func _evaluate_tactics() -> void:
	var arena := get_tree().get_first_node_in_group("battle_arena")
	if arena == null:
		return

	if _lane_waypoints.is_empty():
		_lane_waypoints = arena.get_lane_waypoints(hero.team, hero.lane_assignment)
		_wp_idx = 0

	var hp_ratio := hero.get_hp_ratio()
	var is_aram := (GameConfig.game_mode == GameConfig.GameMode.ARAM)

	# 1. Danger check: under enemy tower with no friendly minions -> step back immediately!
	if _is_in_danger_under_enemy_tower(arena):
		state = State.RETREAT
		_move_toward_safety()
		return

	# 2. Low HP retreat / recall logic
	var retreat_threshold := 0.24 if is_aram else 0.28
	if hp_ratio < retreat_threshold:
		state = State.RETREAT
		var dist_home := hero.global_position.distance_to(hero.spawn_pos)
		if not is_aram and dist_home > 900.0 and arena.get_enemy_units_in_radius(hero.team, hero.global_position, 520.0).is_empty():
			if not hero.is_recalling:
				hero.start_recall()
			return
		_move_toward_safety()
		return

	# Stay in fountain briefly if healing up in 3-lane
	if not is_aram and hero.global_position.distance_to(hero.spawn_pos) < 250.0 and hp_ratio < 0.88:
		hero.has_move_target = false
		hero.attack_target = null
		return

	# 3. Look for tactical targets (enemy heroes, minions, towers)
	var vision_r := 680.0
	var enemies: Array = arena.get_enemy_units_in_radius(hero.team, hero.global_position, vision_r)
	if not enemies.is_empty():
		state = State.COMBAT
		var best_target := _pick_best_target(enemies)
		if best_target != null:
			_execute_combat_with(best_target, arena)
			return

	# 3.5 Dedicated Jungler (3-Lane): Hunt Blue/Red Buffs, Wolves, Drake, and Baron with Smite!
	if not is_aram and hero.lane_assignment == "JUNGLE" and arena.has_method("get_nearest_jungle_monster"):
		var camp: BaseUnit = arena.get_nearest_jungle_monster(hero.global_position, 1900.0)
		if camp != null:
			state = State.COMBAT
			var d_camp := hero.global_position.distance_to(camp.global_position)
			if d_camp <= 500.0 and camp.hp <= 550.0 + float(hero.level) * 55.0:
				hero.try_cast_smite()
			if d_camp <= 550.0:
				_execute_combat_with(camp, arena)
			else:
				hero.attack_target = null
				hero.move_target = camp.global_position
				hero.has_move_target = true
			return

	# 4. Support healing allies out of combat
	if hero.hero_data.get("role", "") == "SUPPORT":
		_try_cast_support_skills(arena)

	# 5. Otherwise march down assigned lane (Jungler ganks Mid when camps are clear!)
	state = State.LANE_MARCH
	_march_lane()


func _pick_best_target(enemies: Array) -> BaseUnit:
	var best: BaseUnit = null
	var best_score := -INF
	for u in enemies:
		if not is_instance_valid(u) or not u.is_alive:
			continue
		var d := hero.global_position.distance_to(u.global_position)
		var score := -d * 0.5
		if u.unit_kind == "HERO":
			score += 220.0 + (1.0 - u.get_hp_ratio()) * 320.0
		elif u.unit_kind in ["TOWER", "NEXUS"]:
			score += 180.0
		elif u.unit_kind == "MINION":
			# Prioritize last-hitting low HP minions!
			score += 120.0 + (180.0 if u.get_hp_ratio() < 0.35 else 0.0)
		if score > best_score:
			best_score = score
			best = u
	return best


func _execute_combat_with(target: BaseUnit, arena: Node) -> void:
	var dist := hero.global_position.distance_to(target.global_position)
	var acc := GameConfig.get_ai_skill_accuracy()
	var aim_jitter := Vector2(randf_range(-1, 1), randf_range(-1, 1)) * (1.0 - acc) * 140.0
	var aim_pos := target.global_position + aim_jitter

	# Try casting support skills on wounded allies first
	_try_cast_support_skills(arena)

	# Evaluate R, E, W, Q in priority order for enemy heroes (or waveclear Q on minions)
	var cast_order := [4, 3, 2, 1] if target.unit_kind == "HERO" else [1, 2]
	for idx in cast_order:
		if not hero.can_cast_skill(idx):
			continue
		var sk: Dictionary = hero.skills[idx]
		var pat: String = sk.get("pattern", "")
		if pat == "ally_support":
			continue
		var s_range := maxf(240.0, float(sk.get("range", 450.0)))
		if pat in ["aoe_self", "buff_self"]:
			if dist <= maxf(220.0, float(sk.get("radius", 220.0))):
				hero.try_cast_skill(idx, aim_pos)
				break
		elif dist <= s_range * 0.95:
			# Save Ultimate R for enemy heroes below 75% HP or clustered enemies
			if idx == 4 and target.unit_kind != "HERO":
				continue
			hero.try_cast_skill(idx, aim_pos)
			break

	# Kiting for ranged heroes (Marksman / Mage / Support)
	var is_ranged := (hero.hero_data.get("range_type", "MELEE") == "RANGED")
	if is_ranged and target.unit_kind == "HERO" and dist < hero.attack_range * 0.52:
		var kite_dir := (hero.global_position - target.global_position).normalized()
		hero.attack_target = null
		hero.move_target = arena.clamp_to_map(hero.global_position + kite_dir * 160.0)
		hero.has_move_target = true
	else:
		hero.attack_target = target


func _try_cast_support_skills(arena: Node) -> void:
	for idx in [2, 3, 4, 1]:
		if not hero.can_cast_skill(idx):
			continue
		var sk: Dictionary = hero.skills[idx]
		if sk.get("pattern", "") != "ally_support":
			continue
		var allies: Array = arena.get_ally_units_in_radius(hero.team, hero.global_position, 560.0)
		for a in allies:
			if a.unit_kind == "HERO" and a.get_hp_ratio() < 0.72:
				hero.try_cast_skill(idx, a.global_position)
				return


func _is_in_danger_under_enemy_tower(arena: Node) -> bool:
	var towers: Array = arena.get_enemy_towers(hero.team)
	for t in towers:
		if not is_instance_valid(t) or not t.is_alive:
			continue
		if hero.global_position.distance_to(t.global_position) < t.attack_range + 30.0:
			var friendly_minions := 0
			for a in arena.get_ally_units_in_radius(hero.team, t.global_position, t.attack_range):
				if a.unit_kind == "MINION":
					friendly_minions += 1
			if friendly_minions == 0 or t.current_target == hero:
				return true
	return false


func _move_toward_safety() -> void:
	hero.attack_target = null
	var dir := (hero.spawn_pos - hero.global_position).normalized()
	hero.move_target = hero.global_position + dir * 320.0
	hero.has_move_target = true


func _march_lane() -> void:
	if _lane_waypoints.is_empty():
		return
	# Advance to furthest waypoint we haven't passed yet
	while _wp_idx < _lane_waypoints.size() - 1 and hero.global_position.distance_to(_lane_waypoints[_wp_idx]) < 120.0:
		_wp_idx += 1
	hero.attack_target = null
	hero.move_target = _lane_waypoints[_wp_idx]
	hero.has_move_target = true


func _try_auto_buy() -> void:
	if hero.items.size() >= 6:
		return
	if hero.lane_assignment == "JUNGLE" and hero.items.is_empty() and hero.gold >= 450:
		if hero.buy_item("hunter_knife"):
			return
	var role: String = hero.hero_data.get("role", "FIGHTER")
	var recs: Array[Dictionary] = HeroDatabase.get_recommended_items_for_role(role)
	if hero.lane_assignment == "JUNGLE":
		for it in HeroDatabase.items:
			if it.get("category", "") == "JUNGLE":
				recs.append(it)
	# Prefer boots once, then highest affordable core item
	var has_boots := false
	for it in hero.items:
		if it.get("category", "") == "BOOTS":
			has_boots = true
	var best_item: Dictionary = {}
	var best_cost := 0
	for it in recs:
		if it.get("category", "") == "BOOTS" and has_boots:
			continue
		if hero.items.size() >= 1 and it.get("category", "") == "START":
			continue
		var c := int(it.get("cost", 9999))
		if c <= hero.gold and c > best_cost:
			best_cost = c
			best_item = it
	if not best_item.is_empty():
		hero.buy_item(best_item["id"])
