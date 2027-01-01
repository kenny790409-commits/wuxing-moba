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
var _retreat_timer: float = 0.0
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
		_retreat_timer = 0.0
		return

	if _retreat_timer > 0.0:
		_retreat_timer -= delta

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

	# 1. Danger check: targeted by enemy tower or inside tower without >= 2 allied minions -> disengage!
	if _is_in_danger_under_enemy_tower(arena):
		_retreat_timer = maxf(_retreat_timer, 1.5)

	if _retreat_timer > 0.0:
		state = State.RETREAT
		_move_toward_safety(arena, is_aram)
		return

	# 2. Low HP retreat / recall logic (ARAM never paces at spawn since ARAM fountain does not heal!)
	var retreat_threshold := 0.25 if is_aram else 0.28
	if hp_ratio < retreat_threshold:
		state = State.RETREAT
		if not is_aram:
			var dist_home := hero.global_position.distance_to(hero.spawn_pos)
			if dist_home > 900.0 and arena.get_enemy_units_in_radius(hero.team, hero.global_position, 560.0).is_empty():
				if not hero.is_recalling:
					hero.start_recall()
				return
		_move_toward_safety(arena, is_aram)
		return

	# Stay in fountain briefly if healing up in 3-lane
	if not is_aram and hero.global_position.distance_to(hero.spawn_pos) < 320.0 and hp_ratio < 0.88:
		hero.has_move_target = false
		hero.attack_target = null
		return

	# 3. Look for tower-safe tactical targets (never dive full-HP heroes hiding under enemy towers!)
	var vision_r := 680.0
	var enemies: Array = arena.get_enemy_units_in_radius(hero.team, hero.global_position, vision_r)
	if not enemies.is_empty():
		var best_target := _pick_best_target(enemies, arena)
		if best_target != null:
			state = State.COMBAT
			_execute_combat_with(best_target, arena)
			return

	# 3.5 Dedicated Jungler (3-Lane): Hunt Blue/Red Buffs, Wolves, Drake, and Baron with Smite!
	if not is_aram and hero.lane_assignment == "JUNGLE" and arena.has_method("get_nearest_jungle_monster"):
		var camp: BaseUnit = arena.get_nearest_jungle_monster(hero.global_position, 1900.0)
		if camp != null:
			state = State.COMBAT
			var d_camp := hero.global_position.distance_to(camp.global_position)
			if d_camp <= 500.0 and camp.hp <= 420.0 + float(hero.level) * 40.0 + 180.0:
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

	# 5. Otherwise march down assigned lane, holding safely outside untanked enemy towers!
	state = State.LANE_MARCH
	_march_lane(arena)


func _get_threatening_enemy_tower(arena: Node, pos: Vector2, pad: float = 55.0) -> BaseUnit:
	var towers: Array = arena.get_enemy_towers(hero.team)
	for t in towers:
		if not is_instance_valid(t) or not t.is_alive or t.is_nexus:
			continue
		if pos.distance_to(t.global_position) <= t.attack_range + pad:
			return t
	return null


func _has_minion_tank(arena: Node, tower: BaseUnit) -> bool:
	var cnt := 0
	for a in arena.get_ally_units_in_radius(hero.team, tower.global_position, tower.attack_range):
		if a.unit_kind == "MINION":
			cnt += 1
	return cnt >= 2


func _pick_best_target(enemies: Array, arena: Node) -> BaseUnit:
	var best: BaseUnit = null
	var best_score := -INF
	for u in enemies:
		if not is_instance_valid(u) or not u.is_alive:
			continue
		var d := hero.global_position.distance_to(u.global_position)
		var et := _get_threatening_enemy_tower(arena, u.global_position, 55.0)

		if u.unit_kind == "HERO" and et != null:
			# Do NOT dive enemy heroes under their tower unless guaranteed lethal finish & healthy!
			var lethal_finish := (u.hp <= 190.0 + hero.get_effective_ad() * 1.5) and hero.get_hp_ratio() >= 0.65 and et.current_target != hero
			if not lethal_finish:
				continue
		elif u.unit_kind in ["TOWER", "NEXUS"]:
			if not _has_minion_tank(arena, u) or u.current_target == hero:
				continue
		elif u.unit_kind == "MINION" and et != null:
			var can_hit_outside := hero.attack_range > 320.0 and hero.global_position.distance_to(et.global_position) > et.attack_range + 40.0
			if not _has_minion_tank(arena, et) and not can_hit_outside:
				continue

		var score := -d * 0.5
		if u.unit_kind == "HERO":
			score += 220.0 + (1.0 - u.get_hp_ratio()) * 320.0
		elif u.unit_kind in ["TOWER", "NEXUS"]:
			score += 180.0
		elif u.unit_kind == "MINION":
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

	_try_cast_support_skills(arena)

	var cast_order := [4, 3, 2, 1] if target.unit_kind == "HERO" else [1, 2]
	for idx in cast_order:
		if not hero.can_cast_skill(idx):
			continue
		var sk: Dictionary = hero.skills[idx]
		var pat: String = sk.get("pattern", "")
		if pat == "ally_support":
			continue
		if pat in ["dash", "dash_target"] and _get_threatening_enemy_tower(arena, target.global_position, 60.0) != null:
			continue
		var s_range := maxf(240.0, float(sk.get("range", 450.0)))
		if pat in ["aoe_self", "buff_self"]:
			if dist <= maxf(220.0, float(sk.get("radius", 220.0))):
				hero.try_cast_skill(idx, aim_pos)
				break
		elif dist <= s_range * 0.95:
			if idx == 4 and target.unit_kind != "HERO":
				continue
			hero.try_cast_skill(idx, aim_pos)
			break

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
		if not is_instance_valid(t) or not t.is_alive or t.is_nexus:
			continue
		if hero.global_position.distance_to(t.global_position) < t.attack_range + 50.0:
			if t.current_target == hero or not _has_minion_tank(arena, t):
				return true
	return false


func _move_toward_safety(arena: Node, is_aram: bool) -> void:
	hero.attack_target = null
	var safe_pt := hero.spawn_pos
	if is_aram:
		# Fall back safely behind frontmost living allied tower (never pace at non-healing ARAM spawn!)
		var ally_towers: Array = arena.get_enemy_towers(1 - hero.team)
		var best_t: BaseUnit = null
		var best_d := -1.0
		for t in ally_towers:
			if is_instance_valid(t) and t.is_alive:
				var dt := t.global_position.distance_to(hero.spawn_pos)
				if dt > best_d:
					best_d = dt
					best_t = t
		if best_t != null:
			var back_dir := (hero.spawn_pos - best_t.global_position).normalized()
			safe_pt = best_t.global_position + back_dir * 180.0
	var to_safe := safe_pt - hero.global_position
	var d := to_safe.length()
	if d <= 90.0:
		hero.has_move_target = false
		return
	hero.move_target = hero.global_position + (to_safe / d) * minf(d, 300.0)
	hero.has_move_target = true


func _march_lane(arena: Node) -> void:
	if _lane_waypoints.is_empty():
		return
	while _wp_idx < _lane_waypoints.size() - 1 and hero.global_position.distance_to(_lane_waypoints[_wp_idx]) < 120.0:
		_wp_idx += 1
	var target_wp := _lane_waypoints[_wp_idx]
	var blocking_tower := _get_threatening_enemy_tower(arena, hero.global_position, 150.0)
	if blocking_tower != null and not _has_minion_tank(arena, blocking_tower):
		# Wait safely outside untanked enemy tower range for allied minion wave!
		var back := (hero.spawn_pos - blocking_tower.global_position).normalized()
		var hold_pt := blocking_tower.global_position + back * (blocking_tower.attack_range + 145.0)
		hero.attack_target = null
		if hero.global_position.distance_to(hold_pt) > 70.0:
			hero.move_target = hold_pt
			hero.has_move_target = true
		else:
			hero.has_move_target = false
		return
	hero.attack_target = null
	hero.move_target = target_wp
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
