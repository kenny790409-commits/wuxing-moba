extends Node
## Loads and indexes all 200 heroes, 8 factions, and 30 items from res://data/*.json.
## Provides search/filtering for 3-Lane Draft and unique pool rolling + rerolls for ARAM.

var heroes: Array[Dictionary] = []
var hero_by_id: Dictionary = {}
var factions: Array[Dictionary] = []
var faction_by_id: Dictionary = {}
var items: Array[Dictionary] = []
var item_by_id: Dictionary = {}

var _sprite_cache: Dictionary = {}
var _rng := RandomNumberGenerator.new()


func _ready() -> void:
	_rng.randomize()
	_load_all_data()


func _load_json(path: String) -> Dictionary:
	if not FileAccess.file_exists(path):
		push_error("HeroDatabase: Missing data file %s" % path)
		return {}
	var text := FileAccess.get_file_as_string(path)
	var parsed = JSON.parse_string(text)
	if typeof(parsed) != TYPE_DICTIONARY:
		push_error("HeroDatabase: Invalid JSON in %s" % path)
		return {}
	return parsed


func _load_all_data() -> void:
	var f_data := _load_json("res://data/factions.json")
	factions.clear()
	faction_by_id.clear()
	for fac in f_data.get("factions", []):
		factions.append(fac)
		faction_by_id[fac["id"]] = fac

	var h_data := _load_json("res://data/heroes.json")
	heroes.clear()
	hero_by_id.clear()
	for h in h_data.get("heroes", []):
		heroes.append(h)
		hero_by_id[int(h["id"])] = h

	var i_data := _load_json("res://data/items.json")
	items.clear()
	item_by_id.clear()
	for it in i_data.get("items", []):
		items.append(it)
		item_by_id[it["id"]] = it

	print("HeroDatabase loaded: %d heroes, %d factions, %d items" % [heroes.size(), factions.size(), items.size()])


func get_hero(hero_id: int) -> Dictionary:
	if hero_by_id.has(hero_id):
		return hero_by_id[hero_id]
	return heroes[0] if heroes.size() > 0 else {}


func get_hero_texture(hero_id: int) -> Texture2D:
	if _sprite_cache.has(hero_id):
		return _sprite_cache[hero_id]
	var hero := get_hero(hero_id)
	var path: String = hero.get("sprite_path", "res://assets/sprites/heroes/hero_001.png")
	if ResourceLoader.exists(path):
		var tex: Texture2D = load(path)
		_sprite_cache[hero_id] = tex
		return tex
	return null


func filter_heroes(faction_filter: String = "ALL", role_filter: String = "ALL", query: String = "") -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	var q := query.strip_edges().to_lower()
	for h in heroes:
		if faction_filter != "ALL" and h["faction"] != faction_filter:
			continue
		if role_filter != "ALL" and h["role"] != role_filter:
			continue
		if q != "":
			var haystack := ("%d %s %s %s %s" % [
				int(h["id"]), h["cn_name"], h["title"], h["en_name"], h["faction_cn"]
			]).to_lower()
			if not haystack.contains(q):
				continue
		result.append(h)
	return result


func roll_aram_pool(count: int, exclude_ids: Array = []) -> Array[int]:
	## Draws `count` distinct random hero IDs from all 200 heroes for ARAM mode.
	var available: Array[int] = []
	for h in heroes:
		var hid := int(h["id"])
		if not exclude_ids.has(hid):
			available.append(hid)
	available.shuffle()
	var out: Array[int] = []
	for i in range(min(count, available.size())):
		out.append(available[i])
	return out


func pick_balanced_ai_team(exclude_ids: Array = []) -> Array[int]:
	## Picks a balanced 5-hero composition (TANK, FIGHTER, MAGE, MARKSMAN, SUPPORT/ASSASSIN).
	var desired_roles := ["TANK", "FIGHTER", "MAGE", "MARKSMAN", "SUPPORT"]
	var chosen: Array[int] = []
	var used := exclude_ids.duplicate()
	for role in desired_roles:
		var candidates := filter_heroes("ALL", role)
		candidates.shuffle()
		for c in candidates:
			var hid := int(c["id"])
			if not used.has(hid):
				chosen.append(hid)
				used.append(hid)
				break
	return chosen


func get_recommended_items_for_role(role: String) -> Array[Dictionary]:
	var preferred_cats := {
		"TANK": ["START", "BOOTS", "TANK"],
		"FIGHTER": ["START", "BOOTS", "AD", "TANK"],
		"ASSASSIN": ["START", "BOOTS", "AD"],
		"MAGE": ["START", "BOOTS", "AP"],
		"MARKSMAN": ["START", "BOOTS", "AD"],
		"SUPPORT": ["START", "BOOTS", "SUPPORT", "TANK"],
	}
	var cats: Array = preferred_cats.get(role, ["START", "BOOTS", "AD"])
	var out: Array[Dictionary] = []
	for it in items:
		if cats.has(it["category"]):
			out.append(it)
	return out
