/**
 * 《五行靈域：百將亂鬥》 (WuXing Rift MOBA) — Live Playable HTML5 Canvas Engine
 * Directly loads the exact Godot 4 JSON datasets (200 heroes, 1,000 skills, 33 items),
 * 200 Q-chibi pixel sprites, and 9 flagship 4x4 animated sprite sheets!
 * Supports:
 *  - Standard 3-Lane Rift (with Blue/Red Buffs, Wolves, Elemental Drake, Baron & Smite [F])
 *  - ARAM Skybridge (Random hero from 200, 2 Rerolls + Bench, Healing Relics, fast pace)
 *  - 5v5 AI Bots (3 difficulties + Jungler AI)
 *  - Desktop (Right-click + WASD + QWER + F + B + P + G/V/Z/C Pings) & Mobile Virtual Twin-Stick
 */
(async function () {
  const FLAGSHIP_ANIM_IDS = new Set([1, 26, 51, 76, 101, 126, 151, 176, 200]);

  // --- Load Real Project Data ---
  const [heroesRes, factionsRes, itemsRes] = await Promise.all([
    fetch("godot_project/data/heroes.json").then((r) => r.json()),
    fetch("godot_project/data/factions.json").then((r) => r.json()),
    fetch("godot_project/data/items.json").then((r) => r.json()),
  ]);

  const HEROES = heroesRes.heroes;
  const HERO_BY_ID = new Map(HEROES.map((h) => [h.id, h]));
  const FACTIONS = factionsRes.factions;
  const ITEMS = itemsRes.items;

  // Sprite & 4x4 Animation Sheet Cache
  const spriteCache = new Map();
  const animSheetCache = new Map();

  function getHeroImg(id) {
    if (!spriteCache.has(id)) {
      const img = new Image();
      img.src = `godot_project/assets/sprites/heroes/hero_${String(id).padStart(3, "0")}.png`;
      spriteCache.set(id, img);
    }
    return spriteCache.get(id);
  }
  function getAnimSheet(id) {
    if (!FLAGSHIP_ANIM_IDS.has(id)) return null;
    if (!animSheetCache.has(id)) {
      const img = new Image();
      img.src = `godot_project/assets/sprites/animations/hero_${String(id).padStart(3, "0")}_sheet.png`;
      animSheetCache.set(id, img);
    }
    return animSheetCache.get(id);
  }

  // --- Procedural WebAudio Chime Synth (Zero external audio files!) ---
  let audioCtx = null;
  function playTone(freq = 540, dur = 0.16, vol = 0.08) {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(vol, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur);
    } catch (_) {}
  }

  // --- Lobby State & UI ---
  let selectedMode = "THREE_LANE"; // THREE_LANE | ARAM
  let selectedHeroId = 1;
  let aramRerolls = 2;
  let aramBench = [];

  const elLobby = document.getElementById("lobby-screen");
  const elGame = document.getElementById("game-screen");
  const elGrid = document.getElementById("hero-grid");
  const elFac = document.getElementById("sel-faction");
  const elRole = document.getElementById("sel-role");
  const elSearch = document.getElementById("search-input");
  const elAramBar = document.getElementById("aram-bar");
  const elAramBench = document.getElementById("aram-bench");
  const elRerollBtn = document.getElementById("btn-reroll");

  FACTIONS.forEach((f) => {
    const opt = document.createElement("option");
    opt.value = f.id;
    opt.textContent = f.cn_name;
    elFac.appendChild(opt);
  });

  function showHeroDetails(id) {
    const h = HERO_BY_ID.get(id) || HEROES[0];
    document.getElementById("det-img").src = `godot_project/assets/sprites/heroes/hero_${String(h.id).padStart(3, "0")}.png`;
    document.getElementById("det-title").textContent = `#${String(h.id).padStart(3, "0")} ${h.title}・${h.cn_name}`;
    document.getElementById("det-meta").textContent = `${h.faction_cn} | ${h.role_cn} | ${h.range_type === "MELEE" ? "近戰" : "遠程"}${FLAGSHIP_ANIM_IDS.has(h.id) ? " | ★ 4×4多幀動畫" : ""}`;
    document.getElementById("det-lore").textContent = h.lore;
    const skBox = document.getElementById("det-skills");
    skBox.innerHTML = "";
    h.skills.forEach((sk) => {
      const div = document.createElement("div");
      div.className = "skill-item";
      div.innerHTML = `<b>[${sk.slot}] ${sk.name}</b>${sk.cooldown > 0 ? `<span class="cd">CD ${sk.cooldown}s</span>` : ""}<br/>${sk.description}`;
      skBox.appendChild(div);
    });
  }

  function renderHeroGrid() {
    const fVal = elFac.value;
    const rVal = elRole.value;
    const q = elSearch.value.trim().toLowerCase();
    elGrid.innerHTML = "";

    const filtered = HEROES.filter((h) => {
      if (fVal !== "ALL" && h.faction !== fVal) return false;
      if (rVal !== "ALL" && h.role !== rVal) return false;
      if (q) {
        const hay = `${h.id} ${h.cn_name} ${h.title} ${h.en_name} ${h.faction_cn}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const frag = document.createDocumentFragment();
    filtered.forEach((h) => {
      const card = document.createElement("div");
      card.className = "hero-card" + (h.id === selectedHeroId ? " selected" : "");
      card.innerHTML = `
        <img loading="lazy" src="godot_project/assets/sprites/heroes/hero_${String(h.id).padStart(3, "0")}.png" alt="${h.cn_name}" />
        <div class="hname">${String(h.id).padStart(3, "0")} ${h.cn_name}</div>
        <div class="hrole">${h.role_cn}</div>
        ${FLAGSHIP_ANIM_IDS.has(h.id) ? '<span class="badge-anim">★動畫</span>' : ""}
      `;
      card.onclick = () => {
        showHeroDetails(h.id);
        if (selectedMode !== "ARAM") {
          selectedHeroId = h.id;
          renderHeroGrid();
        }
      };
      frag.appendChild(card);
    });
    elGrid.appendChild(frag);
  }

  function rollRandomHero(excludeSet) {
    const avail = HEROES.filter((h) => !excludeSet.has(h.id));
    return avail[Math.floor(Math.random() * avail.length)].id;
  }

  function renderAramBench() {
    elAramBench.innerHTML = "";
    aramBench.forEach((hid) => {
      const h = HERO_BY_ID.get(hid);
      const b = document.createElement("button");
      b.textContent = `換回 ${h.cn_name}`;
      b.style.fontSize = "11px";
      b.onclick = () => {
        const prev = selectedHeroId;
        aramBench = aramBench.filter((x) => x !== hid);
        aramBench.push(prev);
        selectedHeroId = hid;
        showHeroDetails(hid);
        renderAramBench();
        renderHeroGrid();
      };
      elAramBench.appendChild(b);
    });
  }

  function setMode(mode) {
    selectedMode = mode;
    document.getElementById("btn-mode-3lane").className = mode === "THREE_LANE" ? "primary" : "";
    document.getElementById("btn-mode-aram").className = mode === "ARAM" ? "aram-btn" : "";
    elAramBar.style.display = mode === "ARAM" ? "flex" : "none";
    if (mode === "ARAM") {
      aramRerolls = 2;
      aramBench = [];
      selectedHeroId = rollRandomHero(new Set());
      elRerollBtn.textContent = `🎲 ARAM 重骰（剩餘 ${aramRerolls} 次）`;
      renderAramBench();
      showHeroDetails(selectedHeroId);
    }
    renderHeroGrid();
  }

  document.getElementById("btn-mode-3lane").onclick = () => setMode("THREE_LANE");
  document.getElementById("btn-mode-aram").onclick = () => setMode("ARAM");
  elRerollBtn.onclick = () => {
    if (aramRerolls <= 0) return;
    aramRerolls--;
    aramBench.push(selectedHeroId);
    selectedHeroId = rollRandomHero(new Set([selectedHeroId, ...aramBench]));
    elRerollBtn.textContent = `🎲 ARAM 重骰（剩餘 ${aramRerolls} 次）`;
    showHeroDetails(selectedHeroId);
    renderAramBench();
    renderHeroGrid();
  };
  elFac.onchange = renderHeroGrid;
  elRole.onchange = renderHeroGrid;
  elSearch.oninput = renderHeroGrid;

  showHeroDetails(selectedHeroId);
  renderHeroGrid();

  // ==================== REAL-TIME MOBA ENGINE ====================
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const miniCanvas = document.getElementById("minimap-canvas");
  const mctx = miniCanvas.getContext("2d");

  let isMobileMode = ("ontouchstart" in window) || navigator.maxTouchPoints > 0;
  let match = null;
  let rafId = null;
  let lastTs = 0;

  const keysDown = new Set();
  const mouse = { x: 0, y: 0, worldX: 0, worldY: 0 };
  let joyVec = { x: 0, y: 0 };

  function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  function buildMapConfig(mode) {
    if (mode === "ARAM") {
      const mid = [{ x: 480, y: 550 }, { x: 1150, y: 550 }, { x: 1800, y: 550 }, { x: 2450, y: 550 }, { x: 3120, y: 550 }];
      return {
        mode, w: 3600, h: 1100, minX: 120, maxX: 3480, minY: 260, maxY: 840,
        blueSpawn: { x: 240, y: 550 }, redSpawn: { x: 3360, y: 550 },
        blueWps: { TOP: mid, MID: mid, BOT: mid, JUNGLE: mid },
        redWps: { TOP: [...mid].reverse(), MID: [...mid].reverse(), BOT: [...mid].reverse(), JUNGLE: [...mid].reverse() },
        towers: [
          { team: 0, x: 460, y: 550, nexus: true, name: "藍方主堡水晶" },
          { team: 0, x: 820, y: 440, nexus: false, name: "藍方內塔上" },
          { team: 0, x: 820, y: 660, nexus: false, name: "藍方內塔下" },
          { team: 0, x: 1300, y: 550, nexus: false, name: "藍方外塔" },
          { team: 1, x: 3140, y: 550, nexus: true, name: "紅方主堡水晶" },
          { team: 1, x: 2780, y: 440, nexus: false, name: "紅方內塔上" },
          { team: 1, x: 2780, y: 660, nexus: false, name: "紅方內塔下" },
          { team: 1, x: 2300, y: 550, nexus: false, name: "紅方外塔" },
        ],
        bushes: [{ x: 1420, y: 290, w: 240, h: 100 }, { x: 1940, y: 290, w: 240, h: 100 }, { x: 1650, y: 710, w: 300, h: 100 }],
        camps: [],
      };
    }

    const top = [{ x: 420, y: 3200 }, { x: 420, y: 1800 }, { x: 480, y: 520 }, { x: 1800, y: 420 }, { x: 3450, y: 420 }, { x: 3640, y: 560 }];
    const mid = [{ x: 850, y: 3350 }, { x: 1500, y: 2700 }, { x: 2100, y: 2100 }, { x: 2700, y: 1500 }, { x: 3350, y: 850 }, { x: 3640, y: 560 }];
    const bot = [{ x: 1000, y: 3780 }, { x: 2400, y: 3780 }, { x: 3720, y: 3680 }, { x: 3780, y: 2400 }, { x: 3780, y: 1000 }, { x: 3640, y: 560 }];
    return {
      mode, w: 4200, h: 4200, minX: 140, maxX: 4060, minY: 140, maxY: 4060,
      blueSpawn: { x: 340, y: 3860 }, redSpawn: { x: 3860, y: 340 },
      blueWps: { TOP: top, MID: mid, BOT: bot, JUNGLE: mid },
      redWps: { TOP: [...top].reverse(), MID: [...mid].reverse(), BOT: [...bot].reverse(), JUNGLE: [...mid].reverse() },
      towers: [
        { team: 0, x: 560, y: 3640, nexus: true, name: "藍方主堡水晶" },
        { team: 0, x: 420, y: 1450, nexus: false, name: "藍方上路外塔" },
        { team: 0, x: 420, y: 2450, nexus: false, name: "藍方上路內塔" },
        { team: 0, x: 1520, y: 2680, nexus: false, name: "藍方中路外塔" },
        { team: 0, x: 1050, y: 3150, nexus: false, name: "藍方中路內塔" },
        { team: 0, x: 2750, y: 3780, nexus: false, name: "藍方下路外塔" },
        { team: 0, x: 1750, y: 3780, nexus: false, name: "藍方下路內塔" },
        { team: 1, x: 3640, y: 560, nexus: true, name: "紅方主堡水晶" },
        { team: 1, x: 1450, y: 420, nexus: false, name: "紅方上路外塔" },
        { team: 1, x: 2450, y: 420, nexus: false, name: "紅方上路內塔" },
        { team: 1, x: 2680, y: 1520, nexus: false, name: "紅方中路外塔" },
        { team: 1, x: 3150, y: 1050, nexus: false, name: "紅方中路內塔" },
        { team: 1, x: 3780, y: 2750, nexus: false, name: "紅方下路外塔" },
        { team: 1, x: 3780, y: 1750, nexus: false, name: "紅方下路內塔" },
      ],
      bushes: [
        { x: 1720, y: 1820, w: 160, h: 120 }, { x: 2320, y: 2260, w: 160, h: 120 },
        { x: 540, y: 1000, w: 130, h: 180 }, { x: 3000, y: 3520, w: 180, h: 130 },
      ],
      camps: [
        { id: "b_blue", kind: "BLUE_BUFF", name: "寒玉白虎(藍Buff)", x: 1150, y: 2150, init: 6, respawn: 90, hp: 1450, ad: 58, r: 34, gold: 110, xp: 180 },
        { id: "b_red",  kind: "RED_BUFF",  name: "炎陽朱雀(紅Buff)", x: 2150, y: 3150, init: 6, respawn: 90, hp: 1450, ad: 64, r: 34, gold: 110, xp: 180 },
        { id: "b_wolf", kind: "WOLF",      name: "靈森妖狼",         x: 1180, y: 2950, init: 4, respawn: 60, hp: 780,  ad: 40, r: 24, gold: 75,  xp: 120 },
        { id: "r_blue", kind: "BLUE_BUFF", name: "寒玉白虎(藍Buff)", x: 3050, y: 2050, init: 6, respawn: 90, hp: 1450, ad: 58, r: 34, gold: 110, xp: 180 },
        { id: "r_red",  kind: "RED_BUFF",  name: "炎陽朱雀(紅Buff)", x: 2050, y: 1050, init: 6, respawn: 90, hp: 1450, ad: 64, r: 34, gold: 110, xp: 180 },
        { id: "r_wolf", kind: "WOLF",      name: "靈森妖狼",         x: 3020, y: 1250, init: 4, respawn: 60, hp: 780,  ad: 40, r: 24, gold: 75,  xp: 120 },
        { id: "drake",  kind: "DRAKE",     name: "五行靈龍(小龍)",   x: 2920, y: 2920, init: 22, respawn: 130, hp: 3600, ad: 95, r: 46, gold: 250, xp: 320 },
        { id: "baron",  kind: "BARON",     name: "鴻蒙聖獸(巴龍)",   x: 1280, y: 1280, init: 55, respawn: 180, hp: 6200, ad: 145, r: 54, gold: 400, xp: 480 },
      ],
    };
  }

  function createHeroEntity(slot, team, heroId, isPlayer, spawn, lane) {
    const data = HERO_BY_ID.get(heroId) || HEROES[0];
    const isAram = selectedMode === "ARAM";
    const h = {
      kind: "HERO", slot, team, heroId, data, isPlayer, isAI: !isPlayer, lane,
      x: spawn.x, y: spawn.y, spawnX: spawn.x, spawnY: spawn.y, r: 26,
      fx: team === 0 ? 1 : -1, fy: 0,
      alive: true, level: isAram ? 3 : 1, xp: 0, gold: isAram ? 1400 : 500,
      kills: 0, deaths: 0, assists: 0, cs: 0,
      items: [], cds: [0, 0, 0, 0, 0], smiteCd: 0, atkCd: 0,
      blueBuff: 0, redBuff: 0, baronBuff: 0, drakeStacks: 0,
      shield: 0, shieldTimer: 0, status: {},
      moveTarget: null, atkTarget: null, recalling: false, recallTimer: 0, respawnTimer: 0,
      animState: 0, animTimer: 0, animLock: 0, walkBob: 0, hitFlash: 0,
      aiThink: Math.random() * 0.3, wpIdx: 0,
      maxHp: 600, hp: 600, resMax: 400, res: 400, ad: 60, ap: 0, armor: 30, mr: 30, ms: 340,
      atkRange: data.stats.attack_range, atkSpeed: data.stats.attack_speed,
      crit: 0, lifesteal: 0, armorPen: 0, magicPen: 0, cdr: 0, hpRegen: 3.5, mpRegen: 6.5,
    };
    recalcHeroStats(h, true);
    getHeroImg(heroId);
    getAnimSheet(heroId);
    return h;
  }

  function recalcHeroStats(h, refill) {
    const st = h.data.stats;
    const dl = h.level - 1;
    const b = { hp: 0, ad: 0, ap: 0, armor: 0, mr: 0, ms: 0, as_pct: 0, crit: 0, lifesteal: 0, armor_pen: 0, magic_pen: 0, cdr: 0, mana: 0, hp_regen: 0, mana_regen: 0 };
    h.items.forEach((it) => {
      for (const [k, v] of Object.entries(it.stats || {})) b[k] = (b[k] || 0) + v;
    });
    const oldMax = h.maxHp;
    h.maxHp = st.hp + st.hp_per_lvl * dl + b.hp;
    h.resMax = (st.resource_max || 0) + (st.resource_type === "MANA" ? b.mana : 0);
    h.ad = st.ad + st.ad_per_lvl * dl + b.ad + h.drakeStacks * 6 + (h.baronBuff > 0 ? 35 : 0);
    h.ap = (st.ap || 0) + b.ap + h.drakeStacks * 10 + (h.baronBuff > 0 ? 55 : 0);
    h.armor = st.armor + st.armor_per_lvl * dl + b.armor + h.drakeStacks * 5;
    h.mr = st.mr + st.mr_per_lvl * dl + b.mr + h.drakeStacks * 5;
    h.ms = st.move_speed + b.ms + h.drakeStacks * 6;
    h.atkSpeed = st.attack_speed * (1 + b.as_pct);
    h.crit = b.crit; h.lifesteal = b.lifesteal;
    h.armorPen = Math.min(0.65, b.armor_pen); h.magicPen = Math.min(0.65, b.magic_pen);
    h.cdr = Math.min(0.5, b.cdr + (h.blueBuff > 0 ? 0.2 : 0));
    h.hpRegen = 3.5 + b.hp_regen; h.mpRegen = 6.5 + b.mana_regen;
    if (refill) { h.hp = h.maxHp; h.res = h.resMax; }
    else if (h.maxHp > oldMax) h.hp = Math.min(h.maxHp, h.hp + (h.maxHp - oldMax));
  }

  let bannerTimer = 0;
  function showBanner(text) {
    const el = document.getElementById("kill-banner");
    el.textContent = text;
    el.style.opacity = "1";
    bannerTimer = 3.2;
  }

  function addFloatText(x, y, text, color) {
    match.floats.push({ x: x + (Math.random() - 0.5) * 26, y: y - 42, text, color, age: 0 });
  }

  function applyStatus(u, type, dur) {
    if (!u.alive || u.kind === "TOWER" || u.kind === "NEXUS" || !type || type === "NONE") return;
    u.status[type] = Math.max(u.status[type] || 0, dur || 1.6);
  }

  function damageUnit(u, raw, dmgType, attacker) {
    if (!u.alive || raw <= 0) return 0;
    if (u.status && u.status.invuln > 0) return 0;
    let dmg = raw;
    if (dmgType === "PHYS") {
      const arm = Math.max(0, (u.armor || 0) * (u.status?.armor_shred > 0 ? 0.72 : 1) * (1 - (attacker?.armorPen || 0)));
      dmg = raw * (100 / (100 + arm));
    } else if (dmgType === "MAGIC") {
      const mr = Math.max(0, (u.mr || 0) * (u.status?.mr_shred > 0 ? 0.72 : 1) * (1 - (attacker?.magicPen || 0)));
      dmg = raw * (100 / (100 + mr));
    }
    dmg = Math.max(1, dmg);
    u.hitFlash = 1;
    if (u.kind === "JUNGLE" && attacker && attacker.alive) u.aggroTarget = attacker;

    // Tower aggro switch if enemy hero damages ally hero
    if (u.kind === "HERO" && attacker && attacker.kind === "HERO") {
      match.towers.forEach((t) => {
        if (t.alive && !t.nexus && t.team === u.team && dist(t, attacker) <= 430) {
          t.aggroHero = attacker; t.aggroTimer = 3.0;
        }
      });
    }

    let rem = dmg;
    if (u.shield > 0) {
      const abs = Math.min(u.shield, rem);
      u.shield -= abs; rem -= abs;
    }
    u.hp = Math.max(0, u.hp - rem);
    if (dmg >= 12) {
      const col = dmgType === "PHYS" ? "#fb7185" : (dmgType === "MAGIC" ? "#60a5fa" : "#ffffff");
      addFloatText(u.x, u.y, `-${Math.round(dmg)}`, col);
    }
    if (u.hp <= 0) handleUnitDeath(u, attacker);
    return dmg;
  }

  function healUnit(u, amt) {
    if (!u.alive || amt <= 0) return;
    const prev = u.hp;
    u.hp = Math.min(u.maxHp, u.hp + amt);
    if (u.hp - prev >= 8) addFloatText(u.x, u.y, `+${Math.round(u.hp - prev)}`, "#4ade80");
  }

  function gainXp(h, amt) {
    if (h.level >= 18) return;
    h.xp += amt;
    let need = 180 + (h.level - 1) * 95;
    while (h.xp >= need && h.level < 18) {
      h.xp -= need;
      h.level++;
      recalcHeroStats(h, false);
      addFloatText(h.x, h.y, `升級 Lv.${h.level}!`, "#fde047");
      need = 180 + (h.level - 1) * 95;
    }
  }

  function handleUnitDeath(u, killer) {
    if (!u.alive) return;
    u.alive = false;

    if (u.kind === "MINION") {
      if (killer && killer.kind === "HERO") { killer.gold += u.gold; killer.cs++; }
      match.heroes.forEach((h) => {
        if (h.alive && h.team !== u.team && dist(h, u) <= 680) gainXp(h, u.xp);
      });
    } else if (u.kind === "JUNGLE") {
      u.campRef.timer = u.campRef.respawn;
      if (killer && killer.kind === "HERO") {
        killer.gold += u.gold; gainXp(killer, u.xp); killer.cs += 4;
        if (u.monsterKind === "BLUE_BUFF") { killer.blueBuff = 110; recalcHeroStats(killer, false); showBanner(`🐯 ${killer.data.cn_name} 獲得藍 Buff！`); }
        else if (u.monsterKind === "RED_BUFF") { killer.redBuff = 110; showBanner(`🔥 ${killer.data.cn_name} 獲得紅 Buff！`); }
        else if (u.monsterKind === "DRAKE") {
          match.heroes.filter((h) => h.team === killer.team).forEach((a) => { a.drakeStacks++; a.gold += 200; recalcHeroStats(a, false); });
          showBanner(`🐉 ${killer.team === 0 ? "藍方" : "紅方"} 擊殺五行靈龍！全隊龍魂 +1！`);
        } else if (u.monsterKind === "BARON") {
          match.heroes.filter((h) => h.team === killer.team).forEach((a) => { a.baronBuff = 150; a.gold += 300; recalcHeroStats(a, false); });
          showBanner(`👑 ${killer.team === 0 ? "藍方" : "紅方"} 擊殺鴻蒙巴龍聖獸！全隊獲得史詩強化！`);
        }
      }
    } else if (u.kind === "HERO") {
      u.deaths++;
      u.respawnTimer = clamp((6 + u.level * 1.3) * (match.cfg.mode === "ARAM" ? 0.72 : 1), 5, 28);
      u.recalling = false; u.moveTarget = null; u.atkTarget = null;
      if (u.team === 1) match.blueKills++; else match.redKills++;
      const kName = killer?.kind === "HERO" ? killer.data.cn_name : "防禦塔";
      if (killer?.kind === "HERO") { killer.kills++; killer.gold += 300; gainXp(killer, 160); }
      match.heroes.forEach((h) => {
        if (h.alive && h.team !== u.team && h !== killer && dist(h, u) <= 750) {
          h.assists++; h.gold += 150; gainXp(h, 90);
        }
      });
      showBanner(`⚔️ ${kName} 擊殺了 ${u.data.cn_name}！`);
      playTone(320, 0.2, 0.08);
    } else if (u.kind === "TOWER" || u.kind === "NEXUS") {
      if (u.nexus) {
        match.running = false;
        const win = u.team === 1;
        document.getElementById("end-title").textContent = win ? "🏆 勝利 VICTORY！" : "💔 敗北 DEFEAT";
        document.getElementById("end-title").style.color = win ? "#fde047" : "#f87171";
        const p = match.player;
        document.getElementById("end-stats").textContent = `你的英雄：${p.data.cn_name} | 戰績 ${p.kills}/${p.deaths}/${p.assists} | 補刀 ${p.cs} | 團隊比數 藍 ${match.blueKills} : ${match.redKills} 紅`;
        document.getElementById("end-modal").style.display = "flex";
      } else {
        match.heroes.filter((h) => h.team !== u.team).forEach((h) => { h.gold += 250; });
        showBanner(`🏯 ${u.name} 已被摧毀！全隊獲得 250 金幣！`);
        playTone(240, 0.28, 0.1);
      }
    }
  }

  function getEnemyUnitsInRadius(myTeam, x, y, radius, includeJungle = true) {
    const out = [];
    const check = (u) => { if (u.alive && Math.hypot(u.x - x, u.y - y) <= radius + (u.r || 20)) out.push(u); };
    match.heroes.forEach((h) => { if (h.team !== myTeam) check(h); });
    match.minions.forEach((m) => { if (m.team !== myTeam) check(m); });
    match.towers.forEach((t) => { if (t.team !== myTeam) check(t); });
    if (includeJungle) match.monsters.forEach((jm) => { if (jm.aggroTarget || radius <= 320) check(jm); });
    return out;
  }

  function getNearestEnemy(myTeam, x, y, maxD) {
    const list = getEnemyUnitsInRadius(myTeam, x, y, maxD, false);
    let best = null, bd = Infinity;
    list.forEach((u) => { const d = Math.hypot(u.x - x, u.y - y); if (d < bd) { bd = d; best = u; } });
    return best;
  }

  function getNearestJungle(x, y, maxD) {
    let best = null, bd = Infinity;
    match.monsters.forEach((jm) => {
      if (!jm.alive) return;
      const d = Math.hypot(jm.x - x, jm.y - y);
      if (d <= maxD + jm.r && d < bd) { bd = d; best = jm; }
    });
    return best;
  }

  // --- Data-Driven 14-Pattern Skill Engine (matches Godot SkillEngine.gd!) ---
  function castSkill(h, idx, aimX, aimY) {
    if (!h.alive || idx < 1 || idx > 4) return false;
    if (h.status.stun > 0 || h.status.knockup > 0 || h.status.silence > 0) return false;
    if (idx === 4 && h.level < 6) return false;
    if (h.cds[idx] > 0) return false;
    const sk = h.data.skills[idx];
    const cost = sk.cost || 0;
    if ((h.data.stats.resource_type === "MANA" || h.data.stats.resource_type === "ENERGY") && h.res < cost) return false;

    const dx = aimX - h.x, dy = aimY - h.y;
    const dLen = Math.hypot(dx, dy);
    const dirX = dLen > 1 ? dx / dLen : h.fx;
    const dirY = dLen > 1 ? dy / dLen : h.fy;
    h.fx = dirX; h.fy = dirY;
    const sRange = sk.range || 500;
    const sRad = sk.radius || 140;
    const cx = h.x + dirX * Math.min(dLen, Math.max(sRange, 100));
    const cy = h.y + dirY * Math.min(dLen, Math.max(sRange, 100));
    const raw = (sk.damage_type === "NONE") ? 0 : ((sk.base_damage || 80) * (1 + 0.08 * h.level) + h.ad * (sk.ad_ratio || 0) + h.ap * (sk.ap_ratio || 0));
    const col = sk.vfx_color || "#60a5fa";
    const eff = sk.effect || "";
    const ccDur = sk.cc_duration || 1.4;

    switch (sk.pattern) {
      case "skillshot":
      case "hook_pull":
      case "global_strike":
        match.projectiles.push({
          caster: h, team: h.team, x: h.x, y: h.y, dx: dirX, dy: dirY,
          speed: sk.projectile_speed || 980, maxRange: sRange, traveled: 0,
          r: Math.max(26, sRad * 0.65), raw, dmgType: sk.damage_type, eff, ccDur,
          pierce: sk.pattern === "global_strike" || idx === 4,
          isHook: sk.pattern === "hook_pull", col, hitSet: new Set(),
        });
        break;
      case "homing": {
        let targets = getEnemyUnitsInRadius(h.team, cx, cy, 300);
        if (!targets.length) targets = getEnemyUnitsInRadius(h.team, h.x, h.y, sRange);
        if (!targets.length) return false;
        targets.slice(0, idx === 4 ? 3 : 1).forEach((t) => {
          match.projectiles.push({
            caster: h, team: h.team, x: h.x, y: h.y, target: t, speed: 920,
            r: 20, raw, dmgType: sk.damage_type, eff, ccDur, col,
          });
        });
        break;
      }
      case "cone":
        getEnemyUnitsInRadius(h.team, h.x, h.y, Math.max(sRange, sRad)).forEach((u) => {
          const ux = u.x - h.x, uy = u.y - h.y, ud = Math.hypot(ux, uy) || 1;
          if ((ux / ud) * dirX + (uy / ud) * dirY >= 0.35 || ud < 95) {
            damageUnit(u, raw, sk.damage_type, h);
            applyStatus(u, eff, ccDur);
            if (eff === "knockback") { u.x += dirX * 100; u.y += dirY * 100; }
          }
        });
        match.zones.push({ kind: "RING", x: h.x + dirX * 70, y: h.y + dirY * 70, r: sRad * 0.8, age: 0, dur: 0.25, col });
        break;
      case "aoe_circle":
        match.zones.push({
          kind: "BLAST", caster: h, team: h.team, x: cx, y: cy, r: sRad, age: 0,
          dur: clamp(sk.duration || 0.45, 0.25, 0.7), raw, dmgType: sk.damage_type, eff, ccDur,
          heal: eff === "heal" ? (sk.heal_amount || 120) : 0, col, done: false,
        });
        break;
      case "aoe_self":
        getEnemyUnitsInRadius(h.team, h.x, h.y, sRad).forEach((u) => {
          if (raw > 0) damageUnit(u, raw, sk.damage_type, h);
          applyStatus(u, eff, ccDur);
          if (eff === "pull") { u.x += (h.x - u.x) * 0.55; u.y += (h.y - u.y) * 0.55; }
        });
        if (eff === "shield") { h.shield = Math.max(h.shield, sk.shield_amount || 140); h.shieldTimer = 3.5; }
        if (eff === "heal" || eff === "lifesteal") healUnit(h, sk.heal_amount || 130);
        match.zones.push({ kind: "RING", x: h.x, y: h.y, r: sRad, age: 0, dur: 0.3, col });
        break;
      case "zone":
      case "summon_turret":
        match.zones.push({
          kind: sk.pattern === "summon_turret" ? "TURRET" : "FIELD",
          caster: h, team: h.team, x: sRange > 0 ? cx : h.x, y: sRange > 0 ? cy : h.y,
          r: sRad, age: 0, dur: Math.max(3.5, sk.duration || 4.5), tick: 0,
          raw, dmgType: sk.damage_type, eff, ccDur, heal: eff === "heal" ? 180 : 0, col,
        });
        break;
      case "dash": {
        const distD = sk.dash_distance || 320;
        h.x = clamp(h.x + dirX * distD, match.cfg.minX, match.cfg.maxX);
        h.y = clamp(h.y + dirY * distD, match.cfg.minY, match.cfg.maxY);
        if (raw > 0) {
          getEnemyUnitsInRadius(h.team, h.x, h.y, Math.max(105, sRad)).forEach((u) => {
            damageUnit(u, raw, sk.damage_type, h);
            applyStatus(u, eff, ccDur);
          });
        }
        if (eff === "shield") { h.shield = Math.max(h.shield, sk.shield_amount || 130); h.shieldTimer = 3; }
        if (["stealth", "ms_buff", "as_buff", "invuln"].includes(eff)) applyStatus(h, eff, 2.5);
        match.zones.push({ kind: "RING", x: h.x, y: h.y, r: 85, age: 0, dur: 0.25, col });
        break;
      }
      case "dash_target": {
        let targets = getEnemyUnitsInRadius(h.team, cx, cy, 260);
        if (!targets.length) targets = getEnemyUnitsInRadius(h.team, h.x, h.y, sRange);
        if (!targets.length) return false;
        const t = targets[0];
        h.x = clamp(t.x - dirX * 44, match.cfg.minX, match.cfg.maxX);
        h.y = clamp(t.y - dirY * 44, match.cfg.minY, match.cfg.maxY);
        const mult = (eff === "execute" && t.hp / t.maxHp < 0.35) ? 1.45 : 1;
        damageUnit(t, raw * mult, sk.damage_type, h);
        applyStatus(t, eff, ccDur);
        match.zones.push({ kind: "RING", x: t.x, y: t.y, r: 95, age: 0, dur: 0.28, col });
        break;
      }
      case "buff_self":
        if (sk.shield_amount > 0) { h.shield = Math.max(h.shield, sk.shield_amount + h.ap * 0.3); h.shieldTimer = 4; }
        if (eff === "heal" || eff === "lifesteal") healUnit(h, sk.heal_amount || 140);
        applyStatus(h, eff || "as_buff", 4.0);
        match.zones.push({ kind: "RING", x: h.x, y: h.y, r: 85, age: 0, dur: 0.3, col });
        break;
      case "ally_support": {
        const allies = idx === 4
          ? match.heroes.filter((a) => a.alive && a.team === h.team)
          : match.heroes.filter((a) => a.alive && a.team === h.team && Math.hypot(a.x - cx, a.y - cy) <= Math.max(240, sRad));
        if (!allies.length) allies.push(h);
        allies.forEach((a) => {
          if (eff === "heal" || sk.heal_amount > 0) healUnit(a, Math.max(110, (sk.heal_amount || 120) + h.ap * 0.4));
          if (eff === "shield" || sk.shield_amount > 0) { a.shield = Math.max(a.shield, Math.max(110, (sk.shield_amount || 120) + h.ap * 0.3)); a.shieldTimer = 3.5; }
          if (["ms_buff", "as_buff", "invuln", "stealth"].includes(eff)) applyStatus(a, eff, 3.0);
        });
        match.zones.push({ kind: "RING", x: cx, y: cy, r: sRad, age: 0, dur: 0.35, col });
        break;
      }
      case "channel_beam":
        [-0.12, 0, 0.12].forEach((ang) => {
          const c = Math.cos(ang), s = Math.sin(ang);
          match.projectiles.push({
            caster: h, team: h.team, x: h.x, y: h.y,
            dx: dirX * c - dirY * s, dy: dirX * s + dirY * c,
            speed: 1180, maxRange: sRange, traveled: 0, r: 34, raw: raw * 0.48,
            dmgType: sk.damage_type, eff, ccDur, pierce: true, col, hitSet: new Set(),
          });
        });
        break;
    }

    if (h.data.stats.resource_type === "MANA" || h.data.stats.resource_type === "ENERGY") h.res = Math.max(0, h.res - cost);
    h.cds[idx] = Math.max(1.0, (sk.cooldown || 6) * (1 - h.cdr));
    h.recalling = false;
    h.animState = 3; h.animTimer = 0; h.animLock = 0.42;
    addFloatText(h.x, h.y - 12, sk.name, "#fde68a");
    if (h.isPlayer) playTone(idx === 4 ? 740 : 520, 0.14, 0.06);
    return true;
  }

  function castSmite(h) {
    if (!h.alive || h.smiteCd > 0) return false;
    let tgt = getNearestJungle(h.x, h.y, 520);
    if (!tgt) {
      let bd = 520;
      match.minions.forEach((m) => { if (m.alive && m.team !== h.team && dist(h, m) < bd) { bd = dist(h, m); tgt = m; } });
    }
    if (!tgt) return false;
    const hasJ = h.items.some((it) => it.category === "JUNGLE");
    const dmg = 450 + h.level * 55 + (hasJ ? 220 : 0);
    h.smiteCd = 18;
    h.animState = 3; h.animTimer = 0; h.animLock = 0.35;
    damageUnit(tgt, dmg, "TRUE", h);
    healUnit(h, 95 + h.maxHp * 0.08);
    addFloatText(tgt.x, tgt.y - 20, `⚡重擊 -${Math.round(dmg)}`, "#fde047");
    if (h.isPlayer) playTone(880, 0.18, 0.08);
    return true;
  }

  function buyItem(h, itemId) {
    if (h.items.length >= 6) return false;
    const atBase = !h.alive || Math.hypot(h.x - h.spawnX, h.y - h.spawnY) < 380;
    if (!atBase) {
      if (h.isPlayer) showBanner("🛒 請回城到基地溫泉附近（或復活期間）購買裝備！");
      return false;
    }
    const it = ITEMS.find((x) => x.id === itemId);
    if (!it || h.gold < it.cost) return false;
    h.gold -= it.cost;
    h.items.push(it);
    recalcHeroStats(h, false);
    addFloatText(h.x, h.y, `購買 ${it.cn_name}`, "#fde047");
    if (h.isPlayer) { playTone(660, 0.12, 0.06); renderShop(); }
    return true;
  }

  // --- Start Match ---
  function startMatch() {
    const cfg = buildMapConfig(selectedMode);
    const diff = document.getElementById("sel-diff").value;
    const aiInterval = diff === "EASY" ? 0.55 : (diff === "MASTER" ? 0.14 : 0.28);

    const used = new Set([selectedHeroId]);
    const pickTeam = (count) => {
      const arr = [];
      for (let i = 0; i < count; i++) {
        const id = rollRandomHero(used);
        used.add(id); arr.push(id);
      }
      return arr;
    };
    const blueIds = [selectedHeroId, ...pickTeam(4)];
    const redIds = pickTeam(5);
    const lanes = selectedMode === "ARAM" ? ["MID", "MID", "MID", "MID", "MID"] : ["MID", "JUNGLE", "TOP", "BOT", "BOT"];

    const heroes = [];
    for (let i = 0; i < 5; i++) {
      heroes.push(createHeroEntity(i, 0, blueIds[i], i === 0, { x: cfg.blueSpawn.x + (i - 2) * 52, y: cfg.blueSpawn.y + (i % 2) * 44 - 22 }, lanes[i]));
    }
    for (let i = 0; i < 5; i++) {
      heroes.push(createHeroEntity(i + 5, 1, redIds[i], false, { x: cfg.redSpawn.x + (i - 2) * 52, y: cfg.redSpawn.y + (i % 2) * 44 - 22 }, lanes[i]));
    }

    const towers = cfg.towers.map((t) => ({
      kind: t.nexus ? "NEXUS" : "TOWER", team: t.team, x: t.x, y: t.y, nexus: t.nexus, name: t.name,
      r: t.nexus ? 62 : 40, maxHp: t.nexus ? 4500 : 2800, hp: t.nexus ? 4500 : 2800,
      armor: 60, mr: 60, ad: 165, alive: true, fireCd: 0, aggroHero: null, aggroTimer: 0, target: null, hitFlash: 0,
    }));

    const camps = cfg.camps.map((c) => ({ ...c, timer: c.init, active: null }));

    match = {
      cfg, running: true, elapsed: 0, blueKills: 0, redKills: 0, aiInterval,
      heroes, player: heroes[0], towers, minions: [], monsters: [], camps,
      projectiles: [], zones: [], floats: [], pings: [], clickPings: [],
      waveTimer: 3, waveNum: 0, goldTick: 0, relicTimer: 25,
      camX: heroes[0].x, camY: heroes[0].y,
    };

    // Update HUD portrait & skill labels
    document.getElementById("hud-portrait").src = `godot_project/assets/sprites/heroes/hero_${String(selectedHeroId).padStart(3, "0")}.png`;
    for (let i = 1; i <= 4; i++) {
      const sk = match.player.data.skills[i];
      const btn = document.getElementById(`sk-${i}`);
      btn.querySelector(".sname").textContent = sk.name.slice(0, 4);
      btn.title = `${sk.name} (CD ${sk.cooldown}s): ${sk.description}`;
    }
    document.getElementById("mobile-controls").style.display = isMobileMode ? "block" : "none";
    document.getElementById("end-modal").style.display = "none";
    elLobby.style.display = "none";
    elGame.style.display = "block";
    renderShop();
    showBanner(selectedMode === "ARAM" ? "🌉 天橋單中 ARAM 開戰！衝呀！" : "⚔️ 五行峽谷 5v5 開戰！野怪即將刷新！");

    lastTs = performance.now();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function spawnWave() {
    match.waveNum++;
    const lanes = match.cfg.mode === "ARAM" ? ["MID"] : ["TOP", "MID", "BOT"];
    const sf = 1 + (match.elapsed / 60) * 0.06;
    const hasCannon = match.waveNum % 3 === 0;
    for (const team of [0, 1]) {
      for (const lane of lanes) {
        const wps = team === 0 ? match.cfg.blueWps[lane] : match.cfg.redWps[lane];
        const types = ["MELEE", "MELEE", "MELEE", "RANGED", "RANGED", ...(hasCannon ? ["CANNON"] : [])];
        types.forEach((mt) => {
          match.minions.push({
            kind: "MINION", team, mtype: mt, wps, wpIdx: 0,
            x: wps[0].x + (Math.random() - 0.5) * 44, y: wps[0].y + (Math.random() - 0.5) * 44,
            r: mt === "CANNON" ? 20 : 14,
            maxHp: (mt === "CANNON" ? 700 : mt === "MELEE" ? 380 : 250) * sf,
            hp: (mt === "CANNON" ? 700 : mt === "MELEE" ? 380 : 250) * sf,
            ad: (mt === "CANNON" ? 45 : mt === "RANGED" ? 28 : 20) * sf,
            atkRange: mt === "MELEE" ? 72 : 240, gold: mt === "CANNON" ? 60 : mt === "MELEE" ? 21 : 15,
            xp: mt === "CANNON" ? 85 : 38, alive: true, atkCd: 0, target: null, status: {}, hitFlash: 0,
          });
        });
      }
    }
  }

  function updateAI(h, dt) {
    if (h.items.length < 6 && (!h.alive || Math.hypot(h.x - h.spawnX, h.y - h.spawnY) < 360)) {
      const wantJ = h.lane === "JUNGLE" && h.items.length === 0;
      if (wantJ && h.gold >= 450) buyItem(h, "hunter_knife");
      else {
        const affordable = ITEMS.filter((it) => it.cost <= h.gold && !(h.items.length > 0 && it.category === "START"));
        if (affordable.length) {
          affordable.sort((a, b) => b.cost - a.cost);
          buyItem(h, affordable[0].id);
        }
      }
    }
    if (!h.alive) return;
    h.aiThink -= dt;
    if (h.aiThink > 0) return;
    h.aiThink = match.aiInterval;

    // 1. Tower safety check
    const dangerTower = match.towers.find((t) => t.alive && !t.nexus && t.team !== h.team && dist(h, t) < 460 &&
      (t.target === h || !match.minions.some((m) => m.alive && m.team === h.team && dist(m, t) < 430)));
    if (dangerTower || h.hp / h.maxHp < 0.27) {
      h.atkTarget = null;
      const dx = h.spawnX - h.x, dy = h.spawnY - h.y, dl = Math.hypot(dx, dy) || 1;
      h.moveTarget = { x: h.x + (dx / dl) * 320, y: h.y + (dy / dl) * 320 };
      return;
    }

    // 2. Combat
    const enemies = getEnemyUnitsInRadius(h.team, h.x, h.y, 650, false);
    if (enemies.length) {
      enemies.sort((a, b) => ((b.kind === "HERO" ? 300 : 0) - dist(h, b)) - ((a.kind === "HERO" ? 300 : 0) - dist(h, a)));
      const tgt = enemies[0];
      const d = dist(h, tgt);
      const order = tgt.kind === "HERO" ? [4, 3, 2, 1] : [1, 2];
      for (const idx of order) {
        if (castSkill(h, idx, tgt.x, tgt.y)) break;
      }
      if (h.data.range_type === "RANGED" && tgt.kind === "HERO" && d < h.atkRange * 0.5) {
        const dx = h.x - tgt.x, dy = h.y - tgt.y, dl = Math.hypot(dx, dy) || 1;
        h.atkTarget = null;
        h.moveTarget = { x: clamp(h.x + (dx / dl) * 160, match.cfg.minX, match.cfg.maxX), y: clamp(h.y + (dy / dl) * 160, match.cfg.minY, match.cfg.maxY) };
      } else {
        h.atkTarget = tgt;
      }
      return;
    }

    // 3. Dedicated Jungler clears camps & uses Smite!
    if (h.lane === "JUNGLE" && match.cfg.mode === "THREE_LANE") {
      const jm = getNearestJungle(h.x, h.y, 1800);
      if (jm) {
        const d = dist(h, jm);
        if (d < 480 && jm.hp <= 520 + h.level * 55) castSmite(h);
        if (d < 420) { castSkill(h, 1, jm.x, jm.y); h.atkTarget = jm; }
        else { h.atkTarget = null; h.moveTarget = { x: jm.x, y: jm.y }; }
        return;
      }
    }

    // 4. March assigned lane
    const wps = h.team === 0 ? match.cfg.blueWps[h.lane] : match.cfg.redWps[h.lane];
    while (h.wpIdx < wps.length - 1 && dist(h, wps[h.wpIdx]) < 130) h.wpIdx++;
    h.atkTarget = null;
    h.moveTarget = wps[h.wpIdx];
  }

  function update(dt) {
    if (!match || !match.running) return;
    match.elapsed += dt;
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) document.getElementById("kill-banner").style.opacity = "0";
    }

    // Passive gold & XP trickle
    match.goldTick += dt;
    if (match.goldTick >= 1) {
      match.goldTick -= 1;
      const gps = match.cfg.mode === "ARAM" ? 6 : 3;
      const xps = match.cfg.mode === "ARAM" ? 14 : 5;
      match.heroes.forEach((h) => { h.gold += gps; if (h.alive) gainXp(h, xps); });
    }

    // Minion waves
    match.waveTimer -= dt;
    if (match.waveTimer <= 0) {
      match.waveTimer = match.cfg.mode === "ARAM" ? 22 : 30;
      spawnWave();
    }

    // ARAM Healing Relics
    if (match.cfg.mode === "ARAM") {
      match.relicTimer -= dt;
      if (match.relicTimer <= 0) {
        match.relicTimer = 36;
        [1400, 2200].forEach((rx) => match.zones.push({ kind: "FIELD", team: 0, x: rx, y: 550, r: 110, age: 0, dur: 6, tick: 0, raw: 0, dmgType: "NONE", eff: "heal", heal: 240, col: "#4ade80" }));
      }
    }

    // Jungle Spawner
    match.camps.forEach((c) => {
      if (c.active && c.active.alive) return;
      c.timer -= dt;
      if (c.timer <= 0) {
        const sf = 1 + (match.elapsed / 60) * 0.08;
        const m = {
          kind: "JUNGLE", monsterKind: c.kind, name: c.name, campRef: c,
          x: c.x, y: c.y, homeX: c.x, homeY: c.y, r: c.r,
          maxHp: c.hp * sf, hp: c.hp * sf, ad: c.ad * sf, armor: 30, mr: 30,
          gold: c.gold, xp: c.xp, alive: true, atkCd: 0, aggroTarget: null, status: {}, hitFlash: 0,
        };
        c.active = m;
        match.monsters.push(m);
        if (c.kind === "DRAKE" || c.kind === "BARON") showBanner(`🐉 ${c.name} 已現身河道巢穴！`);
      }
    });

    // Update Heroes
    match.heroes.forEach((h) => {
      if (h.hitFlash > 0) h.hitFlash = Math.max(0, h.hitFlash - dt * 4);
      if (h.shieldTimer > 0) { h.shieldTimer -= dt; if (h.shieldTimer <= 0) h.shield = 0; }
      for (const k of Object.keys(h.status)) {
        h.status[k] -= dt;
        if ((k === "burn" || k === "poison" || k === "bleed") && Math.random() < dt * 2) damageUnit(h, 12, "MAGIC", null);
        if (h.status[k] <= 0) delete h.status[k];
      }

      if (h.isAI) updateAI(h, dt);

      if (!h.alive) {
        h.respawnTimer -= dt;
        if (h.respawnTimer <= 0) {
          h.alive = true; h.x = h.spawnX; h.y = h.spawnY; h.hp = h.maxHp; h.res = h.resMax; h.status = {};
        }
        return;
      }

      for (let i = 1; i <= 4; i++) if (h.cds[i] > 0) h.cds[i] = Math.max(0, h.cds[i] - dt);
      if (h.smiteCd > 0) h.smiteCd = Math.max(0, h.smiteCd - dt);
      if (h.atkCd > 0) h.atkCd = Math.max(0, h.atkCd - dt);
      if (h.blueBuff > 0) h.blueBuff = Math.max(0, h.blueBuff - dt);
      if (h.redBuff > 0) h.redBuff = Math.max(0, h.redBuff - dt);
      if (h.baronBuff > 0) { h.baronBuff = Math.max(0, h.baronBuff - dt); if (h.baronBuff <= 0) recalcHeroStats(h, false); }

      h.animTimer += dt;
      if (h.animLock > 0) h.animLock = Math.max(0, h.animLock - dt);

      // Fountain & passive regen
      const inFountain = Math.hypot(h.x - h.spawnX, h.y - h.spawnY) < 220;
      if (inFountain && match.cfg.mode === "THREE_LANE") {
        h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.16 * dt);
        h.res = Math.min(h.resMax, h.res + h.resMax * 0.22 * dt);
      } else {
        h.hp = Math.min(h.maxHp, h.hp + (h.hpRegen + (h.redBuff > 0 ? h.maxHp * 0.02 : 0)) * dt);
        if (h.resMax > 0) h.res = Math.min(h.resMax, h.res + (h.mpRegen + (h.blueBuff > 0 ? 22 : 0)) * dt);
      }

      if (h.recalling) {
        h.recallTimer -= dt;
        if (h.recallTimer <= 0) { h.recalling = false; h.x = h.spawnX; h.y = h.spawnY; addFloatText(h.x, h.y, "回城!", "#38bdf8"); }
        return;
      }

      const rooted = h.status.stun > 0 || h.status.knockup > 0 || h.status.root > 0;
      const spd = rooted ? 0 : h.ms * (h.status.ms_buff > 0 ? 1.3 : 1) * (h.status.slow > 0 ? 0.65 : 1);
      let moved = false;

      // Player WASD or Virtual Joystick movement
      let vx = 0, vy = 0;
      if (h.isPlayer) {
        if (keysDown.has("KeyW") && false) {} // Reserve QWER for skills! Use Arrow keys or Right-click or Virtual Joystick
        if (keysDown.has("ArrowUp")) vy -= 1;
        if (keysDown.has("ArrowDown")) vy += 1;
        if (keysDown.has("ArrowLeft")) vx -= 1;
        if (keysDown.has("ArrowRight")) vx += 1;
        if (Math.hypot(joyVec.x, joyVec.y) > 0.12) { vx = joyVec.x; vy = joyVec.y; }
      }

      if ((Math.abs(vx) > 0.05 || Math.abs(vy) > 0.05) && spd > 0) {
        const len = Math.hypot(vx, vy) || 1;
        h.fx = vx / len; h.fy = vy / len;
        h.x = clamp(h.x + h.fx * spd * dt, match.cfg.minX, match.cfg.maxX);
        h.y = clamp(h.y + h.fy * spd * dt, match.cfg.minY, match.cfg.maxY);
        h.moveTarget = null; h.atkTarget = null; moved = true;
      } else if (h.atkTarget) {
        if (!h.atkTarget.alive) h.atkTarget = null;
        else {
          const d = dist(h, h.atkTarget);
          h.fx = (h.atkTarget.x - h.x) / (d || 1); h.fy = (h.atkTarget.y - h.y) / (d || 1);
          if (d <= h.atkRange + (h.atkTarget.r || 20)) {
            if (h.atkCd <= 0 && !h.status.stun && !h.status.knockup) {
              h.atkCd = 1 / Math.max(0.25, h.atkSpeed * (h.status.as_buff > 0 ? 1.4 : 1));
              h.animState = 2; h.animTimer = 0; h.animLock = 0.34;
              const dmg = h.ad * (Math.random() < h.crit ? 1.75 : 1);
              if (h.data.range_type === "RANGED") {
                match.projectiles.push({
                  caster: h, team: h.team, x: h.x, y: h.y - 8, target: h.atkTarget, speed: 1120,
                  r: 12, raw: dmg, dmgType: "PHYS", eff: h.redBuff > 0 ? "burn" : "", ccDur: 2, col: h.data.visual.accent_color, isAA: true,
                });
              } else {
                const dealt = damageUnit(h.atkTarget, dmg, "PHYS", h);
                if (h.lifesteal > 0) healUnit(h, dealt * h.lifesteal);
                if (h.redBuff > 0) { applyStatus(h.atkTarget, "burn", 2.5); applyStatus(h.atkTarget, "slow", 1.5); }
              }
            }
          } else if (spd > 0) {
            h.x = clamp(h.x + h.fx * spd * dt, match.cfg.minX, match.cfg.maxX);
            h.y = clamp(h.y + h.fy * spd * dt, match.cfg.minY, match.cfg.maxY);
            moved = true;
          }
        }
      } else if (h.moveTarget && spd > 0) {
        const d = dist(h, h.moveTarget);
        if (d <= spd * dt + 6) { h.x = h.moveTarget.x; h.y = h.moveTarget.y; h.moveTarget = null; }
        else {
          h.fx = (h.moveTarget.x - h.x) / d; h.fy = (h.moveTarget.y - h.y) / d;
          h.x = clamp(h.x + h.fx * spd * dt, match.cfg.minX, match.cfg.maxX);
          h.y = clamp(h.y + h.fy * spd * dt, match.cfg.minY, match.cfg.maxY);
          moved = true;
        }
      }

      if (moved) { h.walkBob += dt * 12; h.recalling = false; if (h.animLock <= 0) h.animState = 1; }
      else { h.walkBob = 0; if (h.animLock <= 0) h.animState = 0; }
    });

    // Update Minions
    match.minions = match.minions.filter((m) => m.alive);
    match.minions.forEach((m) => {
      if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt * 4);
      if (m.atkCd > 0) m.atkCd -= dt;
      if (!m.target || !m.target.alive || dist(m, m.target) > 350) m.target = getNearestEnemy(m.team, m.x, m.y, 310);
      if (m.target) {
        const d = dist(m, m.target);
        if (d <= m.atkRange + (m.target.r || 20)) {
          if (m.atkCd <= 0) {
            m.atkCd = 1.15;
            if (m.mtype === "MELEE") damageUnit(m.target, m.ad, "PHYS", m);
            else match.projectiles.push({ caster: m, team: m.team, x: m.x, y: m.y, target: m.target, speed: 780, r: 9, raw: m.ad, dmgType: "PHYS", col: m.team === 0 ? "#38bdf8" : "#f87171" });
          }
        } else {
          m.x += ((m.target.x - m.x) / d) * 215 * dt; m.y += ((m.target.y - m.y) / d) * 215 * dt;
        }
      } else if (m.wpIdx < m.wps.length) {
        const wp = m.wps[m.wpIdx], d = dist(m, wp);
        if (d < 42) m.wpIdx++;
        else { m.x += ((wp.x - m.x) / d) * 215 * dt; m.y += ((wp.y - m.y) / d) * 215 * dt; }
      }
    });

    // Update Jungle Monsters
    match.monsters = match.monsters.filter((jm) => jm.alive);
    match.monsters.forEach((jm) => {
      if (jm.hitFlash > 0) jm.hitFlash = Math.max(0, jm.hitFlash - dt * 4);
      if (jm.atkCd > 0) jm.atkCd -= dt;
      if (jm.aggroTarget && (!jm.aggroTarget.alive || Math.hypot(jm.x - jm.homeX, jm.y - jm.homeY) > 400)) jm.aggroTarget = null;
      if (jm.aggroTarget) {
        const d = dist(jm, jm.aggroTarget);
        if (d <= 180 + jm.r) {
          if (jm.atkCd <= 0) { jm.atkCd = 1.3; damageUnit(jm.aggroTarget, jm.ad, "PHYS", jm); }
        } else if (jm.monsterKind !== "BARON") {
          jm.x += ((jm.aggroTarget.x - jm.x) / d) * 220 * dt; jm.y += ((jm.aggroTarget.y - jm.y) / d) * 220 * dt;
        }
      } else {
        const dh = Math.hypot(jm.homeX - jm.x, jm.homeY - jm.y);
        if (dh > 8) { jm.x += ((jm.homeX - jm.x) / dh) * 220 * dt; jm.y += ((jm.homeY - jm.y) / dh) * 220 * dt; }
        else jm.hp = Math.min(jm.maxHp, jm.hp + jm.maxHp * 0.08 * dt);
      }
    });

    // Update Towers
    match.towers.forEach((t) => {
      if (!t.alive || t.nexus) return;
      if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt * 4);
      if (t.fireCd > 0) t.fireCd -= dt;
      if (t.aggroTimer > 0) { t.aggroTimer -= dt; if (t.aggroTimer <= 0) t.aggroHero = null; }
      if (!t.target || !t.target.alive || dist(t, t.target) > 430) {
        if (t.aggroHero && t.aggroHero.alive && dist(t, t.aggroHero) <= 430) t.target = t.aggroHero;
        else {
          const near = getEnemyUnitsInRadius(t.team, t.x, t.y, 430, false);
          t.target = near.find((u) => u.kind === "MINION") || near.find((u) => u.kind === "HERO") || null;
        }
      }
      if (t.target && t.fireCd <= 0) {
        t.fireCd = 1.15;
        match.projectiles.push({
          caster: t, team: t.team, x: t.x, y: t.y - 44, target: t.target, speed: 920,
          r: 14, raw: t.ad, dmgType: "PHYS", col: t.team === 0 ? "#38bdf8" : "#fb923c",
        });
      }
    });

    // Update Projectiles
    match.projectiles = match.projectiles.filter((p) => {
      if (p.target) {
        if (!p.target.alive) return false;
        const d = dist(p, p.target);
        if (d <= p.speed * dt + 14) {
          const dealt = damageUnit(p.target, p.raw, p.dmgType, p.caster);
          if (p.eff) applyStatus(p.target, p.eff, p.ccDur || 1.6);
          if (p.isAA && p.caster?.lifesteal > 0) healUnit(p.caster, dealt * p.caster.lifesteal);
          return false;
        }
        p.x += ((p.target.x - p.x) / d) * p.speed * dt; p.y += ((p.target.y - p.y) / d) * p.speed * dt;
        return true;
      }
      const step = p.speed * dt;
      p.x += p.dx * step; p.y += p.dy * step; p.traveled += step;
      const hits = getEnemyUnitsInRadius(p.team, p.x, p.y, p.r);
      for (const u of hits) {
        if (p.hitSet.has(u)) continue;
        p.hitSet.add(u);
        damageUnit(u, p.raw, p.dmgType, p.caster);
        if (p.eff) applyStatus(u, p.eff, p.ccDur || 1.6);
        if (p.isHook && p.caster) { u.x += (p.caster.x - u.x) * 0.78; u.y += (p.caster.y - u.y) * 0.78; }
        if (!p.pierce) return false;
      }
      return p.traveled < p.maxRange;
    });

    // Update Zones
    match.zones = match.zones.filter((z) => {
      z.age += dt;
      if (z.kind === "BLAST" && !z.done && z.age >= z.dur) {
        z.done = true;
        if (z.dmgType !== "NONE") {
          getEnemyUnitsInRadius(z.team, z.x, z.y, z.r).forEach((u) => {
            damageUnit(u, z.raw, z.dmgType, z.caster);
            applyStatus(u, z.eff, z.ccDur || 1.5);
          });
        }
        if (z.heal > 0) match.heroes.filter((a) => a.alive && a.team === z.team && dist(a, z) <= z.r).forEach((a) => healUnit(a, z.heal));
      } else if (z.kind === "FIELD") {
        z.tick += dt;
        if (z.tick >= 0.5) {
          z.tick -= 0.5;
          if (z.dmgType !== "NONE") getEnemyUnitsInRadius(z.team, z.x, z.y, z.r).forEach((u) => { damageUnit(u, z.raw / 6, z.dmgType, z.caster); applyStatus(u, z.eff, 0.8); });
          if (z.heal > 0) match.heroes.filter((a) => a.alive && dist(a, z) <= z.r).forEach((a) => healUnit(a, z.heal / 8));
        }
      } else if (z.kind === "TURRET") {
        z.tick += dt;
        if (z.tick >= 0.9) {
          z.tick -= 0.9;
          const e = getNearestEnemy(z.team, z.x, z.y, z.r + 240);
          if (e) match.projectiles.push({ caster: z.caster, team: z.team, x: z.x, y: z.y - 12, target: e, speed: 860, r: 12, raw: Math.max(28, z.raw * 0.4), dmgType: "MAGIC", col: z.col });
        }
      }
      return z.age < z.dur + (z.kind === "BLAST" ? 0.2 : 0);
    });

    match.floats = match.floats.filter((f) => { f.age += dt; f.y -= 34 * dt; return f.age < 0.85; });
    match.pings = match.pings.filter((p) => { p.age += dt; return p.age < 2.8; });
    match.clickPings = match.clickPings.filter((p) => { p.age += dt; return p.age < 0.4; });

    // Smooth camera follow player
    match.camX += (match.player.x - match.camX) * Math.min(1, dt * 8);
    match.camY += (match.player.y - match.camY) * Math.min(1, dt * 8);
  }

  // ==================== RENDERING ====================
  function drawMap() {
    const c = match.cfg;
    if (c.mode === "ARAM") {
      ctx.fillStyle = "#1a3b5c"; ctx.fillRect(0, 0, c.w, c.h);
      ctx.fillStyle = "#4b4b54"; ctx.fillRect(80, 230, c.w - 160, c.h - 460);
      ctx.fillStyle = "#bcb6a4"; ctx.fillRect(100, 260, c.w - 200, c.h - 520);
      ["#7dd3fc", "#38bdf8", "#4ade80", "#fb923c", "#facc15"].forEach((col, i) => {
        ctx.beginPath(); ctx.arc(680 + i * 560, 550, 110, 0, Math.PI * 2);
        ctx.fillStyle = col + "33"; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke();
      });
    } else {
      ctx.fillStyle = "#3d6e44"; ctx.fillRect(0, 0, c.w, c.h);
      ctx.fillStyle = "rgba(205,222,238,0.55)"; ctx.fillRect(0, 0, 1650, 1650);       // Snowblade
      ctx.fillStyle = "rgba(35,82,108,0.45)"; ctx.fillRect(2550, 0, 1650, 1650);     // Abyss
      ctx.fillStyle = "rgba(145,50,40,0.55)"; ctx.fillRect(2550, 2550, 1650, 1650);  // Volcano
      ctx.beginPath(); ctx.arc(2100, 2100, 680, 0, Math.PI * 2); ctx.fillStyle = "rgba(215,175,92,0.55)"; ctx.fill(); // Pyramid

      // River
      ctx.strokeStyle = "rgba(42,144,200,0.82)"; ctx.lineWidth = 200;
      ctx.beginPath(); ctx.moveTo(300, 300); ctx.lineTo(3900, 3900); ctx.stroke();
      ctx.strokeStyle = "rgba(96,204,238,0.5)"; ctx.lineWidth = 100; ctx.stroke();

      // 3 Paved Lanes
      const drawRoad = (pts, w, col) => {
        ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = "round"; ctx.lineJoin = "round";
        ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
      };
      [[[420,3600],[420,420],[3600,420]], [[600,3780],[3780,3780],[3780,600]], [[520,3680],[3680,520]]].forEach((pts) => {
        drawRoad(pts, 285, "#6b614d"); drawRoad(pts, 245, "#c2b596");
      });

      // Bases
      ctx.beginPath(); ctx.arc(540, 3660, 520, 0, Math.PI * 2); ctx.fillStyle = "rgba(56,115,160,0.75)"; ctx.fill();
      ctx.beginPath(); ctx.arc(3660, 540, 520, 0, Math.PI * 2); ctx.fillStyle = "rgba(148,58,58,0.75)"; ctx.fill();
    }

    // Spawn fountains
    ctx.beginPath(); ctx.arc(c.blueSpawn.x, c.blueSpawn.y, 150, 0, Math.PI * 2); ctx.fillStyle = "rgba(56,189,248,0.35)"; ctx.fill();
    ctx.beginPath(); ctx.arc(c.redSpawn.x, c.redSpawn.y, 150, 0, Math.PI * 2); ctx.fillStyle = "rgba(248,113,113,0.35)"; ctx.fill();

    // Bushes
    c.bushes.forEach((b) => {
      ctx.fillStyle = "rgba(28,115,52,0.85)"; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = "#144522"; ctx.lineWidth = 4; ctx.strokeRect(b.x, b.y, b.w, b.h);
    });
  }

  function drawHpBar(x, y, w, h, ratio, team, shieldRatio = 0) {
    ctx.fillStyle = "rgba(10,14,22,0.9)"; ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = team === 0 ? "#4ade80" : team === 1 ? "#f87171" : "#facc15";
    ctx.fillRect(x - w / 2, y, w * clamp(ratio, 0, 1), h);
    if (shieldRatio > 0) {
      ctx.fillStyle = "rgba(224,242,254,0.85)";
      ctx.fillRect(x - w / 2 + w * clamp(ratio - shieldRatio, 0, 1), y, w * clamp(shieldRatio, 0, 1), h);
    }
  }

  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width / 2 - match.camX, canvas.height / 2 - match.camY);

    drawMap();

    // Zones
    match.zones.forEach((z) => {
      ctx.save();
      ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
      ctx.fillStyle = z.col + "38"; ctx.fill();
      ctx.strokeStyle = z.col; ctx.lineWidth = 3; ctx.stroke();
      if (z.kind === "TURRET") {
        ctx.beginPath(); ctx.arc(z.x, z.y, 18, 0, Math.PI * 2); ctx.fillStyle = z.col; ctx.fill();
      }
      ctx.restore();
    });

    // Click pings
    match.clickPings.forEach((p) => {
      const t = p.age / 0.4;
      ctx.beginPath(); ctx.arc(p.x, p.y, 12 + t * 22, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(74,222,128,${1 - t})`; ctx.lineWidth = 2.5; ctx.stroke();
    });

    // Y-sorted renderables (Towers, Monsters, Minions, Heroes)
    const entities = [
      ...match.towers.filter((t) => t.alive),
      ...match.monsters.filter((m) => m.alive),
      ...match.minions.filter((m) => m.alive),
      ...match.heroes.filter((h) => h.alive),
    ].sort((a, b) => a.y - b.y);

    entities.forEach((u) => {
      if (u.kind === "TOWER" || u.kind === "NEXUS") {
        const col = u.team === 0 ? "#38bdf8" : "#f87171";
        if (!u.nexus) {
          ctx.beginPath(); ctx.arc(u.x, u.y, 430, 0, Math.PI * 2);
          ctx.strokeStyle = u.team === 0 ? "rgba(56,189,248,0.12)" : "rgba(248,113,113,0.15)"; ctx.lineWidth = 2; ctx.stroke();
        }
        ctx.fillStyle = "#9ca3af"; ctx.fillRect(u.x - (u.nexus ? 38 : 22), u.y - (u.nexus ? 40 : 28), u.nexus ? 76 : 44, u.nexus ? 56 : 44);
        ctx.strokeStyle = "#18181b"; ctx.lineWidth = 3; ctx.strokeRect(u.x - (u.nexus ? 38 : 22), u.y - (u.nexus ? 40 : 28), u.nexus ? 76 : 44, u.nexus ? 56 : 44);
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.moveTo(u.x - 34, u.y - 26); ctx.lineTo(u.x + 34, u.y - 26); ctx.lineTo(u.x, u.y - 58); ctx.closePath(); ctx.fill(); ctx.stroke();
        if (u.target && u.target.alive) {
          ctx.strokeStyle = "rgba(239,68,68,0.45)"; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(u.x, u.y - 50); ctx.lineTo(u.target.x, u.target.y); ctx.stroke();
        }
        drawHpBar(u.x, u.y - 72, u.nexus ? 110 : 76, 8, u.hp / u.maxHp, u.team);
      } else if (u.kind === "JUNGLE") {
        const col = u.monsterKind === "BLUE_BUFF" ? "#38bdf8" : u.monsterKind === "RED_BUFF" ? "#fb923c" : u.monsterKind === "DRAKE" ? "#34d399" : u.monsterKind === "BARON" ? "#c084fc" : "#94a3b8";
        ctx.beginPath(); ctx.arc(u.x, u.y, u.r, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
        ctx.strokeStyle = "#18181b"; ctx.lineWidth = 3; ctx.stroke();
        drawHpBar(u.x, u.y - u.r - 18, 72, 7, u.hp / u.maxHp, 2);
        ctx.fillStyle = "#fef08a"; ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
        ctx.fillText(u.name, u.x, u.y - u.r - 24);
      } else if (u.kind === "MINION") {
        ctx.beginPath(); ctx.arc(u.x, u.y, u.r, 0, Math.PI * 2);
        ctx.fillStyle = u.team === 0 ? "#2563eb" : "#dc2626"; ctx.fill();
        ctx.strokeStyle = "#111827"; ctx.lineWidth = 2; ctx.stroke();
        drawHpBar(u.x, u.y - u.r - 10, 28, 4, u.hp / u.maxHp, u.team);
      } else if (u.kind === "HERO") {
        // Team & Buff rings
        ctx.beginPath(); ctx.arc(u.x, u.y + 14, 24, 0, Math.PI * 2);
        ctx.strokeStyle = u.isPlayer ? "#fde047" : (u.team === 0 ? "#38bdf8" : "#f87171"); ctx.lineWidth = 3; ctx.stroke();
        if (u.blueBuff > 0) { ctx.beginPath(); ctx.arc(u.x, u.y + 14, 29, 0, Math.PI * 2); ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2; ctx.stroke(); }
        if (u.redBuff > 0) { ctx.beginPath(); ctx.arc(u.x, u.y + 14, 33, 0, Math.PI * 2); ctx.strokeStyle = "#fb923c"; ctx.lineWidth = 2; ctx.stroke(); }
        if (u.baronBuff > 0) { ctx.beginPath(); ctx.arc(u.x, u.y + 14, 37, 0, Math.PI * 2); ctx.strokeStyle = "#c084fc"; ctx.lineWidth = 2.5; ctx.stroke(); }

        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.globalAlpha = u.status.stealth > 0 ? 0.45 : 1;
        const flip = u.fx < -0.1 ? -1 : 1;
        ctx.translate(u.x, u.y);
        ctx.scale(flip, 1);
        const sheet = getAnimSheet(u.heroId);
        if (sheet && sheet.complete && sheet.naturalWidth >= 512) {
          const fps = u.animState >= 1 ? 8 : 4;
          const colFrame = Math.floor(u.animTimer * fps) % 4;
          ctx.drawImage(sheet, colFrame * 128, u.animState * 128, 128, 128, -32, -42, 64, 64);
        } else {
          const img = getHeroImg(u.heroId);
          const bob = -Math.abs(Math.sin(u.walkBob)) * 5;
          if (img.complete && img.naturalWidth > 0) ctx.drawImage(img, -32, -42 + bob, 64, 64);
        }
        ctx.restore();

        if (u.recalling) {
          ctx.beginPath(); ctx.arc(u.x, u.y + 14, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - u.recallTimer / 4));
          ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 4; ctx.stroke();
        }
        drawHpBar(u.x, u.y - 54, 58, 7, u.hp / u.maxHp, u.team, u.shield / u.maxHp);
        ctx.fillStyle = "#fff"; ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
        ctx.fillText(`Lv${u.level} ${u.data.cn_name}`, u.x, u.y - 60);
      }
    });

    // Projectiles
    match.projectiles.forEach((p) => {
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.min(16, Math.max(6, p.r * 0.45)), 0, Math.PI * 2);
      ctx.fillStyle = p.col || "#fff"; ctx.fill();
      ctx.strokeStyle = "#111827"; ctx.lineWidth = 2; ctx.stroke();
    });

    // Tactical Pings
    match.pings.forEach((p) => {
      const a = 1 - p.age / 2.8;
      const r = 22 + ((p.age * 110) % 75);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = p.col; ctx.globalAlpha = a; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.fillStyle = p.col; ctx.font = "bold 14px sans-serif"; ctx.textAlign = "center";
      ctx.fillText(p.label, p.x, p.y - 24);
      ctx.globalAlpha = 1;
    });

    // Floating Damage / Heal Texts
    match.floats.forEach((f) => {
      ctx.globalAlpha = Math.max(0, 1 - f.age / 0.85);
      ctx.fillStyle = f.color; ctx.font = "bold 13px sans-serif"; ctx.textAlign = "center";
      ctx.fillText(f.text, f.x, f.y);
      ctx.globalAlpha = 1;
    });

    ctx.restore();
    renderMinimap();
    updateHud();
  }

  function renderMinimap() {
    const c = match.cfg;
    mctx.fillStyle = "#0b131d"; mctx.fillRect(0, 0, 160, 160);
    const sx = 160 / c.w, sy = 160 / c.h;

    match.monsters.forEach((jm) => {
      if (!jm.alive) return;
      mctx.fillStyle = jm.monsterKind === "BARON" ? "#c084fc" : jm.monsterKind === "DRAKE" ? "#34d399" : jm.monsterKind === "BLUE_BUFF" ? "#38bdf8" : "#fb923c";
      mctx.beginPath(); mctx.arc(jm.x * sx, jm.y * sy, jm.monsterKind === "BARON" || jm.monsterKind === "DRAKE" ? 4.5 : 3, 0, Math.PI * 2); mctx.fill();
    });
    match.towers.forEach((t) => {
      if (!t.alive) return;
      mctx.fillStyle = t.team === 0 ? "#38bdf8" : "#f87171";
      mctx.fillRect(t.x * sx - 3, t.y * sy - 3, 6, 6);
    });
    match.heroes.forEach((h) => {
      if (!h.alive) return;
      mctx.fillStyle = h.isPlayer ? "#fde047" : (h.team === 0 ? "#4ade80" : "#ef4444");
      mctx.beginPath(); mctx.arc(h.x * sx, h.y * sy, h.isPlayer ? 4.5 : 3.2, 0, Math.PI * 2); mctx.fill();
    });
    match.pings.forEach((p) => {
      mctx.strokeStyle = p.col; mctx.lineWidth = 2;
      mctx.beginPath(); mctx.arc(p.x * sx, p.y * sy, 4 + ((p.age * 16) % 10), 0, Math.PI * 2); mctx.stroke();
    });
  }

  function updateHud() {
    const p = match.player;
    const mins = String(Math.floor(match.elapsed / 60)).padStart(2, "0");
    const secs = String(Math.floor(match.elapsed % 60)).padStart(2, "0");
    document.getElementById("blue-kills").textContent = match.blueKills;
    document.getElementById("red-kills").textContent = match.redKills;
    document.getElementById("match-clock").textContent = `${mins}:${secs}`;
    document.getElementById("hud-kda").textContent = `Lv.${p.level} | ${p.kills}/${p.deaths}/${p.assists} | CS ${p.cs} | 龍魂x${p.drakeStacks}`;

    document.getElementById("hp-fill").style.width = `${(p.hp / p.maxHp) * 100}%`;
    document.getElementById("hp-text").textContent = p.alive ? `${Math.round(p.hp)} / ${Math.round(p.maxHp)}` : `復活倒數 ${p.respawnTimer.toFixed(1)}s`;
    document.getElementById("mp-fill").style.width = p.resMax > 0 ? `${(p.res / p.resMax) * 100}%` : "100%";

    const buffs = `${p.blueBuff > 0 ? " [藍Buff]" : ""}${p.redBuff > 0 ? " [紅Buff]" : ""}${p.baronBuff > 0 ? " [巴龍]" : ""}`;
    document.getElementById("hud-stats-line").textContent = `💰 ${Math.round(p.gold)}G | 裝備 ${p.items.length}/6 | AD ${Math.round(p.ad)} / AP ${Math.round(p.ap)}${buffs}`;

    for (let i = 1; i <= 4; i++) {
      const btn = document.getElementById(`sk-${i}`);
      const cd = p.cds[i];
      if (i === 4 && p.level < 6) {
        btn.classList.add("on-cd"); btn.querySelector(".sname").textContent = "Lv.6";
      } else if (cd > 0) {
        btn.classList.add("on-cd"); btn.querySelector(".sname").textContent = `${cd.toFixed(1)}s`;
      } else {
        btn.classList.remove("on-cd"); btn.querySelector(".sname").textContent = p.data.skills[i].name.slice(0, 4);
      }
    }
    const smBtn = document.getElementById("sk-smite");
    if (p.smiteCd > 0) { smBtn.classList.add("on-cd"); smBtn.querySelector(".sname").textContent = `${p.smiteCd.toFixed(1)}s`; }
    else { smBtn.classList.remove("on-cd"); smBtn.querySelector(".sname").textContent = "⚡重擊"; }
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    render();
    rafId = requestAnimationFrame(loop);
  }

  // ==================== CONTROLS & INPUTS ====================
  function renderShop() {
    if (!match) return;
    document.getElementById("shop-gold").textContent = `目前金幣：${Math.round(match.player.gold)}G（已裝備 ${match.player.items.length}/6）`;
    const grid = document.getElementById("shop-grid");
    grid.innerHTML = "";
    ITEMS.forEach((it) => {
      const b = document.createElement("button");
      b.className = "shop-item";
      b.innerHTML = `<div class="it-name">[${it.category}] ${it.cn_name} — ${it.cost}G</div><div class="it-desc">${it.desc}</div>`;
      b.style.opacity = match.player.gold >= it.cost ? "1" : "0.5";
      b.onclick = () => buyItem(match.player, it.id);
      grid.appendChild(b);
    });
  }

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("mousemove", (e) => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (match) { mouse.worldX = mouse.x - canvas.width / 2 + match.camX; mouse.worldY = mouse.y - canvas.height / 2 + match.camY; }
  });
  canvas.addEventListener("mousedown", (e) => {
    if (!match || !match.player.alive) return;
    const wx = e.clientX - canvas.width / 2 + match.camX;
    const wy = e.clientY - canvas.height / 2 + match.camY;
    if (e.button === 2 || (!isMobileMode && e.button === 0)) {
      let tgt = getNearestEnemy(match.player.team, wx, wy, 72) || getNearestJungle(wx, wy, 72);
      if (tgt) { match.player.atkTarget = tgt; match.player.moveTarget = null; }
      else {
        match.player.atkTarget = null;
        match.player.moveTarget = { x: clamp(wx, match.cfg.minX, match.cfg.maxX), y: clamp(wy, match.cfg.minY, match.cfg.maxY) };
        match.clickPings.push({ x: wx, y: wy, age: 0 });
      }
    }
  });

  function smartAimPos(idx) {
    const p = match.player;
    if (!isMobileMode && (mouse.x !== 0 || mouse.y !== 0)) {
      return { x: mouse.x - canvas.width / 2 + match.camX, y: mouse.y - canvas.height / 2 + match.camY };
    }
    const tgt = getNearestEnemy(p.team, p.x, p.y, 620) || getNearestJungle(p.x, p.y, 520);
    return tgt ? { x: tgt.x, y: tgt.y } : { x: p.x + p.fx * 320, y: p.y + p.fy * 320 };
  }

  window.addEventListener("keydown", (e) => {
    keysDown.add(e.code);
    if (!match || elGame.style.display === "none") return;
    const p = match.player;
    const aim = smartAimPos(1);
    if (e.code === "KeyQ") castSkill(p, 1, aim.x, aim.y);
    else if (e.code === "KeyW") castSkill(p, 2, aim.x, aim.y);
    else if (e.code === "KeyE") castSkill(p, 3, aim.x, aim.y);
    else if (e.code === "KeyR") castSkill(p, 4, aim.x, aim.y);
    else if (e.code === "KeyF") castSmite(p);
    else if (e.code === "KeyB") {
      if (match.cfg.mode === "ARAM") addFloatText(p.x, p.y, "ARAM禁止回城!", "#f87171");
      else { p.recalling = true; p.recallTimer = 4; p.moveTarget = null; p.atkTarget = null; }
    } else if (e.code === "KeyP") {
      const m = document.getElementById("shop-modal");
      m.style.display = m.style.display === "flex" ? "none" : "flex";
      renderShop();
    } else if (e.code === "KeyG") window.gameApi.ping("ATTACK", aim.x, aim.y);
    else if (e.code === "KeyV") window.gameApi.ping("RETREAT", aim.x, aim.y);
    else if (e.code === "KeyZ") window.gameApi.ping("MISSING", aim.x, aim.y);
    else if (e.code === "KeyC") window.gameApi.ping("OMW", aim.x, aim.y);
    else if (e.code === "Space") { match.camX = p.x; match.camY = p.y; }
  });
  window.addEventListener("keyup", (e) => keysDown.delete(e.code));

  for (let i = 1; i <= 4; i++) {
    document.getElementById(`sk-${i}`).onclick = () => {
      if (!match) return;
      const aim = smartAimPos(i);
      castSkill(match.player, i, aim.x, aim.y);
    };
  }
  document.getElementById("sk-smite").onclick = () => match && castSmite(match.player);
  document.getElementById("sk-recall").onclick = () => {
    if (!match) return;
    if (match.cfg.mode === "ARAM") addFloatText(match.player.x, match.player.y, "ARAM禁止回城!", "#f87171");
    else { match.player.recalling = true; match.player.recallTimer = 4; match.player.moveTarget = null; }
  };
  document.getElementById("btn-shop").onclick = () => { document.getElementById("shop-modal").style.display = "flex"; renderShop(); };
  document.getElementById("btn-close-shop").onclick = () => { document.getElementById("shop-modal").style.display = "none"; };
  document.getElementById("btn-toggle-ctrl").onclick = () => {
    isMobileMode = !isMobileMode;
    document.getElementById("mobile-controls").style.display = isMobileMode ? "block" : "none";
  };
  document.getElementById("btn-exit").onclick = () => window.gameApi.returnToLobby();
  document.getElementById("btn-start-match").onclick = startMatch;

  // Virtual Joystick Touch / Drag
  const joyBase = document.getElementById("joy-base");
  const joyKnob = document.getElementById("joy-knob");
  let joyActive = false;
  function updateJoy(clientX, clientY) {
    const rect = joyBase.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    let dx = clientX - cx, dy = clientY - cy;
    const maxR = 44, d = Math.hypot(dx, dy);
    if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
    joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    joyVec = { x: dx / maxR, y: dy / maxR };
  }
  function resetJoy() { joyActive = false; joyVec = { x: 0, y: 0 }; joyKnob.style.transform = "translate(0,0)"; }
  joyBase.addEventListener("pointerdown", (e) => { joyActive = true; joyBase.setPointerCapture(e.pointerId); updateJoy(e.clientX, e.clientY); });
  joyBase.addEventListener("pointermove", (e) => { if (joyActive) updateJoy(e.clientX, e.clientY); });
  joyBase.addEventListener("pointerup", resetJoy);
  joyBase.addEventListener("pointercancel", resetJoy);

  document.getElementById("mobile-atk-btn").onclick = () => {
    if (!match || !match.player.alive) return;
    const p = match.player;
    const tgt = getNearestEnemy(p.team, p.x, p.y, p.atkRange + 260) || getNearestJungle(p.x, p.y, p.atkRange + 260);
    if (tgt) { p.atkTarget = tgt; p.moveTarget = null; }
  };

  // Minimap click to walk there
  miniCanvas.addEventListener("click", (e) => {
    if (!match || !match.player.alive) return;
    const r = miniCanvas.getBoundingClientRect();
    const wx = ((e.clientX - r.left) / r.width) * match.cfg.w;
    const wy = ((e.clientY - r.top) / r.height) * match.cfg.h;
    match.player.atkTarget = null;
    match.player.moveTarget = { x: clamp(wx, match.cfg.minX, match.cfg.maxX), y: clamp(wy, match.cfg.minY, match.cfg.maxY) };
  });

  window.gameApi = {
    ping(type, x, y) {
      if (!match) return;
      const meta = {
        ATTACK: { label: "⚔️ 進攻！", col: "#f87171", freq: 660 },
        RETREAT: { label: "⚠️ 撤退！", col: "#facc15", freq: 420 },
        MISSING: { label: "❓ 敵人消失！", col: "#38bdf8", freq: 520 },
        OMW: { label: "🏃 正在路上！", col: "#4ade80", freq: 780 },
      }[type];
      match.pings.push({ x: x ?? match.player.x, y: y ?? match.player.y, label: meta.label, col: meta.col, age: 0 });
      playTone(meta.freq, 0.16, 0.08);
      showBanner(`你發出了訊號：${meta.label}`);
    },
    voice(txt) {
      playTone(587, 0.15, 0.07);
      showBanner(`📢 你：${txt}`);
    },
    returnToLobby() {
      if (rafId) cancelAnimationFrame(rafId);
      match = null;
      document.getElementById("end-modal").style.display = "none";
      document.getElementById("shop-modal").style.display = "none";
      elGame.style.display = "none";
      elLobby.style.display = "flex";
    },
  };
})();
