/**
 * 《五行靈域：百將亂鬥》 (WuXing Rift MOBA) — Visual Overhaul Engine v2
 * Renders:
 *  - Studio hand-painted 3-Lane Five-Elements Rift & ARAM Skybridge maps
 *  - 24 real transparent studio pixel-art sprites for ALL Turrets, Nexuses, Minions, Jungle Bosses & Shrines
 *  - All 200 HD Q-chibi heroes + 9 studio flagship 4x4 animated sprite sheets
 *  - Particle FX system (spell trails, impact bursts, slash arcs, rune circles, gold pops)
 *  - Authentic LoL HUD: segmented HP bars, bottom-right terrain minimap with camera viewport box, 6-slot item grid
 */
import { WuXing3DRenderer } from "./renderer3d.js";
import { getHeroPortraitDataURL, getSkillIconDataURL } from "./pixelRig.js";
import { getItemIconDataURL } from "./itemIcons.js";

(async function () {
  const FLAGSHIP_ANIM_IDS = new Set([1, 26, 51, 76, 101, 126, 151, 176, 200]);

  const [heroesRes, factionsRes, itemsRes] = await Promise.all([
    fetch("godot_project/data/heroes.json").then((r) => r.json()),
    fetch("godot_project/data/factions.json").then((r) => r.json()),
    fetch("godot_project/data/items.json").then((r) => r.json()),
  ]);

  const HEROES = heroesRes.heroes;
  const HERO_BY_ID = new Map(HEROES.map((h) => [h.id, h]));
  const FACTIONS = factionsRes.factions;
  const ITEMS = itemsRes.items;
  const ITEM_BY_ID = new Map(ITEMS.map((it) => [it.id, it]));
  const BUILDS_INTO = new Map();
  ITEMS.forEach((it) => {
    (it.builds_from || []).forEach((depId) => {
      if (!BUILDS_INTO.has(depId)) BUILDS_INTO.set(depId, []);
      if (!BUILDS_INTO.get(depId).includes(it.id)) BUILDS_INTO.get(depId).push(it.id);
    });
  });

  // Minimap overhead textures (all 200 heroes, minions & bosses now render via crisp procedural pixelRig.js!)
  function loadImg(src) {
    const im = new Image();
    im.src = src;
    return im;
  }

  const MAP_IMAGES = {
    THREE_LANE: loadImg("godot_project/assets/maps/map_3lane_rift.jpg"),
    ARAM: loadImg("godot_project/assets/maps/map_aram_bridge.jpg"),
  };

  // Lazy fallback sprites only touched if WebGL is unavailable
  const WORLD_SPRITES = {};
  const spriteCache = new Map();
  function getHeroImg(id) {
    const h = HERO_BY_ID.get(id);
    if (!spriteCache.has(id)) spriteCache.set(id, loadImg(h ? getHeroPortraitDataURL(h) : ""));
    return spriteCache.get(id);
  }
  function getAnimSheet() { return null; }

  let audioCtx = null;
  function playTone(freq = 540, dur = 0.16, vol = 0.07) {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(vol, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + dur);
    } catch (_) {}
  }

  // ==================== HOME SCREEN & PRE-MATCH STAGING LOBBY UI ====================
  let selectedMode = "THREE_LANE";
  let selectedHeroId = 1;
  let selectedSkillTab = 4; // Default preview to R Ultimate!
  let aramRerolls = 2;
  let aramBench = [];
  let stagedBlueAllies = [];
  let stagedRedEnemies = [];

  const elHome = document.getElementById("home-screen");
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
    opt.value = f.id; opt.textContent = f.cn_name; elFac.appendChild(opt);
  });

  const ITEM_CAT_LABELS = {
    START: "起始裝", BOOTS: "鞋子", AD: "物攻", AP: "法強", TANK: "防禦", SUPPORT: "輔助", JUNGLE: "打野",
  };
  const ITEM_STAT_META = {
    ad: ["物攻", ""], ap: ["法強", ""], hp: ["生命", ""], mana: ["魔力", ""],
    armor: ["物防", ""], mr: ["魔防", ""], ms: ["跑速", ""],
    as_pct: ["攻速", "%", 100], crit: ["暴擊", "%", 100], lifesteal: ["吸血", "%", 100],
    cdr: ["冷卻縮減", "%", 100], armor_pen: ["物穿", "%", 100], magic_pen: ["法穿", "%", 100],
    tenacity: ["韌性", "%", 100], hp_regen: ["回血", "/s"], mana_regen: ["回魔", "/s"],
    gold_per_10: ["跳錢", "/10s"],
  };
  const SKILL_PATTERN_CN = {
    skillshot: "直線彈道", hook_pull: "鉤爪拉回", global_strike: "遠距貫穿",
    homing: "鎖定追蹤", cone: "扇形斬擊", aoe_circle: "指定範圍", aoe_self: "自身周圍",
    zone: "持續領域", summon_turret: "召喚法陣", dash: "方向突進", dash_target: "鎖定突襲",
    buff_self: "自身強化", ally_support: "友軍支援", channel_beam: "多道光束", on_hit_stack: "普攻被動",
  };
  const EFFECT_CN = {
    slow: "緩速", stun: "暈眩", knockup: "擊飛", knockback: "擊退", root: "定身",
    silence: "沉默", pull: "牽引", burn: "灼燒", poison: "劇毒", bleed: "流血",
    shield: "護盾", heal: "治療", lifesteal: "吸血", ms_buff: "加速", as_buff: "攻速提升",
    stealth: "潛行", invuln: "無敵", armor_shred: "破甲", mr_shred: "破魔", execute: "斬殺",
  };

  function formatItemStatsHTML(stats) {
    if (!stats) return "";
    return Object.entries(stats).map(([k, v]) => {
      const m = ITEM_STAT_META[k];
      if (!m || !v) return "";
      const val = m[2] ? Math.round(v * m[2]) : v;
      return `<span class="tag-pill tag-stat">${m[0]} +${val}${m[1]}</span>`;
    }).join("");
  }

  function formatSkillMetaHTML(sk, heroEntity) {
    const dtMap = {
      PHYS: ["物理傷害", "tag-phys"],
      MAGIC: ["法術傷害", "tag-magic"],
      TRUE: ["真實傷害", "tag-true"],
      NONE: ["增益/輔助", "tag-supp"],
    };
    const [dtLabel, dtCls] = dtMap[sk.damage_type || "NONE"] || dtMap.NONE;
    const pat = SKILL_PATTERN_CN[sk.pattern] || "技能";
    const rangeTxt = sk.dash_distance > 0 ? `突進 ${sk.dash_distance}` : (sk.range > 0 ? `射程 ${sk.range}` : (sk.radius > 0 ? `半徑 ${sk.radius}` : ""));
    const resType = heroEntity ? heroEntity.data.stats.resource_type : "MANA";
    const resCn = resType === "ENERGY" ? "能量" : resType === "RAGE" ? "怒氣" : "魔力";
    const effCd = sk.cooldown > 0 ? (heroEntity ? Math.max(1.0, sk.cooldown * (1 - heroEntity.cdr)) : sk.cooldown) : 0;

    let dmgParts = [];
    if (sk.damage_type !== "NONE" && (sk.base_damage > 0 || sk.ad_ratio > 0 || sk.ap_ratio > 0)) {
      const lvl = heroEntity ? heroEntity.level : 1;
      const baseAtLvl = Math.round((sk.base_damage || 80) * (1 + 0.055 * (lvl - 1)));
      const adVal = heroEntity ? Math.round(heroEntity.ad * (sk.ad_ratio || 0)) : 0;
      const apVal = heroEntity ? Math.round(heroEntity.ap * (sk.ap_ratio || 0)) : 0;
      const total = baseAtLvl + adVal + apVal;
      const ratios = [];
      if (sk.ad_ratio > 0) ratios.push(`${Math.round(sk.ad_ratio * 100)}%物攻`);
      if (sk.ap_ratio > 0) ratios.push(`${Math.round(sk.ap_ratio * 100)}%法強`);
      const ratioStr = ratios.length ? ` + ${ratios.join(" + ")}` : "";
      dmgParts.push(heroEntity ? `預估傷害 ${total}（基礎${baseAtLvl}${ratioStr}）` : `基礎 ${sk.base_damage || 80}${ratioStr}`);
    }
    if (sk.shield_amount > 0) dmgParts.push(`護盾 +${Math.round(sk.shield_amount + (heroEntity ? heroEntity.ap * 0.3 : 0))}`);
    if (sk.heal_amount > 0) dmgParts.push(`治療 +${Math.round(sk.heal_amount + (heroEntity ? heroEntity.ap * 0.4 : 0))}`);
    if (sk.effect && EFFECT_CN[sk.effect]) {
      dmgParts.push(`效果：${EFFECT_CN[sk.effect]}${sk.cc_duration > 0 ? ` ${sk.cc_duration}s` : ""}`);
    }

    const pills = [
      `<span class="tag-pill ${dtCls}">${dtLabel}</span>`,
      `<span class="tag-pill tag-meta">${pat}${rangeTxt ? "・" + rangeTxt : ""}</span>`,
      effCd > 0 ? `<span class="tag-pill tag-meta">CD ${effCd.toFixed(1)}s</span>` : `<span class="tag-pill tag-meta">被動常駐</span>`,
      sk.cost > 0 ? `<span class="tag-pill tag-magic">消耗 ${sk.cost} ${resCn}</span>` : `<span class="tag-pill tag-meta">無消耗</span>`,
    ].join("");
    return { pills, nums: dmgParts.join(" ｜ ") };
  }

  function renderHeroSkillPreview(h) {
    const tabsEl = document.getElementById("det-skill-tabs");
    const prevEl = document.getElementById("det-skill-preview");
    if (!tabsEl || !prevEl) return;
    tabsEl.innerHTML = "";
    const labels = ["P 被動", "Q 一技", "W 二技", "E 三技", "R 大招"];
    h.skills.forEach((sk, idx) => {
      const btn = document.createElement("button");
      btn.className = "det-sk-tab" + (idx === selectedSkillTab ? " active" : "");
      btn.innerHTML = `<img src="${getSkillIconDataURL(sk, h.faction, idx)}" alt="${sk.name}" /><span>${labels[idx]}</span>`;
      btn.onclick = () => { selectedSkillTab = idx; renderHeroSkillPreview(h); };
      tabsEl.appendChild(btn);
    });
    const sk = h.skills[selectedSkillTab] || h.skills[0];
    const m = formatSkillMetaHTML(sk, null);
    prevEl.innerHTML = `
      <div style="margin-bottom:3px;"><b style="color:#fef08a;font-size:12px;">[${labels[selectedSkillTab]}] ${sk.name}</b> ${m.pills}</div>
      ${m.nums ? `<div style="color:#bae6fd;font-size:10px;font-weight:700;margin-bottom:3px;">${m.nums}</div>` : ""}
      <div style="color:#cbd5e1;font-size:11px;">${sk.description}</div>
    `;
  }

  function showHeroDetails(id) {
    const h = HERO_BY_ID.get(id) || HEROES[0];
    document.getElementById("det-img").src = getHeroPortraitDataURL(h);
    document.getElementById("det-title").textContent = `#${String(h.id).padStart(3, "0")} ${h.title}・${h.cn_name}`;
    document.getElementById("det-meta").textContent = `${h.faction_cn} ｜ ${h.role_cn} ｜ ${h.range_type === "MELEE" ? "近戰" : "遠程"}（射程 ${h.stats.attack_range}）`;
    document.getElementById("det-lore").textContent = h.lore;

    const barsEl = document.getElementById("det-stat-bars");
    if (barsEl) {
      const hpPct = Math.min(100, Math.round((h.stats.hp / 760) * 100));
      const atkPct = Math.min(100, Math.round(((h.stats.ad + (h.stats.ap || 0) * 0.4) / 88) * 100));
      const msPct = Math.min(100, Math.round(((h.stats.move_speed - 310) / 55) * 100));
      barsEl.innerHTML = `
        <div class="det-sbar"><div class="det-sbar-top"><span>生命</span><b>${h.stats.hp}</b></div><div class="det-sbar-track"><div class="det-sbar-fill" style="width:${hpPct}%;background:#22c55e;"></div></div></div>
        <div class="det-sbar"><div class="det-sbar-top"><span>攻勢</span><b>${h.stats.ad}</b></div><div class="det-sbar-track"><div class="det-sbar-fill" style="width:${atkPct}%;background:#f97316;"></div></div></div>
        <div class="det-sbar"><div class="det-sbar-top"><span>機動</span><b>${h.stats.move_speed}</b></div><div class="det-sbar-track"><div class="det-sbar-fill" style="width:${Math.max(25, msPct)}%;background:#38bdf8;"></div></div></div>
      `;
    }
    renderHeroSkillPreview(h);
  }

  let heroPageLimit = 40;
  function renderHeroGrid(resetLimit = false) {
    if (resetLimit) heroPageLimit = 40;
    const fVal = elFac.value, rVal = elRole.value, q = elSearch.value.trim().toLowerCase();
    elGrid.innerHTML = "";
    const filtered = HEROES.filter((h) => {
      if (fVal !== "ALL" && h.faction !== fVal) return false;
      if (rVal !== "ALL" && h.role !== rVal) return false;
      if (q && !`${h.id} ${h.cn_name} ${h.title} ${h.en_name} ${h.faction_cn}`.toLowerCase().includes(q)) return false;
      return true;
    });
    if (fVal === "ALL" && rVal === "ALL" && !q) {
      filtered.sort((a, b) => (FLAGSHIP_ANIM_IDS.has(b.id) ? 1 : 0) - (FLAGSHIP_ANIM_IDS.has(a.id) ? 1 : 0) || a.id - b.id);
    }
    const visible = filtered.slice(0, heroPageLimit);
    const frag = document.createDocumentFragment();
    visible.forEach((h) => {
      const card = document.createElement("div");
      card.className = "hero-card" + (h.id === selectedHeroId ? " selected" : "");
      card.innerHTML = `
        <img class="pix-art" src="${getHeroPortraitDataURL(h)}" alt="${h.cn_name}" />
        <div class="hname">${String(h.id).padStart(3, "0")} ${h.cn_name}</div>
        <div class="hrole">${h.role_cn}</div>
        ${FLAGSHIP_ANIM_IDS.has(h.id) ? '<span class="badge-anim">★主打</span>' : ""}
      `;
      card.onclick = () => {
        showHeroDetails(h.id);
        if (selectedMode !== "ARAM") {
          selectedHeroId = h.id;
          renderHeroGrid(false);
          ensureStagedTeamsValid();
          renderDraftMatchup();
        }
      };
      frag.appendChild(card);
    });
    if (filtered.length > visible.length) {
      const more = document.createElement("button");
      more.style.gridColumn = "1 / -1";
      more.style.padding = "10px";
      more.textContent = `載入更多英雄（已顯示 ${visible.length} / ${filtered.length}，共 200 位全收錄）`;
      more.onclick = () => { heroPageLimit += 40; renderHeroGrid(false); };
      frag.appendChild(more);
    }
    elGrid.appendChild(frag);
  }

  function rollRandomHero(excludeSet) {
    const avail = HEROES.filter((h) => !excludeSet.has(h.id));
    return avail[Math.floor(Math.random() * avail.length)].id;
  }

  function rollStagedTeams() {
    const used = new Set([selectedHeroId]);
    const preferred = [1, 26, 51, 76, 101, 126, 151, 176, 200].filter((id) => !used.has(id));
    const pick = (n) => {
      const arr = [];
      for (let i = 0; i < n; i++) {
        const id = (preferred.length && Math.random() < 0.72) ? preferred.shift() : rollRandomHero(used);
        used.add(id);
        arr.push(id);
      }
      return arr;
    };
    stagedBlueAllies = pick(4);
    stagedRedEnemies = pick(5);
    renderDraftMatchup();
  }

  function ensureStagedTeamsValid() {
    if (stagedBlueAllies.length !== 4 || stagedRedEnemies.length !== 5) { rollStagedTeams(); return; }
    const used = new Set([selectedHeroId, ...stagedBlueAllies, ...stagedRedEnemies]);
    stagedBlueAllies = stagedBlueAllies.map((id) => id === selectedHeroId ? rollRandomHero(used) : id);
    stagedRedEnemies = stagedRedEnemies.map((id) => id === selectedHeroId ? rollRandomHero(used) : id);
  }

  function renderDraftMatchup() {
    const bRow = document.getElementById("draft-blue-row");
    const rRow = document.getElementById("draft-red-row");
    if (!bRow || !rRow) return;
    const mkSlot = (hid, cls, tipPrefix) => {
      const h = HERO_BY_ID.get(hid) || HEROES[0];
      return `<div class="draft-slot ${cls}" title="${tipPrefix}${h.cn_name} (${h.role_cn})"><img src="${getHeroPortraitDataURL(h)}" alt="${h.cn_name}" /></div>`;
    };
    bRow.innerHTML = [selectedHeroId, ...stagedBlueAllies].map((hid, idx) => mkSlot(hid, idx === 0 ? "me" : "", idx === 0 ? "【你】" : "藍方隊友：")).join("");
    rRow.innerHTML = stagedRedEnemies.map((hid) => mkSlot(hid, "red", "紅方對手：")).join("");
  }

  function renderAramBench() {
    elAramBench.innerHTML = "";
    aramBench.forEach((hid) => {
      const h = HERO_BY_ID.get(hid);
      const b = document.createElement("button");
      b.style.cssText = "font-size:10px;padding:3px 7px;display:inline-flex;align-items:center;gap:4px;";
      b.innerHTML = `<img src="${getHeroPortraitDataURL(h)}" style="width:16px;height:16px;image-rendering:pixelated;border-radius:3px;" /><span>換回 ${h.cn_name}</span>`;
      b.onclick = () => {
        const prev = selectedHeroId;
        aramBench = aramBench.filter((x) => x !== hid); aramBench.push(prev);
        selectedHeroId = hid; showHeroDetails(hid); renderAramBench(); renderHeroGrid();
        ensureStagedTeamsValid(); renderDraftMatchup();
      };
      elAramBench.appendChild(b);
    });
  }

  function syncModeUI() {
    document.getElementById("btn-mode-3lane").className = selectedMode === "THREE_LANE" ? "primary" : "";
    document.getElementById("btn-mode-aram").className = selectedMode === "ARAM" ? "aram-btn" : "";
    const hm3 = document.getElementById("home-mode-3lane");
    const hma = document.getElementById("home-mode-aram");
    if (hm3) hm3.className = "mode-card" + (selectedMode === "THREE_LANE" ? " active-3lane" : "");
    if (hma) hma.className = "mode-card" + (selectedMode === "ARAM" ? " active-aram" : "");
    const badge = document.getElementById("lobby-mode-badge");
    if (badge) {
      badge.className = "lobby-mode-pill" + (selectedMode === "ARAM" ? " aram" : "");
      badge.textContent = selectedMode === "ARAM" ? "🌉 仙境天橋・ARAM 單中" : "⚔️ 五行峽谷・5v5 標準三路";
    }
    elAramBar.style.display = selectedMode === "ARAM" ? "flex" : "none";
  }

  function setMode(mode) {
    selectedMode = mode;
    syncModeUI();
    if (mode === "ARAM") {
      aramRerolls = 2; aramBench = [];
      selectedHeroId = rollRandomHero(new Set());
      elRerollBtn.textContent = `🎲 ARAM 重骰（剩餘 ${aramRerolls} 次）`;
      renderAramBench(); showHeroDetails(selectedHeroId);
    }
    rollStagedTeams();
    renderHeroGrid();
  }

  // Stage 1 Home Screen Flagship Showcase Strip (5 iconic Eastern heroes!)
  const HOME_SHOWCASE_IDS = [1, 26, 76, 176, 200];
  function renderHomeShowcase() {
    const strip = document.getElementById("home-showcase-strip");
    if (!strip) return;
    strip.innerHTML = "";
    HOME_SHOWCASE_IDS.forEach((hid) => {
      const h = HERO_BY_ID.get(hid);
      if (!h) return;
      const btn = document.createElement("button");
      btn.className = "home-show-ava" + (hid === selectedHeroId ? " active" : "");
      btn.title = `${h.title}・${h.cn_name}`;
      btn.innerHTML = `<img src="${getHeroPortraitDataURL(h)}" alt="${h.cn_name}" />`;
      btn.onclick = () => {
        selectedHeroId = hid;
        renderHomeShowcase();
        showHeroDetails(hid);
        ensureStagedTeamsValid();
        renderDraftMatchup();
      };
      strip.appendChild(btn);
    });
    const cur = HERO_BY_ID.get(selectedHeroId) || HEROES[0];
    const nEl = document.getElementById("home-show-name");
    const mEl = document.getElementById("home-show-meta");
    if (nEl) nEl.textContent = `${cur.title}・${cur.cn_name}`;
    if (mEl) mEl.textContent = `${cur.faction_cn} ｜ ${cur.role_cn} ｜ 大招：${cur.skills[4]?.name || ""}`;
  }

  document.getElementById("home-mode-3lane")?.addEventListener("click", () => { selectedMode = "THREE_LANE"; syncModeUI(); });
  document.getElementById("home-mode-aram")?.addEventListener("click", () => { selectedMode = "ARAM"; syncModeUI(); });
  document.querySelectorAll("#home-diff-pills .diff-pill").forEach((pill) => {
    pill.onclick = () => {
      document.querySelectorAll("#home-diff-pills .diff-pill").forEach((p) => p.classList.toggle("active", p === pill));
      document.getElementById("sel-diff").value = pill.dataset.diff;
    };
  });
  document.getElementById("sel-diff").addEventListener("change", (e) => {
    document.querySelectorAll("#home-diff-pills .diff-pill").forEach((p) => p.classList.toggle("active", p.dataset.diff === e.target.value));
  });
  document.getElementById("btn-enter-lobby")?.addEventListener("click", () => {
    playTone(620, 0.12, 0.06);
    if (selectedMode === "ARAM") setMode("ARAM");
    else { syncModeUI(); rollStagedTeams(); showHeroDetails(selectedHeroId); renderHeroGrid(); }
    if (elHome) elHome.style.display = "none";
    elLobby.style.display = "flex";
  });
  document.getElementById("btn-back-home")?.addEventListener("click", () => {
    elLobby.style.display = "none";
    if (elHome) elHome.style.display = "flex";
    renderHomeShowcase();
  });
  document.getElementById("btn-reroll-teams")?.addEventListener("click", () => { playTone(540, 0.08, 0.05); rollStagedTeams(); });
  document.getElementById("btn-lock-start")?.addEventListener("click", () => startMatch());

  document.getElementById("btn-mode-3lane").onclick = () => setMode("THREE_LANE");
  document.getElementById("btn-mode-aram").onclick = () => setMode("ARAM");
  elRerollBtn.onclick = () => {
    if (aramRerolls <= 0) return;
    aramRerolls--; aramBench.push(selectedHeroId);
    selectedHeroId = rollRandomHero(new Set([selectedHeroId, ...aramBench]));
    elRerollBtn.textContent = `🎲 ARAM 重骰（剩餘 ${aramRerolls} 次）`;
    showHeroDetails(selectedHeroId); renderAramBench(); renderHeroGrid();
    ensureStagedTeamsValid(); renderDraftMatchup();
  };
  elFac.onchange = renderHeroGrid;
  elRole.onchange = renderHeroGrid;
  elSearch.oninput = renderHeroGrid;
  syncModeUI();
  renderHomeShowcase();
  rollStagedTeams();
  showHeroDetails(selectedHeroId);
  renderHeroGrid();

  // ==================== REAL-TIME 3D + 2D HUD MOBA ENGINE ====================
  const webglCanvas = document.getElementById("webgl-canvas");
  const renderer3d = new WuXing3DRenderer(webglCanvas);
  renderer3d.preloadModels();
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const miniCanvas = document.getElementById("minimap-canvas");
  const mctx = miniCanvas.getContext("2d");

  function detectMobileDefault() {
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    return coarse || ("ontouchstart" in window) || navigator.maxTouchPoints > 0 || window.innerWidth <= 1024;
  }
  let isMobileMode = detectMobileDefault();
  function syncMobileModeUI() {
    document.body.classList.toggle("mobile-mode", isMobileMode);
    const btnCtrl = document.getElementById("btn-toggle-ctrl");
    if (btnCtrl) btnCtrl.textContent = isMobileMode ? "⌨️ 切換鍵鼠模式" : "📱 切換手機雙搖桿";
  }
  syncMobileModeUI();

  let match = null;
  let rafId = null;
  let lastTs = 0;
  let hudTickAccum = 0;
  let miniTickAccum = 0;
  let canBuyTickAccum = 0;
  let cachedCanBuy = false;

  const keysDown = new Set();
  const mouse = { x: 0, y: 0 };
  let joyVec = { x: 0, y: 0 };
  let mobileAtkMode = null; // null | "HERO" | "MINION" | "TOWER"
  let aimPreview = null;    // { idx, dirX, dirY, range, radius, pattern, cancel, normMag }

  function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    renderer3d.resize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function screenDirToWorld(sx, sy) {
    const yaw = (renderer3d && renderer3d.ready && !renderer3d.failed) ? (renderer3d.cameraYawRad || 0) : 0;
    if (!yaw) return { x: sx, y: sy };
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return { x: sx * c - sy * s, y: sx * s + sy * c };
  }

  function buildMapConfig(mode) {
    if (mode === "ARAM") {
      // Massive 2.2x ARAM Celestial Skybridge (7,920 x 4,455 -> ~21s end-to-end march, wide 14m teamfight deck!)
      const S = 2.2;
      const sc = (p) => ({ x: Math.round(p.x * S), y: Math.round(p.y * S) });
      const mid = [{ x: 420, y: 1012 }, { x: 1120, y: 1012 }, { x: 1800, y: 1012 }, { x: 2480, y: 1012 }, { x: 3180, y: 1012 }].map(sc);
      return {
        mode, worldScale: S, w: Math.round(3600 * S), h: Math.round(2025 * S),
        minX: Math.round(140 * S), maxX: Math.round(3460 * S), minY: Math.round(710 * S), maxY: Math.round(1315 * S),
        blueSpawn: sc({ x: 210, y: 1012 }), redSpawn: sc({ x: 3390, y: 1012 }),
        blueWps: { TOP: mid, MID: mid, BOT: mid, JUNGLE: mid },
        redWps: { TOP: [...mid].reverse(), MID: [...mid].reverse(), BOT: [...mid].reverse(), JUNGLE: [...mid].reverse() },
        towers: [
          { team: 0, ...sc({ x: 420, y: 1012 }), nexus: true,  tier: 4, name: "藍方主堡水晶" },
          { team: 0, ...sc({ x: 820, y: 840 }),  nexus: false, tier: 2, name: "藍方內塔上" },
          { team: 0, ...sc({ x: 820, y: 1185 }), nexus: false, tier: 2, name: "藍方內塔下" },
          { team: 0, ...sc({ x: 1320, y: 1012 }), nexus: false, tier: 1, name: "藍方外塔" },
          { team: 1, ...sc({ x: 3180, y: 1012 }), nexus: true,  tier: 4, name: "紅方主堡水晶" },
          { team: 1, ...sc({ x: 2780, y: 840 }),  nexus: false, tier: 2, name: "紅方內塔上" },
          { team: 1, ...sc({ x: 2780, y: 1185 }), nexus: false, tier: 2, name: "紅方內塔下" },
          { team: 1, ...sc({ x: 2280, y: 1012 }), nexus: false, tier: 1, name: "紅方外塔" },
        ],
        brushes: [
          { id: "ab0", ...sc({ x: 1320, y: 771 }),  r: Math.round(125 * S) },
          { id: "ab1", ...sc({ x: 2280, y: 771 }),  r: Math.round(125 * S) },
          { id: "ab2", ...sc({ x: 1660, y: 1255 }), r: Math.round(125 * S) },
          { id: "ab3", ...sc({ x: 1940, y: 1255 }), r: Math.round(125 * S) },
        ],
        camps: [],
      };
    }

    // Authentic League-of-Legends 2.4x Five-Elements Rift (10,080 x 10,080 -> 5.76x larger playable area + 3 tiers of towers!)
    const S = 2.4;
    const sc = (p) => ({ x: Math.round(p.x * S), y: Math.round(p.y * S) });
    const top = [{ x: 399, y: 3100 }, { x: 399, y: 1512 }, { x: 450, y: 630 }, { x: 750, y: 395 }, { x: 1850, y: 395 }, { x: 3250, y: 420 }, { x: 3612, y: 588 }].map(sc);
    const mid = [{ x: 960, y: 3240 }, { x: 1659, y: 2541 }, { x: 2100, y: 2100 }, { x: 2541, y: 1659 }, { x: 3240, y: 960 }, { x: 3612, y: 588 }].map(sc);
    const bot = [{ x: 1180, y: 3843 }, { x: 2688, y: 3843 }, { x: 3560, y: 3760 }, { x: 3810, y: 3380 }, { x: 3822, y: 2150 }, { x: 3810, y: 1080 }, { x: 3612, y: 588 }].map(sc);
    // Rebalanced LoL / Wild Rift Jungle & Epic Raid Bosses (Baron requires 3-5 late-game heroes; impossible to solo <Lv.10!)
    const rawCamps = [
      { id: "b_blue", kind: "BLUE_BUFF", name: "寒玉白虎(藍Buff)", x: 1092, y: 2352, init: 12,  respawn: 110, hp: 1950,  hpPerMin: 95,  ad: 78,  adPerMin: 5,  armor: 45,  mr: 40, atkRange: 230, atkCd: 1.25, leash: 540, r: 46, gold: 115, xp: 190 },
      { id: "b_red",  kind: "RED_BUFF",  name: "炎陽朱雀(紅Buff)", x: 2142, y: 3108, init: 12,  respawn: 110, hp: 1950,  hpPerMin: 95,  ad: 82,  adPerMin: 5,  armor: 45,  mr: 40, atkRange: 230, atkCd: 1.25, leash: 540, r: 46, gold: 115, xp: 190 },
      { id: "b_wolf", kind: "WOLF",      name: "靈森妖狼",         x: 1638, y: 3276, init: 10,  respawn: 70,  hp: 980,   hpPerMin: 50,  ad: 52,  adPerMin: 3,  armor: 26,  mr: 24, atkRange: 190, atkCd: 1.2,  leash: 500, r: 36, gold: 80,  xp: 130 },
      { id: "r_blue", kind: "BLUE_BUFF", name: "寒玉白虎(藍Buff)", x: 3066, y: 1890, init: 12,  respawn: 110, hp: 1950,  hpPerMin: 95,  ad: 78,  adPerMin: 5,  armor: 45,  mr: 40, atkRange: 230, atkCd: 1.25, leash: 540, r: 46, gold: 115, xp: 190 },
      { id: "r_red",  kind: "RED_BUFF",  name: "炎陽朱雀(紅Buff)", x: 2016, y: 1050, init: 12,  respawn: 110, hp: 1950,  hpPerMin: 95,  ad: 82,  adPerMin: 5,  armor: 45,  mr: 40, atkRange: 230, atkCd: 1.25, leash: 540, r: 46, gold: 115, xp: 190 },
      { id: "r_wolf", kind: "WOLF",      name: "靈森妖狼",         x: 2562, y: 924,  init: 10,  respawn: 70,  hp: 980,   hpPerMin: 50,  ad: 52,  adPerMin: 3,  armor: 26,  mr: 24, atkRange: 190, atkCd: 1.2,  leash: 500, r: 36, gold: 80,  xp: 130 },
      { id: "drake",  kind: "DRAKE",     name: "五行靈龍(小龍)",   x: 2814, y: 2940, init: 90,  respawn: 150, hp: 5200,  hpPerMin: 260, ad: 135, adPerMin: 10, armor: 68,  mr: 58, atkRange: 480, atkCd: 1.25, leash: 620, r: 62, gold: 250, xp: 340, immuneCC: true },
      { id: "baron",  kind: "BARON",     name: "鴻蒙聖獸(巴龍)",   x: 1386, y: 1302, init: 300, respawn: 210, hp: 12000, hpPerMin: 480, ad: 215, adPerMin: 14, armor: 125, mr: 75, atkRange: 760, atkCd: 1.15, leash: 780, r: 74, gold: 450, xp: 600, immuneCC: true },
    ];
    return {
      mode, worldScale: S, w: Math.round(4200 * S), h: Math.round(4200 * S),
      minX: Math.round(160 * S), maxX: Math.round(4040 * S), minY: Math.round(160 * S), maxY: Math.round(4040 * S),
      blueSpawn: sc({ x: 280, y: 3920 }), redSpawn: sc({ x: 3910, y: 330 }),
      blueWps: { TOP: top, MID: mid, BOT: bot, JUNGLE: mid },
      redWps: { TOP: [...top].reverse(), MID: [...mid].reverse(), BOT: [...bot].reverse(), JUNGLE: [...mid].reverse() },
      towers: [
        { team: 0, ...sc({ x: 525, y: 3675 }),  nexus: true,  tier: 4, name: "藍方主堡水晶" },
        { team: 0, ...sc({ x: 399, y: 1512 }),  nexus: false, tier: 1, name: "藍方上路外塔" },
        { team: 0, ...sc({ x: 399, y: 2352 }),  nexus: false, tier: 2, name: "藍方上路內塔" },
        { team: 0, ...sc({ x: 430, y: 3040 }),  nexus: false, tier: 3, name: "藍方上路高地塔" },
        { team: 0, ...sc({ x: 1659, y: 2541 }), nexus: false, tier: 1, name: "藍方中路外塔" },
        { team: 0, ...sc({ x: 1260, y: 2940 }), nexus: false, tier: 2, name: "藍方中路內塔" },
        { team: 0, ...sc({ x: 960, y: 3240 }),  nexus: false, tier: 3, name: "藍方中路高地塔" },
        { team: 0, ...sc({ x: 2688, y: 3843 }), nexus: false, tier: 1, name: "藍方下路外塔" },
        { team: 0, ...sc({ x: 1820, y: 3843 }), nexus: false, tier: 2, name: "藍方下路內塔" },
        { team: 0, ...sc({ x: 1180, y: 3810 }), nexus: false, tier: 3, name: "藍方下路高地塔" },
        { team: 1, ...sc({ x: 3612, y: 588 }),  nexus: true,  tier: 4, name: "紅方主堡水晶" },
        { team: 1, ...sc({ x: 1386, y: 378 }),  nexus: false, tier: 1, name: "紅方上路外塔" },
        { team: 1, ...sc({ x: 2250, y: 399 }),  nexus: false, tier: 2, name: "紅方上路內塔" },
        { team: 1, ...sc({ x: 2960, y: 420 }),  nexus: false, tier: 3, name: "紅方上路高地塔" },
        { team: 1, ...sc({ x: 2541, y: 1659 }), nexus: false, tier: 1, name: "紅方中路外塔" },
        { team: 1, ...sc({ x: 2920, y: 1280 }), nexus: false, tier: 2, name: "紅方中路內塔" },
        { team: 1, ...sc({ x: 3220, y: 980 }),  nexus: false, tier: 3, name: "紅方中路高地塔" },
        { team: 1, ...sc({ x: 3822, y: 2688 }), nexus: false, tier: 1, name: "紅方下路外塔" },
        { team: 1, ...sc({ x: 3822, y: 1820 }), nexus: false, tier: 2, name: "紅方下路內塔" },
        { team: 1, ...sc({ x: 3790, y: 1180 }), nexus: false, tier: 3, name: "紅方下路高地塔" },
      ],
      brushes: [
        { id: "b0", ...sc({ x: 1690, y: 1910 }), r: Math.round(135 * S) },
        { id: "b1", ...sc({ x: 2510, y: 2290 }), r: Math.round(135 * S) },
        { id: "b2", ...sc({ x: 600,  y: 1020 }), r: Math.round(145 * S) },
        { id: "b3", ...sc({ x: 3180, y: 3600 }), r: Math.round(145 * S) },
        { id: "b4", ...sc({ x: 1480, y: 3620 }), r: Math.round(145 * S) },
        { id: "b5", ...sc({ x: 3620, y: 1480 }), r: Math.round(145 * S) },
      ],
      camps: rawCamps.map((c) => ({ ...c, ...sc(c) })),
    };
  }

  function createHeroEntity(slot, team, heroId, isPlayer, spawn, lane) {
    const data = HERO_BY_ID.get(heroId) || HEROES[0];
    const isAram = selectedMode === "ARAM";
    const h = {
      kind: "HERO", slot, team, heroId, data, isPlayer, isAI: !isPlayer, lane,
      x: spawn.x, y: spawn.y, spawnX: spawn.x, spawnY: spawn.y, r: 28,
      fx: team === 0 ? 1 : -1, fy: 0,
      alive: true, level: isAram ? 3 : 1, xp: 0, gold: isAram ? 1400 : 500, totalGold: isAram ? 1400 : 500,
      kills: 0, deaths: 0, assists: 0, cs: 0, dmgToHeroes: 0, dmgTaken: 0, healingDone: 0,
      lastCombatTime: -99, lowHpWait: 0,
      items: [], cds: [0, 0, 0, 0, 0], smiteCd: 0, atkCd: 0,
      blueBuff: 0, redBuff: 0, baronBuff: 0, drakeStacks: 0,
      shield: 0, shieldTimer: 0, status: {},
      inBrush: null, brushRevealTimer: 0, stealthed: false, hiddenFromEnemy: false,
      moveTarget: null, atkTarget: null, recalling: false, recallTimer: 0, respawnTimer: 0,
      animState: 0, animTimer: 0, animLock: 0, walkBob: 0, hitFlash: 0,
      aiThink: Math.random() * 0.3, retreatTimer: 0, wpIdx: 0,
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
    const st = h.data.stats, dl = h.level - 1;
    const b = { hp: 0, ad: 0, ap: 0, armor: 0, mr: 0, ms: 0, as_pct: 0, crit: 0, lifesteal: 0, armor_pen: 0, magic_pen: 0, cdr: 0, mana: 0, hp_regen: 0, mana_regen: 0 };
    h.items.forEach((it) => { for (const [k, v] of Object.entries(it.stats || {})) b[k] = (b[k] || 0) + v; });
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
    el.textContent = text; el.style.opacity = "1"; bannerTimer = 3.4;
  }

  function addFloatText(x, y, text, color) {
    match.floats.push({ x: x + (Math.random() - 0.5) * 26, y: y - 48, text, color, age: 0 });
  }

  function spawnParticles(x, y, col, count = 10, speed = 150) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.8);
      match.particles.push({
        x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 35,
        r: 2.5 + Math.random() * 3.5, col, age: 0, dur: 0.35 + Math.random() * 0.3,
      });
    }
  }

  function applyStatus(u, type, dur) {
    if (!u.alive || u.kind === "TOWER" || u.kind === "NEXUS" || !type || type === "NONE") return;
    if (u.immuneCC && ["stun", "knockup", "root", "silence", "slow"].includes(type)) return;
    u.status[type] = Math.max(u.status[type] || 0, dur || 1.6);
  }

  function damageUnit(u, raw, dmgType, attacker, isCrit = false) {
    if (!u.alive || raw <= 0) return 0;
    if (u.status && u.status.invuln > 0) return 0;

    // Anti-kite range shield on Epic Bosses (prevents ranged free-hitting Baron/Drake outside pit!)
    if (u.kind === "JUNGLE" && (u.monsterKind === "BARON" || u.monsterKind === "DRAKE") && attacker && attacker.kind === "HERO") {
      const maxHitDist = u.monsterKind === "BARON" ? 780 : 540;
      if (dist(u, attacker) > maxHitDist) {
        addFloatText(u.x, u.y - 20, "超出巢穴無效!", "#94a3b8");
        return 0;
      }
    }

    let dmg = raw;
    if (dmgType === "PHYS") {
      const arm = Math.max(0, (u.armor || 0) * (u.status?.armor_shred > 0 ? 0.72 : 1) * (1 - (attacker?.armorPen || 0)));
      dmg = raw * (100 / (100 + arm));
    } else if (dmgType === "MAGIC") {
      const mr = Math.max(0, (u.mr || 0) * (u.status?.mr_shred > 0 ? 0.72 : 1) * (1 - (attacker?.magicPen || 0)));
      dmg = raw * (100 / (100 + mr));
    }

    // Baron's Gaze Solo Mitigation: soloing Baron deals 45% reduced damage (requires team effort!)
    if (u.kind === "JUNGLE" && u.monsterKind === "BARON" && attacker && attacker.kind === "HERO" && dmgType !== "TRUE") {
      const nearbyFighters = match.heroes.filter((h) => h.alive && h.team === attacker.team && dist(h, u) <= 860).length;
      if (nearbyFighters <= 1) dmg *= 0.55;
      else if (nearbyFighters === 2) dmg *= 0.78;
    }

    // Tower Backdoor Protection: 65% damage reduction when no enemy minions are nearby
    if ((u.kind === "TOWER" || u.kind === "NEXUS") && attacker && attacker.kind === "HERO") {
      const hasMinions = match.minions.some((m) => m.alive && m.team !== u.team && dist(m, u) <= 520);
      if (!hasMinions) dmg *= 0.35;
    }

    dmg = Math.max(1, dmg);
    u.hitFlash = 1;
    if (u.kind === "JUNGLE" && attacker && attacker.alive) u.aggroTarget = attacker;

    if (u.kind === "HERO") {
      u.dmgTaken = (u.dmgTaken || 0) + dmg;
      u.lastCombatTime = match.elapsed;
    }
    if (attacker && attacker.kind === "HERO") {
      attacker.lastCombatTime = match.elapsed;
    }
    if (u.kind === "HERO" && attacker && attacker.kind === "HERO" && attacker.team !== u.team) {
      attacker.dmgToHeroes += dmg;
      match.towers.forEach((t) => {
        if (t.alive && !t.nexus && t.team === u.team && dist(t, attacker) <= 430) {
          t.aggroHero = attacker;
          t.aggroTimer = 3.0;
          // Authentic LoL rule: damaging an allied hero IMMEDIATELY switches turret lock onto attacker!
          if (t.target !== attacker) {
            t.target = attacker;
            if (attacker.isPlayer) addFloatText(attacker.x, attacker.y - 34, "⚠️ 遭防禦塔鎖定!", "#f87171");
          }
        }
      });
    }

    let rem = dmg;
    if (u.shield > 0) { const abs = Math.min(u.shield, rem); u.shield -= abs; rem -= abs; }
    u.hp = Math.max(0, u.hp - rem);
    const col = isCrit ? "#fbbf24" : (dmgType === "PHYS" ? "#ff7b72" : (dmgType === "MAGIC" ? "#79c0ff" : "#ffffff"));
    if (isCrit) {
      addFloatText(u.x, u.y - 12, `💥暴擊 -${Math.round(dmg)}!`, "#fde047");
      spawnParticles(u.x, u.y - 16, "#facc15", 12, 185);
    } else if (dmg >= 14) {
      addFloatText(u.x, u.y, `-${Math.round(dmg)}`, col);
    }
    spawnParticles(u.x, u.y - 16, col, dmg >= 90 ? 10 : 4, 130);
    if (u.hp <= 0) handleUnitDeath(u, attacker);
    return dmg;
  }

  function grantGold(h, amt) {
    if (!h || amt <= 0) return;
    h.gold += amt;
    h.totalGold = (h.totalGold || 0) + amt;
  }

  function healUnit(u, amt, healer = null) {
    if (!u.alive || amt <= 0) return 0;
    const prev = u.hp;
    u.hp = Math.min(u.maxHp, u.hp + amt);
    const gained = u.hp - prev;
    if (gained > 0) {
      const credit = (healer && healer.kind === "HERO") ? healer : (u.kind === "HERO" ? u : null);
      if (credit) credit.healingDone = (credit.healingDone || 0) + gained;
    }
    if (gained >= 8) {
      addFloatText(u.x, u.y, `+${Math.round(gained)}`, "#4ade80");
      spawnParticles(u.x, u.y - 12, "#4ade80", 6, 90);
    }
    return gained;
  }

  function gainXp(h, amt) {
    if (h.level >= 18) return;
    h.xp += amt;
    let need = 180 + (h.level - 1) * 95;
    while (h.xp >= need && h.level < 18) {
      h.xp -= need; h.level++; recalcHeroStats(h, false);
      addFloatText(h.x, h.y, `✨ 升級 Lv.${h.level}!`, "#fde047");
      spawnParticles(h.x, h.y - 10, "#fde047", 16, 190);
      match.zones.push({ kind: "LEVELUP", x: h.x, y: h.y, r: 105, age: 0, dur: 1.05, col: "#facc15" });
      if (h.isPlayer) playTone(780, 0.16, 0.07);
      need = 180 + (h.level - 1) * 95;
    }
  }

  function handleUnitDeath(u, killer) {
    if (!u.alive) return;
    u.alive = false;
    spawnParticles(u.x, u.y - 12, u.team === 0 ? "#38bdf8" : "#f87171", 16, 180);

    if (u.kind === "MINION") {
      if (killer && killer.kind === "HERO") {
        grantGold(killer, u.gold); killer.cs++;
        if (killer.isPlayer) addFloatText(u.x, u.y - 14, `+${u.gold}G`, "#facc15");
      }
      match.heroes.forEach((h) => { if (h.alive && h.team !== u.team && dist(h, u) <= 680) gainXp(h, u.xp); });
    } else if (u.kind === "JUNGLE") {
      u.campRef.timer = u.campRef.respawn;
      if (killer && killer.kind === "HERO") {
        grantGold(killer, u.gold); gainXp(killer, u.xp); killer.cs += 4;
        if (u.monsterKind === "BLUE_BUFF") { killer.blueBuff = 110; recalcHeroStats(killer, false); showBanner(`🐯 ${killer.data.cn_name} 獲得藍 Buff！`); }
        else if (u.monsterKind === "RED_BUFF") { killer.redBuff = 110; showBanner(`🔥 ${killer.data.cn_name} 獲得紅 Buff！`); }
        else if (u.monsterKind === "DRAKE") {
          match.heroes.filter((h) => h.team === killer.team).forEach((a) => { a.drakeStacks++; grantGold(a, 200); recalcHeroStats(a, false); });
          showBanner(`🐉 ${killer.team === 0 ? "藍方" : "紅方"} 擊殺五行靈龍！全隊龍魂 +1！`);
          renderer3d?.triggerShake(0.32, 0.28);
        } else if (u.monsterKind === "BARON") {
          match.heroes.filter((h) => h.team === killer.team).forEach((a) => { a.baronBuff = 150; grantGold(a, 300); recalcHeroStats(a, false); });
          showBanner(`👑 ${killer.team === 0 ? "藍方" : "紅方"} 擊殺鴻蒙巴龍聖獸！全隊獲得史詩強化！`);
          renderer3d?.triggerShake(0.42, 0.34);
        }
      }
    } else if (u.kind === "HERO") {
      u.deaths++; u.respawnTimer = clamp((6 + u.level * 1.3) * (match.cfg.mode === "ARAM" ? 0.72 : 1), 5, 28);
      u.recalling = false; u.moveTarget = null; u.atkTarget = null; u.retreatTimer = 0;
      if (u.team === 1) match.blueKills++; else match.redKills++;
      const kName = killer?.kind === "HERO" ? killer.data.cn_name : (killer?.kind === "JUNGLE" ? killer.name : "防禦塔");
      if (killer?.kind === "HERO") { killer.kills++; grantGold(killer, 300); gainXp(killer, 160); }
      match.heroes.forEach((h) => {
        if (h.alive && h.team !== u.team && h !== killer && dist(h, u) <= 750) { h.assists++; grantGold(h, 150); gainXp(h, 90); }
      });
      if (u.isPlayer || killer?.isPlayer || dist(u, match.player) < 1000) renderer3d?.triggerShake(0.34, 0.25);
      showBanner(`⚔️ ${kName} 擊殺了 ${u.data.cn_name}！`);
      playTone(320, 0.2, 0.08);
    } else if (u.kind === "TOWER" || u.kind === "NEXUS") {
      spawnParticles(u.x, u.y - 30, "#facc15", 32, 260);
      renderer3d?.triggerShake(0.38, 0.30);
      if (u.nexus) {
        match.running = false;
        showEndMatchReport(u.team === 1);
      } else {
        match.heroes.filter((h) => h.team !== u.team).forEach((h) => { grantGold(h, 250); });
        showBanner(`🏯 ${u.name} 已被摧毀！全隊獲得 250 金幣！`);
        playTone(240, 0.28, 0.09);
      }
    }
  }

  function isHeroVisibleToTeam(h, viewerTeam) {
    if (!h || !h.alive) return false;
    if (h.team === viewerTeam) return true;
    const hasSkillStealth = !!(h.status && h.status.stealth > 0);
    const inHiddenBrush = !!(h.inBrush && (h.brushRevealTimer || 0) <= 0);
    if (!hasSkillStealth && !inHiddenBrush) return true;

    // True-sight / brush-sharing check by viewer team heroes, minions, or towers
    for (const ally of match.heroes) {
      if (!ally.alive || ally.team !== viewerTeam) continue;
      if (hasSkillStealth && dist(ally, h) <= 210) return true;
      if (!hasSkillStealth && inHiddenBrush && (ally.inBrush === h.inBrush || dist(ally, h) <= 220)) return true;
    }
    for (const t of match.towers) {
      if (t.alive && t.team === viewerTeam && dist(t, h) <= 440) return true;
    }
    if (!hasSkillStealth && inHiddenBrush) {
      const br = (match.cfg.brushes || []).find((b) => b.id === h.inBrush);
      if (br) {
        for (const m of match.minions) {
          if (m.alive && m.team === viewerTeam && Math.hypot(m.x - br.x, m.y - br.y) <= br.r + 30) return true;
        }
      }
    }
    return false;
  }

  function getEnemyUnitsInRadius(myTeam, x, y, radius, includeJungle = true, ignoreStealth = false) {
    const out = [];
    const check = (u) => { if (u.alive && Math.hypot(u.x - x, u.y - y) <= radius + (u.r || 20)) out.push(u); };
    match.heroes.forEach((h) => {
      if (h.team !== myTeam && (ignoreStealth || isHeroVisibleToTeam(h, myTeam))) check(h);
    });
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

  function castSkill(h, idx, aimX, aimY) {
    if (!h.alive || idx < 1 || idx > 4) return false;
    if (h.status.stun > 0 || h.status.knockup > 0 || h.status.silence > 0) return false;
    if (idx === 4 && h.level < 6) return false;
    if (h.cds[idx] > 0) return false;
    const sk = h.data.skills[idx];
    const cost = sk.cost || 0;
    if ((h.data.stats.resource_type === "MANA" || h.data.stats.resource_type === "ENERGY") && h.res < cost) return false;

    const dx = aimX - h.x, dy = aimY - h.y, dLen = Math.hypot(dx, dy);
    const dirX = dLen > 1 ? dx / dLen : h.fx, dirY = dLen > 1 ? dy / dLen : h.fy;
    h.fx = dirX; h.fy = dirY;
    const sRange = sk.range || 500, sRad = sk.radius || 140;
    const cx = h.x + dirX * Math.min(dLen, Math.max(sRange, 100));
    const cy = h.y + dirY * Math.min(dLen, Math.max(sRange, 100));
    const raw = (sk.damage_type === "NONE") ? 0 : ((sk.base_damage || 80) * (1 + 0.055 * (h.level - 1)) + h.ad * (sk.ad_ratio || 0) + h.ap * (sk.ap_ratio || 0));
    const col = sk.vfx_color || "#38bdf8", eff = sk.effect || "", ccDur = sk.cc_duration || 1.4;

    spawnParticles(h.x, h.y - 12, col, 8, 120);

    switch (sk.pattern) {
      case "skillshot":
      case "hook_pull":
      case "global_strike":
        match.projectiles.push({
          caster: h, team: h.team, x: h.x, y: h.y - 12, dx: dirX, dy: dirY,
          speed: sk.projectile_speed || 980, maxRange: sRange, traveled: 0,
          r: Math.max(26, sRad * 0.65), raw, dmgType: sk.damage_type, eff, ccDur,
          pierce: sk.pattern === "global_strike" || idx === 4, isHook: sk.pattern === "hook_pull", col, hitSet: new Set(), trail: [],
        });
        break;
      case "homing": {
        let targets = getEnemyUnitsInRadius(h.team, cx, cy, 300);
        if (!targets.length) targets = getEnemyUnitsInRadius(h.team, h.x, h.y, sRange);
        if (!targets.length) return false;
        targets.slice(0, idx === 4 ? 3 : 1).forEach((t) => {
          match.projectiles.push({ caster: h, team: h.team, x: h.x, y: h.y - 14, target: t, speed: 920, r: 20, raw, dmgType: sk.damage_type, eff, ccDur, col, trail: [] });
        });
        break;
      }
      case "cone":
        getEnemyUnitsInRadius(h.team, h.x, h.y, Math.max(sRange, sRad)).forEach((u) => {
          const ux = u.x - h.x, uy = u.y - h.y, ud = Math.hypot(ux, uy) || 1;
          if ((ux / ud) * dirX + (uy / ud) * dirY >= 0.35 || ud < 95) {
            damageUnit(u, raw, sk.damage_type, h);
            applyStatus(u, eff, ccDur);
            if (eff === "knockback" && !u.immuneCC) { u.x += dirX * 100; u.y += dirY * 100; }
          }
        });
        match.zones.push({ kind: "SLASH", x: h.x, y: h.y - 10, ang: Math.atan2(dirY, dirX), r: Math.max(120, sRad * 0.9), age: 0, dur: 0.28, col });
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
          if (eff === "pull" && !u.immuneCC) { u.x += (h.x - u.x) * 0.55; u.y += (h.y - u.y) * 0.55; }
        });
        if (eff === "shield") { h.shield = Math.max(h.shield, sk.shield_amount || 140); h.shieldTimer = 3.5; }
        if (eff === "heal" || eff === "lifesteal") healUnit(h, sk.heal_amount || 130);
        match.zones.push({ kind: "RING", x: h.x, y: h.y, r: sRad, age: 0, dur: 0.34, col });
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
        spawnParticles(h.x, h.y - 10, col, 10, 140);
        h.x = clamp(h.x + dirX * distD, match.cfg.minX, match.cfg.maxX);
        h.y = clamp(h.y + dirY * distD, match.cfg.minY, match.cfg.maxY);
        if (raw > 0) getEnemyUnitsInRadius(h.team, h.x, h.y, Math.max(105, sRad)).forEach((u) => { damageUnit(u, raw, sk.damage_type, h); applyStatus(u, eff, ccDur); });
        if (eff === "shield") { h.shield = Math.max(h.shield, sk.shield_amount || 130); h.shieldTimer = 3; }
        if (["stealth", "ms_buff", "as_buff", "invuln"].includes(eff)) applyStatus(h, eff, 2.5);
        match.zones.push({ kind: "RING", x: h.x, y: h.y, r: 90, age: 0, dur: 0.25, col });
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
        match.zones.push({ kind: "RING", x: h.x, y: h.y, r: 85, age: 0, dur: 0.32, col });
        break;
      case "ally_support": {
        const allies = idx === 4
          ? match.heroes.filter((a) => a.alive && a.team === h.team)
          : match.heroes.filter((a) => a.alive && a.team === h.team && Math.hypot(a.x - cx, a.y - cy) <= Math.max(240, sRad));
        if (!allies.length) allies.push(h);
        allies.forEach((a) => {
          if (eff === "heal" || sk.heal_amount > 0) healUnit(a, Math.max(110, (sk.heal_amount || 120) + h.ap * 0.4), h);
          if (eff === "shield" || sk.shield_amount > 0) { a.shield = Math.max(a.shield, Math.max(110, (sk.shield_amount || 120) + h.ap * 0.3)); a.shieldTimer = 3.5; }
          if (["ms_buff", "as_buff", "invuln", "stealth"].includes(eff)) applyStatus(a, eff, 3.0);
        });
        match.zones.push({ kind: "RING", x: cx, y: cy, r: sRad, age: 0, dur: 0.38, col });
        break;
      }
      case "channel_beam":
        [-0.12, 0, 0.12].forEach((ang) => {
          const c = Math.cos(ang), s = Math.sin(ang);
          match.projectiles.push({
            caster: h, team: h.team, x: h.x, y: h.y - 12,
            dx: dirX * c - dirY * s, dy: dirX * s + dirY * c,
            speed: 1180, maxRange: sRange, traveled: 0, r: 34, raw: raw * 0.48,
            dmgType: sk.damage_type, eff, ccDur, pierce: true, col, hitSet: new Set(), trail: [],
          });
        });
        break;
    }

    if (h.data.stats.resource_type === "MANA" || h.data.stats.resource_type === "ENERGY") h.res = Math.max(0, h.res - cost);
    h.cds[idx] = Math.max(1.0, (sk.cooldown || 6) * (1 - h.cdr));
    h.recalling = false;
    h.animState = 3; h.animTimer = 0; h.animLock = 0.44;
    if (sk.damage_type !== "NONE" && eff !== "stealth") h.brushRevealTimer = 2.2;
    if (idx === 4) {
      const ultAtTarget = ["aoe_circle", "zone", "summon_turret", "ally_support"].includes(sk.pattern);
      match.zones.push({
        kind: "ULT_SPEC", faction: h.data.faction, heroId: h.heroId,
        x: ultAtTarget ? cx : h.x, y: ultAtTarget ? cy : h.y,
        r: Math.max(195, sRad * 1.15), age: 0, dur: 1.35, col,
      });
      spawnParticles(ultAtTarget ? cx : h.x, ultAtTarget ? cy : h.y, col, 22, 240);
      addFloatText(h.x, h.y - 24, `✨【大招】${sk.name}！`, "#fde047");
      if (h.isPlayer) showBanner(`⚡ 絕學解放！${h.data.cn_name} 施展【${sk.name}】！`);
      if (h.isPlayer || dist(h, match.player) < 950) renderer3d?.triggerShake(0.32, 0.25);
    } else {
      addFloatText(h.x, h.y - 16, sk.name, "#fde68a");
    }
    if (h.isPlayer) playTone(idx === 4 ? 740 : 520, idx === 4 ? 0.22 : 0.14, idx === 4 ? 0.08 : 0.06);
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
    const dmg = 420 + h.level * 40 + (hasJ ? 180 : 0);
    h.smiteCd = 28; h.animState = 3; h.animTimer = 0; h.animLock = 0.35;
    damageUnit(tgt, dmg, "TRUE", h);
    healUnit(h, 85 + h.maxHp * 0.06);
    match.zones.push({ kind: "LIGHTNING", x: tgt.x, y: tgt.y, age: 0, dur: 0.35, col: "#fde047" });
    addFloatText(tgt.x, tgt.y - 24, `⚡重擊 -${Math.round(dmg)}`, "#fde047");
    if (h.isPlayer) playTone(880, 0.18, 0.08);
    return true;
  }

  function getCraftingPlan(h, itemId) {
    const it = ITEM_BY_ID.get(itemId);
    if (!it) return null;
    const used = new Set();
    const ownedIndices = [];
    const ownedNames = [];
    let discount = 0;

    function collect(id) {
      const node = ITEM_BY_ID.get(id);
      if (!node || !node.builds_from || !node.builds_from.length) return;
      for (const depId of node.builds_from) {
        let found = -1;
        for (let i = 0; i < h.items.length; i++) {
          if (!used.has(i) && h.items[i].id === depId) { found = i; break; }
        }
        if (found !== -1) {
          used.add(found);
          ownedIndices.push(found);
          ownedNames.push(h.items[found].cn_name);
          discount += h.items[found].cost;
        } else {
          collect(depId);
        }
      }
    }
    collect(itemId);

    const effectiveCost = Math.max(0, it.cost - discount);
    const canFit = (h.items.length - ownedIndices.length + 1) <= 6;
    return { item: it, ownedIndices, ownedNames, discount, effectiveCost, canFit };
  }

  function buyItem(h, itemId) {
    const plan = getCraftingPlan(h, itemId);
    if (!plan || !plan.canFit) return false;
    const shopR = 420 * (match.cfg.worldScale || 1);
    const atBase = !h.alive || Math.hypot(h.x - h.spawnX, h.y - h.spawnY) < shopR;
    if (!atBase) {
      if (h.isPlayer) showBanner("🛒 請回城到基地溫泉附近（或復活期間）購買裝備！");
      return false;
    }
    if (h.gold < plan.effectiveCost) return false;
    // Consume owned ingredients (highest index first so splice indices stay valid!)
    const toRemove = [...plan.ownedIndices].sort((a, b) => b - a);
    toRemove.forEach((idx) => h.items.splice(idx, 1));
    h.gold -= plan.effectiveCost;
    h.items.push(plan.item);
    recalcHeroStats(h, false);
    const verb = toRemove.length > 0 ? "⚡ 合成" : "購買";
    addFloatText(h.x, h.y, `${verb} ${plan.item.cn_name}`, toRemove.length > 0 ? "#4ade80" : "#fde047");
    if (h.isPlayer) {
      playTone(toRemove.length > 0 ? 820 : 660, 0.14, 0.07);
      renderShop();
    }
    return true;
  }

  function startMatch() {
    const cfg = buildMapConfig(selectedMode);
    const diff = document.getElementById("sel-diff").value;
    const aiInterval = diff === "EASY" ? 0.55 : (diff === "MASTER" ? 0.14 : 0.28);

    ensureStagedTeamsValid();
    const blueIds = [selectedHeroId, ...stagedBlueAllies];
    const redIds = [...stagedRedEnemies];
    const lanes = selectedMode === "ARAM" ? ["MID", "MID", "MID", "MID", "MID"] : ["MID", "JUNGLE", "TOP", "BOT", "BOT"];

    const heroes = [];
    for (let i = 0; i < 5; i++) {
      heroes.push(createHeroEntity(i, 0, blueIds[i], i === 0, { x: cfg.blueSpawn.x + (i - 2) * 56, y: cfg.blueSpawn.y + (i % 2) * 44 - 22 }, lanes[i]));
    }
    for (let i = 0; i < 5; i++) {
      heroes.push(createHeroEntity(i + 5, 1, redIds[i], false, { x: cfg.redSpawn.x + (i - 2) * 56, y: cfg.redSpawn.y + (i % 2) * 44 - 22 }, lanes[i]));
    }

    const towers = cfg.towers.map((t) => {
      const tier = t.tier || (t.nexus ? 4 : 1);
      const hp = t.nexus ? 6500 : (tier === 3 ? 4900 : tier === 2 ? 4400 : 3800);
      const ad = t.nexus ? 0 : (tier === 3 ? 225 : tier === 2 ? 205 : 185);
      return {
        kind: t.nexus ? "NEXUS" : "TOWER", team: t.team, x: t.x, y: t.y, nexus: t.nexus, tier, name: t.name,
        r: t.nexus ? 64 : 44, maxHp: hp, hp,
        armor: 75, mr: 75, ad, alive: true, fireCd: 0, aggroHero: null, aggroTimer: 0, target: null,
        heatTarget: null, heatStacks: 0, hitFlash: 0,
      };
    });

    const camps = cfg.camps.map((c) => ({ ...c, timer: c.init, active: null }));

    // Start player marching down the wide Mid Lane / ARAM Skybridge!
    const ws = cfg.worldScale || 1.0;
    if (selectedMode === "THREE_LANE") {
      heroes[0].x = Math.round(1420 * ws); heroes[0].y = Math.round(2780 * ws);
    } else {
      heroes[0].x = Math.round(1180 * ws); heroes[0].y = Math.round(1012 * ws);
    }

    match = {
      cfg, running: true, elapsed: 0, blueKills: 0, redKills: 0, aiInterval,
      heroes, player: heroes[0], towers, minions: [], monsters: [], camps,
      projectiles: [], zones: [], particles: [], floats: [], pings: [], clickPings: [],
      waveTimer: 1.0, waveNum: 0, goldTick: 0, relicTimer: 18,
      camX: heroes[0].x, camY: heroes[0].y,
    };

    document.getElementById("hud-portrait").src = getHeroPortraitDataURL(match.player.data);
    for (let i = 1; i <= 4; i++) {
      const sk = match.player.data.skills[i];
      const iconUrl = getSkillIconDataURL(sk, match.player.data.faction, i);
      const costTxt = (sk.cost > 0 && (match.player.data.stats.resource_type === "MANA" || match.player.data.stats.resource_type === "ENERGY")) ? String(sk.cost) : "";
      const btn = document.getElementById(`sk-${i}`);
      if (btn) {
        btn.style.backgroundImage = `linear-gradient(180deg, rgba(10,18,28,0.18), rgba(6,12,20,0.78)), url('${iconUrl}')`;
        btn.style.backgroundSize = "cover, 44px 44px";
        btn.style.backgroundPosition = "center, center 3px";
        btn.style.backgroundRepeat = "no-repeat";
        btn.querySelector(".sname").textContent = sk.name.slice(0, 4);
        const cEl = btn.querySelector(".sk-cost");
        if (cEl) { cEl.textContent = costTxt; cEl.style.display = costTxt ? "block" : "none"; }
        btn.removeAttribute("title");
      }
      const mBtn = document.getElementById(`m-sk-${i}`);
      if (mBtn) {
        mBtn.style.backgroundImage = `radial-gradient(circle, rgba(10,18,28,0.12), rgba(6,12,20,0.78)), url('${iconUrl}')`;
        mBtn.querySelector(".m-sname").textContent = sk.name.slice(0, 3);
        const mcEl = mBtn.querySelector(".m-cost");
        if (mcEl) { mcEl.textContent = costTxt; mcEl.style.display = costTxt ? "block" : "none"; }
      }
    }
    mobileAtkMode = null;
    aimPreview = null;
    document.getElementById("aim-cancel-zone")?.classList.remove("visible", "hot");
    document.getElementById("ping-drawer")?.classList.remove("open");
    document.getElementById("menu-drawer")?.classList.remove("open");
    document.getElementById("info-modal").style.display = "none";
    document.getElementById("skill-hover-tip").style.display = "none";
    syncMobileModeUI();
    document.getElementById("end-modal").style.display = "none";
    if (elHome) elHome.style.display = "none";
    elLobby.style.display = "none";
    elGame.style.display = "block";
    renderer3d.resize(window.innerWidth, window.innerHeight);
    renderer3d.loadMatchArena(match);
    selectedShopItemId = null;
    hudTickAccum = 99;
    miniTickAccum = 99;
    canBuyTickAccum = 99;
    showBanner(selectedMode === "ARAM" ? "🌉 仙境天橋 ARAM 開戰！" : "⚔️ 五行峽谷開戰！全軍出擊！");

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
        types.forEach((mt, idx) => {
          match.minions.push({
            kind: "MINION", team, mtype: mt, wps, wpIdx: 0,
            x: wps[0].x + (Math.random() - 0.5) * 52, y: wps[0].y + (Math.random() - 0.5) * 52,
            fx: team === 0 ? 1 : -1, r: mt === "CANNON" ? 24 : 18,
            maxHp: (mt === "CANNON" ? 700 : mt === "MELEE" ? 380 : 250) * sf,
            hp: (mt === "CANNON" ? 700 : mt === "MELEE" ? 380 : 250) * sf,
            ad: (mt === "CANNON" ? 45 : mt === "RANGED" ? 28 : 20) * sf,
            atkRange: mt === "MELEE" ? 76 : 245, gold: mt === "CANNON" ? 60 : mt === "MELEE" ? 21 : 15,
            xp: mt === "CANNON" ? 85 : 38, alive: true, atkCd: 0, target: null, status: {}, hitFlash: 0, bob: idx,
          });
        });
      }
    }
  }

  function getEnemyTowerThreatening(team, x, y, pad = 55) {
    return match.towers.find((t) => t.alive && !t.nexus && t.team !== team && Math.hypot(t.x - x, t.y - y) <= 430 + pad) || null;
  }

  function hasMinionTankAtTower(team, t) {
    if (!t || !t.alive) return false;
    let cnt = 0;
    for (const m of match.minions) {
      if (m.alive && m.team === team && dist(m, t) <= 430) cnt++;
      if (cnt >= 2) return true;
    }
    return false;
  }

  function moveTowardsSafePoint(h, sx, sy, stepMax = 300) {
    h.atkTarget = null;
    const dx = sx - h.x, dy = sy - h.y, dl = Math.hypot(dx, dy);
    if (dl <= 75) {
      h.moveTarget = null;
      return true; // arrived at safe point
    }
    const step = Math.min(dl, stepMax);
    h.moveTarget = {
      x: clamp(h.x + (dx / dl) * step, match.cfg.minX, match.cfg.maxX),
      y: clamp(h.y + (dy / dl) * step, match.cfg.minY, match.cfg.maxY),
    };
    return false;
  }

  function getSafeFallbackPoint(h) {
    if (match.cfg.mode === "ARAM") {
      // ARAM fountain does NOT heal: fall back behind frontmost living allied tower (never pace at spawn!)
      let frontAlly = null, bestDist = -1;
      for (const t of match.towers) {
        if (t.alive && t.team === h.team) {
          const dSpawn = Math.hypot(t.x - h.spawnX, t.y - h.spawnY);
          if (dSpawn > bestDist) { bestDist = dSpawn; frontAlly = t; }
        }
      }
      if (frontAlly) {
        const dx = h.spawnX - frontAlly.x, dy = h.spawnY - frontAlly.y, dl = Math.hypot(dx, dy) || 1;
        return {
          x: clamp(frontAlly.x + (dx / dl) * 185, match.cfg.minX, match.cfg.maxX),
          y: clamp(frontAlly.y + (dy / dl) * 185, match.cfg.minY, match.cfg.maxY),
        };
      }
    }
    return { x: h.spawnX, y: h.spawnY };
  }

  function updateAI(h, dt) {
    h.aiShopCd = (h.aiShopCd || 0) - dt;
    const shopR = 420 * (match.cfg.worldScale || 1);
    if (h.aiShopCd <= 0 && (!h.alive || Math.hypot(h.x - h.spawnX, h.y - h.spawnY) < shopR)) {
      h.aiShopCd = 0.9 + Math.random() * 0.4;
      if (h.lane === "JUNGLE" && h.items.length === 0 && h.gold >= 450) {
        buyItem(h, "hunter_knife");
      } else {
        const recCats = getRecommendedCategories(h.data.role);
        const candidates = [];
        for (const it of ITEMS) {
          if (h.items.length > 0 && it.category === "START") continue;
          if (h.lane !== "JUNGLE" && it.category === "JUNGLE") continue;
          if (h.items.some((own) => own.id === it.id && (it.tier >= 3 || it.category === "BOOTS"))) continue;
          const plan = getCraftingPlan(h, it.id);
          if (!plan || !plan.canFit || plan.effectiveCost > h.gold) continue;
          const recBonus = recCats.includes(it.category) ? 900 : 0;
          const upgradeBonus = plan.ownedIndices.length > 0 ? (1400 + plan.discount) : 0;
          const score = it.tier * 600 + it.cost + recBonus + upgradeBonus;
          candidates.push({ id: it.id, score });
        }
        if (candidates.length) {
          candidates.sort((a, b) => b.score - a.score);
          buyItem(h, candidates[0].id);
        }
      }
    }
    if (!h.alive) return;
    if (h.retreatTimer > 0) h.retreatTimer = Math.max(0, h.retreatTimer - dt);

    h.aiThink -= dt;
    if (h.aiThink > 0) return;
    h.aiThink = match.aiInterval;

    const isAram = match.cfg.mode === "ARAM";
    const hpRatio = h.hp / h.maxHp;

    // 1. Tower Danger Check: if targeted by an enemy tower OR inside enemy tower without >=2 allied minions, disengage cleanly!
    const myThreatTower = match.towers.find((t) => t.alive && !t.nexus && t.team !== h.team && dist(h, t) < 485 &&
      (t.target === h || !hasMinionTankAtTower(h.team, t)));
    if (myThreatTower) {
      h.retreatTimer = Math.max(h.retreatTimer, 1.5);
    }
    if (h.retreatTimer > 0) {
      const safe = getSafeFallbackPoint(h);
      moveTowardsSafePoint(h, safe.x, safe.y, 340);
      return;
    }

    // 2. Low-HP Survival Logic (3-Lane recalls/heals cleanly in fountain; ARAM seeks Shrine & NEVER camps AFK under tower!)
    let cautiousLowHp = false;
    if (!isAram) {
      const fountainR = 250 * (match.cfg.worldScale || 1);
      if (Math.hypot(h.x - h.spawnX, h.y - h.spawnY) < fountainR && hpRatio < 0.90) {
        h.atkTarget = null; h.moveTarget = null; h.recalling = false;
        return;
      }
      if (h.recalling) {
        const threatHero = match.heroes.find((e) => e.alive && e.team !== h.team && dist(h, e) < 420);
        if (!threatHero) return;
        h.recalling = false;
        moveTowardsSafePoint(h, h.spawnX, h.spawnY, 340);
        return;
      }
      if (hpRatio < 0.30) {
        const nearbyThreatHeroes = match.heroes.filter((e) => e.alive && e.team !== h.team && dist(h, e) < 520);
        const underTower = !!getEnemyTowerThreatening(h.team, h.x, h.y, 45);
        if (!nearbyThreatHeroes.length && !underTower && Math.hypot(h.x - h.spawnX, h.y - h.spawnY) > 750) {
          h.recalling = true; h.recallTimer = 4; h.moveTarget = null; h.atkTarget = null;
          return;
        }
        moveTowardsSafePoint(h, h.spawnX, h.spawnY, 340);
        return;
      }
    } else {
      if (hpRatio >= 0.38) h.lowHpWait = 0;
      if (hpRatio < 0.55) {
        const shrine = match.zones.find((z) => z.kind === "SHRINE" && dist(h, z) < 1700 && !getEnemyTowerThreatening(h.team, z.x, z.y, 60));
        if (shrine) {
          moveTowardsSafePoint(h, shrine.x, shrine.y, 340);
          return;
        }
      }
      if (hpRatio < 0.25) {
        cautiousLowHp = true;
        // Use own self-heal/shield skill immediately if ready!
        for (let idx = 1; idx <= 3; idx++) {
          const sk = h.data.skills[idx];
          if (sk && (sk.effect === "heal" || sk.effect === "shield" || sk.heal_amount > 0)) {
            if (castSkill(h, idx, h.x, h.y)) break;
          }
        }
        const pressuringHero = match.heroes.find((e) => e.alive && e.team !== h.team && dist(h, e) < 500);
        if (pressuringHero && (h.lowHpWait || 0) < 3.5) {
          h.lowHpWait = (h.lowHpWait || 0) + match.aiInterval;
          const safe = getSafeFallbackPoint(h);
          moveTowardsSafePoint(h, safe.x, safe.y, 300);
          return;
        }
        // Never sit AFK under tower: after brief kite or when safe, advance behind allied wave/frontline to poke & assist!
        h.lowHpWait = (h.lowHpWait || 0) + match.aiInterval;
      }
    }

    // 3. Tower-Safe Target Acquisition (Never dive full-HP enemies hiding under their turret!)
    const rawEnemies = getEnemyUnitsInRadius(h.team, h.x, h.y, cautiousLowHp ? 760 : 660, false);
    const safeEnemies = rawEnemies.filter((u) => {
      const et = getEnemyTowerThreatening(h.team, u.x, u.y, 55);
      if (u.kind === "HERO" && et) {
        // Only dive an enemy hero under tower if guaranteed lethal finish & healthy!
        const lethalFinish = (u.hp <= 190 + h.ad * 1.5) && hpRatio >= 0.65 && et.target !== h;
        return lethalFinish;
      }
      if (u.kind === "TOWER" || u.kind === "NEXUS") {
        return hasMinionTankAtTower(h.team, u) && u.target !== h && !cautiousLowHp;
      }
      if (u.kind === "MINION" && et) {
        const canHitOutside = h.data.range_type === "RANGED" && dist(h, et) > 480;
        return hasMinionTankAtTower(h.team, et) || canHitOutside;
      }
      return true;
    });

    if (safeEnemies.length) {
      safeEnemies.sort((a, b) => {
        const sa = (a.kind === "HERO" ? 260 + (1 - a.hp / a.maxHp) * 260 : (a.kind === "TOWER" ? 190 : 120)) - dist(h, a) * 0.55;
        const sb = (b.kind === "HERO" ? 260 + (1 - b.hp / b.maxHp) * 260 : (b.kind === "TOWER" ? 190 : 120)) - dist(h, b) * 0.55;
        return sb - sa;
      });
      const tgt = safeEnemies[0], d = dist(h, tgt);
      const tgtUnderTower = !!getEnemyTowerThreatening(h.team, tgt.x, tgt.y, 60);
      const order = tgt.kind === "HERO" ? [4, 3, 2, 1] : [1, 2];
      for (const idx of order) {
        const sk = h.data.skills[idx];
        // Never dash straight into an enemy turret or suicide-dash when cautiousLowHp!
        if ((sk.pattern === "dash" || sk.pattern === "dash_target") && (tgtUnderTower || (cautiousLowHp && tgt.hp > 220 + h.ad * 1.4))) continue;
        if (castSkill(h, idx, tgt.x, tgt.y)) break;
      }
      if ((h.data.range_type === "RANGED" || cautiousLowHp) && tgt.kind === "HERO" && d < Math.max(h.atkRange * 0.62, 260)) {
        const dx = h.x - tgt.x, dy = h.y - tgt.y, dl = Math.hypot(dx, dy) || 1;
        h.atkTarget = null;
        h.moveTarget = { x: clamp(h.x + (dx / dl) * 180, match.cfg.minX, match.cfg.maxX), y: clamp(h.y + (dy / dl) * 180, match.cfg.minY, match.cfg.maxY) };
      } else {
        h.atkTarget = tgt;
      }
      return;
    }

    if (h.lane === "JUNGLE" && !isAram) {
      // Never solo-suicide into Baron or under-leveled Drake!
      let bestJm = null, bestD = 2200;
      match.monsters.forEach((jm) => {
        if (!jm.alive) return;
        if (jm.monsterKind === "BARON") {
          const alliesNear = match.heroes.filter((a) => a.alive && a.team === h.team && dist(a, jm) < 950).length;
          if (h.level < 13 || alliesNear < 3) return;
        }
        if (jm.monsterKind === "DRAKE" && h.level < 6) return;
        const d = dist(h, jm);
        if (d < bestD) { bestD = d; bestJm = jm; }
      });
      if (bestJm) {
        const d = dist(h, bestJm);
        if (d < 480 && bestJm.hp <= 420 + h.level * 40 + 180) castSmite(h);
        if (d < 420) { castSkill(h, 1, bestJm.x, bestJm.y); h.atkTarget = bestJm; }
        else { h.atkTarget = null; h.moveTarget = { x: bestJm.x, y: bestJm.y }; }
        return;
      }
    }

    // 4. Wave-Aware Lane March (Hold safely outside untanked enemy turrets waiting for allied minions!)
    const wps = h.team === 0 ? match.cfg.blueWps[h.lane] : match.cfg.redWps[h.lane];
    while (h.wpIdx < wps.length - 1 && dist(h, wps[h.wpIdx]) < 130) h.wpIdx++;
    const nextWp = wps[h.wpIdx];
    const blockingTower = getEnemyTowerThreatening(h.team, h.x, h.y, 175) || getEnemyTowerThreatening(h.team, nextWp.x, nextWp.y, 50);
    if (blockingTower && !hasMinionTankAtTower(h.team, blockingTower)) {
      const dx = h.spawnX - blockingTower.x, dy = h.spawnY - blockingTower.y, dl = Math.hypot(dx, dy) || 1;
      const holdX = clamp(blockingTower.x + (dx / dl) * 585, match.cfg.minX, match.cfg.maxX);
      const holdY = clamp(blockingTower.y + (dy / dl) * 585, match.cfg.minY, match.cfg.maxY);
      moveTowardsSafePoint(h, holdX, holdY, 260);
      return;
    }
    h.atkTarget = null; h.moveTarget = nextWp;
  }

  function acquireMobileAttackTarget(p, mode) {
    const scanR = p.atkRange + 320;
    if (mode === "TOWER") {
      let best = null, bd = scanR + 120;
      match.towers.forEach((t) => { if (t.alive && t.team !== p.team && dist(p, t) < bd) { bd = dist(p, t); best = t; } });
      return best || getNearestEnemy(p.team, p.x, p.y, scanR);
    }
    if (mode === "MINION") {
      let best = null, bestScore = Infinity;
      match.minions.forEach((m) => {
        if (m.alive && m.team !== p.team && dist(p, m) <= scanR) {
          const sc = m.hp + dist(p, m) * 0.5;
          if (sc < bestScore) { bestScore = sc; best = m; }
        }
      });
      if (best) return best;
      const jm = getNearestJungle(p.x, p.y, scanR);
      return jm || getNearestEnemy(p.team, p.x, p.y, scanR);
    }
    // Default "HERO": prioritize lowest-HP enemy hero in range, then jungle/minion/tower
    let bestHero = null, bestHp = Infinity;
    match.heroes.forEach((e) => {
      if (e.alive && e.team !== p.team && dist(p, e) <= scanR && e.hp < bestHp) { bestHp = e.hp; bestHero = e; }
    });
    if (bestHero) return bestHero;
    return getNearestEnemy(p.team, p.x, p.y, scanR) || getNearestJungle(p.x, p.y, scanR);
  }

  function update(dt) {
    if (!match || !match.running) return;
    match.elapsed += dt;
    const mins = match.elapsed / 60;
    if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) document.getElementById("kill-banner").style.opacity = "0"; }

    match.goldTick += dt;
    if (match.goldTick >= 1) {
      match.goldTick -= 1;
      const gps = match.cfg.mode === "ARAM" ? 6 : 3, xps = match.cfg.mode === "ARAM" ? 14 : 5;
      match.heroes.forEach((h) => { grantGold(h, gps); if (h.alive) gainXp(h, xps); });
    }

    match.waveTimer -= dt;
    if (match.waveTimer <= 0) { match.waveTimer = match.cfg.mode === "ARAM" ? 22 : 30; spawnWave(); }

    if (match.cfg.mode === "ARAM") {
      match.relicTimer -= dt;
      if (match.relicTimer <= 0) {
        match.relicTimer = 34;
        const ws = match.cfg.worldScale || 1;
        [1480, 2120].forEach((rx) => match.zones.push({ kind: "SHRINE", team: 0, x: rx * ws, y: 1012 * ws, r: 120, age: 0, dur: 9, tick: 0, raw: 0, dmgType: "NONE", eff: "heal", heal: 260, col: "#4ade80" }));
      }
    }

    match.camps.forEach((c) => {
      if (c.active && c.active.alive) return;
      c.timer -= dt;
      if (c.timer <= 0) {
        const hp = Math.round(c.hp + (c.hpPerMin || 60) * mins);
        const ad = Math.round(c.ad + (c.adPerMin || 4) * mins);
        const m = {
          kind: "JUNGLE", monsterKind: c.kind, name: c.name, campRef: c,
          x: c.x, y: c.y, homeX: c.x, homeY: c.y, r: c.r,
          maxHp: hp, hp, ad, armor: c.armor ?? 35, mr: c.mr ?? 30,
          atkRange: c.atkRange || 200, atkInterval: c.atkCd || 1.25, leash: c.leash || 520,
          immuneCC: !!c.immuneCC, slamCd: 4.0,
          gold: c.gold, xp: c.xp, alive: true, atkCd: 0, aggroTarget: null, status: {}, hitFlash: 0,
        };
        c.active = m; match.monsters.push(m);
        if (c.kind === "DRAKE" || c.kind === "BARON") showBanner(`🐉 ${c.name} 已現身河道巢穴！`);
      }
    });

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
        if (h.respawnTimer <= 0) { h.alive = true; h.x = h.spawnX; h.y = h.spawnY; h.hp = h.maxHp; h.res = h.resMax; h.status = {}; }
        return;
      }

      for (let i = 1; i <= 4; i++) if (h.cds[i] > 0) h.cds[i] = Math.max(0, h.cds[i] - dt);
      if (h.smiteCd > 0) h.smiteCd = Math.max(0, h.smiteCd - dt);
      if (h.atkCd > 0) h.atkCd = Math.max(0, h.atkCd - dt);
      if (h.brushRevealTimer > 0) h.brushRevealTimer = Math.max(0, h.brushRevealTimer - dt);
      if (h.blueBuff > 0) h.blueBuff = Math.max(0, h.blueBuff - dt);
      if (h.redBuff > 0) h.redBuff = Math.max(0, h.redBuff - dt);
      if (h.baronBuff > 0) { h.baronBuff = Math.max(0, h.baronBuff - dt); if (h.baronBuff <= 0) recalcHeroStats(h, false); }
      h.animTimer += dt;
      if (h.animLock > 0) h.animLock = Math.max(0, h.animLock - dt);

      const fountainR = 250 * (match.cfg.worldScale || 1);
      const inFountain = Math.hypot(h.x - h.spawnX, h.y - h.spawnY) < fountainR;
      if (inFountain && match.cfg.mode === "THREE_LANE") {
        h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.16 * dt);
        h.res = Math.min(h.resMax, h.res + h.resMax * 0.22 * dt);
      } else {
        const redRegen = h.redBuff > 0 ? h.maxHp * 0.02 : 0;
        const aramOocRegen = (match.cfg.mode === "ARAM" && (match.elapsed - (h.lastCombatTime || -99)) >= 4.0) ? h.maxHp * 0.024 : 0;
        const prevHp = h.hp;
        h.hp = Math.min(h.maxHp, h.hp + (h.hpRegen + redRegen + aramOocRegen) * dt);
        const bonusHeal = Math.min(h.hp - prevHp, (redRegen + aramOocRegen) * dt);
        if (bonusHeal > 0) h.healingDone = (h.healingDone || 0) + bonusHeal;
        if (h.resMax > 0) h.res = Math.min(h.resMax, h.res + (h.mpRegen + (h.blueBuff > 0 ? 22 : 0)) * dt);
      }

      if (h.recalling) {
        h.recallTimer -= dt;
        if (h.recallTimer <= 0) { h.recalling = false; h.x = h.spawnX; h.y = h.spawnY; addFloatText(h.x, h.y, "回城!", "#38bdf8"); }
        return;
      }

      const rooted = h.status.stun > 0 || h.status.knockup > 0 || h.status.root > 0;
      const spd = rooted ? 0 : h.ms * (h.status.ms_buff > 0 ? 1.3 : 1) * (h.status.slow > 0 ? 0.65 : 1);
      let moved = false, vx = 0, vy = 0;

      if (h.isPlayer) {
        let sx = 0, sy = 0;
        if (keysDown.has("ArrowUp")) sy -= 1;
        if (keysDown.has("ArrowDown")) sy += 1;
        if (keysDown.has("ArrowLeft")) sx -= 1;
        if (keysDown.has("ArrowRight")) sx += 1;
        if (Math.hypot(joyVec.x, joyVec.y) > 0.12) { sx = joyVec.x; sy = joyVec.y; }
        if (Math.abs(sx) > 0.05 || Math.abs(sy) > 0.05) {
          const wd = screenDirToWorld(sx, sy);
          vx = wd.x; vy = wd.y;
        }
        // Hold-to-Auto-Attack in Mobile Mode (works smoothly even between joystick moves!)
        if (mobileAtkMode && (!h.atkTarget || !h.atkTarget.alive || dist(h, h.atkTarget) > h.atkRange + 340)) {
          const t = acquireMobileAttackTarget(h, mobileAtkMode);
          if (t) { h.atkTarget = t; h.moveTarget = null; }
        }
      }

      if ((Math.abs(vx) > 0.05 || Math.abs(vy) > 0.05) && spd > 0) {
        const len = Math.hypot(vx, vy) || 1;
        h.fx = vx / len; h.fy = vy / len;
        h.x = clamp(h.x + h.fx * spd * dt, match.cfg.minX, match.cfg.maxX);
        h.y = clamp(h.y + h.fy * spd * dt, match.cfg.minY, match.cfg.maxY);
        h.moveTarget = null;
        if (!mobileAtkMode) h.atkTarget = null;
        moved = true;
      } else if (h.atkTarget) {
        if (!h.atkTarget.alive || (h.atkTarget.kind === "HERO" && !isHeroVisibleToTeam(h.atkTarget, h.team))) {
          h.atkTarget = null;
        } else {
          const d = dist(h, h.atkTarget);
          h.fx = (h.atkTarget.x - h.x) / (d || 1); h.fy = (h.atkTarget.y - h.y) / (d || 1);
          if (d <= h.atkRange + (h.atkTarget.r || 20)) {
            if (h.atkCd <= 0 && !h.status.stun && !h.status.knockup) {
              h.atkCd = 1 / Math.max(0.25, h.atkSpeed * (h.status.as_buff > 0 ? 1.4 : 1));
              h.animState = 2; h.animTimer = 0; h.animLock = 0.34;
              h.brushRevealTimer = 2.2;
              const isCrit = Math.random() < h.crit;
              const dmg = h.ad * (isCrit ? 1.75 : 1);
              if (h.data.range_type === "RANGED") {
                match.projectiles.push({
                  caster: h, team: h.team, x: h.x, y: h.y - 14, target: h.atkTarget, speed: 1120,
                  r: isCrit ? 15 : 12, raw: dmg, dmgType: "PHYS", eff: h.redBuff > 0 ? "burn" : "", ccDur: 2,
                  col: isCrit ? "#facc15" : h.data.visual.accent_color, isAA: true, isCrit, trail: [],
                });
              } else {
                const dealt = damageUnit(h.atkTarget, dmg, "PHYS", h, isCrit);
                match.zones.push({ kind: "SLASH", x: h.x, y: h.y - 10, ang: Math.atan2(h.fy, h.fx), r: isCrit ? 84 : 68, age: 0, dur: 0.20, col: isCrit ? "#fde047" : h.data.visual.accent_color });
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

    // Evaluate Brush Occupancy & Team Vision Stealth State for all heroes!
    const mapBrushes = match.cfg.brushes || [];
    match.heroes.forEach((h) => {
      if (!h.alive) { h.inBrush = null; h.stealthed = false; h.hiddenFromEnemy = false; return; }
      let bid = null;
      for (const b of mapBrushes) {
        if (Math.hypot(h.x - b.x, h.y - b.y) <= b.r) { bid = b.id; break; }
      }
      h.inBrush = bid;
    });
    match.heroes.forEach((h) => {
      if (!h.alive) return;
      h.stealthed = !!(h.inBrush || (h.status && h.status.stealth > 0));
      h.hiddenFromEnemy = !isHeroVisibleToTeam(h, 1 - h.team);
    });

    // Soft hero-to-hero separation so clustered heroes & nameplates stay readable in ARAM
    for (let i = 0; i < match.heroes.length; i++) {
      const a = match.heroes[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < match.heroes.length; j++) {
        const b = match.heroes[j];
        if (!b.alive) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        const minSep = 54;
        if (d > 0.1 && d < minSep) {
          const push = (minSep - d) * 0.35;
          const nx = dx / d, ny = dy / d;
          a.x = clamp(a.x - nx * push, match.cfg.minX, match.cfg.maxX);
          a.y = clamp(a.y - ny * push, match.cfg.minY, match.cfg.maxY);
          b.x = clamp(b.x + nx * push, match.cfg.minX, match.cfg.maxX);
          b.y = clamp(b.y + ny * push, match.cfg.minY, match.cfg.maxY);
        }
      }
    }

    match.minions = match.minions.filter((m) => m.alive);
    match.minions.forEach((m) => {
      if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt * 4);
      if (m.atkCd > 0) m.atkCd -= dt;
      if (!m.target || !m.target.alive || dist(m, m.target) > 350) m.target = getNearestEnemy(m.team, m.x, m.y, 310);
      if (m.target) {
        const d = dist(m, m.target);
        m.fx = m.target.x >= m.x ? 1 : -1;
        if (d <= m.atkRange + (m.target.r || 20)) {
          if (m.atkCd <= 0) {
            m.atkCd = 1.15;
            if (m.mtype === "MELEE") damageUnit(m.target, m.ad, "PHYS", m);
            else match.projectiles.push({ caster: m, team: m.team, x: m.x, y: m.y - 12, target: m.target, speed: 780, r: 9, raw: m.ad, dmgType: "PHYS", col: m.team === 0 ? "#38bdf8" : "#f87171", trail: [] });
          }
        } else {
          m.x += ((m.target.x - m.x) / d) * 215 * dt; m.y += ((m.target.y - m.y) / d) * 215 * dt; m.bob += dt * 10;
        }
      } else if (m.wpIdx < m.wps.length) {
        const wp = m.wps[m.wpIdx], d = dist(m, wp);
        if (d < 42) m.wpIdx++;
        else { m.fx = wp.x >= m.x ? 1 : -1; m.x += ((wp.x - m.x) / d) * 215 * dt; m.y += ((wp.y - m.y) / d) * 215 * dt; m.bob += dt * 10; }
      }
    });

    match.monsters = match.monsters.filter((jm) => jm.alive);
    match.monsters.forEach((jm) => {
      if (jm.hitFlash > 0) jm.hitFlash = Math.max(0, jm.hitFlash - dt * 4);
      if (jm.atkCd > 0) jm.atkCd -= dt;
      if (jm.slamCd > 0) jm.slamCd -= dt;
      const leashR = jm.leash || 520;
      if (jm.aggroTarget && (!jm.aggroTarget.alive || Math.hypot(jm.x - jm.homeX, jm.y - jm.homeY) > leashR || dist(jm, jm.aggroTarget) > leashR + 180)) {
        jm.aggroTarget = null;
      }
      if (jm.aggroTarget) {
        const tgt = jm.aggroTarget;
        const d = dist(jm, tgt);
        const effRange = (jm.atkRange || 200) + jm.r;

        if (jm.monsterKind === "BARON") {
          // Baron Nashor / 鴻蒙聖獸: Ranged Void Spit + Corrosive Shred + %MaxHP + Periodic Void Slam AoE!
          const nearbyCount = match.heroes.filter((h) => h.alive && h.team === tgt.team && dist(h, jm) <= 860).length;
          if (d <= effRange) {
            if (jm.atkCd <= 0) {
              jm.atkCd = nearbyCount <= 1 ? (jm.atkInterval * 0.8) : jm.atkInterval;
              const bonusHpDmg = (tgt.maxHp || 1000) * 0.045;
              match.projectiles.push({
                caster: jm, team: 2, x: jm.x, y: jm.y - 38, target: tgt, speed: 940,
                r: 18, raw: jm.ad + bonusHpDmg, dmgType: "MAGIC", eff: "armor_shred", ccDur: 5.0,
                col: "#c084fc", isBaronSpit: true, trail: [],
              });
              applyStatus(tgt, "mr_shred", 5.0);
            }
            if (jm.slamCd <= 0) {
              jm.slamCd = 5.2;
              match.zones.push({
                kind: "BLAST", caster: jm, team: 2, x: tgt.x, y: tgt.y, r: 175, age: 0,
                dur: 0.65, raw: 240 + 14 * mins, dmgType: "MAGIC", eff: "knockup", ccDur: 0.8,
                heal: 0, col: "#a855f7", done: false,
              });
            }
          } else {
            jm.aggroTarget = null;
          }
        } else if (jm.monsterKind === "DRAKE") {
          // Elemental Drake: Ranged Elemental Breath + Splash Cleave (cannot be kited for free!)
          if (d <= effRange) {
            if (jm.atkCd <= 0) {
              jm.atkCd = jm.atkInterval;
              const bonusHpDmg = (tgt.maxHp || 1000) * 0.03;
              match.projectiles.push({
                caster: jm, team: 2, x: jm.x, y: jm.y - 26, target: tgt, speed: 860,
                r: 15, raw: jm.ad + bonusHpDmg, dmgType: "MAGIC", eff: "burn", ccDur: 2.5,
                col: "#34d399", splashR: 170, trail: [],
              });
            }
          } else if (Math.hypot(jm.x - jm.homeX, jm.y - jm.homeY) < leashR * 0.7) {
            jm.x += ((tgt.x - jm.x) / d) * 230 * dt; jm.y += ((tgt.y - jm.y) / d) * 230 * dt;
          } else {
            jm.aggroTarget = null;
          }
        } else {
          if (d <= effRange) {
            if (jm.atkCd <= 0) { jm.atkCd = jm.atkInterval; damageUnit(tgt, jm.ad, "PHYS", jm); }
          } else {
            jm.x += ((tgt.x - jm.x) / d) * 235 * dt; jm.y += ((tgt.y - jm.y) / d) * 235 * dt;
          }
        }
      } else {
        const dh = Math.hypot(jm.homeX - jm.x, jm.homeY - jm.y);
        if (dh > 8) { jm.x += ((jm.homeX - jm.x) / dh) * 260 * dt; jm.y += ((jm.homeY - jm.y) / dh) * 260 * dt; }
        else jm.hp = Math.min(jm.maxHp, jm.hp + jm.maxHp * 0.12 * dt);
      }
    });

    match.towers.forEach((t) => {
      if (!t.alive || t.nexus) return;
      if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt * 4);
      if (t.fireCd > 0) t.fireCd -= dt;
      if (t.aggroTimer > 0) { t.aggroTimer -= dt; if (t.aggroTimer <= 0) t.aggroHero = null; }
      const isValidTurretTarget = (u) => u && u.alive && dist(t, u) <= 430 && (u.kind !== "HERO" || isHeroVisibleToTeam(u, t.team));
      if (t.aggroHero && !isValidTurretTarget(t.aggroHero)) {
        t.aggroHero = null;
        t.aggroTimer = 0;
      }
      // 1. Immediate LoL override: enemy hero who attacked an allied hero inside range ALWAYS pulls turret aggro!
      if (t.aggroHero && t.target !== t.aggroHero) {
        t.target = t.aggroHero;
      } else if (!isValidTurretTarget(t.target)) {
        // 2. Sticky lock broken (left range > 430 / died / stealthed): acquire new target by LoL priority:
        //    Minions (CANNON > MELEE > RANGED, closest first) > Closest visible Enemy Hero!
        const near = getEnemyUnitsInRadius(t.team, t.x, t.y, 430, false);
        const minions = near.filter((u) => u.kind === "MINION");
        if (minions.length) {
          const rank = (m) => (m.mtype === "CANNON" ? 0 : (m.mtype === "MELEE" ? 1 : 2));
          minions.sort((a, b) => (rank(a) - rank(b)) || (dist(t, a) - dist(t, b)));
          t.target = minions[0];
        } else {
          const heroes = near.filter((u) => u.kind === "HERO");
          heroes.sort((a, b) => dist(t, a) - dist(t, b));
          t.target = heroes[0] || null;
        }
      }
      if (t.target && t.fireCd <= 0) {
        t.fireCd = 1.12;
        let shotDmg = t.ad;
        if (t.target.kind === "HERO") {
          if (t.heatTarget === t.target) t.heatStacks = Math.min(4, t.heatStacks + 1);
          else { t.heatTarget = t.target; t.heatStacks = 0; }
          shotDmg = t.ad * (1 + t.heatStacks * 0.35);
        } else {
          t.heatTarget = null; t.heatStacks = 0;
        }
        match.projectiles.push({
          caster: t, team: t.team, x: t.x, y: t.y - 86, target: t.target, speed: 920,
          r: 15, raw: shotDmg, dmgType: "PHYS", col: t.team === 0 ? "#38bdf8" : "#fb923c", trail: [],
        });
      }
    });

    match.projectiles = match.projectiles.filter((p) => {
      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > 7) p.trail.shift();
      if (p.target) {
        if (!p.target.alive) return false;
        const d = dist(p, p.target);
        if (d <= p.speed * dt + 16) {
          const dealt = damageUnit(p.target, p.raw, p.dmgType, p.caster, !!p.isCrit);
          if (p.eff) applyStatus(p.target, p.eff, p.ccDur || 1.6);
          if (p.isAA && p.caster?.lifesteal > 0) healUnit(p.caster, dealt * p.caster.lifesteal, p.caster);
          if (p.splashR > 0) {
            match.heroes.forEach((h) => {
              if (h.alive && h !== p.target && dist(h, p.target) <= p.splashR) damageUnit(h, p.raw * 0.55, p.dmgType, p.caster);
            });
          }
          return false;
        }
        p.x += ((p.target.x - p.x) / d) * p.speed * dt; p.y += ((p.target.y - p.y) / d) * p.speed * dt;
        return true;
      }
      const step = p.speed * dt;
      p.x += p.dx * step; p.y += p.dy * step; p.traveled += step;
      const hits = getEnemyUnitsInRadius(p.team, p.x, p.y, p.r, true, true);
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

    match.zones = match.zones.filter((z) => {
      z.age += dt;
      if (z.kind === "BLAST" && !z.done && z.age >= z.dur) {
        z.done = true;
        spawnParticles(z.x, z.y, z.col, 18, 220);
        if (z.r >= 155 && dist(z, match.player) < 950) renderer3d?.triggerShake(0.24, 0.18);
        if (z.dmgType !== "NONE") getEnemyUnitsInRadius(z.team, z.x, z.y, z.r, true, true).forEach((u) => { damageUnit(u, z.raw, z.dmgType, z.caster); applyStatus(u, z.eff, z.ccDur || 1.5); });
        if (z.heal > 0) match.heroes.filter((a) => a.alive && a.team === z.team && dist(a, z) <= z.r).forEach((a) => healUnit(a, z.heal, z.caster));
      } else if (z.kind === "FIELD" || z.kind === "SHRINE") {
        z.tick += dt;
        if (z.tick >= 0.5) {
          z.tick -= 0.5;
          if (z.dmgType !== "NONE") getEnemyUnitsInRadius(z.team, z.x, z.y, z.r, true, true).forEach((u) => { damageUnit(u, z.raw / 6, z.dmgType, z.caster); applyStatus(u, z.eff, 0.8); });
          if (z.heal > 0) match.heroes.filter((a) => a.alive && dist(a, z) <= z.r).forEach((a) => healUnit(a, z.heal / 8, z.caster || a));
        }
      } else if (z.kind === "TURRET") {
        z.tick += dt;
        if (z.tick >= 0.9) {
          z.tick -= 0.9;
          const e = getNearestEnemy(z.team, z.x, z.y, z.r + 240);
          if (e) match.projectiles.push({ caster: z.caster, team: z.team, x: z.x, y: z.y - 16, target: e, speed: 860, r: 12, raw: Math.max(28, z.raw * 0.4), dmgType: "MAGIC", col: z.col, trail: [] });
        }
      }
      return z.age < z.dur + (z.kind === "BLAST" ? 0.25 : 0);
    });

    match.particles = match.particles.filter((pt) => {
      pt.age += dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 120 * dt;
      return pt.age < pt.dur;
    });
    match.floats = match.floats.filter((f) => { f.age += dt; f.y -= 38 * dt; return f.age < 0.85; });
    match.pings = match.pings.filter((p) => { p.age += dt; return p.age < 2.8; });
    match.clickPings = match.clickPings.filter((p) => { p.age += dt; return p.age < 0.45; });

    // Smooth camera follow — always track player cleanly across full arena (including ARAM bridge edges & spawns!)
    let targetCamX = match.player.x;
    let targetCamY = match.player.y;
    if (!(renderer3d && renderer3d.ready && !renderer3d.failed)) {
      const halfW = canvas.width / 2, halfH = canvas.height / 2;
      targetCamX = clamp(match.player.x, Math.min(halfW, match.cfg.w / 2), Math.max(match.cfg.w - halfW, match.cfg.w / 2));
      targetCamY = clamp(match.player.y, Math.min(halfH, match.cfg.h / 2), Math.max(match.cfg.h - halfH, match.cfg.h / 2));
    }
    match.camX += (targetCamX - match.camX) * Math.min(1, dt * 10);
    match.camY += (targetCamY - match.camY) * Math.min(1, dt * 10);
  }

  // ==================== STUDIO-GRADE 3D + 2D HUD RENDERER ====================
  function drawShadow(x, y, rx, ry) {
    ctx.save();
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(8, 12, 18, 0.42)"; ctx.fill();
    ctx.restore();
  }

  function drawLoLChampionBarAt(h, sx, sy) {
    const bw = 72, bh = 8, x = sx - bw / 2, y = sy;
    // Outer metallic frame
    ctx.fillStyle = "#080e16"; ctx.fillRect(x - 16, y - 2, bw + 18, bh + 9);
    ctx.strokeStyle = h.isPlayer ? "#f0c96b" : "#3a4b5c"; ctx.lineWidth = 1.2;
    ctx.strokeRect(x - 16, y - 2, bw + 18, bh + 9);
    // Level box
    ctx.fillStyle = "#102030"; ctx.fillRect(x - 15, y - 1, 14, bh + 7);
    ctx.fillStyle = "#f0e6d2"; ctx.font = "bold 9px sans-serif"; ctx.textAlign = "center";
    ctx.fillText(h.level, x - 8, y + 9);
    // HP fill with classic LoL notch ticks
    const ratio = clamp(h.hp / h.maxHp, 0, 1);
    ctx.fillStyle = h.isPlayer ? "#22c55e" : (h.team === 0 ? "#0ea5e9" : "#e84057");
    ctx.fillRect(x, y, bw * ratio, bh);
    if (h.shield > 0) {
      const sr = clamp(h.shield / h.maxHp, 0, 1);
      ctx.fillStyle = "rgba(240,249,255,0.88)";
      ctx.fillRect(x + bw * clamp(ratio - sr, 0, 1), y, bw * sr, bh);
    }
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    for (let k = 1; k < 5; k++) ctx.fillRect(x + (bw / 5) * k, y, 1, bh);
    // Resource bar
    ctx.fillStyle = "#0e1726"; ctx.fillRect(x, y + bh + 1, bw, 3.5);
    if (h.resMax > 0) {
      ctx.fillStyle = h.data.stats.resource_type === "ENERGY" ? "#facc15" : h.data.stats.resource_type === "RAGE" ? "#f97316" : "#38bdf8";
      ctx.fillRect(x, y + bh + 1, bw * clamp(h.res / h.resMax, 0, 1), 3.5);
    }
    ctx.fillStyle = "#f8fafc"; ctx.font = "bold 11px sans-serif";
    ctx.shadowColor = "#000"; ctx.shadowBlur = 3;
    ctx.fillText(h.data.cn_name, sx, y - 5);
    ctx.shadowBlur = 0;
  }

  function drawLoLChampionBar(h) {
    drawLoLChampionBarAt(h, h.x, h.y - 72);
  }

  function drawSmallHpBar(x, y, w, h, ratio, team) {
    ctx.fillStyle = "rgba(6,10,16,0.9)"; ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = team === 0 ? "#38bdf8" : team === 1 ? "#ef4444" : "#facc15";
    ctx.fillRect(x - w / 2, y, w * clamp(ratio, 0, 1), h);
  }

  function render3DHudOverlay() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 0. Mobile Drag-to-Aim Live 3D-Projected Reticle (Wild Rift / AoV style!)
    if (aimPreview && match.player.alive) {
      const p = match.player;
      const col = aimPreview.cancel ? "#f87171" : "#38bdf8";
      const fillCol = aimPreview.cancel ? "rgba(248,113,113,0.22)" : "rgba(56,189,248,0.20)";
      const distLen = Math.max(120, aimPreview.range * Math.max(0.35, aimPreview.normMag || 0.75));
      const tx = p.x + aimPreview.dirX * distLen;
      const ty = p.y + aimPreview.dirY * distLen;
      const sp0 = renderer3d.worldToScreen(p.x, p.y, 0.2);
      const sp1 = renderer3d.worldToScreen(tx, ty, 0.2);
      if (sp0 && sp1) {
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 4;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(sp0.x, sp0.y);
        ctx.lineTo(sp1.x, sp1.y);
        ctx.stroke();
        ctx.setLineDash([]);
        // Impact AoE / Reticle Ellipse at target point
        const radPx = clamp((aimPreview.radius || 120) * 0.26, 22, 68);
        ctx.beginPath();
        ctx.ellipse(sp1.x, sp1.y, radPx, radPx * 0.56, 0, 0, Math.PI * 2);
        ctx.fillStyle = fillCol;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.stroke();
        // Aim direction arrowhead
        const ang = Math.atan2(sp1.y - sp0.y, sp1.x - sp0.x);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(sp1.x, sp1.y);
        ctx.lineTo(sp1.x - Math.cos(ang - 0.45) * 14, sp1.y - Math.sin(ang - 0.45) * 14);
        ctx.lineTo(sp1.x - Math.cos(ang + 0.45) * 14, sp1.y - Math.sin(ang + 0.45) * 14);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // 1. 3D-Projected Tower & Nexus HP Bars
    match.towers.forEach((t) => {
      if (!t.alive) return;
      const p = renderer3d.worldToScreen(t.x, t.y, t.nexus ? 6.2 : 4.35);
      if (!p) return;
      drawSmallHpBar(p.x, p.y, t.nexus ? 114 : 78, 8, t.hp / t.maxHp, t.team);
    });

    // 2. 3D-Projected Jungle Bosses & Monsters HP Bars
    match.monsters.forEach((m) => {
      if (!m.alive) return;
      const elev = m.monsterKind === "BARON" ? 3.3 : m.monsterKind === "DRAKE" ? 2.95 : 2.25;
      const p = renderer3d.worldToScreen(m.x, m.y, elev);
      if (!p) return;
      drawSmallHpBar(p.x, p.y, (m.monsterKind === "BARON" || m.monsterKind === "DRAKE") ? 102 : 70, 7.5, m.hp / m.maxHp, 2);
      ctx.fillStyle = "#fde68a"; ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
      ctx.shadowColor = "#000"; ctx.shadowBlur = 3;
      ctx.fillText(m.name, p.x, p.y - 6);
      ctx.shadowBlur = 0;
    });

    // 3. 3D-Projected Minion HP Bars
    match.minions.forEach((m) => {
      if (!m.alive) return;
      const p = renderer3d.worldToScreen(m.x, m.y, m.mtype === "CANNON" ? 1.45 : 1.15);
      if (!p) return;
      drawSmallHpBar(p.x, p.y, 32, 4, m.hp / m.maxHp, m.team);
    });

    // 4. 3D-Projected LoL Segmented Champion HP/Mana Bars, Brush Stealth Badges & Recall Rings
    match.heroes.forEach((h) => {
      if (!h.alive) return;
      if (h.team !== match.player.team && h.hiddenFromEnemy) return;
      const p = renderer3d.worldToScreen(h.x, h.y, 1.92);
      if (!p) return;
      const isGhost = !!(h.stealthed && ((h.brushRevealTimer || 0) <= 0 || (h.status && h.status.stealth > 0)));
      ctx.save();
      if (isGhost) ctx.globalAlpha = 0.68;
      drawLoLChampionBarAt(h, p.x, p.y - 12);
      ctx.restore();
      if (isGhost) {
        ctx.save();
        ctx.fillStyle = "rgba(6, 78, 59, 0.88)";
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 1.2;
        const bx = p.x - 36, by = p.y - 42, bw = 72, bh = 15, br = 7;
        ctx.beginPath();
        ctx.moveTo(bx + br, by);
        ctx.lineTo(bx + bw - br, by);
        ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + br);
        ctx.lineTo(bx + bw, by + bh - br);
        ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - br, by + bh);
        ctx.lineTo(bx + br, by + bh);
        ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - br);
        ctx.lineTo(bx, by + br);
        ctx.quadraticCurveTo(bx, by, bx + br, by);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#a7f3d0";
        ctx.font = "bold 9px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(h.inBrush ? "🌿 草叢隱身" : "👻 潛行中", p.x, p.y - 31);
        ctx.restore();
      } else if (h.recalling) {
        ctx.fillStyle = "#38bdf8"; ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
        ctx.fillText(`回城中 ${h.recallTimer.toFixed(1)}s`, p.x, p.y - 28);
      }
    });

    // 5. 3D-Projected Tactical Pings & Floating Damage Numbers
    match.pings.forEach((pg) => {
      const p = renderer3d.worldToScreen(pg.x, pg.y, 1.1);
      if (!p) return;
      const a = 1 - pg.age / 2.8, r = 20 + ((pg.age * 105) % 66);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = pg.col; ctx.globalAlpha = a; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = pg.col; ctx.font = "bold 14px sans-serif"; ctx.textAlign = "center";
      ctx.fillText(pg.label, p.x, p.y - 24);
      ctx.globalAlpha = 1;
    });

    match.floats.forEach((f) => {
      const p = renderer3d.worldToScreen(f.x, f.y + 48, 1.7 + f.age * 1.4);
      if (!p) return;
      ctx.globalAlpha = clamp(1 - f.age / 0.85, 0, 1);
      ctx.fillStyle = f.color; ctx.font = "bold 14px sans-serif"; ctx.textAlign = "center";
      ctx.shadowColor = "#000"; ctx.shadowBlur = 4;
      ctx.fillText(f.text, p.x, p.y);
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    });
  }

  function render(dt = 0.016) {
    hudTickAccum += dt;
    miniTickAccum += dt;
    canBuyTickAccum += dt;
    if (renderer3d && renderer3d.ready && !renderer3d.failed) {
      renderer3d.render(match);
      render3DHudOverlay();
      if (miniTickAccum >= 0.09) { miniTickAccum = 0; renderMinimap(); }
      if (hudTickAccum >= 0.08) { hudTickAccum = 0; updateHud(); }
      return;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(Math.round(canvas.width / 2 - match.camX), Math.round(canvas.height / 2 - match.camY));

    // 1. Studio Hand-Painted Map Backdrop!
    const mapImg = MAP_IMAGES[match.cfg.mode];
    if (mapImg && mapImg.complete && mapImg.naturalWidth > 0) {
      ctx.drawImage(mapImg, 0, 0, match.cfg.w, match.cfg.h);
    } else {
      ctx.fillStyle = "#2b4634"; ctx.fillRect(0, 0, match.cfg.w, match.cfg.h);
    }

    // 2. Ground Zones, Rune Circles & Slash Arcs
    match.zones.forEach((z) => {
      ctx.save();
      if (z.kind === "SLASH") {
        const a = 1 - z.age / z.dur;
        ctx.translate(z.x, z.y); ctx.rotate(z.ang);
        ctx.globalCompositeOperation = "lighter";
        ctx.beginPath(); ctx.arc(0, 0, z.r, -0.75, 0.75);
        ctx.strokeStyle = z.col; ctx.globalAlpha = a * 0.85; ctx.lineWidth = 14 * a; ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, z.r - 6, -0.65, 0.65);
        ctx.strokeStyle = "#ffffff"; ctx.globalAlpha = a; ctx.lineWidth = 4 * a; ctx.stroke();
      } else if (z.kind === "LIGHTNING") {
        const a = 1 - z.age / z.dur;
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = "#fde047"; ctx.globalAlpha = a; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(z.x, z.y - 260); ctx.lineTo(z.x - 14, z.y - 130); ctx.lineTo(z.x + 12, z.y - 50); ctx.lineTo(z.x, z.y); ctx.stroke();
        ctx.beginPath(); ctx.arc(z.x, z.y, 44 * (1 - a * 0.4), 0, Math.PI * 2); ctx.stroke();
      } else if (z.kind === "SHRINE") {
        const shImg = WORLD_SPRITES.shrine_lotus;
        ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(74, 222, 128, 0.16)"; ctx.fill();
        ctx.strokeStyle = "#4ade80"; ctx.lineWidth = 2.5; ctx.stroke();
        if (shImg.complete && shImg.naturalWidth > 0) ctx.drawImage(shImg, z.x - 42, z.y - 46, 84, 84);
      } else {
        const prog = clamp(z.age / Math.max(0.05, z.dur), 0, 1);
        ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
        ctx.fillStyle = z.col + "2b"; ctx.fill();
        if (z.kind === "BLAST") {
          ctx.beginPath(); ctx.arc(z.x, z.y, z.r * prog, 0, Math.PI * 2);
          ctx.fillStyle = z.col + "48"; ctx.fill();
        }
        ctx.strokeStyle = z.col; ctx.lineWidth = 3; ctx.stroke();
        ctx.beginPath(); ctx.arc(z.x, z.y, z.r * 0.72, z.age * 2, z.age * 2 + Math.PI * 1.4);
        ctx.strokeStyle = "rgba(255,255,255,0.45)"; ctx.lineWidth = 2; ctx.stroke();
        if (z.kind === "TURRET" && WORLD_SPRITES.shrine_lotus.complete) {
          ctx.drawImage(WORLD_SPRITES.shrine_lotus, z.x - 28, z.y - 34, 56, 56);
        }
      }
      ctx.restore();
    });

    // Move click indicator
    match.clickPings.forEach((p) => {
      const t = p.age / 0.45;
      ctx.beginPath(); ctx.arc(p.x, p.y, 10 + t * 24, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(74, 222, 128, ${1 - t})`; ctx.lineWidth = 2.5; ctx.stroke();
    });

    // 3. Y-Sorted Real Sprites (Turrets, Nexuses, Bosses, Minions, Heroes!)
    const entities = [
      ...match.towers.filter((t) => t.alive),
      ...match.monsters.filter((m) => m.alive),
      ...match.minions.filter((m) => m.alive),
      ...match.heroes.filter((h) => h.alive),
    ].sort((a, b) => a.y - b.y);

    entities.forEach((u) => {
      if (u.kind === "TOWER" || u.kind === "NEXUS") {
        // Show LoL-style turret range indicator when player approaches enemy tower!
        if (!u.nexus && u.team !== match.player.team && dist(u, match.player) < 580) {
          ctx.beginPath(); ctx.arc(u.x, u.y, 430, 0, Math.PI * 2);
          ctx.strokeStyle = u.target === match.player ? "rgba(239,68,68,0.65)" : "rgba(251,146,60,0.28)";
          ctx.lineWidth = u.target === match.player ? 3.5 : 2; ctx.stroke();
        }
        drawShadow(u.x, u.y + 8, u.nexus ? 70 : 44, u.nexus ? 30 : 20);
        const sp = u.nexus
          ? (u.team === 0 ? WORLD_SPRITES.nexus_blue : WORLD_SPRITES.nexus_red)
          : (u.team === 0 ? WORLD_SPRITES.turret_blue : WORLD_SPRITES.turret_red);
        const sz = u.nexus ? 176 : 136;
        if (sp.complete && sp.naturalWidth > 0) {
          ctx.save();
          if (u.hitFlash > 0.15) ctx.filter = "brightness(1.4)";
          ctx.drawImage(sp, u.x - sz / 2, u.y - sz + 26, sz, sz);
          ctx.restore();
        }
        if (u.target && u.target.alive) {
          ctx.save(); ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = u.team === 0 ? "rgba(56,189,248,0.6)" : "rgba(248,113,113,0.7)";
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(u.x, u.y - 96); ctx.lineTo(u.target.x, u.target.y - 16); ctx.stroke();
          ctx.restore();
        }
        drawSmallHpBar(u.x, u.y - (u.nexus ? 142 : 114), u.nexus ? 120 : 82, 9, u.hp / u.maxHp, u.team);
      } else if (u.kind === "JUNGLE") {
        const spMap = {
          BLUE_BUFF: WORLD_SPRITES.monster_blue_buff,
          RED_BUFF: WORLD_SPRITES.monster_red_buff,
          WOLF: WORLD_SPRITES.monster_wolf,
          DRAKE: WORLD_SPRITES.monster_drake,
          BARON: WORLD_SPRITES.monster_baron,
        };
        const sp = spMap[u.monsterKind] || WORLD_SPRITES.monster_wolf;
        const sz = u.monsterKind === "BARON" ? 164 : u.monsterKind === "DRAKE" ? 148 : u.monsterKind === "WOLF" ? 96 : 122;
        const hover = (u.monsterKind === "DRAKE" || u.monsterKind === "RED_BUFF") ? Math.sin(match.elapsed * 3.5) * 6 : 0;
        drawShadow(u.x, u.y + 10, sz * 0.34, sz * 0.14);
        if (sp.complete && sp.naturalWidth > 0) {
          ctx.save();
          if (u.hitFlash > 0.15) ctx.filter = "brightness(1.4)";
          ctx.drawImage(sp, u.x - sz / 2, u.y - sz + 20 + hover, sz, sz);
          ctx.restore();
        }
        drawSmallHpBar(u.x, u.y - sz + 14 + hover, u.monsterKind === "BARON" || u.monsterKind === "DRAKE" ? 105 : 74, 8, u.hp / u.maxHp, 2);
        ctx.fillStyle = "#fde68a"; ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
        ctx.shadowColor = "#000"; ctx.shadowBlur = 3;
        ctx.fillText(u.name, u.x, u.y - sz + 8 + hover);
        ctx.shadowBlur = 0;
      } else if (u.kind === "MINION") {
        const key = `minion_${u.team === 0 ? "blue" : "red"}_${u.mtype.toLowerCase()}`;
        const sp = WORLD_SPRITES[key];
        const sz = u.mtype === "CANNON" ? 64 : 50;
        const bob = -Math.abs(Math.sin(u.bob)) * 3.5;
        drawShadow(u.x, u.y + 6, sz * 0.3, sz * 0.13);
        if (sp && sp.complete && sp.naturalWidth > 0) {
          ctx.save();
          ctx.translate(u.x, u.y); ctx.scale(u.fx < 0 ? -1 : 1, 1);
          ctx.drawImage(sp, -sz / 2, -sz + 14 + bob, sz, sz);
          ctx.restore();
        }
        drawSmallHpBar(u.x, u.y - sz + 8, 34, 4.5, u.hp / u.maxHp, u.team);
      } else if (u.kind === "HERO") {
        drawShadow(u.x, u.y + 10, 26, 11);
        // Subtle selection / buff ground rings
        ctx.beginPath(); ctx.ellipse(u.x, u.y + 10, 28, 12, 0, 0, Math.PI * 2);
        ctx.strokeStyle = u.isPlayer ? "rgba(250,204,21,0.9)" : (u.team === 0 ? "rgba(56,189,248,0.55)" : "rgba(232,64,87,0.6)");
        ctx.lineWidth = u.isPlayer ? 2.8 : 2; ctx.stroke();
        if (u.blueBuff > 0) { ctx.beginPath(); ctx.ellipse(u.x, u.y + 10, 34, 15, 0, 0, Math.PI * 2); ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2; ctx.stroke(); }
        if (u.redBuff > 0) { ctx.beginPath(); ctx.ellipse(u.x, u.y + 10, 38, 17, 0, 0, Math.PI * 2); ctx.strokeStyle = "#fb923c"; ctx.lineWidth = 2; ctx.stroke(); }
        if (u.baronBuff > 0) { ctx.beginPath(); ctx.ellipse(u.x, u.y + 10, 42, 19, 0, 0, Math.PI * 2); ctx.strokeStyle = "#c084fc"; ctx.lineWidth = 2.5; ctx.stroke(); }

        ctx.save();
        ctx.globalAlpha = u.status.stealth > 0 ? 0.42 : 1;
        if (u.hitFlash > 0.15) ctx.filter = "brightness(1.45)";
        const flip = u.fx < -0.1 ? -1 : 1;
        ctx.translate(u.x, u.y); ctx.scale(flip, 1);
        const sheet = getAnimSheet(u.heroId);
        const drawSz = 78;
        if (sheet && sheet.complete && sheet.naturalWidth >= 512) {
          const fps = u.animState >= 1 ? 8 : 4;
          const colFrame = Math.floor(u.animTimer * fps) % 4;
          ctx.drawImage(sheet, colFrame * 128, u.animState * 128, 128, 128, -drawSz / 2, -drawSz + 18, drawSz, drawSz);
        } else {
          const img = getHeroImg(u.heroId);
          const bob = -Math.abs(Math.sin(u.walkBob)) * 5;
          if (img.complete && img.naturalWidth > 0) ctx.drawImage(img, -drawSz / 2, -drawSz + 18 + bob, drawSz, drawSz);
        }
        ctx.restore();

        if (u.recalling) {
          ctx.beginPath(); ctx.ellipse(u.x, u.y + 10, 38, 16, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - u.recallTimer / 4));
          ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 4; ctx.stroke();
        }
        drawLoLChampionBar(u);
      }
    });

    // 4. Glowing Additive Spell Projectiles & Motion Trails
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    match.projectiles.forEach((p) => {
      if (p.trail && p.trail.length > 1) {
        ctx.beginPath();
        p.trail.forEach((pt, idx) => idx ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y));
        ctx.strokeStyle = p.col || "#60a5fa"; ctx.lineWidth = Math.min(12, Math.max(4, p.r * 0.35)); ctx.lineCap = "round"; ctx.stroke();
      }
      const rad = Math.min(16, Math.max(7, p.r * 0.44));
      ctx.beginPath(); ctx.arc(p.x, p.y, rad * 1.45, 0, Math.PI * 2);
      ctx.fillStyle = (p.col || "#60a5fa") + "55"; ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fillStyle = p.col || "#60a5fa"; ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y, rad * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff"; ctx.fill();
    });

    // 5. Particles
    match.particles.forEach((pt) => {
      const a = clamp(1 - pt.age / pt.dur, 0, 1);
      ctx.globalAlpha = a;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r * a, 0, Math.PI * 2);
      ctx.fillStyle = pt.col; ctx.fill();
    });
    ctx.restore();

    // 6. Tactical Pings & Floating Combat Numbers
    match.pings.forEach((p) => {
      const a = 1 - p.age / 2.8, r = 24 + ((p.age * 115) % 78);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = p.col; ctx.globalAlpha = a; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.fillStyle = p.col; ctx.font = "bold 14px sans-serif"; ctx.textAlign = "center";
      ctx.fillText(p.label, p.x, p.y - 26);
      ctx.globalAlpha = 1;
    });

    match.floats.forEach((f) => {
      ctx.globalAlpha = clamp(1 - f.age / 0.85, 0, 1);
      ctx.fillStyle = f.color; ctx.font = "bold 14px sans-serif"; ctx.textAlign = "center";
      ctx.shadowColor = "#000"; ctx.shadowBlur = 4;
      ctx.fillText(f.text, f.x, f.y);
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    });

    ctx.restore();
    renderMinimap();
    updateHud();
  }

  function renderMinimap() {
    const c = match.cfg, mw = 176, mh = 176;
    const isAram = c.mode === "ARAM";
    mctx.fillStyle = isAram ? "#07101f" : "#0b131d";
    mctx.fillRect(0, 0, mw, mh);

    mctx.save();
    if (isAram) {
      mctx.translate(mw / 2, mh / 2);
      mctx.rotate(-36 * Math.PI / 180);
      mctx.scale(0.88, 0.88);
      mctx.translate(-mw / 2, -mh / 2);
    }

    const mapImg = MAP_IMAGES[c.mode];
    if (mapImg && mapImg.complete && mapImg.naturalWidth > 0) {
      mctx.drawImage(mapImg, 0, 0, mw, mh);
      mctx.fillStyle = "rgba(4, 10, 18, 0.25)"; mctx.fillRect(0, 0, mw, mh);
    }
    const sx = mw / c.w, sy = mh / c.h;

    // Camera viewport white box (classic LoL minimap!)
    const use3D = renderer3d && renderer3d.ready && !renderer3d.failed;
    const aspect = Math.max(0.5, canvas.width / Math.max(1, canvas.height));
    const viewH = use3D ? (1680 * ((renderer3d.camDist || 18.8) / 18.8)) : canvas.height;
    const viewW = use3D ? (viewH * aspect) : canvas.width;
    const vx = (match.camX - viewW / 2) * sx, vy = (match.camY - viewH / 2) * sy;
    mctx.strokeStyle = "rgba(255,255,255,0.82)"; mctx.lineWidth = 1.3;
    mctx.strokeRect(vx, vy, viewW * sx, viewH * sy);

    match.monsters.forEach((jm) => {
      if (!jm.alive) return;
      mctx.fillStyle = jm.monsterKind === "BARON" ? "#d8b4fe" : jm.monsterKind === "DRAKE" ? "#34d399" : jm.monsterKind === "BLUE_BUFF" ? "#38bdf8" : "#fb923c";
      mctx.beginPath(); mctx.arc(jm.x * sx, jm.y * sy, jm.monsterKind === "BARON" || jm.monsterKind === "DRAKE" ? 4.8 : 3, 0, Math.PI * 2); mctx.fill();
    });
    match.towers.forEach((t) => {
      if (!t.alive) return;
      mctx.fillStyle = t.team === 0 ? "#38bdf8" : "#f43f5e";
      mctx.fillRect(t.x * sx - 3.5, t.y * sy - 3.5, 7, 7);
      mctx.strokeStyle = "#000"; mctx.lineWidth = 1; mctx.strokeRect(t.x * sx - 3.5, t.y * sy - 3.5, 7, 7);
    });
    match.heroes.forEach((h) => {
      if (!h.alive) return;
      if (h.team !== match.player.team && h.hiddenFromEnemy) return;
      mctx.fillStyle = h.isPlayer ? "#fde047" : (h.team === 0 ? "#22c55e" : "#ef4444");
      mctx.beginPath(); mctx.arc(h.x * sx, h.y * sy, h.isPlayer ? 5 : 3.6, 0, Math.PI * 2); mctx.fill();
      mctx.strokeStyle = h.stealthed ? "#34d399" : "#000"; mctx.lineWidth = 1.2; mctx.stroke();
    });
    match.pings.forEach((p) => {
      mctx.strokeStyle = p.col; mctx.lineWidth = 2;
      mctx.beginPath(); mctx.arc(p.x * sx, p.y * sy, 4 + ((p.age * 16) % 10), 0, Math.PI * 2); mctx.stroke();
    });
    mctx.restore();
  }

  function updateHud() {
    const p = match.player;
    const mins = String(Math.floor(match.elapsed / 60)).padStart(2, "0");
    const secs = String(Math.floor(match.elapsed % 60)).padStart(2, "0");
    document.getElementById("blue-kills").textContent = match.blueKills;
    document.getElementById("red-kills").textContent = match.redKills;
    document.getElementById("match-clock").textContent = `${mins}:${secs}`;
    document.getElementById("hud-kda").textContent = `${p.kills}/${p.deaths}/${p.assists} | CS ${p.cs} | 龍魂x${p.drakeStacks}`;
    document.getElementById("hud-lvl-badge").textContent = p.level;

    const hpPct = `${(p.hp / p.maxHp) * 100}%`;
    const hpLbl = p.alive ? `${Math.round(p.hp)} / ${Math.round(p.maxHp)}` : `復活倒數 ${p.respawnTimer.toFixed(1)}s`;
    const mpPct = p.resMax > 0 ? `${(p.res / p.resMax) * 100}%` : "100%";

    document.getElementById("hp-fill").style.width = hpPct;
    document.getElementById("hp-text").textContent = hpLbl;
    document.getElementById("mp-fill").style.width = mpPct;
    document.getElementById("mp-text").textContent = p.resMax > 0 ? `${Math.round(p.res)} / ${Math.round(p.resMax)}` : "無消耗";
    document.getElementById("hud-gold-pill").textContent = `💰 ${Math.round(p.gold)}`;

    // Mobile Slim Status Strip + Quick-Shop Gold Pill
    const mLvl = document.getElementById("m-lvl-pill");
    if (mLvl) mLvl.textContent = `Lv.${p.level}`;
    const mHpF = document.getElementById("m-hp-fill");
    if (mHpF) mHpF.style.width = hpPct;
    const mHpT = document.getElementById("m-hp-text");
    if (mHpT) mHpT.textContent = p.alive ? `${Math.round(p.hp)}/${Math.round(p.maxHp)}` : `復活 ${p.respawnTimer.toFixed(0)}s`;
    const mMpF = document.getElementById("m-mp-fill");
    if (mMpF) mMpF.style.width = mpPct;
    const mQuickBuy = document.getElementById("mobile-quick-buy");
    if (mQuickBuy) {
      if (canBuyTickAccum >= 0.4) {
        canBuyTickAccum = 0;
        const shopR = 420 * (match.cfg.worldScale || 1);
        const atBase = !p.alive || Math.hypot(p.x - p.spawnX, p.y - p.spawnY) < shopR;
        cachedCanBuy = atBase && ITEMS.some((it) => {
          const plan = getCraftingPlan(p, it.id);
          return plan && plan.canFit && plan.effectiveCost <= p.gold;
        });
      }
      mQuickBuy.classList.toggle("ready", cachedCanBuy);
      mQuickBuy.textContent = cachedCanBuy ? `🛒 可買! ${Math.round(p.gold)}G` : `🛒 ${Math.round(p.gold)}G`;
    }

    // 6-slot Item icons (PC Console) — cached pixel-art icons with zero per-frame DOM churn
    const slots = document.getElementById("hud-items-grid").children;
    for (let i = 0; i < 6; i++) {
      const it = p.items[i];
      const nextId = it ? it.id : "";
      if (slots[i].dataset.itemId !== nextId) {
        slots[i].dataset.itemId = nextId;
        if (it) {
          slots[i].className = "item-slot filled";
          slots[i].innerHTML = `<img src="${getItemIconDataURL(it)}" alt="${it.cn_name}" style="width:100%;height:100%;object-fit:contain;image-rendering:pixelated;border-radius:3px;" />`;
          slots[i].title = `${it.cn_name}: ${it.desc}`;
        } else {
          slots[i].className = "item-slot";
          slots[i].innerHTML = "";
          slots[i].title = "";
        }
      }
    }

    const needsRes = p.data.stats.resource_type === "MANA" || p.data.stats.resource_type === "ENERGY";
    for (let i = 1; i <= 4; i++) {
      const cd = p.cds[i];
      const sk = p.data.skills[i];
      const lockedUlt = (i === 4 && p.level < 6);
      const lowMana = needsRes && (sk.cost || 0) > p.res;
      const btn = document.getElementById(`sk-${i}`);
      if (btn) {
        btn.classList.toggle("no-mana", !lockedUlt && cd <= 0 && lowMana);
        if (lockedUlt) { btn.classList.add("on-cd"); btn.querySelector(".sname").textContent = "Lv.6"; }
        else if (cd > 0) { btn.classList.add("on-cd"); btn.querySelector(".sname").textContent = `${cd.toFixed(1)}s`; }
        else { btn.classList.remove("on-cd"); btn.querySelector(".sname").textContent = sk.name.slice(0, 4); }
      }
      const mBtn = document.getElementById(`m-sk-${i}`);
      if (mBtn) {
        mBtn.classList.toggle("no-mana", !lockedUlt && cd <= 0 && lowMana);
        const cdEl = mBtn.querySelector(".m-cd");
        if (lockedUlt) { mBtn.classList.add("on-cd"); cdEl.textContent = "Lv.6"; }
        else if (cd > 0) { mBtn.classList.add("on-cd"); cdEl.textContent = cd >= 10 ? Math.ceil(cd) : cd.toFixed(1); }
        else { mBtn.classList.remove("on-cd"); cdEl.textContent = ""; }
      }
    }
    const smBtn = document.getElementById("sk-smite");
    if (smBtn) {
      if (p.smiteCd > 0) { smBtn.classList.add("on-cd"); smBtn.querySelector(".sname").textContent = `${p.smiteCd.toFixed(1)}s`; }
      else { smBtn.classList.remove("on-cd"); smBtn.querySelector(".sname").textContent = "⚡重擊"; }
    }
    const mSmBtn = document.getElementById("m-sk-smite");
    if (mSmBtn) {
      const cdEl = mSmBtn.querySelector(".m-cd");
      if (p.smiteCd > 0) { mSmBtn.classList.add("on-cd"); cdEl.textContent = Math.ceil(p.smiteCd); }
      else { mSmBtn.classList.remove("on-cd"); cdEl.textContent = ""; }
    }
  }

  function loop(ts) {
    if (!match) return;
    rafId = requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    try {
      update(dt);
      render(dt);
    } catch (err) {
      console.error("[WuXingLoop] Recovered from frame error:", err);
    }
  }

  // ==================== HERO SKILL / STATS / EQUIP INFO MODAL ====================
  function renderHeroInfoModal() {
    if (!match) return;
    const p = match.player;
    const d = p.data;
    const buffs = [];
    if (p.blueBuff > 0) buffs.push(`<span class="tag-pill tag-magic">🐯 藍Buff ${Math.ceil(p.blueBuff)}s</span>`);
    if (p.redBuff > 0) buffs.push(`<span class="tag-pill tag-phys">🔥 紅Buff ${Math.ceil(p.redBuff)}s</span>`);
    if (p.baronBuff > 0) buffs.push(`<span class="tag-pill tag-true">👑 巴龍強化 ${Math.ceil(p.baronBuff)}s</span>`);
    if (p.drakeStacks > 0) buffs.push(`<span class="tag-pill tag-supp">🐉 龍魂 x${p.drakeStacks}</span>`);

    const skillsHTML = d.skills.map((sk, idx) => {
      const iconUrl = getSkillIconDataURL(sk, d.faction, idx);
      const m = formatSkillMetaHTML(sk, p);
      const slotLbl = idx === 0 ? "被動 P" : (idx === 4 ? "大招 R（Lv.6解鎖）" : `${idx}技 (${sk.slot})`);
      return `
        <div class="info-skill-card">
          <img src="${iconUrl}" alt="${sk.name}" />
          <div class="info-skill-body">
            <div class="info-skill-head"><b>[${slotLbl}] ${sk.name}</b> ${m.pills}</div>
            ${m.nums ? `<div class="info-skill-nums">${m.nums}</div>` : ""}
            <div class="info-skill-desc">${sk.description}</div>
          </div>
        </div>
      `;
    }).join("");

    const itemsHTML = p.items.length
      ? p.items.map((it) => `
          <div class="info-skill-card" style="padding:6px 8px;">
            <img src="${getItemIconDataURL(it)}" alt="${it.cn_name}" style="width:38px;height:38px;border-radius:6px;image-rendering:pixelated;" />
            <div class="info-skill-body">
              <div class="info-skill-head"><b>[${ITEM_CAT_LABELS[it.category] || it.category}] ${it.cn_name}</b> <span class="tag-pill tag-meta">${it.cost}G</span></div>
              <div style="margin:2px 0;">${formatItemStatsHTML(it.stats)}</div>
              <div class="info-skill-desc">${it.desc}</div>
            </div>
          </div>
        `).join("")
      : `<div style="font-size:12px;color:var(--muted);padding:6px 2px;">尚未購買裝備（點左上或商店開啟五行寶庫查看推薦出裝）。</div>`;

    document.getElementById("info-body").innerHTML = `
      <div class="info-hero-header">
        <img src="${getHeroPortraitDataURL(d)}" alt="${d.cn_name}" />
        <div style="flex:1;min-width:0;">
          <div style="font-size:15px;font-weight:900;color:var(--gold-hi);">Lv.${p.level} ${d.title}・${d.cn_name}</div>
          <div style="font-size:11px;color:var(--blue);margin-top:2px;">${d.faction_cn} ｜ ${d.role_cn} ｜ ${d.range_type === "MELEE" ? "近戰" : "遠程"}（普攻射程 ${p.atkRange}）</div>
          ${buffs.length ? `<div style="margin-top:4px;">${buffs.join("")}</div>` : ""}
        </div>
      </div>

      <div class="info-stats-grid">
        <div class="info-stat-cell"><span>生命 HP</span><b>${Math.round(p.hp)}/${Math.round(p.maxHp)}</b></div>
        <div class="info-stat-cell"><span>物攻 AD</span><b>${Math.round(p.ad)}</b></div>
        <div class="info-stat-cell"><span>法強 AP</span><b>${Math.round(p.ap)}</b></div>
        <div class="info-stat-cell"><span>物防 Armor</span><b>${Math.round(p.armor)}</b></div>
        <div class="info-stat-cell"><span>魔防 MR</span><b>${Math.round(p.mr)}</b></div>
        <div class="info-stat-cell"><span>攻速 AS</span><b>${p.atkSpeed.toFixed(2)}/s</b></div>
        <div class="info-stat-cell"><span>暴擊 Crit</span><b>${Math.round(p.crit * 100)}%</b></div>
        <div class="info-stat-cell"><span>吸血 LS</span><b>${Math.round(p.lifesteal * 100)}%</b></div>
        <div class="info-stat-cell"><span>冷卻縮減</span><b>${Math.round(p.cdr * 100)}%</b></div>
        <div class="info-stat-cell"><span>跑速 MS</span><b>${Math.round(p.ms)}</b></div>
      </div>

      <div style="font-size:13px;font-weight:900;color:var(--gold-hi);margin-top:2px;">⚔️ 技能數值與傷害公式（依目前等級與裝備即時換算）</div>
      ${skillsHTML}

      <div style="font-size:13px;font-weight:900;color:var(--gold-hi);margin-top:2px;">🎒 目前已裝備道具（${p.items.length}/6）</div>
      ${itemsHTML}
    `;
  }

  function openHeroInfoModal() {
    if (!match) return;
    menuDrawer.classList.remove("open");
    pingDrawer.classList.remove("open");
    document.getElementById("shop-modal").style.display = "none";
    document.getElementById("info-modal").style.display = "flex";
    renderHeroInfoModal();
  }

  // ==================== OVERHAULED SHOP MODAL (72 ITEMS + 3-TIER RECIPE TREE) ====================
  let shopCategory = "REC";
  let selectedShopItemId = null;
  const TIER_LABELS = { 1: "T1 基礎", 2: "T2 進階", 3: "T3 傳說" };

  function sellItem(h, slotIdx) {
    if (slotIdx < 0 || slotIdx >= h.items.length) return;
    const shopR = 420 * (match.cfg.worldScale || 1);
    const atBase = !h.alive || Math.hypot(h.x - h.spawnX, h.y - h.spawnY) < shopR;
    if (!atBase) {
      showBanner("🛒 需回城到基地溫泉附近才可出售裝備！");
      return;
    }
    const [removed] = h.items.splice(slotIdx, 1);
    const refund = Math.round(removed.cost * 0.7);
    h.gold += refund;
    recalcHeroStats(h, false);
    addFloatText(h.x, h.y, `出售 +${refund}G`, "#facc15");
    playTone(520, 0.1, 0.05);
    renderShop();
  }

  function getRecommendedCategories(role) {
    if (role === "MAGE") return ["START", "BOOTS", "AP", "JUNGLE"];
    if (role === "TANK") return ["START", "BOOTS", "TANK", "JUNGLE"];
    if (role === "SUPPORT") return ["START", "BOOTS", "SUPPORT", "TANK", "AP"];
    return ["START", "BOOTS", "AD", "JUNGLE", "TANK"];
  }

  function renderShopTree(itemId) {
    const pane = document.getElementById("shop-tree-pane");
    if (!pane || !match) return;
    const p = match.player;
    const it = ITEM_BY_ID.get(itemId);
    if (!it) {
      pane.innerHTML = `<div style="color:var(--muted);font-size:12px;">點選左側任一裝備查看三階合成樹與折抵購買。</div>`;
      return;
    }
    const shopR = 420 * (match.cfg.worldScale || 1);
    const atBase = !p.alive || Math.hypot(p.x - p.spawnX, p.y - p.spawnY) < shopR;
    const plan = getCraftingPlan(p, it.id);
    const hasGold = p.gold >= plan.effectiveCost;
    const canBuyNow = atBase && plan.canFit && hasGold;

    pane.innerHTML = "";

    // 1. Selected Item Header with 36x36 Pixel-Art Icon
    const hdr = document.createElement("div");
    hdr.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;">
        <img src="${getItemIconDataURL(it)}" alt="${it.cn_name}" style="width:36px;height:36px;border-radius:6px;image-rendering:pixelated;flex-shrink:0;" />
        <div style="flex:1;min-width:0;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:5px;">
            <div style="font-size:13px;font-weight:900;color:var(--gold-hi);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              <span class="tier-badge tier-${it.tier || 1}">${TIER_LABELS[it.tier || 1]}</span>${it.cn_name}
            </div>
            <div style="font-size:13px;font-weight:900;color:${hasGold ? "#facc15" : "#f87171"};white-space:nowrap;">
              ${plan.discount > 0 ? `<s style="color:var(--muted);font-size:10px;margin-right:3px;">${it.cost}G</s>` : ""}${plan.effectiveCost}G
            </div>
          </div>
          <div class="it-stats" style="margin-top:4px;">${formatItemStatsHTML(it.stats)}</div>
        </div>
      </div>
      <div style="font-size:11px;color:#cbd5e1;line-height:1.38;margin-top:5px;">${it.desc}</div>
    `;
    pane.appendChild(hdr);

    // 2. "可升級為 (Builds Into)" Navigation Chips with Pixel Icons
    const upIds = BUILDS_INTO.get(it.id) || [];
    if (upIds.length) {
      const lbl = document.createElement("div");
      lbl.className = "tree-section-lbl";
      lbl.textContent = `⬆️ 可升級為（點擊切換配方）`;
      pane.appendChild(lbl);
      const wrap = document.createElement("div");
      wrap.className = "tree-builds-into";
      upIds.forEach((uid) => {
        const upIt = ITEM_BY_ID.get(uid);
        if (!upIt) return;
        const upPlan = getCraftingPlan(p, uid);
        const chip = document.createElement("button");
        chip.className = "tree-up-chip";
        chip.style.cssText = "display:inline-flex;align-items:center;gap:4px;";
        chip.innerHTML = `<img src="${getItemIconDataURL(upIt)}" alt="" style="width:16px;height:16px;image-rendering:pixelated;border-radius:2px;" /><span>${upIt.cn_name} (${upPlan.effectiveCost}G)</span>`;
        chip.onclick = () => { selectedShopItemId = uid; renderShop(); };
        wrap.appendChild(chip);
      });
      pane.appendChild(wrap);
    }

    // 3. "合成配方 (Builds From)" Interactive 2-Level Nested Tree (T3 -> T2 -> T1)
    const deps = it.builds_from || [];
    if (deps.length) {
      const lbl = document.createElement("div");
      lbl.className = "tree-section-lbl";
      lbl.textContent = `🌳 合成配方（已持有散件自動全額折抵）`;
      pane.appendChild(lbl);

      const usedSlots = new Set();
      const findOwnedSlot = (id) => {
        for (let i = 0; i < p.items.length; i++) {
          if (!usedSlots.has(i) && p.items[i].id === id) { usedSlots.add(i); return i; }
        }
        return -1;
      };

      const list = document.createElement("div");
      list.className = "tree-node-list";
      deps.forEach((depId) => {
        const dep = ITEM_BY_ID.get(depId);
        if (!dep) return;
        const depOwned = findOwnedSlot(depId) !== -1;
        const depPlan = getCraftingPlan(p, depId);

        const rowWrap = document.createElement("div");
        const node = document.createElement("div");
        node.className = "tree-node" + (depOwned ? " owned" : "");
        const left = document.createElement("div");
        left.style.cssText = "cursor:pointer;display:flex;align-items:center;gap:6px;min-width:0;";
        left.innerHTML = `<img src="${getItemIconDataURL(dep)}" alt="" style="width:22px;height:22px;image-rendering:pixelated;border-radius:4px;flex-shrink:0;" /><div><span class="tier-badge tier-${dep.tier}">T${dep.tier}</span><b>${dep.cn_name}</b> <span style="color:var(--muted);font-size:10px;">${depOwned ? "✓ 已持有" : `${depPlan.effectiveCost}G`}</span></div>`;
        left.title = "點擊查看此件詳情與配方";
        left.onclick = () => { selectedShopItemId = dep.id; renderShop(); };
        node.appendChild(left);

        if (depOwned) {
          const badge = document.createElement("span");
          badge.style.cssText = "color:#4ade80;font-weight:900;font-size:10px;white-space:nowrap;";
          badge.textContent = `已抵 ${dep.cost}G`;
          node.appendChild(badge);
        } else {
          const canBuyDep = atBase && depPlan.canFit && p.gold >= depPlan.effectiveCost;
          const qBtn = document.createElement("button");
          qBtn.className = "tree-sub-btn";
          qBtn.style.cssText = canBuyDep
            ? "background:rgba(22,163,74,0.35);border-color:#4ade80;color:#bbf7d0;font-weight:800;white-space:nowrap;"
            : "opacity:0.65;white-space:nowrap;";
          qBtn.textContent = depPlan.discount > 0 ? `合成 ${depPlan.effectiveCost}G` : `買 ${depPlan.effectiveCost}G`;
          qBtn.onclick = (ev) => { ev.stopPropagation(); buyItem(p, dep.id); };
          node.appendChild(qBtn);
        }
        rowWrap.appendChild(node);

        // Nested T1 sub-ingredients when this direct T2 component isn't owned yet
        if (!depOwned && dep.builds_from && dep.builds_from.length) {
          const subRow = document.createElement("div");
          subRow.className = "tree-sub-row";
          dep.builds_from.forEach((subId) => {
            const sub = ITEM_BY_ID.get(subId);
            if (!sub) return;
            const subOwned = findOwnedSlot(subId) !== -1;
            const sb = document.createElement("button");
            sb.className = "tree-sub-btn" + (subOwned ? " owned" : "");
            sb.style.cssText = "display:inline-flex;align-items:center;gap:4px;";
            sb.innerHTML = `<img src="${getItemIconDataURL(sub)}" alt="" style="width:14px;height:14px;image-rendering:pixelated;border-radius:2px;" /><span>${subOwned ? `✓ ${sub.cn_name}` : `+ ${sub.cn_name} ${sub.cost}G`}</span>`;
            sb.title = subOwned ? "已持有，合成時自動折抵" : `點擊直接購買散件 ${sub.cn_name} (${sub.cost}G)`;
            sb.onclick = () => {
              if (subOwned) { selectedShopItemId = sub.id; renderShop(); }
              else buyItem(p, sub.id);
            };
            subRow.appendChild(sb);
          });
          rowWrap.appendChild(subRow);
        }

        list.appendChild(rowWrap);
      });
      pane.appendChild(list);

      const combineFee = Math.max(0, it.cost - deps.reduce((acc, id) => acc + (ITEM_BY_ID.get(id)?.cost || 0), 0));
      const feeNote = document.createElement("div");
      feeNote.style.cssText = "font-size:10px;color:var(--muted);";
      feeNote.textContent = plan.ownedNames.length
        ? `💡 合成折抵 -${plan.discount}G（消耗：${plan.ownedNames.join(" + ")}，合成費 ${combineFee}G）`
        : `💡 總價 ${it.cost}G（含合成費 ${combineFee}G），可先買上方散件再逐步升級`;
      pane.appendChild(feeNote);
    } else {
      const leafNote = document.createElement("div");
      leafNote.style.cssText = "font-size:11px;color:var(--muted);padding:4px 0;";
      leafNote.textContent = "🧱 基礎裝備（T1）：可直接購買，之後升級進階／傳說裝時自動全額折抵！";
      pane.appendChild(leafNote);
    }

    // 4. Primary Buy / Craft CTA Button
    const buyBtn = document.createElement("button");
    buyBtn.className = "tree-buy-btn";
    buyBtn.disabled = !canBuyNow;
    if (!plan.canFit) {
      buyBtn.textContent = "裝備欄已滿 (6/6)，請先合成或7折出售";
    } else if (!hasGold) {
      buyBtn.textContent = `金幣不足（還差 ${Math.ceil(plan.effectiveCost - p.gold)}G）`;
    } else if (!atBase) {
      buyBtn.textContent = `需回基地溫泉（折抵後 ${plan.effectiveCost}G）`;
    } else if (plan.discount > 0) {
      buyBtn.textContent = `⚡ 合成購買 ${plan.effectiveCost}G（省 ${plan.discount}G）`;
    } else {
      buyBtn.textContent = `🛒 立即購買 ${plan.effectiveCost}G`;
    }
    buyBtn.onclick = () => buyItem(p, it.id);
    pane.appendChild(buyBtn);
  }

  function renderShop() {
    if (!match) return;
    const p = match.player;
    const shopR = 420 * (match.cfg.worldScale || 1);
    const atBase = !p.alive || Math.hypot(p.x - p.spawnX, p.y - p.spawnY) < shopR;
    document.getElementById("shop-gold").textContent = `💰 ${Math.round(p.gold)}G（已裝備 ${p.items.length}/6）`;
    document.getElementById("shop-base-hint").innerHTML = atBase
      ? `<span style="color:#4ade80;font-weight:800;">🟢 位於基地溫泉，點左側看配方／雙擊或按右側按鈕購買合成</span>`
      : `<span style="color:#fbbf24;font-weight:800;">🟠 位於戰場上：可先瀏覽合成樹，按「回城」或復活期間購買</span>`;

    const eqEl = document.getElementById("shop-equipped");
    if (p.items.length) {
      eqEl.innerHTML = `<span style="color:var(--muted);font-size:10px;">已裝備(點可7折售)：</span>`;
      p.items.forEach((it, idx) => {
        const chip = document.createElement("button");
        chip.className = "shop-eq-chip";
        chip.style.cssText = "display:inline-flex;align-items:center;gap:4px;";
        chip.innerHTML = `<img src="${getItemIconDataURL(it)}" alt="" style="width:16px;height:16px;image-rendering:pixelated;border-radius:2px;" /><span>${it.cn_name} ×</span>`;
        chip.title = `點擊以 ${Math.round(it.cost * 0.7)}G 出售`;
        chip.onclick = () => sellItem(p, idx);
        eqEl.appendChild(chip);
      });
    } else {
      eqEl.innerHTML = `<span style="color:var(--muted);font-size:10px;">尚未裝備道具（0/6）</span>`;
    }

    const recCats = getRecommendedCategories(p.data.role);
    const filtered = ITEMS.filter((it) => {
      if (shopCategory === "ALL") return true;
      if (shopCategory === "COMP") return (it.tier || 1) <= 2;
      if (shopCategory === "REC") return recCats.includes(it.category);
      if (shopCategory === "UTIL") return it.category === "BOOTS" || it.category === "SUPPORT" || it.category === "START";
      return it.category === shopCategory;
    });

    if (shopCategory === "COMP") {
      filtered.sort((a, b) => (a.tier - b.tier) || (a.cost - b.cost));
    } else {
      filtered.sort((a, b) => (b.tier - a.tier) || (b.cost - a.cost));
    }

    if (!selectedShopItemId || !ITEM_BY_ID.has(selectedShopItemId)) {
      selectedShopItemId = filtered[0]?.id || ITEMS[0]?.id;
    }

    const grid = document.getElementById("shop-grid");
    grid.innerHTML = "";
    filtered.forEach((it) => {
      const plan = getCraftingPlan(p, it.id);
      const hasGold = p.gold >= plan.effectiveCost;
      const canBuyNow = atBase && plan.canFit && hasGold;
      const isSelected = it.id === selectedShopItemId;
      const b = document.createElement("button");
      b.className = "shop-item" + (canBuyNow ? " affordable" : "") + (isSelected ? " selected" : "");
      const ctaHtml = !plan.canFit
        ? `<span class="it-cta no">裝備欄已滿 (6/6)</span>`
        : !hasGold
          ? `<span class="it-cta no">${plan.discount > 0 ? `折抵後差 ${Math.ceil(plan.effectiveCost - p.gold)}G` : `差 ${Math.ceil(plan.effectiveCost - p.gold)}G`}</span>`
          : !atBase
            ? `<span class="it-cta warn">${plan.discount > 0 ? `回溫泉合成 ${plan.effectiveCost}G` : `需回溫泉購買`}</span>`
            : plan.discount > 0
              ? `<span class="it-cta">⚡ 折抵 -${plan.discount}G 可合成</span>`
              : `<span class="it-cta">✓ 可購買（雙擊快買）</span>`;
      const priceHtml = plan.discount > 0
        ? `<s>${it.cost}G</s>${plan.effectiveCost}G`
        : `${it.cost}G`;
      b.innerHTML = `
        <div class="shop-item-top" style="align-items:flex-start;">
          <div style="display:flex;align-items:center;gap:6px;min-width:0;">
            <img src="${getItemIconDataURL(it)}" alt="${it.cn_name}" style="width:30px;height:30px;border-radius:5px;image-rendering:pixelated;flex-shrink:0;" />
            <div class="it-name"><span class="tier-badge tier-${it.tier || 1}">T${it.tier || 1}</span>${it.cn_name}</div>
          </div>
          <div class="it-price ${hasGold ? "" : "poor"}">${priceHtml}</div>
        </div>
        <div class="it-stats">${formatItemStatsHTML(it.stats)}</div>
        <div class="it-desc">${it.desc}</div>
        ${ctaHtml}
      `;
      b.style.opacity = (hasGold || isSelected || plan.discount > 0) ? "1" : "0.68";
      b.onclick = () => {
        selectedShopItemId = it.id;
        renderShop();
      };
      b.ondblclick = () => {
        selectedShopItemId = it.id;
        buyItem(p, it.id);
      };
      grid.appendChild(b);
    });

    renderShopTree(selectedShopItemId);
  }

  document.querySelectorAll("#shop-tabs .shop-tab").forEach((tab) => {
    tab.onclick = () => {
      shopCategory = tab.dataset.cat;
      selectedShopItemId = null;
      document.querySelectorAll("#shop-tabs .shop-tab").forEach((t) => t.classList.toggle("active", t === tab));
      renderShop();
    };
  });

  function screenPosToGameplay(clientX, clientY) {
    if (renderer3d && renderer3d.ready && !renderer3d.failed) {
      const hit = renderer3d.screenToWorld(clientX, clientY);
      if (hit) return hit;
    }
    return { x: clientX - canvas.width / 2 + match.camX, y: clientY - canvas.height / 2 + match.camY };
  }

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("wheel", (e) => {
    if (!match) return;
    e.preventDefault();
    renderer3d.adjustZoom(e.deltaY);
  }, { passive: false });
  canvas.addEventListener("mousemove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
  canvas.addEventListener("mousedown", (e) => {
    if (!match || !match.player.alive || isMobileMode) return;
    const wp = screenPosToGameplay(e.clientX, e.clientY);
    const wx = wp.x, wy = wp.y;
    if (e.button === 2 || e.button === 0) {
      let tgt = getNearestEnemy(match.player.team, wx, wy, 92) || getNearestJungle(wx, wy, 92);
      if (tgt) { match.player.atkTarget = tgt; match.player.moveTarget = null; }
      else {
        match.player.atkTarget = null;
        match.player.moveTarget = { x: clamp(wx, match.cfg.minX, match.cfg.maxX), y: clamp(wy, match.cfg.minY, match.cfg.maxY) };
        match.clickPings.push({ x: wx, y: wy, age: 0 });
      }
    }
  });

  function smartAimPos() {
    const p = match.player;
    if (!isMobileMode && (mouse.x !== 0 || mouse.y !== 0)) return screenPosToGameplay(mouse.x, mouse.y);
    // Prioritize enemy hero in skill range, then nearest enemy/jungle, else facing direction
    let bestHero = null, bd = 680;
    match.heroes.forEach((e) => { if (e.alive && e.team !== p.team && dist(p, e) < bd) { bd = dist(p, e); bestHero = e; } });
    if (bestHero) return { x: bestHero.x, y: bestHero.y };
    const tgt = getNearestEnemy(p.team, p.x, p.y, 620) || getNearestJungle(p.x, p.y, 520);
    return tgt ? { x: tgt.x, y: tgt.y } : { x: p.x + p.fx * 320, y: p.y + p.fy * 320 };
  }

  function triggerRecall() {
    if (!match || !match.player.alive) return;
    if (match.cfg.mode === "ARAM") addFloatText(match.player.x, match.player.y, "ARAM禁止回城!", "#f87171");
    else { match.player.recalling = true; match.player.recallTimer = 4; match.player.moveTarget = null; match.player.atkTarget = null; }
  }

  window.addEventListener("keydown", (e) => {
    keysDown.add(e.code);
    if (!match || elGame.style.display === "none") return;
    const p = match.player, aim = smartAimPos();
    if (e.code === "KeyQ") castSkill(p, 1, aim.x, aim.y);
    else if (e.code === "KeyW") castSkill(p, 2, aim.x, aim.y);
    else if (e.code === "KeyE") castSkill(p, 3, aim.x, aim.y);
    else if (e.code === "KeyR") castSkill(p, 4, aim.x, aim.y);
    else if (e.code === "KeyF") castSmite(p);
    else if (e.code === "KeyB") triggerRecall();
    else if (e.code === "KeyP") {
      const m = document.getElementById("shop-modal");
      m.style.display = m.style.display === "flex" ? "none" : "flex";
      if (m.style.display === "flex") renderShop();
    } else if (e.code === "KeyG") window.gameApi.ping("ATTACK", aim.x, aim.y);
    else if (e.code === "KeyV") window.gameApi.ping("RETREAT", aim.x, aim.y);
    else if (e.code === "KeyZ") window.gameApi.ping("MISSING", aim.x, aim.y);
    else if (e.code === "KeyC") window.gameApi.ping("OMW", aim.x, aim.y);
    else if (e.code === "Space") { match.camX = p.x; match.camY = p.y; }
    else if (e.code === "Tab") {
      e.preventDefault();
      const em = document.getElementById("end-modal");
      if (em.style.display === "flex" && match.running) em.style.display = "none";
      else showEndMatchReport(match.blueKills >= match.redKills, true);
    }
  });
  window.addEventListener("keyup", (e) => keysDown.delete(e.code));

  // Desktop PC Console Click Handlers & Rich Hover Tooltips
  const hoverTip = document.getElementById("skill-hover-tip");
  for (let i = 1; i <= 4; i++) {
    const el = document.getElementById(`sk-${i}`);
    el.onclick = () => { if (match) { const a = smartAimPos(); castSkill(match.player, i, a.x, a.y); } };
    el.addEventListener("mouseenter", () => {
      if (!match || isMobileMode) return;
      const sk = match.player.data.skills[i];
      const m = formatSkillMetaHTML(sk, match.player);
      hoverTip.innerHTML = `<div style="margin-bottom:4px;"><b style="color:var(--gold-hi);font-size:13px;">[${sk.slot}] ${sk.name}</b> ${m.pills}</div>${m.nums ? `<div class="info-skill-nums">${m.nums}</div>` : ""}<div class="info-skill-desc">${sk.description}</div>`;
      hoverTip.style.display = "block";
    });
    el.addEventListener("mouseleave", () => { hoverTip.style.display = "none"; });
  }
  document.getElementById("sk-smite").onclick = () => match && castSmite(match.player);
  document.getElementById("sk-smite").addEventListener("mouseenter", () => {
    if (!match || isMobileMode) return;
    const p = match.player;
    const hasJ = p.items.some((it) => it.category === "JUNGLE");
    const dmg = 420 + p.level * 40 + (hasJ ? 180 : 0);
    hoverTip.innerHTML = `<div><b style="color:#fde047;">[F] ⚡ 召喚師重擊</b> <span class="tag-pill tag-true">真實傷害</span> <span class="tag-pill tag-meta">CD 28s</span></div><div class="info-skill-nums">對野怪／小兵造成 ${dmg} 點真實傷害，並回復 ${Math.round(85 + p.maxHp * 0.06)} 生命。</div><div class="info-skill-desc">裝備打野刀額外 +180 真傷，搶奪小龍與巴龍必備。</div>`;
    hoverTip.style.display = "block";
  });
  document.getElementById("sk-smite").addEventListener("mouseleave", () => { hoverTip.style.display = "none"; });
  document.getElementById("sk-recall").onclick = triggerRecall;

  // Drawers & Menu Buttons
  const pingDrawer = document.getElementById("ping-drawer");
  const menuDrawer = document.getElementById("menu-drawer");
  document.getElementById("btn-ping-menu").onclick = () => {
    pingDrawer.classList.toggle("open");
    menuDrawer.classList.remove("open");
  };
  document.getElementById("btn-menu-toggle").onclick = () => {
    menuDrawer.classList.toggle("open");
    pingDrawer.classList.remove("open");
  };
  function openShopModal() {
    menuDrawer.classList.remove("open");
    pingDrawer.classList.remove("open");
    document.getElementById("info-modal").style.display = "none";
    document.getElementById("shop-modal").style.display = "flex";
    renderShop();
  }
  document.getElementById("btn-shop").onclick = openShopModal;
  document.getElementById("hud-gold-pill").onclick = openShopModal;
  document.getElementById("mobile-quick-buy").onclick = openShopModal;
  document.getElementById("btn-close-shop").onclick = () => { document.getElementById("shop-modal").style.display = "none"; };

  document.getElementById("btn-hero-info-pc").onclick = openHeroInfoModal;
  document.getElementById("btn-open-info-menu").onclick = openHeroInfoModal;
  document.getElementById("mobile-info-btn").onclick = openHeroInfoModal;
  document.getElementById("mobile-status-strip").onclick = openHeroInfoModal;
  document.getElementById("hud-portrait-btn").onclick = openHeroInfoModal;
  document.getElementById("btn-close-info").onclick = () => { document.getElementById("info-modal").style.display = "none"; };

  const btnPx = document.getElementById("btn-pixel-scale");
  if (btnPx) {
    btnPx.onclick = () => {
      const label = renderer3d.cyclePixelScale();
      btnPx.textContent = `🎨 畫質: ${label}`;
    };
  }
  document.getElementById("btn-toggle-ctrl").onclick = () => {
    isMobileMode = !isMobileMode;
    syncMobileModeUI();
    menuDrawer.classList.remove("open");
  };
  document.getElementById("btn-exit").onclick = () => {
    menuDrawer.classList.remove("open");
    window.gameApi.returnToLobby();
  };
  document.getElementById("btn-start-match").onclick = startMatch;

  // ==================== MULTI-TOUCH FLOATING LEFT JOYSTICK ====================
  const joyZone = document.getElementById("joy-zone");
  const joyBase = document.getElementById("joy-base");
  const joyKnob = document.getElementById("joy-knob");
  let joyPointerId = null;
  let joyOrigin = { x: 0, y: 0 };

  function updateFloatingJoy(cx0, cy0) {
    const maxR = Math.min(44, joyBase.offsetWidth * 0.40);
    let dx = cx0 - joyOrigin.x, dy = cy0 - joyOrigin.y;
    const d = Math.hypot(dx, dy);
    if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
    joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    joyVec = { x: dx / maxR, y: dy / maxR };
  }
  function resetFloatingJoy() {
    joyPointerId = null;
    joyVec = { x: 0, y: 0 };
    joyKnob.style.transform = "translate(0,0)";
    joyBase.classList.remove("active");
    joyBase.style.left = "";
    joyBase.style.top = "";
    joyBase.style.bottom = "";
  }
  joyZone.addEventListener("pointerdown", (e) => {
    if (joyPointerId !== null) return;
    e.preventDefault();
    joyPointerId = e.pointerId;
    joyZone.setPointerCapture(e.pointerId);
    const zr = joyZone.getBoundingClientRect();
    const half = joyBase.offsetWidth / 2;
    const localX = clamp(e.clientX - zr.left, half + 6, zr.width - half - 6);
    const localY = clamp(e.clientY - zr.top, half + 6, zr.height - half - 6);
    joyBase.style.left = `${localX - half}px`;
    joyBase.style.top = `${localY - half}px`;
    joyBase.style.bottom = "auto";
    joyBase.classList.add("active");
    joyOrigin = { x: zr.left + localX, y: zr.top + localY };
    updateFloatingJoy(e.clientX, e.clientY);
  });
  joyZone.addEventListener("pointermove", (e) => {
    if (e.pointerId !== joyPointerId) return;
    e.preventDefault();
    updateFloatingJoy(e.clientX, e.clientY);
  });
  joyZone.addEventListener("pointerup", (e) => { if (e.pointerId === joyPointerId) resetFloatingJoy(); });
  joyZone.addEventListener("pointercancel", (e) => { if (e.pointerId === joyPointerId) resetFloatingJoy(); });

  // ==================== MULTI-TOUCH RIGHT-THUMB DRAG-TO-AIM SKILL ARC ====================
  const cancelZoneEl = document.getElementById("aim-cancel-zone");
  let activeSkillAim = null; // { pointerId, idx, btn, cx, cy }

  for (let i = 1; i <= 4; i++) {
    const mBtn = document.getElementById(`m-sk-${i}`);
    if (!mBtn) continue;
    mBtn.addEventListener("pointerdown", (e) => {
      if (!match || !match.player.alive) return;
      if (activeSkillAim) return;
      e.preventDefault();
      e.stopPropagation();
      const p = match.player;
      const sk = p.data.skills[i];
      if ((i === 4 && p.level < 6) || p.cds[i] > 0) return;

      const r = mBtn.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      mBtn.setPointerCapture(e.pointerId);
      mBtn.classList.add("aiming");
      cancelZoneEl.classList.add("visible");
      cancelZoneEl.classList.remove("hot");

      const sa = smartAimPos();
      const sdx = sa.x - p.x, sdy = sa.y - p.y, sdl = Math.hypot(sdx, sdy) || 1;
      activeSkillAim = { pointerId: e.pointerId, idx: i, btn: mBtn, cx, cy, dragged: false };
      aimPreview = {
        idx: i, dirX: sdx / sdl, dirY: sdy / sdl,
        range: sk.range || 460, radius: sk.radius || 130, pattern: sk.pattern,
        cancel: false, normMag: 0.72,
      };
    });

    mBtn.addEventListener("pointermove", (e) => {
      if (!activeSkillAim || activeSkillAim.pointerId !== e.pointerId) return;
      e.preventDefault();
      const dx = e.clientX - activeSkillAim.cx, dy = e.clientY - activeSkillAim.cy;
      const d = Math.hypot(dx, dy);
      if (d > 16) {
        activeSkillAim.dragged = true;
        const wd = screenDirToWorld(dx / d, dy / d);
        aimPreview.dirX = wd.x;
        aimPreview.dirY = wd.y;
        aimPreview.normMag = clamp(d / 84, 0.35, 1.0);
      }
      const cz = cancelZoneEl.getBoundingClientRect();
      const inCancel = e.clientX >= cz.left - 18 && e.clientX <= cz.right + 18 && e.clientY >= cz.top - 18 && e.clientY <= cz.bottom + 18;
      aimPreview.cancel = inCancel;
      cancelZoneEl.classList.toggle("hot", inCancel);
    });

    const finishSkillAim = (e, cancelled) => {
      if (!activeSkillAim || activeSkillAim.pointerId !== e.pointerId) return;
      e.preventDefault();
      const info = activeSkillAim;
      const prev = aimPreview;
      info.btn.classList.remove("aiming");
      cancelZoneEl.classList.remove("visible", "hot");
      activeSkillAim = null;
      aimPreview = null;

      if (!cancelled && prev && !prev.cancel && match && match.player.alive) {
        const p = match.player;
        if (info.dragged) {
          const distLen = Math.max(140, prev.range * prev.normMag);
          castSkill(p, info.idx, p.x + prev.dirX * distLen, p.y + prev.dirY * distLen);
        } else {
          const a = smartAimPos();
          castSkill(p, info.idx, a.x, a.y);
        }
      }
    };
    mBtn.addEventListener("pointerup", (e) => finishSkillAim(e, false));
    mBtn.addEventListener("pointercancel", (e) => finishSkillAim(e, true));
  }

  // Mobile Summoner Spells (Instant PointerDown, zero click lag!)
  document.getElementById("m-sk-smite").addEventListener("pointerdown", (e) => {
    e.preventDefault(); e.stopPropagation();
    if (match) castSmite(match.player);
  });
  document.getElementById("m-sk-recall").addEventListener("pointerdown", (e) => {
    e.preventDefault(); e.stopPropagation();
    triggerRecall();
  });

  // Mobile Hold-to-Auto-Attack & Target-Lock Buttons (普攻 / 補兵 / 推塔)
  function bindMobileAttackBtn(elId, mode) {
    const el = document.getElementById(elId);
    if (!el) return;
    let pid = null;
    el.addEventListener("pointerdown", (e) => {
      if (!match || !match.player.alive) return;
      e.preventDefault(); e.stopPropagation();
      pid = e.pointerId;
      el.setPointerCapture(e.pointerId);
      el.classList.add("holding");
      mobileAtkMode = mode;
      const t = acquireMobileAttackTarget(match.player, mode);
      if (t) { match.player.atkTarget = t; match.player.moveTarget = null; }
    });
    const release = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      el.classList.remove("holding");
      if (mobileAtkMode === mode) mobileAtkMode = null;
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
  }
  bindMobileAttackBtn("mobile-atk-btn", "HERO");
  bindMobileAttackBtn("mobile-minion-btn", "MINION");
  bindMobileAttackBtn("mobile-tower-btn", "TOWER");

  miniCanvas.addEventListener("click", (e) => {
    if (!match || !match.player.alive) return;
    const r = miniCanvas.getBoundingClientRect();
    let nx = (e.clientX - r.left) / r.width;
    let ny = (e.clientY - r.top) / r.height;
    if (match.cfg.mode === "ARAM") {
      // Exact inverse of -36° rotation + 0.88 scale around minimap center
      const dx = (nx - 0.5) / 0.88;
      const dy = (ny - 0.5) / 0.88;
      const rad = 36 * Math.PI / 180;
      const c = Math.cos(rad), s = Math.sin(rad);
      nx = 0.5 + dx * c - dy * s;
      ny = 0.5 + dx * s + dy * c;
    }
    const wx = nx * match.cfg.w;
    const wy = ny * match.cfg.h;
    match.player.atkTarget = null;
    match.player.moveTarget = { x: clamp(wx, match.cfg.minX, match.cfg.maxX), y: clamp(wy, match.cfg.minY, match.cfg.maxY) };
  });

  // ==================== FULL 5v5 SCOREBOARD & POST-MATCH REPORT ====================
  function showEndMatchReport(blueWon, isLiveBoard = false) {
    if (!match) return;
    const mins = String(Math.floor(match.elapsed / 60)).padStart(2, "0");
    const secs = String(Math.floor(match.elapsed % 60)).padStart(2, "0");
    const modeName = match.cfg.mode === "ARAM" ? "🌉 ARAM 仙境天橋" : "🗺️ 標準 3 路五行峽谷";
    const titleEl = document.getElementById("end-title");
    if (isLiveBoard) {
      titleEl.textContent = "📊 5v5 雙方即時戰況板";
      titleEl.style.color = "#7dd3fc";
    } else {
      titleEl.textContent = blueWon ? "🏆 勝利 VICTORY！" : "💔 敗北 DEFEAT";
      titleEl.style.color = blueWon ? "#fde047" : "#f87171";
    }
    document.getElementById("end-summary").textContent = `${modeName} ｜ 比賽時間 ${mins}:${secs} ｜ 總擊殺 藍 ${match.blueKills} : ${match.redKills} 紅`;

    const scoreOf = (h) =>
      h.kills * 3 + h.assists * 1.5 - h.deaths * 1.2 +
      (h.dmgToHeroes || 0) / 1200 + (h.dmgTaken || 0) / 2600 + (h.healingDone || 0) / 1800 + h.cs * 0.06;
    const renderTeamTable = (teamIdx, label, cls, isWinner) => {
      const members = match.heroes.filter((h) => h.team === teamIdx);
      let topHero = members[0], topScore = -Infinity;
      members.forEach((h) => { const s = scoreOf(h); if (s > topScore) { topScore = s; topHero = h; } });
      const teamGold = members.reduce((s, h) => s + Math.round(h.totalGold || h.gold), 0);
      const teamKills = members.reduce((s, h) => s + h.kills, 0);
      const teamDmg = members.reduce((s, h) => s + Math.round(h.dmgToHeroes || 0), 0);
      const teamTaken = members.reduce((s, h) => s + Math.round(h.dmgTaken || 0), 0);
      const teamHeal = members.reduce((s, h) => s + Math.round(h.healingDone || 0), 0);

      const rows = members.map((h) => {
        const badges = [
          h.isPlayer ? `<span class="end-me">你</span>` : "",
          !isLiveBoard && h === topHero ? (isWinner ? `<span class="end-mvp">👑 MVP</span>` : `<span class="end-svp">⭐ SVP</span>`) : "",
        ].join("");
        const itemPills = h.items.length
          ? h.items.map((it) => `<span class="end-it-pill" style="display:inline-flex;align-items:center;gap:3px;" title="${it.cn_name}: ${it.desc}"><img src="${getItemIconDataURL(it)}" alt="${it.cn_name}" style="width:16px;height:16px;image-rendering:pixelated;border-radius:2px;" />${it.cn_name}</span>`).join("")
          : `<span style="color:var(--muted);font-size:10px;">無裝備</span>`;
        return `
          <tr class="${h.isPlayer ? "is-player" : ""}">
            <td>
              <div class="end-hero-cell">
                <img src="${getHeroPortraitDataURL(h.data)}" alt="${h.data.cn_name}" />
                <div>
                  <div style="font-weight:800;color:var(--gold-hi);">${h.data.cn_name}${badges}</div>
                  <div style="font-size:9px;color:var(--muted);">${h.data.role_cn}・Lv.${h.level}</div>
                </div>
              </div>
            </td>
            <td style="font-weight:800;white-space:nowrap;">${h.kills} / <span style="color:#fda4af;">${h.deaths}</span> / ${h.assists}</td>
            <td>${h.cs}</td>
            <td style="color:#7dd3fc;font-weight:700;">${Math.round(h.dmgToHeroes || 0).toLocaleString()}</td>
            <td style="color:#fca5a5;font-weight:700;">${Math.round(h.dmgTaken || 0).toLocaleString()}</td>
            <td style="color:#4ade80;font-weight:700;">${Math.round(h.healingDone || 0).toLocaleString()}</td>
            <td style="color:#facc15;font-weight:700;">${Math.round(h.totalGold || h.gold).toLocaleString()}G</td>
            <td><div class="end-items-cell">${itemPills}</div></td>
          </tr>
        `;
      }).join("");

      const statusTag = isLiveBoard ? "" : `（${isWinner ? "勝方" : "敗方"}）`;
      return `
        <div class="end-team-block">
          <div class="end-team-hdr ${cls}">
            <span>${label}${statusTag}</span>
            <span>擊殺 ${teamKills} ｜ 輸出 ${teamDmg.toLocaleString()} ｜ 承傷 ${teamTaken.toLocaleString()} ｜ 治療 ${teamHeal.toLocaleString()} ｜ 經濟 ${teamGold.toLocaleString()}G</span>
          </div>
          <div style="overflow-x:auto;">
            <table class="end-table">
              <thead><tr><th>英雄</th><th>K/D/A</th><th>補刀</th><th>製造傷害</th><th>承受傷害</th><th>恢復治療</th><th>總經濟</th><th>最終出裝</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      `;
    };

    document.getElementById("end-teams").innerHTML =
      renderTeamTable(0, "🔵 藍方隊伍 (我方 5 人)", "blue", blueWon) +
      renderTeamTable(1, "🔴 紅方隊伍 (敵方 5 人)", "red", !blueWon);
    const closeBtn = document.getElementById("btn-close-end-modal");
    const lobbyBtn = document.getElementById("btn-end-to-lobby");
    if (closeBtn) closeBtn.style.display = isLiveBoard ? "inline-block" : "none";
    if (lobbyBtn) lobbyBtn.style.display = isLiveBoard ? "none" : "inline-block";
    document.getElementById("end-modal").style.display = "flex";
  }

  document.getElementById("btn-open-scoreboard")?.addEventListener("click", () => {
    menuDrawer.classList.remove("open");
    pingDrawer.classList.remove("open");
    showEndMatchReport(match ? match.blueKills >= match.redKills : true, true);
  });
  document.getElementById("btn-close-end-modal")?.addEventListener("click", () => {
    document.getElementById("end-modal").style.display = "none";
  });

  window.gameApi = {
    ping(type, x, y) {
      if (!match) return;
      document.getElementById("ping-drawer")?.classList.remove("open");
      const meta = {
        ATTACK: { label: "⚔️ 進攻！", col: "#f87171", freq: 660 },
        RETREAT: { label: "⚠️ 撤退！", col: "#facc15", freq: 420 },
        MISSING: { label: "❓ 敵人消失！", col: "#38bdf8", freq: 520 },
        OMW: { label: "🏃 正在路上！", col: "#4ade80", freq: 780 },
      }[type];
      match.pings.push({ x: x ?? match.player.x, y: y ?? match.player.y, label: meta.label, col: meta.col, age: 0 });
      playTone(meta.freq, 0.16, 0.07);
      showBanner(`你發出了訊號：${meta.label}`);
    },
    voice(txt) {
      document.getElementById("ping-drawer")?.classList.remove("open");
      playTone(587, 0.15, 0.07);
      showBanner(`📢 你：${txt}`);
    },
    showMatchReport(blueWon = true) { showEndMatchReport(blueWon, false); },
    returnToLobby() {
      if (rafId) cancelAnimationFrame(rafId);
      match = null;
      document.getElementById("end-modal").style.display = "none";
      document.getElementById("shop-modal").style.display = "none";
      document.getElementById("info-modal").style.display = "none";
      elGame.style.display = "none";
      if (elHome) elHome.style.display = "none";
      rollStagedTeams();
      elLobby.style.display = "flex";
    },
  };
})();
