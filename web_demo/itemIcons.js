/**
 * 《五行靈域：百將亂鬥》 (WuXing Rift MOBA)
 * Crisp Procedural Pixel-Art Item Icon Generator (ALL 72 Items!)
 *
 * Paints 24x24 pixel-art RPG equipment icons with:
 *  - Tier-coded ornate pixel border & radial backdrop (T1 Iron, T2 Sapphire, T3 Mythic Gold)
 *  - 20+ distinct handcrafted Eastern-fantasy weapon/armor/relic pixel silhouettes
 *  - Automatic 1px crisp dark pixel outline + metallic specular gleam + elemental glow
 */

const ICON_CACHE = new Map();

// Palette resolver based on Chinese item name & category
function resolveItemPalette(it) {
  const txt = `${it.id} ${it.cn_name}`;
  if (/雪|冰|寒|霜|玄冰/.test(txt)) return { main: "#7dd3fc", hi: "#e0f2fe", dk: "#0369a1", acc: "#38bdf8", glow: "rgba(56,189,248,0.45)" };
  if (/火|炎|赤|熔|熾|日炎/.test(txt)) return { main: "#f97316", hi: "#fef08a", dk: "#9a3412", acc: "#ef4444", glow: "rgba(249,115,22,0.48)" };
  if (/血|嗜|噬|紅玉|燃血/.test(txt)) return { main: "#e11d48", hi: "#fda4af", dk: "#881337", acc: "#fb7185", glow: "rgba(225,29,72,0.45)" };
  if (/雷|迅|九霄|疾風/.test(txt)) return { main: "#facc15", hi: "#fef9c3", dk: "#a16207", acc: "#38bdf8", glow: "rgba(250,204,21,0.45)" };
  if (/影|幽|蝕|深淵|虛空|玄冥/.test(txt)) return { main: "#a855f7", hi: "#e9d5ff", dk: "#581c87", acc: "#c084fc", glow: "rgba(168,85,247,0.48)" };
  if (/青|蓮|竹|木|森|藤|古樹|建木|回春|仙靈|翡翠/.test(txt)) return { main: "#34d399", hi: "#d1fae5", dk: "#065f46", acc: "#facc15", glow: "rgba(52,211,153,0.45)" };
  if (/金|皇|天子|鴻蒙|古殿|霸王|星辰|招財|三才/.test(txt)) return { main: "#f59e0b", hi: "#fef08a", dk: "#92400e", acc: "#fde047", glow: "rgba(245,158,11,0.48)" };
  if (/滄溟|鎮海|碧藍|月華|靈淵/.test(txt)) return { main: "#0ea5e9", hi: "#bae6fd", dk: "#075985", acc: "#67e8f9", glow: "rgba(14,165,233,0.45)" };
  // Category fallbacks
  if (it.category === "AP") return { main: "#60a5fa", hi: "#dbeafe", dk: "#1e40af", acc: "#c084fc", glow: "rgba(96,165,250,0.4)" };
  if (it.category === "TANK") return { main: "#94a3b8", hi: "#f1f5f9", dk: "#334155", acc: "#38bdf8", glow: "rgba(148,163,184,0.35)" };
  if (it.category === "SUPPORT") return { main: "#2dd4bf", hi: "#ccfbf1", dk: "#115e59", acc: "#fde047", glow: "rgba(45,212,191,0.42)" };
  if (it.category === "JUNGLE") return { main: "#f43f5e", hi: "#fecdd3", dk: "#881337", acc: "#facc15", glow: "rgba(244,63,94,0.42)" };
  if (it.category === "BOOTS") return { main: "#d97706", hi: "#fde68a", dk: "#78350f", acc: "#38bdf8", glow: "rgba(217,119,6,0.38)" };
  return { main: "#cbd5e1", hi: "#f8fafc", dk: "#475569", acc: "#f59e0b", glow: "rgba(203,213,225,0.35)" };
}

function resolveSilhouette(it) {
  const id = it.id || "";
  const cn = it.cn_name || "";
  if (it.category === "BOOTS" || /靴|履|鞋/.test(cn)) return "boots";
  if (/crown|冠/.test(id + cn)) return "crown";
  if (/hourglass|沙漏/.test(id + cn)) return "hourglass";
  if (/gourd|葫蘆/.test(id + cn)) return "gourd";
  if (/mask|guise|面具/.test(id + cn)) return "mask";
  if (/mirror|鏡/.test(id + cn)) return "mirror";
  if (/bell|鐘/.test(id + cn)) return "bell";
  if (/drum|鼓|號角/.test(id + cn)) return "drum";
  if (/censer|idol|香爐/.test(id + cn)) return "censer";
  if (/lantern|明燈/.test(id + cn)) return "lantern";
  if (/ring|戒/.test(id + cn)) return "ring";
  if (/pouch|袋/.test(id + cn)) return "pouch";
  if (/charm|jade|玉佩/.test(id + cn)) return "jade";
  if (/gauntlet|護腕|血手/.test(id + cn)) return "gauntlet";
  if (/bow|zeal|弓/.test(id + cn)) return "bow";
  if (/cleaver|斧/.test(id + cn)) return "axe";
  if (/warhammer|pickaxe|錘|鎬/.test(id + cn)) return "hammer";
  if (/halberd|spear|glaive|戟|槍|偃月刀/.test(id + cn)) return "spear";
  if (/staff|wand|scepter|杖/.test(id + cn) && it.category === "AP") return "staff";
  if (/tome|chapter|scroll|法典|卷|書/.test(id + cn)) return "tome";
  if (/orb|bead|sapphire|ruby|blight|kindlegem|bami|heart|珠|晶|石|灰燼|聖心|球/.test(id + cn)) return "orb";
  if (/shield|aegis|shell|盾|龜甲/.test(id + cn)) return "shield";
  if (/cloak|mantle|negatron|披風|斗篷|魔篷/.test(id + cn)) return "cloak";
  if (/armor|vest|carapace|robe|甲|鎧|袍/.test(id + cn)) return "armor";
  if (/dagger|dirk|knife|feather|匕|短刀|短刃|影刃|法刃/.test(id + cn)) return "dagger";
  if (/infinity|bf_sword|巨劍|重劍/.test(id + cn)) return "greatsword";
  return "sword";
}

// 16x16 pixel templates centered in 24x24 grid (pad 4px around)
// Legend: '.' transparent, 'M' main, 'H' highlight, 'D' dark, 'A' accent, 'W' wood/handle, 'G' gold
const TEMPLATES = {
  sword: [
    "..............HH",
    ".............HMM",
    "............HMM.",
    "...........HMM..",
    "..........HMM...",
    ".........HMM....",
    "........HMM.....",
    ".......HMM......",
    "......HMM.......",
    "...G.HMM........",
    "....GGD.........",
    "...WGG..........",
    "..WW.G..........",
    ".WW.............",
    "GG..............",
    "................",
  ],
  greatsword: [
    ".............HHH",
    "............HHMM",
    "...........HHMMD",
    "..........HHMMD.",
    ".........HHMMD..",
    "........HAAHD...",
    ".......HHMMD....",
    "......HHMMD.....",
    "..G..HHMMD......",
    "...GGHMM........",
    "....GGG.........",
    "...WWGG.........",
    "..WW..G.........",
    ".WW.............",
    "GG..............",
    "................",
  ],
  dagger: [
    "................",
    "............HH..",
    "...........HMA..",
    "..........HMMD..",
    ".........HMMD...",
    "........HMMD....",
    ".......HMD......",
    "......HMD.......",
    "....GGMD........",
    ".....GG.........",
    "....WWG.........",
    "...WW...........",
    "..GG............",
    "................",
    "................",
    "................",
  ],
  axe: [
    "..........GGGG..",
    "........HHMMMMD.",
    ".......HHMMAAAD.",
    ".......HHMMMMMD.",
    "........DDWWMMD.",
    ".........WW.DD..",
    "........WW......",
    ".......WW.......",
    "......WW........",
    ".....WW.........",
    "....WW..........",
    "...WW...........",
    "..GG............",
    "................",
    "................",
    "................",
  ],
  hammer: [
    "........DDDDDD..",
    ".......HMMMMMMD.",
    ".......HMAAMMMD.",
    ".......HMMMMMMD.",
    "........DDWWDD..",
    ".........WW.....",
    "........WW......",
    ".......WW.......",
    "......WW........",
    ".....WW.........",
    "....WW..........",
    "...WW...........",
    "..GG............",
    "................",
    "................",
    "................",
  ],
  spear: [
    ".............HH.",
    "............HMA.",
    "...........HMMD.",
    "..........GGMD..",
    ".........AAWW...",
    "........AAWW....",
    "........WW......",
    ".......WW.......",
    "......WW........",
    ".....WW.........",
    "....WW..........",
    "...WW...........",
    "..WW............",
    ".GG.............",
    "................",
    "................",
  ],
  bow: [
    "......WWWW......",
    "....WW....WW....",
    "...W...HH...W...",
    "..W....A.....W..",
    "..W....A......W.",
    ".W.....A......W.",
    ".W..HHAAAAA...W.",
    ".W.....A......W.",
    "..W....A......W.",
    "..W....A.....W..",
    "...W...HH...W...",
    "....WW....WW....",
    "......WWWW......",
    "................",
    "................",
    "................",
  ],
  staff: [
    "..........GGGG..",
    ".........GHHHAG.",
    ".........GAAAAG.",
    ".........GMMMMG.",
    "..........GGGG..",
    ".........WW.....",
    "........WW......",
    ".......WW.......",
    "......WW........",
    ".....WW.........",
    "....WW..........",
    "...WW...........",
    "..WW............",
    ".GG.............",
    "................",
    "................",
  ],
  tome: [
    "................",
    "...GGGGGGGGGG...",
    "..GHHHHHHHHMMG..",
    "..GHHMMMMMMMDG..",
    "..GHMMAAAAMMDG..",
    "..GHMMAAAAMMDG..",
    "..GHMMMMMMMDDG..",
    "..GHMMGGGGMDDG..",
    "..GHMMMMMMMDDG..",
    "..GHMMMMMMMDDG..",
    "..GHMMMMMMMDDG..",
    "..GDDDDDDDDDDG..",
    "...GGGGGGGGGG...",
    "...WWWWWWWWWW...",
    "................",
    "................",
  ],
  orb: [
    "................",
    ".....GGGGGG.....",
    "...GGHHMMMMGG...",
    "..GHHHMMMMMMDG..",
    "..GHHMMAAAMMDG..",
    ".GHHMMAAAAMMMDG.",
    ".GHHMMAAAAMMMDG.",
    ".GHMMMMMMMMMMDG.",
    ".GHMMMMMMMMDDDG.",
    "..GMMMMMMMDDDG..",
    "..GDDDDDDDDDDG..",
    "...GGDDDDDDGG...",
    ".....GGGGGG.....",
    "................",
    "................",
    "................",
  ],
  shield: [
    "................",
    "..GGGGGGGGGGGG..",
    ".GHHHHMMMMMMMDG.",
    ".GHHMMGGGGMMMDG.",
    ".GHHMGAAAAGMMDG.",
    ".GHHMGAAAAGMMDG.",
    ".GHHMMGGGGMMMDG.",
    "..GHMMMMMMMMDG..",
    "..GHMMMMMMMMDG..",
    "...GHMMMMMMDG...",
    "...GHMMMMMMDG...",
    "....GHMMMMDG....",
    ".....GHMMDG.....",
    "......GDDG......",
    ".......GG.......",
    "................",
  ],
  armor: [
    "................",
    "..GGG......GGG..",
    ".GHMMG....GMMDG.",
    ".GHHMMGGGGMMMDG.",
    "..GHHMMMMMMMDG..",
    "..GHHMMAAAMMDG..",
    "...GHMMAAAMDG...",
    "...GHMMMMMMDG...",
    "...GGGGGGGGGG...",
    "...GHMMMMMMDG...",
    "..GHMMDDDDMMDG..",
    "..GHMM....MMDG..",
    "..GGGG....GGGG..",
    "................",
    "................",
    "................",
  ],
  cloak: [
    "................",
    ".....GGGGGG.....",
    "....GHHMMMDG....",
    "...GHHMMMMMDG...",
    "...GHHMMMMMDG...",
    "..GHHMMAAAMMDG..",
    "..GHHMMMMMMMDG..",
    "..GHMMMMMMMMDG..",
    ".GHMMMMMMMMMMDG.",
    ".GHMMMMMMMMMMDG.",
    ".GHMMDDDDDDMMDG.",
    ".GHMM.DDDD.MMDG.",
    "..DD...DD...DD..",
    "................",
    "................",
    "................",
  ],
  boots: [
    "................",
    ".......GGGGGG...",
    "......GHHMMMDG..",
    "......GHHMMMDG..",
    "......GHHMMMDG..",
    "......GHHAAADG..",
    ".....GHHMMMMDG..",
    "....GHHMMMMMDG..",
    "...GHHMMMMMMDG..",
    "..GHHMMMMMMMDG..",
    "..GHHMMMMMMMDG..",
    "..GDDDDDDDDDDG..",
    "..GGGGGGGGGGGG..",
    "................",
    "................",
    "................",
  ],
  crown: [
    "................",
    "................",
    ".......GG.......",
    "..G...GAAG...G..",
    ".GAG..GHHG..GAG.",
    ".GMMG.GHHG.GMMG.",
    ".GMMMGGHHGGMMMG.",
    ".GHHMMMMMMMMMMG.",
    ".GHHMMAAAAMMMDG.",
    ".GHHMMMMMMMMMDG.",
    "..GGGGGGGGGGGG..",
    "..GDDDDDDDDDDG..",
    "................",
    "................",
    "................",
    "................",
  ],
  hourglass: [
    "...GGGGGGGGGG...",
    "...GHHHHHHHHG...",
    "....GDDDDDDG....",
    "....GHMMMMDG....",
    ".....GHMMDG.....",
    "......GAAG......",
    ".......AA.......",
    "......GAAG......",
    ".....GHAADG.....",
    "....GHAAAADG....",
    "....GDDDDDDG....",
    "...GHHHHHHHHG...",
    "...GGGGGGGGGG...",
    "................",
    "................",
    "................",
  ],
  gourd: [
    ".......WW.......",
    "......GGGG......",
    ".....GHHMMG.....",
    ".....GHHMMG.....",
    "......AAAA......",
    "....GGHHMMGG....",
    "...GHHHMMMMDG...",
    "...GHHMMAAADG...",
    "...GHHMMMMMDG...",
    "...GHMMMMMMDG...",
    "....GHMMMMDG....",
    ".....GDDDDG.....",
    "......GGGG......",
    "................",
    "................",
    "................",
  ],
  mask: [
    "................",
    "....GGGGGGGG....",
    "...GHHHMMMMDG...",
    "..GHHMMMMMMMDG..",
    "..GHH.A..A.MDG..",
    "..GHM.A..A.MDG..",
    "..GHMMMMMMMMDG..",
    "..GHMM.GG.MMDG..",
    "...GHMMMMMMDG...",
    "...GHMM..MMDG...",
    "....GHMMMMDG....",
    ".....GDDDDG.....",
    "......GGGG......",
    "................",
    "................",
    "................",
  ],
  mirror: [
    ".....GGGGGG.....",
    "...GGHHHHHHGG...",
    "..GHHHAAAAMMDG..",
    "..GHHAAAAAMMDG..",
    "..GHHAAHHAMMDG..",
    "..GHMAAAAMMMDG..",
    "...GGMMMMMMGG...",
    ".....GGGGGG.....",
    ".......GG.......",
    ".......WW.......",
    ".......WW.......",
    "......GGGG......",
    "................",
    "................",
    "................",
    "................",
  ],
  censer: [
    "......A..A......",
    ".......AA.......",
    "....GGGGGGGG....",
    "...GHHHHHHHHG...",
    "..GGHHMMMMDDGG..",
    ".G..GHAAAAMD..G.",
    ".G..GHMMMMMD..G.",
    "..GGGHMMMMDGGG..",
    "....GHMMMMDG....",
    ".....GDDDDG.....",
    "....GG....GG....",
    "...GG......GG...",
    "................",
    "................",
    "................",
    "................",
  ],
  lantern: [
    ".......GG.......",
    ".....GGGGGG.....",
    "....GDDDDDDG....",
    "...GGHAAAADGG...",
    "...GHHAAAAADG...",
    "...GHHAAHHADG...",
    "...GHHAAAAADG...",
    "...GGHAAAADGG...",
    "....GDDDDDDG....",
    ".....GGGGGG.....",
    ".......AA.......",
    ".......AA.......",
    "................",
    "................",
    "................",
    "................",
  ],
  bell: [
    ".......GG.......",
    "......GHHG......",
    ".....GHHMMG.....",
    "....GHHMMMDG....",
    "....GHHMMMDG....",
    "...GHHMAAAMDG...",
    "...GHHMMMMMDG...",
    "..GHHMMMMMMMDG..",
    "..GGGGGGGGGGGG..",
    "......GAA.......",
    ".......AA.......",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  drum: [
    "................",
    "....GGGGGGGG....",
    "..GGHHHHHHHHGG..",
    ".GHHMMAAAAMMMDG.",
    ".GHHMAAAAAAMMDG.",
    ".GHHMMAAAAMMMDG.",
    "..GGHHHHHHHHGG..",
    "..GDDDDDDDDDDG..",
    "..GDDMMMMMMDDG..",
    "..GDDDDDDDDDDG..",
    "...GG......GG...",
    "..WW........WW..",
    "................",
    "................",
    "................",
    "................",
  ],
  ring: [
    "................",
    "......AAAA......",
    ".....AAHHAA.....",
    "......AAAA......",
    "....GGGGGGGG....",
    "...GHH....MMG...",
    "..GHH......MMG..",
    "..GHM......MDG..",
    "..GHM......MDG..",
    "...GMD....DDG...",
    "....GGGGGGGG....",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
  jade: [
    ".......AA.......",
    "......AAAA......",
    "....GGGGGGGG....",
    "...GHHHMMMMDG...",
    "..GHHMM..MMMDG..",
    "..GHHM....MMDG..",
    "..GHMM....MMDG..",
    "..GHMMM..MMMDG..",
    "...GDDDDDDDDG...",
    "....GGGGGGGG....",
    ".......AA.......",
    "......A..A......",
    "................",
    "................",
    "................",
    "................",
  ],
  pouch: [
    "......AAAA......",
    ".....GGGGGG.....",
    "......AAAA......",
    "....GHHMMMMG....",
    "...GHHHMMMMDG...",
    "..GHHMMGGMMMDG..",
    "..GHHMGHHGMDG...",
    "..GHHMMGGMMMDG..",
    "..GHMMMMMMMMDG..",
    "...GHMMMMMMDG...",
    "....GDDDDDDG....",
    ".....GGGGGG.....",
    "................",
    "................",
    "................",
    "................",
  ],
  gauntlet: [
    "................",
    "....GG.GG.GG....",
    "...GHHGHHGHHG...",
    "..GHHMMMMMMMDG..",
    "..GHHMMAAAMMDG..",
    ".GHHMMMAAAMMDG..",
    ".GHHMMMMMMMMDG..",
    "..GHHMMMMMMMDG..",
    "...GGGGGGGGGG...",
    "...GHHMMMMMDG...",
    "...GDDDDDDDDG...",
    "................",
    "................",
    "................",
    "................",
    "................",
  ],
};

export function getItemIconDataURL(item) {
  if (!item) return "";
  if (ICON_CACHE.has(item.id)) return ICON_CACHE.get(item.id);

  const S = 24;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");

  const tier = item.tier || 1;
  const pal = resolveItemPalette(item);
  const tmpl = TEMPLATES[resolveSilhouette(item)] || TEMPLATES.sword;

  // 1. Tier-coded RPG backdrop
  const bgTop = tier === 3 ? "#1e1628" : (tier === 2 ? "#0e2238" : "#151d28");
  const bgBot = tier === 3 ? "#0c0a14" : (tier === 2 ? "#08121f" : "#0b1017");
  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, bgTop);
  grad.addColorStop(1, bgBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Inner elemental aura glow
  ctx.fillStyle = pal.glow;
  ctx.fillRect(4, 4, S - 8, S - 8);
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fillRect(2, 2, S - 4, 3);

  const ox = 4, oy = 4;
  const colorOf = (ch) => {
    if (ch === "M") return pal.main;
    if (ch === "H") return pal.hi;
    if (ch === "D") return pal.dk;
    if (ch === "A") return pal.acc;
    if (ch === "W") return "#925c30";
    if (ch === "G") return tier === 3 ? "#facc15" : (tier === 2 ? "#e2b24b" : "#b89552");
    return null;
  };

  // 2. Crisp 1px dark RPG pixel outline pass
  ctx.fillStyle = "#070a10";
  for (let y = 0; y < 16; y++) {
    const row = tmpl[y] || "";
    for (let x = 0; x < 16; x++) {
      if (row[x] && row[x] !== ".") {
        ctx.fillRect(ox + x - 1, oy + y, 3, 1);
        ctx.fillRect(ox + x, oy + y - 1, 1, 3);
      }
    }
  }

  // 3. Paint crisp pixel silhouette
  for (let y = 0; y < 16; y++) {
    const row = tmpl[y] || "";
    for (let x = 0; x < 16; x++) {
      const col = colorOf(row[x]);
      if (col) {
        ctx.fillStyle = col;
        ctx.fillRect(ox + x, oy + y, 1, 1);
      }
    }
  }

  // 4. Tier border frame + T3 Mythic corner gems
  const borderCol = tier === 3 ? "#eab308" : (tier === 2 ? "#38bdf8" : "#64748b");
  const borderHi = tier === 3 ? "#fef08a" : (tier === 2 ? "#bae6fd" : "#cbd5e1");
  ctx.fillStyle = borderCol;
  ctx.fillRect(0, 0, S, 1);
  ctx.fillRect(0, S - 1, S, 1);
  ctx.fillRect(0, 0, 1, S);
  ctx.fillRect(S - 1, 0, 1, S);
  ctx.fillStyle = borderHi;
  ctx.fillRect(1, 1, 2, 1);
  ctx.fillRect(1, 1, 1, 2);
  if (tier === 3) {
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(0, 0, 2, 2);
    ctx.fillRect(S - 2, 0, 2, 2);
    ctx.fillRect(0, S - 2, 2, 2);
    ctx.fillRect(S - 2, S - 2, 2, 2);
  }

  const url = c.toDataURL();
  ICON_CACHE.set(item.id, url);
  return url;
}
