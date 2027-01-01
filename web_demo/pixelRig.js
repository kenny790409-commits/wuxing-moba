/**
 * 《五行靈域：百將亂鬥》 (WuXing Rift MOBA)
 * Procedural Modular Pixel-Art Character & Skeletal Animation Engine (HD-2D Edition)
 *
 * Renders ALL 200 Heroes, Wooden Spirit Golem Minions, 5 Elemental Jungle Bosses,
 * Hero Portraits, Round Pixel Skill Icons, and Dotted-Grid Pixel AoE Textures
 * purely via integer pixel-art rasterization with 1px dark-plum outlines (#1b121c),
 * 4-tone cel shading, and real-time procedural skeletal animation!
 */

const OUTLINE_HEX = "#1b121c";

// -------------------- CURATED 4-TONE PIXEL PALETTES [shadow, base, hi, spec] --------------------

export const FACTION_PALETTES = {
  metal_snowblade: {
    primary: ["#2f4e70", "#4b7aa8", "#89bce6", "#e0f4ff"],
    trim:    ["#7b5820", "#c29238", "#f0c95e", "#fff4c2"],
    accent:  ["#196e8c", "#2cb8d8", "#7be8ff", "#e8fcff"],
    hair:    ["#5a6e82", "#9eb4c8", "#dce8f4", "#ffffff"],
  },
  water_pagoda: {
    primary: ["#1c4e63", "#2b829e", "#5ec4db", "#c6f4ff"],
    trim:    ["#8c3456", "#d45d88", "#ff9cbd", "#ffe0eb"],
    accent:  ["#1b6e58", "#34b890", "#7cf0c4", "#d8ffef"],
    hair:    ["#1d243b", "#323f63", "#566a9c", "#9ab0e0"],
  },
  wood_worldtree: {
    primary: ["#1f4a27", "#367d3d", "#6ec25b", "#c8f29e"],
    trim:    ["#6e411d", "#b57234", "#e8ad5a", "#ffe6a8"],
    accent:  ["#8c3f5d", "#d46c92", "#ffa8c5", "#ffe4ee"],
    hair:    ["#3b2517", "#664026", "#99643d", "#d49c6a"],
  },
  fire_caldera: {
    primary: ["#5c181d", "#a6292e", "#e65045", "#ff9f7a"],
    trim:    ["#8c4a14", "#d98224", "#ffbf3c", "#fff099"],
    accent:  ["#291d24", "#47343e", "#735866", "#a88d9c"],
    hair:    ["#2b141a", "#521c22", "#8f2c2c", "#d95b43"],
  },
  earth_pyramid: {
    primary: ["#6e4c1a", "#b8842c", "#e8bc54", "#fff0a8"],
    trim:    ["#1c5c63", "#2fa0a8", "#6ce0e0", "#c8ffff"],
    accent:  ["#592e1c", "#964f2c", "#cc7a47", "#f2b680"],
    hair:    ["#2e1f14", "#543822", "#855b38", "#bf8c5e"],
  },
  mortal_citadel: {
    primary: ["#253952", "#3e5f85", "#6a95bf", "#b5d6f5"],
    trim:    ["#7a2222", "#bd3832", "#f06856", "#ffb89e"],
    accent:  ["#8a651e", "#d4a135", "#fad566", "#fff6bd"],
    hair:    ["#1a1824", "#2e2c3d", "#4f4d66", "#8684a3"],
  },
  abyss_maelstrom: {
    primary: ["#1c2047", "#343e82", "#5c70c4", "#a8baff"],
    trim:    ["#4b1d66", "#8538ad", "#c46cf0", "#f0c2ff"],
    accent:  ["#146670", "#22b0b8", "#66f2f0", "#d4ffff"],
    hair:    ["#1b2e47", "#305882", "#5992c4", "#a6d8ff"],
  },
  celestial_mystic: {
    primary: ["#4f4d6e", "#8784ab", "#c8c5e3", "#f7f5ff"],
    trim:    ["#87601c", "#d49b31", "#fad05c", "#fff5b8"],
    accent:  ["#3e246e", "#6f44b8", "#a87ef0", "#e2ccff"],
    hair:    ["#57536e", "#9490b3", "#d4d1eb", "#ffffff"],
  },
};

const SKIN_RAMP = ["#b37252", "#e3a682", "#ffd0ad", "#ffebdb"];
const WOOD_RAMP = ["#3b2416", "#663e24", "#945f38", "#c9905d"];
const VINE_RAMP = ["#1e4d22", "#398a36", "#76cc4b", "#c4f788"];
const GOLD_RAMP = ["#7a4f12", "#c78b24", "#f7ca48", "#fff6b0"];
const STEEL_RAMP = ["#3d4a5c", "#6c7f99", "#a8bed9", "#ebf5ff"];
const BONE_RAMP = ["#6b655c", "#a8a092", "#ded8c8", "#ffffff"];

function hexToRGBA32(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  // Little-endian ABGR for ImageData Uint32Array
  return (255 << 24) | (b << 16) | (g << 8) | r;
}

const OUTLINE_U32 = hexToRGBA32(OUTLINE_HEX);
const WHITE_U32 = hexToRGBA32("#ffffff");
const CHEEK_U32 = hexToRGBA32("#f08a8a");
const EYE_U32 = hexToRGBA32("#191224");
const RED_GLOW_U32 = hexToRGBA32("#ff4d4d");
const CYAN_GLOW_U32 = hexToRGBA32("#4df0ff");

// Pre-convert ramps to Uint32 for blazing fast zero-alloc rendering
const RAMP_U32_CACHE = new Map();
function rampU32(arr) {
  const key = arr[0] + arr[1];
  let out = RAMP_U32_CACHE.get(key);
  if (!out) {
    out = arr.map(hexToRGBA32);
    RAMP_U32_CACHE.set(key, out);
  }
  return out;
}

// -------------------- CRISP INTEGER PIXEL BUFFER --------------------

class PixelBuf {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = new Uint32Array(w * h);
  }

  clear() {
    this.data.fill(0);
  }

  px(x, y, col) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.w || iy < 0 || iy >= this.h) return;
    this.data[iy * this.w + ix] = col;
  }

  rect(x, y, w, h, col) {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.w, Math.round(x + w));
    const y1 = Math.min(this.h, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++) {
      const row = yy * this.w;
      for (let xx = x0; xx < x1; xx++) this.data[row + xx] = col;
    }
  }

  // Shaded vertical-lit pixel rectangle (auto highlight top-left, shadow bottom-right!)
  shadedRect(x, y, w, h, ramp) {
    const x0 = Math.round(x), y0 = Math.round(y);
    const rw = Math.round(w), rh = Math.round(h);
    for (let dy = 0; dy < rh; dy++) {
      for (let dx = 0; dx < rw; dx++) {
        let idx = 1;
        if (dy === 0 || (dx === 0 && dy < rh - 1)) idx = 2;
        if (dy >= rh - 1 || dx >= rw - 1) idx = 0;
        this.px(x0 + dx, y0 + dy, ramp[idx]);
      }
    }
  }

  // Cel-shaded pixel ellipse (light from top-left for authentic RPG pixel volume!)
  ellipse(cx, cy, rx, ry, ramp, flatCol = 0) {
    const x0 = Math.floor(cx - rx - 1);
    const x1 = Math.ceil(cx + rx + 1);
    const y0 = Math.floor(cy - ry - 1);
    const y1 = Math.ceil(cy + ry + 1);
    const invRx = 1 / Math.max(0.5, rx);
    const invRy = 1 / Math.max(0.5, ry);
    for (let y = y0; y <= y1; y++) {
      if (y < 0 || y >= this.h) continue;
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= this.w) continue;
        const nx = (x - cx) * invRx;
        const ny = (y - cy) * invRy;
        const d2 = nx * nx + ny * ny;
        if (d2 <= 1.0) {
          if (flatCol) {
            this.data[y * this.w + x] = flatCol;
          } else {
            const light = -nx * 0.45 - ny * 0.65;
            const idx = light > 0.58 ? 3 : light > 0.14 ? 2 : light < -0.32 ? 0 : 1;
            this.data[y * this.w + x] = ramp[idx];
          }
        }
      }
    }
  }

  // Pixel-perfect Bresenham line with thickness (great for spears, swords, limbs, ribbons!)
  line(x0, y0, x1, y1, col, thick = 1) {
    let ix0 = Math.round(x0), iy0 = Math.round(y0);
    const ix1 = Math.round(x1), iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0), sx = ix0 < ix1 ? 1 : -1;
    const dy = -Math.abs(iy1 - iy0), sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;
    const r = Math.floor(thick / 2);
    for (let guard = 0; guard < 120; guard++) {
      if (thick <= 1) {
        this.px(ix0, iy0, col);
      } else {
        for (let oy = -r; oy <= r; oy++) {
          for (let ox = -r; ox <= r; ox++) {
            if (ox * ox + oy * oy <= r * r + 0.4) this.px(ix0 + ox, iy0 + oy, col);
          }
        }
      }
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; ix0 += sx; }
      if (e2 <= dx) { err += dx; iy0 += sy; }
    }
  }

  // Composite another PixelBuf onto this one with optional 1px auto-outline AND nearest-neighbor rotation!
  blitLayer(src, dx = 0, dy = 0, angleRad = 0, pivotX = 0, pivotY = 0, addOutline = true) {
    const sw = src.w, sh = src.h, sd = src.data;
    // Optionally compute 1px crisp 4-neighbor outline directly in source space before rotating
    let buf = sd;
    if (addOutline) {
      buf = new Uint32Array(sd);
      for (let y = 0; y < sh; y++) {
        for (let x = 0; x < sw; x++) {
          const i = y * sw + x;
          if (sd[i] !== 0) continue;
          if (
            (x > 0 && sd[i - 1] !== 0) ||
            (x < sw - 1 && sd[i + 1] !== 0) ||
            (y > 0 && sd[i - sw] !== 0) ||
            (y < sh - 1 && sd[i + sw] !== 0)
          ) {
            buf[i] = OUTLINE_U32;
          }
        }
      }
    }

    if (Math.abs(angleRad) < 0.015) {
      const ox = Math.round(dx), oy = Math.round(dy);
      for (let y = 0; y < sh; y++) {
        const ty = y + oy;
        if (ty < 0 || ty >= this.h) continue;
        const sRow = y * sw, tRow = ty * this.w;
        for (let x = 0; x < sw; x++) {
          const c = buf[sRow + x];
          if (c === 0) continue;
          const tx = x + ox;
          if (tx >= 0 && tx < this.w) this.data[tRow + tx] = c;
        }
      }
      return;
    }

    // Crisp inverse-mapped nearest-neighbor rotation (zero holes, authentic pixel tilt!)
    const cosA = Math.cos(-angleRad), sinA = Math.sin(-angleRad);
    for (let ty = 0; ty < this.h; ty++) {
      for (let tx = 0; tx < this.w; tx++) {
        const rx = tx - dx - pivotX;
        const ry = ty - dy - pivotY;
        const sx = Math.round(rx * cosA - ry * sinA + pivotX);
        const sy = Math.round(rx * sinA + ry * cosA + pivotY);
        if (sx >= 0 && sx < sw && sy >= 0 && sy < sh) {
          const c = buf[sy * sw + sx];
          if (c !== 0) this.data[ty * this.w + tx] = c;
        }
      }
    }
  }

  // Hit-flash tint (turns silhouette bright warm white-gold on impact)
  applyHitFlash() {
    for (let i = 0; i < this.data.length; i++) {
      if (this.data[i] !== 0 && this.data[i] !== OUTLINE_U32) {
        this.data[i] = WHITE_U32;
      }
    }
  }

  writeToCanvas(canvas, ctx) {
    if (canvas.width !== this.w || canvas.height !== this.h) {
      canvas.width = this.w;
      canvas.height = this.h;
    }
    const img = ctx.createImageData(this.w, this.h);
    new Uint32Array(img.data.buffer).set(this.data);
    ctx.putImageData(img, 0, 0);
  }
}

// Reusable scratch layer buffers for zero GC stutter at 60fps
const L48 = new PixelBuf(48, 48);
const L64 = new PixelBuf(64, 64);
const OUT48 = new PixelBuf(48, 48);
const OUT64 = new PixelBuf(64, 64);

// -------------------- DETERMINISTIC 200-HERO TRAIT EXTRACTION --------------------

const APPEARANCE_CACHE = new Map();

function hashInt(n) {
  let x = (n * 2654435761) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

export function getHeroAppearance(hero) {
  if (APPEARANCE_CACHE.has(hero.id)) return APPEARANCE_CACHE.get(hero.id);

  const txt = `${hero.cn_name} ${hero.title} ${hero.lore || ""}`;
  const h = hashInt(hero.id + 137);
  const fp = FACTION_PALETTES[hero.faction] || FACTION_PALETTES.metal_snowblade;

  // Deterministic subtle hue/ramp variant so 25 heroes inside the same faction look clearly distinct!
  const swapOrder = h % 3;
  const robeRamp = rampU32(swapOrder === 0 ? fp.primary : swapOrder === 1 ? fp.trim : fp.primary);
  const trimRamp = rampU32(swapOrder === 0 ? fp.trim : swapOrder === 1 ? fp.accent : fp.accent);
  const accentRamp = rampU32(fp.accent);

  // Curated diverse pixel hair colors across the 200 roster
  const extraHairs = [
    fp.hair,
    ["#1a1724", "#2e2a40", "#4d4869", "#8682a8"], // Ink black
    ["#575e70", "#95a1b8", "#dce4f2", "#ffffff"], // Snow silver (like 白朔!)
    ["#4f2127", "#8f383d", "#cc5d58", "#ffa18c"], // Crimson chestnut
    ["#5c3b1a", "#9c672e", "#d9a04e", "#ffe08c"], // Honey amber
    ["#1e4240", "#32756e", "#5eb8a8", "#a8f0de"], // Jade teal
  ];
  const hairRamp = rampU32(
    /白|雪|霜|銀|月/.test(txt) ? extraHairs[2] :
    /紅|炎|火|赤|焰/.test(txt) ? extraHairs[3] :
    /金|陽|黃/.test(txt) ? extraHairs[4] :
    /青|翠|竹|木|柳/.test(txt) ? extraHairs[5] :
    extraHairs[h % extraHairs.length]
  );

  // 16 Handcrafted Weapons matched by hero name/title semantics first!
  let weapon = "sword";
  if (/槍|戟|矛|棍/.test(txt)) weapon = "spear";
  else if (/扇/.test(txt)) weapon = "folding_fan";
  else if (/琴|琵琶|笛|簫|鼓|音/.test(txt)) weapon = "guqin";
  else if (/弓|箭|羽|射|弩/.test(txt)) weapon = "bow";
  else if (/斧|錘|鎚|鐵|鍛|巨/.test(txt)) weapon = "axe";
  else if (/盾|鎧|壁|衛|關/.test(txt)) weapon = "shield_sword";
  else if (/刃|匕|刺|影|雙刀|彎刀/.test(txt)) weapon = "twin_daggers";
  else if (/刀|斬|屠/.test(txt)) weapon = "saber";
  else if (/傘/.test(txt)) weapon = "umbrella";
  else if (/針|醫|藥|毒|繡/.test(txt)) weapon = "needles";
  else if (/符|卷|書|卦|道|天機|陣/.test(txt)) weapon = "talisman";
  else if (/葫蘆|爐|鼎|丹|酒/.test(txt)) weapon = "gourd";
  else if (/鞭|鎖|鏈|藤/.test(txt)) weapon = "whip";
  else if (/杖|法|靈|巫|仙/.test(txt)) weapon = "staff";
  else if (/劍/.test(txt)) weapon = hero.role === "TANK" ? "greatsword" : "sword";
  else {
    const byRole = {
      TANK: ["shield_sword", "axe", "greatsword"],
      FIGHTER: ["spear", "sword", "saber", "axe"],
      ASSASSIN: ["twin_daggers", "saber", "needles"],
      MAGE: ["staff", "folding_fan", "talisman", "orbs"],
      MARKSMAN: ["bow", "needles", "folding_fan"],
      SUPPORT: ["gourd", "guqin", "umbrella", "talisman"],
    }[hero.role] || ["sword"];
    weapon = byRole[h % byRole.length];
  }

  // 12 Iconic Eastern Headpieces
  let headgear = "headband";
  if (/藥|醫|童|丹|菇/.test(txt)) headgear = "medicine_cap";
  else if (/狼|犬|虎|獅|熊/.test(txt)) headgear = "wolf_ears";
  else if (/狐|妖|貓|兔/.test(txt)) headgear = "fox_ears";
  else if (/龍|蛟|麒麟|鴻蒙/.test(txt)) headgear = "dragon_horns";
  else if (/官|相|將|皇|王|帝|侯|錦衣|清/.test(txt)) headgear = "qing_official";
  else if (/道|仙|天師|玄|星|道姑/.test(txt)) headgear = "taoist_crown";
  else if (/俠|客|劍|浪|漁|隱/.test(txt)) headgear = "bamboo_hat";
  else if (/盾|鎧|鐵|衛|戰|騎/.test(txt)) headgear = "war_helm";
  else if (/影|煞|刺|夜|暗/.test(txt)) headgear = "hood";
  else if (/娘|姐|兒|姬|仙子|瓷|月|花|蓮|嬤|嫂/.test(txt)) headgear = (h % 2 === 0 ? "jade_hairpin" : "twin_buns");
  else {
    const pool = ["taoist_crown", "headband", "bamboo_hat", "medicine_cap", "jade_hairpin", "qing_official"];
    headgear = pool[h % pool.length];
  }

  // Back Relic / Floating Aura / Pack (signature silhouettes!)
  let backRelic = "none";
  if (/仙|道|天|佛|聖|鴻蒙|玄|星/.test(txt) || hero.id === 1 || hero.id === 200) backRelic = (h % 2 === 0 ? "gold_beads" : "floating_swords");
  else if (/藥|醫|符|卷|書|畫/.test(txt)) backRelic = "scroll_pack";
  else if (/將|王|關|衛|騎|城/.test(txt)) backRelic = "war_banner";
  else if (/狐|妖/.test(txt)) backRelic = "fox_tails";
  else if (/火|焰|鳳|雀|魔/.test(txt)) backRelic = "flame_cape";
  else if (/蓮|月|花|瓷|琴|傘|仙子/.test(txt)) backRelic = "jade_ribbon";
  else {
    const pool = ["gold_beads", "scroll_pack", "jade_ribbon", "war_banner", "flame_cape", "none"];
    backRelic = pool[(h >> 3) % pool.length];
  }

  // Adorable Pixel Spirit Mount for select beast/cavalry heroes (just like screenshot!)
  const hasMount = /騎|虎|獅|熊|鹿|狼王|龜|象/.test(txt) || (hero.role === "TANK" && hero.id % 11 === 0);
  const mountRamp = rampU32(
    /雪|冰|白/.test(txt) ? ["#5e758f", "#9bb5cc", "#d8ecf7", "#ffffff"] :
    /青|木|森/.test(txt) ? ["#25573c", "#429662", "#7cd48e", "#cff7c8"] :
    ["#7a3f15", "#c76e24", "#f5a542", "#ffe08c"] // Warm golden tiger-lion like screenshot!
  );

  const hasBeard = /老|翁|伯|宗師|長老|公|鍛師/.test(txt);
  const hasMask = hero.role === "ASSASSIN" && (h % 2 === 0);
  const outfitStyle = hero.role === "TANK" || hero.role === "FIGHTER" ? "armor" : hero.role === "ASSASSIN" ? "sleek" : "robe";
  const longHair = /娘|姐|兒|姬|仙|月|花|蓮|瓷|琴|狐|白無痕/.test(txt) || (h % 3 === 0);

  const app = {
    robeRamp, trimRamp, accentRamp, hairRamp, mountRamp,
    weapon, headgear, backRelic, hasMount, hasBeard, hasMask, outfitStyle, longHair,
    eyeCol: EYE_U32,
  };
  APPEARANCE_CACHE.set(hero.id, app);
  return app;
}

// -------------------- HERO MODULAR PIXEL-ART LAYER PAINTERS (48x48 GRID) --------------------

function drawBackRelic(buf, app, cx, cy, t, animState) {
  const gold = rampU32(GOLD_RAMP);
  const wood = rampU32(WOOD_RAMP);

  if (app.backRelic === "gold_beads") {
    // Iconic floating golden bead halo ring behind head (directly inspired by 白朔 in user's screenshot!)
    const nBeads = 7;
    const rad = 11.5;
    for (let i = 0; i < nBeads; i++) {
      const a = Math.PI + (i / (nBeads - 1)) * Math.PI + Math.sin(t * 2.2) * 0.14;
      const bx = cx + Math.cos(a) * rad;
      const by = cy - 9 + Math.sin(a) * (rad * 0.72);
      buf.ellipse(bx, by, 1.9, 1.9, gold);
      if (i < nBeads - 1) {
        const a2 = Math.PI + ((i + 1) / (nBeads - 1)) * Math.PI + Math.sin(t * 2.2) * 0.14;
        buf.line(bx, by, cx + Math.cos(a2) * rad, cy - 9 + Math.sin(a2) * (rad * 0.72), gold[1], 1);
      }
    }
  } else if (app.backRelic === "floating_swords") {
    const steel = rampU32(STEEL_RAMP);
    for (let i = -1; i <= 1; i++) {
      const sx = cx + i * 7;
      const sy = cy - 11 - Math.abs(i) * 2 + Math.sin(t * 4 + i * 1.5) * 1.4;
      buf.line(sx, sy - 6, sx, sy + 4, steel[2], 2);
      buf.line(sx, sy - 6, sx, sy + 3, steel[3], 1);
      buf.rect(sx - 2, sy + 2, 5, 2, gold[2]);
    }
  } else if (app.backRelic === "scroll_pack") {
    // Talisman scroll / apothecary backpack slung diagonally (like screenshot!)
    buf.shadedRect(cx - 11, cy - 6, 8, 12, wood);
    buf.shadedRect(cx - 10, cy - 5, 6, 9, gold);
    buf.line(cx - 9, cy - 3, cx - 6, cy - 3, app.trimRamp[1], 1);
    buf.line(cx - 9, cy - 1, cx - 6, cy - 1, app.trimRamp[1], 1);
    buf.line(cx - 9, cy + 1, cx - 6, cy + 1, app.trimRamp[1], 1);
  } else if (app.backRelic === "war_banner") {
    const wave = Math.sin(t * 5) * 1.5;
    buf.line(cx - 7, cy + 5, cx - 9, cy - 16, wood[2], 1);
    buf.shadedRect(cx - 15 + wave * 0.4, cy - 16, 7, 10, app.trimRamp);
    buf.rect(cx - 13 + wave * 0.4, cy - 13, 3, 4, gold[2]);
  } else if (app.backRelic === "jade_ribbon") {
    const wv = Math.sin(t * 4.2) * 2;
    buf.line(cx - 10, cy - 2 + wv, cx - 6, cy - 9, app.accentRamp[2], 2);
    buf.line(cx - 6, cy - 9, cx + 7, cy - 10 - wv * 0.5, app.accentRamp[3], 2);
    buf.line(cx + 7, cy - 10 - wv * 0.5, cx + 11, cy - 1 - wv, app.accentRamp[2], 2);
  } else if (app.backRelic === "flame_cape") {
    const sway = Math.sin(t * 6) * 1.6;
    buf.ellipse(cx - 5 + sway * 0.5, cy + 3, 7, 9, app.robeRamp);
    buf.ellipse(cx - 6 + sway, cy + 7, 5, 5, app.trimRamp);
  } else if (app.backRelic === "fox_tails") {
    const sw = Math.sin(t * 4.5) * 2;
    for (let i = 0; i < 3; i++) {
      buf.ellipse(cx - 8 - i * 1.2, cy + 4 - i * 3 + sw * (i === 1 ? -1 : 1), 4.5, 3, app.hairRamp);
      buf.px(cx - 11 - i, cy + 3 - i * 3, WHITE_U32);
    }
  }
  if (animState === 3) {
    // Glowing cast aura pixels
    for (let i = 0; i < 6; i++) {
      const a = t * 6 + (i / 6) * Math.PI * 2;
      buf.px(cx + Math.cos(a) * 13, cy - 2 + Math.sin(a) * 10, app.accentRamp[3]);
    }
  }
}

function drawSpiritMount(buf, app, cx, cy, stride) {
  const m = app.mountRamp;
  // Adorable chubby pixel tiger/lion mount (like the orange spirit beast in screenshot!)
  buf.ellipse(cx - 1, cy + 7, 10, 5.5, m); // Beast body
  // 4 striding paws
  buf.shadedRect(cx - 9 + stride, cy + 10, 3, 5, m);
  buf.shadedRect(cx - 4 - stride, cy + 10, 3, 5, m);
  buf.shadedRect(cx + 3 + stride, cy + 10, 3, 5, m);
  buf.shadedRect(cx + 7 - stride, cy + 10, 3, 5, m);
  // Cute forward beast head + blue/gold nose + furry mane
  buf.ellipse(cx + 8, cy + 4, 4.8, 4.2, m);
  buf.rect(cx + 9, cy + 3, 2, 2, CYAN_GLOW_U32);
  buf.px(cx + 11, cy + 5, WHITE_U32);
  buf.ellipse(cx - 11, cy + 5, 2.5, 2.2, m); // Fluffy tail
}

function drawWeapon(buf, app, wx, wy, angle, atkProg) {
  const steel = rampU32(STEEL_RAMP);
  const gold = rampU32(GOLD_RAMP);
  const wood = rampU32(WOOD_RAMP);
  const acc = app.accentRamp;

  // Draw weapon into scratch layer centered at (24,24) and rotate onto hand!
  const wBuf = new PixelBuf(48, 48);
  const ox = 24, oy = 24;

  switch (app.weapon) {
    case "spear":
      // Long crimson/wood spear shaft + gleaming Eastern halberd blade (like top-center character in screenshot!)
      wBuf.line(ox - 10, oy, ox + 11, oy, wood[2], 2);
      wBuf.line(ox - 10, oy - 1, ox + 10, oy - 1, wood[3], 1);
      wBuf.rect(ox + 9, oy - 2, 3, 4, app.trimRamp[2]); // Red tassel
      wBuf.line(ox + 11, oy, ox + 19, oy, steel[2], 3);
      wBuf.line(ox + 12, oy - 1, ox + 19, oy - 1, steel[3], 1);
      wBuf.px(ox + 20, oy, WHITE_U32);
      break;
    case "folding_fan":
      // Ornate Golden Folding Fan (like the bottom-right skill icon in screenshot!)
      for (let i = -3; i <= 3; i++) {
        const fa = i * 0.24 - 0.3;
        wBuf.line(ox, oy, ox + Math.cos(fa) * 11, oy + Math.sin(fa) * 11, i % 2 === 0 ? gold[2] : gold[3], 2);
      }
      wBuf.ellipse(ox + 5, oy - 2, 4, 5, app.trimRamp);
      wBuf.rect(ox - 1, oy - 1, 3, 3, wood[1]);
      break;
    case "sword":
    case "greatsword": {
      const len = app.weapon === "greatsword" ? 16 : 13;
      const th = app.weapon === "greatsword" ? 3 : 2;
      wBuf.line(ox - 4, oy, ox, oy, wood[1], 2);
      wBuf.rect(ox - 1, oy - 3, 2, 7, gold[2]);
      wBuf.line(ox + 1, oy, ox + len, oy, steel[2], th);
      wBuf.line(ox + 2, oy - 1, ox + len, oy - 1, steel[3], 1);
      wBuf.px(ox + len + 1, oy, acc[3]);
      break;
    }
    case "saber":
      wBuf.line(ox - 3, oy, ox, oy, wood[1], 2);
      wBuf.rect(ox - 1, oy - 2, 2, 5, gold[2]);
      wBuf.line(ox + 1, oy, ox + 10, oy - 1, steel[2], 3);
      wBuf.line(ox + 10, oy - 1, ox + 15, oy - 4, steel[3], 2);
      break;
    case "twin_daggers":
      wBuf.line(ox - 2, oy + 2, ox + 8, oy - 3, steel[3], 2);
      wBuf.line(ox - 1, oy - 3, ox + 9, oy + 2, acc[2], 2);
      wBuf.rect(ox - 2, oy - 1, 2, 3, gold[2]);
      break;
    case "axe":
      wBuf.line(ox - 6, oy, ox + 12, oy, wood[2], 2);
      wBuf.ellipse(ox + 11, oy - 4, 4.5, 4, steel);
      wBuf.ellipse(ox + 11, oy + 3, 3.5, 3, steel);
      wBuf.line(ox + 14, oy - 6, ox + 14, oy + 5, steel[3], 1);
      break;
    case "shield_sword":
      wBuf.shadedRect(ox - 2, oy - 6, 8, 12, app.robeRamp);
      wBuf.rect(ox, oy - 4, 4, 8, gold[2]);
      wBuf.line(ox + 5, oy - 2, ox + 14, oy - 6, steel[3], 2);
      break;
    case "bow":
      wBuf.line(ox + 2, oy - 9, ox + 7, oy, wood[2], 2);
      wBuf.line(ox + 7, oy, ox + 2, oy + 9, wood[2], 2);
      wBuf.line(ox + 2, oy - 8, ox + 2, oy + 8, BONE_RAMP[2] ? hexToRGBA32(BONE_RAMP[2]) : WHITE_U32, 1);
      wBuf.line(ox - 2, oy, ox + 11, oy, acc[3], 1);
      break;
    case "staff":
      wBuf.line(ox - 8, oy, ox + 11, oy, wood[2], 2);
      wBuf.ellipse(ox + 13, oy, 3.5, 3.5, acc);
      wBuf.px(ox + 13, oy - 1, WHITE_U32);
      break;
    case "guqin":
      wBuf.shadedRect(ox - 4, oy - 3, 14, 6, wood);
      wBuf.line(ox - 2, oy - 1, ox + 8, oy - 1, gold[3], 1);
      wBuf.line(ox - 2, oy + 1, ox + 8, oy + 1, gold[3], 1);
      break;
    case "talisman":
      wBuf.shadedRect(ox + 2, oy - 6, 6, 11, gold);
      wBuf.line(ox + 4, oy - 4, ox + 6, oy + 2, RED_GLOW_U32, 1);
      wBuf.px(ox + 5, oy - 7, acc[3]);
      break;
    case "umbrella":
      wBuf.line(ox - 6, oy + 2, ox + 8, oy - 5, wood[2], 1);
      wBuf.ellipse(ox + 8, oy - 6, 7.5, 3.8, app.trimRamp);
      wBuf.px(ox + 10, oy - 8, WHITE_U32);
      break;
    case "needles":
      for (let i = -1; i <= 1; i++) {
        wBuf.line(ox + 1, oy + i * 3, ox + 11, oy + i * 2, steel[3], 1);
        wBuf.px(ox + 12, oy + i * 2, acc[3]);
      }
      break;
    case "gourd":
      wBuf.ellipse(ox + 5, oy + 2, 4, 4.2, gold);
      wBuf.ellipse(ox + 5, oy - 3, 2.8, 2.8, gold);
      wBuf.rect(ox + 3, oy - 1, 4, 2, app.trimRamp[2]);
      break;
    case "whip":
      wBuf.line(ox - 2, oy, ox + 5, oy - 3, app.trimRamp[2], 2);
      wBuf.line(ox + 5, oy - 3, ox + 12, oy + 2, app.accentRamp[2], 2);
      wBuf.line(ox + 12, oy + 2, ox + 17, oy - 2, acc[3], 1);
      break;
    default: // orbs
      wBuf.ellipse(ox + 8, oy - 3, 3.2, 3.2, acc);
      wBuf.ellipse(ox + 13, oy + 3, 2.4, 2.4, gold);
      break;
  }

  // White pixel slash glint on active attack frame!
  if (atkProg > 0.25 && atkProg < 0.78) {
    wBuf.line(ox + 12, oy - 8, ox + 19, oy, WHITE_U32, 1);
    wBuf.line(ox + 19, oy, ox + 13, oy + 8, acc[3], 1);
  }

  buf.blitLayer(wBuf, wx - ox, wy - oy, angle, ox, oy, true);
}

/**
 * Renders a crisp 48x48 animated pixel-art frame for ANY of the 200 heroes!
 * animState: 0=IDLE, 1=WALK, 2=ATTACK, 3=CAST
 */
export function renderHeroToCanvas(hero, animState, tSec, hitFlash, canvas, ctx) {
  const app = getHeroAppearance(hero);
  const skin = rampU32(SKIN_RAMP);
  const gold = rampU32(GOLD_RAMP);
  const steel = rampU32(STEEL_RAMP);

  OUT48.clear();

  // Real-time procedural skeletal timing
  const isWalk = animState === 1;
  const isAtk = animState === 2;
  const isCast = animState === 3;
  const breath = Math.round(Math.sin(tSec * 3.4 + hero.id) * 0.8);
  const walkCycle = isWalk ? Math.sin(tSec * 12.5) : 0;
  const stride = Math.round(walkCycle * 3.0);
  const walkBounce = isWalk ? -Math.abs(Math.round(Math.cos(tSec * 12.5) * 1.8)) : 0;
  const atkProg = isAtk ? ((tSec * 3.2) % 1.0) : 0;
  const lungeX = isAtk ? Math.round(Math.sin(atkProg * Math.PI) * 3.5) : 0;

  // Authentic knockback/lunge body tilt (like the attached screenshot!)
  const bodyTilt = hitFlash > 0.15 ? -0.22 : (isAtk ? Math.sin(atkProg * Math.PI) * 0.16 : isWalk ? 0.06 : 0);

  const cx = 24 + lungeX;
  const baseCy = (app.hasMount ? 24 : 29) + walkBounce + breath;

  // 1. LAYER 0: Back Relic / Floating Golden Halo / Banner / Cape
  L48.clear();
  drawBackRelic(L48, app, cx, baseCy, tSec, animState);
  OUT48.blitLayer(L48, 0, 0, bodyTilt * 0.5, cx, baseCy + 8, true);

  // 2. LAYER 1: Optional Spirit Beast Mount OR Animated Striding Legs
  if (app.hasMount) {
    L48.clear();
    drawSpiritMount(L48, app, cx, baseCy + 5, stride);
    OUT48.blitLayer(L48, 0, 0, bodyTilt * 0.35, cx, baseCy + 14, true);
  } else {
    L48.clear();
    const bootRamp = app.outfitStyle === "armor" ? steel : app.robeRamp;
    // Left & right boots alternating cleanly
    L48.shadedRect(cx - 5 + stride, baseCy + 9 - Math.max(0, stride), 4, 5, bootRamp);
    L48.shadedRect(cx + 1 - stride, baseCy + 9 - Math.max(0, -stride), 4, 5, bootRamp);
    OUT48.blitLayer(L48, 0, 0, 0, cx, baseCy + 10, true);
  }

  // 3. LAYER 2: Torso / Layered Eastern Robe or Armor
  L48.clear();
  if (app.outfitStyle === "armor") {
    L48.shadedRect(cx - 7, baseCy - 1, 14, 11, app.robeRamp);
    // Heavy shoulder pauldrons + gold chest emblem + armored fauld
    L48.ellipse(cx - 7, baseCy + 1, 3.2, 2.8, steel);
    L48.ellipse(cx + 7, baseCy + 1, 3.2, 2.8, steel);
    L48.rect(cx - 6, baseCy + 5, 12, 2, gold[2]);
    L48.rect(cx - 2, baseCy + 1, 4, 4, app.trimRamp[2]);
  } else {
    // Flowing layered Hanfu / Qing Robe with flared skirt & gold sash
    L48.shadedRect(cx - 6, baseCy - 1, 12, 11, app.robeRamp);
    L48.shadedRect(cx - 7, baseCy + 6, 14, 5, app.robeRamp);
    // Diagonal crossed collar + waist sash + tassel
    L48.line(cx - 4, baseCy, cx + 2, baseCy + 5, app.trimRamp[2], 2);
    L48.line(cx + 4, baseCy, cx - 1, baseCy + 5, app.trimRamp[3], 1);
    L48.rect(cx - 6, baseCy + 5, 12, 2, app.trimRamp[2]);
    L48.rect(cx - 1, baseCy + 6, 2, 5, gold[2]);
  }
  OUT48.blitLayer(L48, 0, 0, bodyTilt, cx, baseCy + 8, true);

  // 4. LAYER 3: Oversized 2-Head-Tall Cute Chibi Head + Hair + Headgear!
  L48.clear();
  const hx = cx;
  const hy = baseCy - 9;

  // Back long hair flowing behind shoulders
  if (app.longHair) {
    const hSway = Math.round(Math.sin(tSec * 4.2 + hero.id) * 1.1);
    L48.ellipse(hx - 5 + hSway, hy + 5, 4.5, 6.5, app.hairRamp);
    L48.ellipse(hx + 5 + hSway, hy + 4, 3.5, 5.5, app.hairRamp);
  }

  // Round cute chibi face
  L48.ellipse(hx, hy, 7.2, 6.4, skin);
  // Rosy chibi cheeks
  L48.rect(hx - 5, hy + 2, 2, 1, CHEEK_U32);
  L48.rect(hx + 4, hy + 2, 2, 1, CHEEK_U32);

  // Expressive pixel eyes (blink occasionally, fierce on attack!)
  const blink = (Math.floor(tSec * 2 + hero.id) % 13 === 0) && !isAtk;
  if (blink) {
    L48.rect(hx - 4, hy + 1, 2, 1, EYE_U32);
    L48.rect(hx + 2, hy + 1, 2, 1, EYE_U32);
  } else {
    L48.rect(hx - 4, hy - 1, 2, 3, app.eyeCol);
    L48.rect(hx + 2, hy - 1, 2, 3, app.eyeCol);
    L48.px(hx - 4, hy - 1, WHITE_U32);
    L48.px(hx + 2, hy - 1, WHITE_U32);
  }

  // Optional assassin face mask or elder beard
  if (app.hasMask) {
    L48.rect(hx - 5, hy + 2, 10, 4, app.robeRamp[0]);
    L48.rect(hx - 4, hy + 3, 8, 2, app.robeRamp[1]);
  } else if (app.hasBeard) {
    L48.ellipse(hx, hy + 6, 4.2, 3.2, app.hairRamp);
  }

  // Lush pixel bangs & hair crown with glossy specular highlight dots!
  L48.ellipse(hx, hy - 4, 7.8, 4.4, app.hairRamp);
  L48.rect(hx - 7, hy - 4, 3, 5, app.hairRamp[1]);
  L48.rect(hx + 5, hy - 4, 3, 4, app.hairRamp[1]);
  L48.rect(hx - 3, hy - 6, 2, 1, app.hairRamp[3]);
  L48.rect(hx + 1, hy - 6, 3, 1, app.hairRamp[3]);

  // Iconic Eastern Headpieces
  switch (app.headgear) {
    case "medicine_cap": // Cute colorful apothecary cap like 阿藥!
      L48.shadedRect(hx - 5, hy - 11, 10, 5, app.trimRamp);
      L48.rect(hx - 3, hy - 10, 6, 2, gold[2]);
      L48.px(hx, hy - 12, app.accentRamp[3]);
      break;
    case "qing_official": // Imperial Qing hat with red tassel & gold button
      L48.ellipse(hx, hy - 7, 9.2, 2.2, app.robeRamp);
      L48.ellipse(hx, hy - 9, 5.2, 2.8, app.robeRamp);
      L48.rect(hx - 3, hy - 11, 6, 2, RED_GLOW_U32);
      L48.px(hx, hy - 12, gold[3]);
      break;
    case "bamboo_hat": // Iconic martial artist conical douli
      L48.ellipse(hx, hy - 7, 11.2, 2.5, gold);
      L48.ellipse(hx, hy - 9, 6.0, 2.5, gold);
      L48.px(hx, hy - 11, gold[3]);
      break;
    case "taoist_crown": // Gold lotus Taoist hairpin crown
      L48.shadedRect(hx - 3, hy - 11, 6, 4, gold);
      L48.line(hx - 6, hy - 9, hx + 6, hy - 9, gold[3], 1);
      L48.px(hx, hy - 10, app.accentRamp[3]);
      break;
    case "war_helm": // Winged bronze/steel warrior helmet
      L48.ellipse(hx, hy - 6, 8.2, 4.2, steel);
      L48.line(hx - 8, hy - 7, hx - 11, hy - 11, gold[2], 2);
      L48.line(hx + 8, hy - 7, hx + 11, hy - 11, gold[2], 2);
      L48.rect(hx - 1, hy - 12, 3, 4, RED_GLOW_U32);
      break;
    case "jade_hairpin":
      L48.ellipse(hx - 5, hy - 7, 2.6, 2.6, app.hairRamp);
      L48.ellipse(hx + 5, hy - 7, 2.6, 2.6, app.hairRamp);
      L48.line(hx - 8, hy - 8, hx + 8, hy - 6, gold[2], 1);
      L48.px(hx - 8, hy - 7, app.accentRamp[3]);
      L48.px(hx + 8, hy - 5, app.accentRamp[3]);
      break;
    case "twin_buns":
      L48.ellipse(hx - 7, hy - 6, 3.0, 3.0, app.hairRamp);
      L48.ellipse(hx + 7, hy - 6, 3.0, 3.0, app.hairRamp);
      L48.rect(hx - 7, hy - 4, 2, 2, app.trimRamp[2]);
      L48.rect(hx + 6, hy - 4, 2, 2, app.trimRamp[2]);
      break;
    case "fox_ears":
    case "wolf_ears":
      L48.line(hx - 6, hy - 6, hx - 8, hy - 12, app.hairRamp[2], 2);
      L48.line(hx + 6, hy - 6, hx + 8, hy - 12, app.hairRamp[2], 2);
      L48.px(hx - 7, hy - 9, app.headgear === "fox_ears" ? CHEEK_U32 : WHITE_U32);
      L48.px(hx + 7, hy - 9, app.headgear === "fox_ears" ? CHEEK_U32 : WHITE_U32);
      break;
    case "dragon_horns":
      L48.line(hx - 5, hy - 7, hx - 9, hy - 13, gold[2], 2);
      L48.line(hx + 5, hy - 7, hx + 9, hy - 13, gold[2], 2);
      L48.px(hx - 9, hy - 13, app.accentRamp[3]);
      L48.px(hx + 9, hy - 13, app.accentRamp[3]);
      break;
    case "hood":
      L48.ellipse(hx, hy - 4, 8.6, 5.2, app.robeRamp);
      break;
    default: // headband
      L48.rect(hx - 7, hy - 6, 14, 2, app.trimRamp[2]);
      L48.px(hx, hy - 6, gold[3]);
      break;
  }
  OUT48.blitLayer(L48, 0, 0, bodyTilt * 0.85, cx, baseCy + 4, true);

  // 5. LAYER 4: Front Hand + Animated Pixel Weapon!
  const handX = cx + 6 + (isAtk ? Math.round(Math.sin(atkProg * Math.PI) * 5) : 0);
  const handY = baseCy + 2 + (isCast ? -5 : Math.round(walkCycle * 1.4));
  let wepAng = -0.25 + Math.sin(tSec * 3.0) * 0.08;
  if (isWalk) wepAng = -0.15 + walkCycle * 0.25;
  if (isAtk) {
    if (app.weapon === "spear" || app.weapon === "needles" || app.weapon === "bow") {
      wepAng = -0.05; // Snappy horizontal spear thrust!
    } else {
      wepAng = -1.35 + atkProg * 2.55; // Overhead-to-down slash arc!
    }
  } else if (isCast) {
    wepAng = -1.25 + Math.sin(tSec * 12) * 0.25;
  }
  drawWeapon(OUT48, app, handX, handY, wepAng, atkProg);

  // Cute pixel hand gripping the weapon
  L48.clear();
  L48.ellipse(handX, handY, 2.0, 2.0, skin);
  OUT48.blitLayer(L48, 0, 0, 0, 24, 24, true);

  if (hitFlash > 0.18) OUT48.applyHitFlash();
  OUT48.writeToCanvas(canvas, ctx);
}

// -------------------- WOODEN SPIRIT GOLEM MINIONS (INSPIRED BY USER'S SCREENSHOT!) --------------------

export function renderMinionToCanvas(minion, tSec, canvas, ctx) {
  const isBlue = minion.team === 0;
  const teamRamp = rampU32(isBlue ? FACTION_PALETTES.water_pagoda.primary : FACTION_PALETTES.fire_caldera.primary);
  const wood = rampU32(WOOD_RAMP);
  const vine = rampU32(VINE_RAMP);
  const gold = rampU32(GOLD_RAMP);

  OUT48.clear();
  const stride = Math.round(Math.sin(tSec * 10 + minion.bob) * 2.5);
  const bounce = -Math.abs(Math.round(Math.cos(tSec * 10 + minion.bob) * 1.4));
  const hitTilt = minion.hitFlash > 0.15 ? -0.28 : Math.sin(tSec * 5 + minion.bob) * 0.06;
  const cx = 24, cy = 28 + bounce;

  if (minion.mtype === "MELEE") {
    // Iconic Vine-Wrapped Wooden Spirit Golem (literally inspired by the wooden golems in user's screenshot!)
    L48.clear();
    // Stubby wooden legs
    L48.shadedRect(cx - 5 + stride, cy + 7, 3, 6, wood);
    L48.shadedRect(cx + 2 - stride, cy + 7, 3, 6, wood);
    // Cylindrical bark torso + carved tree-stump top + glowing moss sprouts on shoulders
    L48.shadedRect(cx - 6, cy - 8, 12, 16, wood);
    L48.rect(cx - 5, cy - 9, 10, 2, rampU32(BONE_RAMP)[2]); // Cut wood top ring
    // Wrapped bright green vines criss-crossing the torso!
    L48.line(cx - 6, cy - 2, cx + 6, cy + 3, vine[2], 2);
    L48.line(cx - 6, cy + 4, cx + 6, cy - 1, vine[1], 1);
    L48.ellipse(cx - 8, cy - 8, 2.5, 2.2, vine); // Shoulder moss leaf puff
    L48.ellipse(cx + 8, cy - 8, 2.5, 2.2, vine);
    // Faction headband + glowing wooden-doll eyes!
    L48.rect(cx - 6, cy - 6, 12, 2, teamRamp[2]);
    L48.rect(cx - 3, cy - 3, 2, 2, isBlue ? CYAN_GLOW_U32 : gold[3]);
    L48.rect(cx + 2, cy - 3, 2, 2, isBlue ? CYAN_GLOW_U32 : gold[3]);
    // Swinging vine-arm forward
    L48.line(cx + 5, cy - 1, cx + 11, cy + 2 - stride, vine[2], 2);
    L48.line(cx - 5, cy - 1, cx - 10, cy + 2 + stride, wood[2], 2);
    OUT48.blitLayer(L48, 0, 0, hitTilt, cx, cy + 8, true);
  } else if (minion.mtype === "RANGED") {
    // Floating Talisman Paper-Doll Spirit Mage
    const hover = Math.round(Math.sin(tSec * 5 + minion.bob) * 2.2);
    L48.clear();
    L48.shadedRect(cx - 5, cy - 6 + hover, 10, 12, teamRamp);
    L48.ellipse(cx, cy - 10 + hover, 5.2, 4.8, rampU32(BONE_RAMP));
    L48.shadedRect(cx - 2, cy - 14 + hover, 4, 7, gold); // Forehead yellow talisman!
    L48.px(cx, cy - 11 + hover, RED_GLOW_U32);
    L48.ellipse(cx + 9, cy - 4 + hover, 2.6, 2.6, isBlue ? rampU32(FACTION_PALETTES.metal_snowblade.accent) : rampU32(FACTION_PALETTES.fire_caldera.trim));
    OUT48.blitLayer(L48, 0, 0, hitTilt, cx, cy, true);
  } else {
    // Armored Bronze-Wood Siege Cannon Golem!
    L48.clear();
    L48.shadedRect(cx - 9, cy - 4, 18, 12, wood);
    L48.shadedRect(cx - 8, cy - 7, 16, 4, teamRamp);
    L48.shadedRect(cx + 3, cy - 5, 11, 5, rampU32(STEEL_RAMP)); // Cannon barrel
    L48.rect(cx + 13, cy - 4, 2, 3, isBlue ? CYAN_GLOW_U32 : RED_GLOW_U32);
    L48.ellipse(cx - 6, cy + 9, 4, 4, gold);
    L48.ellipse(cx + 6, cy + 9, 4, 4, gold);
    OUT48.blitLayer(L48, 0, 0, hitTilt * 0.5, cx, cy + 8, true);
  }

  if (minion.hitFlash > 0.18) OUT48.applyHitFlash();
  OUT48.writeToCanvas(canvas, ctx);
}

// -------------------- ELEMENTAL PIXEL JUNGLE MONSTERS & BOSSES (64x64) --------------------

export function renderMonsterToCanvas(monster, tSec, canvas, ctx) {
  OUT64.clear();
  L64.clear();

  const cx = 32, cy = 36;
  const breath = Math.round(Math.sin(tSec * 3.5) * 1.6);
  const flap = Math.round(Math.sin(tSec * 7.5) * 5.0);
  const tilt = monster.hitFlash > 0.15 ? -0.18 : 0;

  const k = monster.monsterKind;
  if (k === "BLUE_BUFF") {
    // 寒玉白虎 — Armored Frost White Tiger
    const fur = rampU32(["#6a829c", "#a8c2d9", "#e0f2ff", "#ffffff"]);
    const ice = rampU32(FACTION_PALETTES.metal_snowblade.accent);
    L64.ellipse(cx - 2, cy + 2 + breath, 14, 10, fur);
    L64.shadedRect(cx - 13, cy + 8, 5, 10, fur);
    L64.shadedRect(cx + 6, cy + 8, 5, 10, fur);
    L64.ellipse(cx + 10, cy - 5 + breath, 9.5, 8.5, fur);
    L64.line(cx - 10, cy - 5 + breath, cx - 2, cy - 14 + breath, ice[2], 3); // Ice crystal dorsal spikes
    L64.line(cx - 2, cy - 6 + breath, cx + 5, cy - 15 + breath, ice[3], 2);
    L64.rect(cx + 12, cy - 7 + breath, 3, 2, CYAN_GLOW_U32);
    L64.line(cx - 15, cy + breath, cx - 22, cy - 7 + breath, ice[2], 2);
  } else if (k === "RED_BUFF") {
    // 炎陽朱雀 — Flaming Vermilion Phoenix
    const fire = rampU32(FACTION_PALETTES.fire_caldera.primary);
    const gold = rampU32(GOLD_RAMP);
    const hover = Math.round(Math.sin(tSec * 4.5) * 3.5);
    L64.ellipse(cx - 13, cy - 4 + hover + flap, 11, 5.5, fire);
    L64.ellipse(cx + 13, cy - 4 + hover + flap, 11, 5.5, fire);
    L64.ellipse(cx, cy + hover, 9.5, 11, fire);
    L64.ellipse(cx, cy - 10 + hover, 6.5, 6, gold);
    L64.rect(cx - 2, cy - 11 + hover, 2, 2, WHITE_U32);
    L64.rect(cx + 2, cy - 11 + hover, 2, 2, WHITE_U32);
    L64.line(cx - 4, cy + 10 + hover, cx - 9, cy + 20 + hover, gold[2], 2);
    L64.line(cx + 4, cy + 10 + hover, cx + 9, cy + 20 + hover, fire[3], 2);
  } else if (k === "DRAKE") {
    // 五行靈龍 — Majestic Winged Eastern Elemental Dragon
    const jade = rampU32(FACTION_PALETTES.water_pagoda.accent);
    const gold = rampU32(GOLD_RAMP);
    const hover = Math.round(Math.sin(tSec * 3.6) * 3.0);
    // Sweeping animated dragon wings
    L64.ellipse(cx - 16, cy - 8 + hover + flap, 13, 6.5, jade);
    L64.ellipse(cx + 16, cy - 8 + hover + flap, 13, 6.5, jade);
    // Coiled dragon torso + glowing golden chest
    L64.ellipse(cx, cy + 4 + hover, 11, 13, jade);
    L64.ellipse(cx, cy + 5 + hover, 6, 8, gold);
    // Antlered dragon head
    L64.ellipse(cx, cy - 11 + hover, 8.5, 7, jade);
    L64.line(cx - 5, cy - 17 + hover, cx - 10, cy - 25 + hover, gold[2], 2);
    L64.line(cx + 5, cy - 17 + hover, cx + 10, cy - 25 + hover, gold[2], 2);
    L64.rect(cx - 4, cy - 12 + hover, 2, 2, gold[3]);
    L64.rect(cx + 3, cy - 12 + hover, 2, 2, gold[3]);
  } else if (k === "BARON") {
    // 鴻蒙聖獸 — Colossal Cosmic Five-Elements Qilin-Hydra Boss
    const cos = rampU32(FACTION_PALETTES.abyss_maelstrom.trim);
    const gold = rampU32(GOLD_RAMP);
    L64.ellipse(cx, cy + 6 + breath, 16, 15, cos);
    L64.ellipse(cx, cy - 10 + breath, 12, 10, cos);
    // 3 cosmic horns + glowing eyes
    L64.line(cx - 8, cy - 16 + breath, cx - 14, cy - 26 + breath, gold[2], 3);
    L64.line(cx, cy - 19 + breath, cx, cy - 28 + breath, CYAN_GLOW_U32, 3);
    L64.line(cx + 8, cy - 16 + breath, cx + 14, cy - 26 + breath, gold[2], 3);
    L64.rect(cx - 6, cy - 11 + breath, 3, 2, RED_GLOW_U32);
    L64.rect(cx + 3, cy - 11 + breath, 3, 2, RED_GLOW_U32);
    // 5 Orbiting Five-Elements Orbs!
    const orbCols = ["#38bdf8", "#4ade80", "#f97316", "#facc15", "#e2e8f0"].map(hexToRGBA32);
    for (let i = 0; i < 5; i++) {
      const a = tSec * 2.4 + (i / 5) * Math.PI * 2;
      L64.ellipse(cx + Math.cos(a) * 23, cy - 2 + Math.sin(a) * 14, 3.0, 3.0, null, orbCols[i]);
    }
  } else {
    // 靈森妖狼 — Mossy Jade Forest Wolf
    const wolf = rampU32(FACTION_PALETTES.wood_worldtree.primary);
    L64.ellipse(cx - 1, cy + 4 + breath, 12, 7.5, wolf);
    L64.shadedRect(cx - 10, cy + 9, 4, 8, wolf);
    L64.shadedRect(cx + 5, cy + 9, 4, 8, wolf);
    L64.ellipse(cx + 9, cy - 2 + breath, 7, 6, wolf);
    L64.line(cx + 6, cy - 7 + breath, cx + 4, cy - 13 + breath, wolf[2], 2);
    L64.line(cx + 11, cy - 7 + breath, cx + 13, cy - 13 + breath, wolf[2], 2);
    L64.rect(cx + 11, cy - 3 + breath, 2, 2, rampU32(GOLD_RAMP)[3]);
  }

  OUT64.blitLayer(L64, 0, 0, tilt, cx, cy + 6, true);
  if (monster.hitFlash > 0.18) OUT64.applyHitFlash();
  OUT64.writeToCanvas(canvas, ctx);
}

// -------------------- CRISP PIXEL PORTRAITS & SKILL ICONS (ZERO PNG DOWNLOADS!) --------------------

const PORTRAIT_CACHE = new Map();
export function getHeroPortraitDataURL(hero) {
  if (PORTRAIT_CACHE.has(hero.id)) return PORTRAIT_CACHE.get(hero.id);
  // Render hero at idle frame on 48x48, crop tightly around head + headgear + shoulders into 32x32 crisp portrait!
  const c48 = document.createElement("canvas");
  c48.width = 48; c48.height = 48;
  renderHeroToCanvas(hero, 0, 0.2, 0, c48, c48.getContext("2d"));

  const out = document.createElement("canvas");
  out.width = 32; out.height = 32;
  const octx = out.getContext("2d");
  octx.imageSmoothingEnabled = false;
  // Subtle faction radial backdrop
  const fp = FACTION_PALETTES[hero.faction] || FACTION_PALETTES.metal_snowblade;
  octx.fillStyle = fp.primary[0];
  octx.fillRect(0, 0, 32, 32);
  octx.fillStyle = fp.primary[1];
  octx.fillRect(3, 3, 26, 26);
  octx.drawImage(c48, 8, 5, 32, 32, 0, 0, 32, 32);

  const url = out.toDataURL();
  PORTRAIT_CACHE.set(hero.id, url);
  return url;
}

const SKILL_ICON_CACHE = new Map();
export function getSkillIconDataURL(skill, factionId, slotIdx) {
  const key = `${factionId}_${skill.pattern || slotIdx}_${skill.name.slice(0, 2)}`;
  if (SKILL_ICON_CACHE.has(key)) return SKILL_ICON_CACHE.get(key);

  const buf = new PixelBuf(28, 28);
  const lay = new PixelBuf(28, 28);
  const fp = FACTION_PALETTES[factionId] || FACTION_PALETTES.metal_snowblade;
  const bg = rampU32(fp.primary);
  const gold = rampU32(GOLD_RAMP);
  const acc = rampU32(fp.accent);
  const steel = rampU32(STEEL_RAMP);

  // Deep pixel circle background
  buf.ellipse(14, 14, 12.5, 12.5, bg);

  const pat = skill.pattern || "skillshot";
  const nm = skill.name || "";
  if (/扇|風|羽/.test(nm) || pat === "cone") {
    // Golden Fan / Feathers (like 銅羽 & 金扇 in screenshot!)
    for (let i = -2; i <= 2; i++) {
      const a = -Math.PI / 2 + i * 0.34;
      lay.line(14, 21, 14 + Math.cos(a) * 13, 21 + Math.sin(a) * 13, i % 2 === 0 ? gold[2] : gold[3], 2);
    }
  } else if (/回春|療|護|蓮|生|癒/.test(nm) || pat === "ally_support" || pat === "aura_ally") {
    // Lotus Blossom Heal (like 回春 in screenshot!)
    lay.ellipse(14, 16, 7, 4, rampU32(VINE_RAMP));
    lay.ellipse(14, 12, 5.5, 5, rampU32(FACTION_PALETTES.water_pagoda.trim));
    lay.ellipse(14, 11, 2.5, 2.5, gold);
  } else if (pat === "dash" || pat === "dash_target" || /閃|步|躍|影|突/.test(nm)) {
    // Swift Dash Boot / Wind Trail (like 跳躍/閃避 in screenshot!)
    lay.shadedRect(10, 14, 9, 6, rampU32(FACTION_PALETTES.fire_caldera.primary));
    lay.line(4, 12, 12, 12, WHITE_U32, 2);
    lay.line(5, 16, 10, 16, acc[3], 1);
    lay.line(17, 10, 22, 6, gold[3], 2);
  } else if (pat === "aoe_circle" || pat === "zone" || pat === "global_strike") {
    // Celestial Star / Meteor Burst
    lay.ellipse(14, 14, 6.5, 6.5, acc);
    lay.line(14, 4, 14, 24, gold[3], 2);
    lay.line(4, 14, 24, 14, gold[3], 2);
    lay.ellipse(14, 14, 3, 3, null, WHITE_U32);
  } else if (pat === "buff_self" || pat === "summon_turret") {
    // Golden Shield / Spirit Seal
    lay.shadedRect(8, 7, 12, 13, gold);
    lay.ellipse(14, 13, 3.5, 3.5, acc);
  } else {
    // Crisp Diagonal Blade / Spear Strike
    lay.line(6, 21, 21, 6, steel[2], 3);
    lay.line(7, 20, 21, 6, steel[3], 1);
    lay.line(9, 15, 13, 19, gold[2], 2);
    lay.px(22, 5, WHITE_U32);
  }

  buf.blitLayer(lay, 0, 0, 0, 14, 14, true);

  const c = document.createElement("canvas");
  buf.writeToCanvas(c, c.getContext("2d"));
  const url = c.toDataURL();
  SKILL_ICON_CACHE.set(key, url);
  return url;
}

/**
 * Generates a crisp 64x64 dotted pixel-grid AoE indicator canvas (like the red dotted circle on the left of user's screenshot!)
 */
export function createPixelAoEGridCanvas(hexColor = "#ef4444") {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 64, 64);
  const cx = 31.5, cy = 31.5, rOuter = 29.5, rInner = 27.0;

  ctx.fillStyle = hexColor;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= rOuter && d >= rInner) {
        ctx.globalAlpha = 0.92;
        ctx.fillRect(x, y, 1, 1);
      } else if (d < rInner && (x % 3 === 0 && y % 3 === 0)) {
        ctx.globalAlpha = 0.62;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  return c;
}
