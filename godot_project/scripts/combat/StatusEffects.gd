class_name StatusEffects
extends Node
## Manages crowd control (CC), buffs, debuffs, DoTs, and shields on any BaseUnit.

var active_effects: Array[Dictionary] = []
var owner_unit: Node = null


func setup(unit: Node) -> void:
	owner_unit = unit


func apply_effect(
	effect_type: String,
	duration: float,
	magnitude: float = 0.0,
	source: Node = null
) -> void:
	if effect_type == "" or effect_type == "NONE" or duration <= 0.0:
		return

	# Apply tenacity to crowd control
	var cc_types := ["stun", "knockup", "root", "silence", "fear", "taunt", "slow", "blind"]
	var final_dur := duration
	if cc_types.has(effect_type) and owner_unit and owner_unit.has_method("get_tenacity"):
		if effect_type != "knockup":
			final_dur = maxf(0.15, duration * (1.0 - owner_unit.get_tenacity()))

	# Refresh existing effect of same type if stronger/longer
	for ef in active_effects:
		if ef["type"] == effect_type:
			ef["remaining"] = maxf(ef["remaining"], final_dur)
			ef["magnitude"] = maxf(ef["magnitude"], magnitude)
			ef["source"] = source
			return

	active_effects.append({
		"type": effect_type,
		"remaining": final_dur,
		"magnitude": magnitude,
		"source": source,
		"tick_accum": 0.0,
	})


func cleanse_cc() -> void:
	var cc_types := ["stun", "root", "silence", "fear", "taunt", "slow", "blind", "burn", "poison", "bleed"]
	active_effects = active_effects.filter(func(ef): return not cc_types.has(ef["type"]))


func _process(delta: float) -> void:
	if owner_unit == null or not is_instance_valid(owner_unit):
		return
	for i in range(active_effects.size() - 1, -1, -1):
		var ef := active_effects[i]
		ef["remaining"] -= delta
		# Periodic DoT / HoT ticks every 0.5s
		if ef["type"] in ["burn", "poison", "bleed"]:
			ef["tick_accum"] += delta
			if ef["tick_accum"] >= 0.5:
				ef["tick_accum"] -= 0.5
				var dmg_type := "PHYS" if ef["type"] == "bleed" else "MAGIC"
				if owner_unit.has_method("take_damage"):
					var src = ef["source"] if is_instance_valid(ef["source"]) else null
					owner_unit.take_damage(maxf(8.0, ef["magnitude"]), dmg_type, src)
		if ef["remaining"] <= 0.0:
			active_effects.remove_at(i)


func has_effect(effect_type: String) -> bool:
	for ef in active_effects:
		if ef["type"] == effect_type:
			return true
	return false


func is_stunned() -> bool:
	return has_effect("stun") or has_effect("knockup") or has_effect("fear")


func is_rooted() -> bool:
	return has_effect("root") or is_stunned()


func is_silenced() -> bool:
	return has_effect("silence") or is_stunned()


func is_blinded() -> bool:
	return has_effect("blind")


func is_invulnerable() -> bool:
	return has_effect("invuln")


func is_stealthed() -> bool:
	return has_effect("stealth")


func get_move_speed_multiplier() -> float:
	var mult := 1.0
	if has_effect("ms_buff"):
		mult += 0.30
	if has_effect("slow"):
		mult -= 0.35
	return clampf(mult, 0.35, 1.85)


func get_attack_speed_bonus() -> float:
	return 0.40 if has_effect("as_buff") else 0.0


func get_armor_multiplier() -> float:
	return 0.72 if has_effect("armor_shred") else 1.0


func get_mr_multiplier() -> float:
	return 0.72 if has_effect("mr_shred") else 1.0


func get_status_text() -> String:
	if has_effect("invuln"):
		return "無敵"
	if has_effect("stun"):
		return "暈眩"
	if has_effect("knockup"):
		return "擊飛"
	if has_effect("root"):
		return "定身"
	if has_effect("silence"):
		return "沉默"
	if has_effect("taunt"):
		return "嘲諷"
	if has_effect("fear"):
		return "恐懼"
	if has_effect("blind"):
		return "致盲"
	if has_effect("stealth"):
		return "隱身"
	return ""
