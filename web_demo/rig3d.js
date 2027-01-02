/**
 * 《五行靈域：百將亂鬥》 (WuXing Rift MOBA)
 * TRUE 3D Skeletal Pixel-Art Rig Generator (`3D骨架像素`)
 *
 * Builds articulated 3D hierarchical skeletons (`THREE.Group` bone trees) using
 * 3-band stepped `MeshToonMaterial` (NearestFilter gradient map) for:
 *  - ALL 200 Heroes (3D Q-chibi sculpted heads, big expressive eyes, layered 3D hairstyles,
 *    12 Eastern 3D headpieces, 7 3D back relics including orbiting golden halo beads & floating swords,
 *    armored/robed 3D torsos, articulated 3D arms/legs, 16 sculpted 3D weapons, & 3D Spirit Tiger/Wolf Mounts!)
 *  - 3D Vine-Wrapped Wooden Spirit Golem Minions (carved tree-stump 3D body, coiled 3D green vines,
 *    shoulder moss puffs, glowing eyes, articulated 3D limbs & dramatic 3D knockback tumble!)
 *  - 5 Sculpted 3D Articulated Elemental Jungle Bosses (Frost Tiger, Flame Phoenix, Wolf, Winged Drake, Cosmic Baron)
 *
 * Rendered through our low-res Pixelation + 1px Depth/Mask Outline GLSL Shader in `renderer3d.js`!
 */
import * as THREE from "three";
import { getHeroAppearance, FACTION_PALETTES } from "./pixelRig.js";

// -------------------- SHARED 3-BAND CRISP TOON GRADIENT & GEOMETRY POOL --------------------

function createToonGradientMap() {
  // 4-step crisp anime/pixel cel-shading ramp (deep shadow -> mid -> lit -> bright specular)
  const data = new Uint8Array([
    92,  92,  106, 255,
    158, 158, 168, 255,
    224, 224, 228, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const TOON_GRAD = createToonGradientMap();
const MAT_CACHE = new Map();

export function toonMat(hex, emissiveHex = null, emissiveIntensity = 0.0) {
  const key = `${hex}_${emissiveHex || ""}_${emissiveIntensity}`;
  let m = MAT_CACHE.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({
      color: new THREE.Color(hex),
      gradientMap: TOON_GRAD,
    });
    if (emissiveHex) {
      m.emissive = new THREE.Color(emissiveHex);
      m.emissiveIntensity = emissiveIntensity;
    }
    MAT_CACHE.set(key, m);
  }
  return m;
}

// Reusable low-poly stylized geometries for blazing 60fps performance across 40+ rigged 3D characters
const G = {
  box:      new THREE.BoxGeometry(1, 1, 1),
  sphere:   new THREE.SphereGeometry(0.5, 10, 8),
  sphereHi: new THREE.SphereGeometry(0.5, 12, 10),
  cyl:      new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  cone:     new THREE.ConeGeometry(0.5, 1, 8),
  cone4:    new THREE.ConeGeometry(0.5, 1, 4),
  torus:    new THREE.TorusGeometry(0.5, 0.12, 6, 14),
  octa:     new THREE.OctahedronGeometry(0.5, 0),
};

function makePart(geo, mat, sx = 1, sy = 1, sz = 1, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(px, py, pz);
  m.rotation.set(rx, ry, rz);
  // Crisp ground shadow discs are rendered per unit; skipping shadow-map passes on 300+ rig sub-meshes boosts mobile FPS massively!
  m.castShadow = false;
  m.receiveShadow = false;
  return m;
}

// Reusable crisp pixel-art chibi face CanvasTexture (eyes + rosy cheeks + brows + mouth/mask)
const FACE_TEX_CACHE = new Map();
function getFaceTexture(skinHex, eyeHex, hasMask, maskHex, hasBeard, beardHex) {
  const key = `${skinHex}_${eyeHex}_${hasMask}_${maskHex}_${hasBeard}_${beardHex}`;
  if (FACE_TEX_CACHE.has(key)) return FACE_TEX_CACHE.get(key);
  const c = document.createElement("canvas");
  c.width = 32; c.height = 32;
  const ctx = c.getContext("2d");
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 32, 32);
  // Subtle chin shading
  ctx.fillStyle = "rgba(120,60,40,0.18)";
  ctx.fillRect(0, 26, 32, 6);

  // Cute large chibi pixel eyes (with crisp white anime highlight sparkle!)
  ctx.fillStyle = eyeHex;
  ctx.fillRect(7, 13, 5, 7);
  ctx.fillRect(20, 13, 5, 7);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(8, 14, 2, 2);
  ctx.fillRect(21, 14, 2, 2);
  ctx.fillStyle = "rgba(255,255,255,0.65)";
  ctx.fillRect(10, 18, 1, 1);
  ctx.fillRect(23, 18, 1, 1);

  // Eyebrows
  ctx.fillStyle = "#2b1c26";
  ctx.fillRect(7, 10, 5, 2);
  ctx.fillRect(20, 10, 5, 2);

  // Rosy cheeks
  ctx.fillStyle = "#f28b8b";
  ctx.fillRect(4, 20, 4, 2);
  ctx.fillRect(24, 20, 4, 2);

  // Cute tiny smile OR assassin mask OR elder beard
  if (hasMask) {
    ctx.fillStyle = maskHex;
    ctx.fillRect(2, 20, 28, 12);
    ctx.fillStyle = "#1b121c";
    ctx.fillRect(2, 20, 28, 1);
  } else if (hasBeard) {
    ctx.fillStyle = beardHex;
    ctx.fillRect(8, 22, 16, 10);
    ctx.fillRect(11, 20, 10, 3);
  } else {
    ctx.fillStyle = "#8a4a42";
    ctx.fillRect(14, 22, 4, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  FACE_TEX_CACHE.set(key, tex);
  return tex;
}

// -------------------- 3D WEAPON BUILDER (16 ICONIC EASTERN WEAPONS!) --------------------

function build3DWeapon(weaponType, primaryHex, trimHex, accentHex) {
  const grp = new THREE.Group();
  const mSteel = toonMat("#c4d8ec");
  const mSteelHi = toonMat("#eef7ff", "#9cd8ff", 0.25);
  const mWood = toonMat("#8a522b");
  const mGold = toonMat("#f5c242", "#c78514", 0.15);
  const mTrim = toonMat(trimHex);
  const mGlow = toonMat(accentHex, accentHex, 0.55);

  switch (weaponType) {
    case "spear":
      // Long crimson/wood spear + gleaming halberd blade + red tassel (like top-center hero in reference!)
      grp.add(makePart(G.cyl, mWood, 0.08, 2.2, 0.08, 0, 0.55, 0));
      grp.add(makePart(G.cone, mTrim, 0.22, 0.30, 0.22, 0, 1.48, 0, Math.PI, 0, 0));
      grp.add(makePart(G.cone4, mSteelHi, 0.22, 0.68, 0.10, 0, 1.92, 0));
      grp.add(makePart(G.box, mGold, 0.32, 0.12, 0.12, 0.12, 1.62, 0, 0, 0, -0.45));
      break;
    case "folding_fan":
      // Oversized ornate golden folding fan (like screenshot's golden fan!)
      grp.add(makePart(G.box, mWood, 0.10, 0.28, 0.08, 0, 0.08, 0));
      for (let i = -3; i <= 3; i++) {
        const a = i * 0.22;
        grp.add(makePart(G.box, i % 2 === 0 ? mGold : mTrim, 0.14, 0.72, 0.06, Math.sin(a) * 0.38, 0.22 + Math.cos(a) * 0.38, 0, 0, 0, -a));
      }
      break;
    case "sword":
    case "greatsword": {
      const len = weaponType === "greatsword" ? 1.55 : 1.18;
      const w = weaponType === "greatsword" ? 0.24 : 0.14;
      grp.add(makePart(G.cyl, mWood, 0.08, 0.36, 0.08, 0, 0, 0));
      grp.add(makePart(G.box, mGold, 0.42, 0.10, 0.12, 0, 0.20, 0));
      grp.add(makePart(G.box, mSteel, w, len, 0.07, 0, 0.24 + len * 0.5, 0));
      grp.add(makePart(G.cone4, mSteelHi, w * 1.1, 0.32, 0.08, 0, 0.24 + len + 0.14, 0));
      grp.add(makePart(G.box, mGlow, 0.05, len * 0.75, 0.09, 0, 0.24 + len * 0.45, 0));
      break;
    }
    case "saber":
      grp.add(makePart(G.cyl, mWood, 0.08, 0.36, 0.08, 0, 0, 0));
      grp.add(makePart(G.cyl, mGold, 0.24, 0.08, 0.24, 0, 0.20, 0));
      grp.add(makePart(G.box, mSteelHi, 0.22, 1.12, 0.07, 0.06, 0.78, 0, 0, 0, -0.14));
      break;
    case "twin_daggers":
      grp.add(makePart(G.box, mGold, 0.24, 0.08, 0.08, 0, 0.12, 0));
      grp.add(makePart(G.cone4, mSteelHi, 0.16, 0.85, 0.08, 0, 0.56, 0));
      grp.add(makePart(G.box, mGlow, 0.06, 0.55, 0.10, 0, 0.44, 0));
      break;
    case "axe":
      grp.add(makePart(G.cyl, mWood, 0.09, 1.55, 0.09, 0, 0.55, 0));
      grp.add(makePart(G.box, mSteel, 0.62, 0.48, 0.14, 0.18, 1.18, 0));
      grp.add(makePart(G.box, mSteelHi, 0.14, 0.56, 0.16, 0.48, 1.18, 0));
      grp.add(makePart(G.box, mGold, 0.22, 0.22, 0.20, 0, 1.18, 0));
      break;
    case "shield_sword":
      grp.add(makePart(G.box, toonMat(primaryHex), 0.72, 0.92, 0.16, 0.15, 0.35, 0.20));
      grp.add(makePart(G.box, mGold, 0.46, 0.66, 0.19, 0.15, 0.35, 0.20));
      grp.add(makePart(G.cone4, mSteelHi, 0.16, 0.95, 0.08, -0.18, 0.82, 0));
      break;
    case "bow":
      grp.add(makePart(G.torus, mWood, 0.95, 0.95, 0.55, 0, 0.45, 0.1, 0, Math.PI / 2, 0));
      grp.add(makePart(G.cyl, mGlow, 0.05, 1.15, 0.05, 0, 0.45, 0.35, Math.PI / 2, 0, 0));
      break;
    case "staff":
      grp.add(makePart(G.cyl, mWood, 0.09, 1.85, 0.09, 0, 0.55, 0));
      grp.add(makePart(G.torus, mGold, 0.42, 0.42, 0.42, 0, 1.62, 0));
      grp.add(makePart(G.octa, mGlow, 0.28, 0.36, 0.28, 0, 1.62, 0));
      break;
    case "guqin":
      grp.add(makePart(G.box, mWood, 0.38, 1.15, 0.14, 0, 0.42, 0.12));
      grp.add(makePart(G.box, mGold, 0.22, 0.95, 0.16, 0, 0.42, 0.12));
      break;
    case "talisman":
      grp.add(makePart(G.box, mGold, 0.44, 0.78, 0.07, 0, 0.48, 0));
      grp.add(makePart(G.box, toonMat("#e63946", "#ff4d4d", 0.4), 0.18, 0.46, 0.09, 0, 0.48, 0));
      break;
    case "umbrella":
      grp.add(makePart(G.cyl, mWood, 0.07, 1.35, 0.07, 0, 0.55, 0));
      grp.add(makePart(G.cone, mTrim, 1.15, 0.42, 1.15, 0, 1.25, 0));
      grp.add(makePart(G.sphere, mGold, 0.18, 0.18, 0.18, 0, 1.48, 0));
      break;
    case "gourd":
      grp.add(makePart(G.sphere, mGold, 0.48, 0.48, 0.48, 0, 0.25, 0));
      grp.add(makePart(G.sphere, mGold, 0.32, 0.34, 0.32, 0, 0.62, 0));
      grp.add(makePart(G.torus, mTrim, 0.34, 0.34, 0.34, 0, 0.46, 0, Math.PI / 2, 0, 0));
      break;
    case "whip":
      for (let i = 0; i < 5; i++) {
        grp.add(makePart(G.sphere, i % 2 === 0 ? mTrim : mGlow, 0.14, 0.22, 0.14, Math.sin(i * 0.8) * 0.16, 0.22 + i * 0.26, 0));
      }
      break;
    default: // needles / orbs
      grp.add(makePart(G.octa, mGlow, 0.30, 0.30, 0.30, 0, 0.55, 0));
      grp.add(makePart(G.octa, mGold, 0.20, 0.20, 0.20, 0.28, 0.30, 0.18));
      break;
  }
  return grp;
}

// -------------------- 3D SPIRIT TIGER / LION / WOLF MOUNT (LIKE REFERENCE SCREENSHOT!) --------------------

function build3DMount(mountHex, accentHex) {
  const mount = new THREE.Group();
  const mFur = toonMat(mountHex);
  const mMane = toonMat("#e88c30");
  const mBelly = toonMat("#fae3b8");
  const mNose = toonMat("#38b6ff"); // Cute blue tiger snout like screenshot!
  const mEye = toonMat("#ffffff", "#ffffff", 0.3);

  // Chubby stylized 3D tiger body
  mount.add(makePart(G.box, mFur, 0.78, 0.52, 1.05, 0, 0.52, 0));
  mount.add(makePart(G.box, mBelly, 0.56, 0.20, 0.86, 0, 0.34, 0));
  // Cute chunky head facing +Z
  const head = new THREE.Group();
  head.position.set(0, 0.66, 0.62);
  head.add(makePart(G.box, mFur, 0.66, 0.54, 0.56, 0, 0, 0));
  head.add(makePart(G.box, mMane, 0.74, 0.58, 0.22, 0, 0.02, -0.18));
  head.add(makePart(G.box, mNose, 0.24, 0.16, 0.18, 0, -0.06, 0.30));
  head.add(makePart(G.box, mEye, 0.12, 0.12, 0.06, -0.18, 0.08, 0.28));
  head.add(makePart(G.box, mEye, 0.12, 0.12, 0.06, 0.18, 0.08, 0.28));
  head.add(makePart(G.cone, mFur, 0.22, 0.26, 0.22, -0.24, 0.32, 0));
  head.add(makePart(G.cone, mFur, 0.22, 0.26, 0.22, 0.24, 0.32, 0));
  mount.add(head);

  // 4 articulated 3D paws
  const legFL = makePart(G.box, mFur, 0.24, 0.42, 0.24, -0.26, 0.21, 0.36);
  const legFR = makePart(G.box, mFur, 0.24, 0.42, 0.24, 0.26, 0.21, 0.36);
  const legBL = makePart(G.box, mFur, 0.24, 0.42, 0.24, -0.26, 0.21, -0.36);
  const legBR = makePart(G.box, mFur, 0.24, 0.42, 0.24, 0.26, 0.21, -0.36);
  const tail = makePart(G.box, mMane, 0.18, 0.18, 0.46, 0, 0.62, -0.68, 0.55, 0, 0);
  mount.add(legFL, legFR, legBL, legBR, tail);

  return { group: mount, legs: [legFL, legFR, legBL, legBR], head, tail };
}

// -------------------- TRUE 3D ARTICULATED CHIBI HERO RIG BUILDER (ALL 200 HEROES!) --------------------

export function create3DHeroRig(hero) {
  const app = getHeroAppearance(hero);
  const fp = FACTION_PALETTES[hero.faction] || FACTION_PALETTES.metal_snowblade;
  const h = ((hero.id * 2654435761) >>> 0);
  const swap = h % 3;

  const primaryHex = swap === 1 ? fp.trim[1] : fp.primary[1];
  const primaryDark = swap === 1 ? fp.trim[0] : fp.primary[0];
  const trimHex = swap === 0 ? fp.trim[2] : fp.accent[2];
  const accentHex = fp.accent[2];
  const hairPool = [fp.hair[1], "#2a273b", "#dce6f5", "#9e383d", "#d49b46", "#3d877a"];
  const txt = `${hero.cn_name} ${hero.title} ${hero.lore || ""}`;
  const hairHex =
    /白|雪|霜|銀|月/.test(txt) ? "#dce6f5" :
    /紅|炎|火|赤|焰/.test(txt) ? "#b83b3b" :
    /金|陽|黃/.test(txt) ? "#e0a943" :
    /青|翠|竹|木|柳/.test(txt) ? "#3b8f72" :
    hairPool[h % hairPool.length];
  const skinHex = "#ffd2b0";

  const mRobe = toonMat(primaryHex);
  const mRobeDk = toonMat(primaryDark);
  const mTrim = toonMat(trimHex);
  const mGold = toonMat("#f5c445", "#a87212", 0.14);
  const mSteel = toonMat("#8fa8c4");
  const mHair = toonMat(hairHex);
  const mSkin = toonMat(skinHex);
  const mGlow = toonMat(accentHex, accentHex, 0.55);

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Optional 3D Spirit Beast Mount!
  let mountRig = null;
  if (app.hasMount) {
    const mHex = /雪|冰|白/.test(txt) ? "#c8dff0" : /青|木|森/.test(txt) ? "#4ca368" : "#d97828";
    mountRig = build3DMount(mHex, accentHex);
    bodyPivot.add(mountRig.group);
  }

  // Hips / Pelvis (raised on mount if mounted!)
  const hips = new THREE.Group();
  hips.position.y = app.hasMount ? 0.88 : 0.48;
  bodyPivot.add(hips);

  // Articulated 3D Legs
  const legL = new THREE.Group(); legL.position.set(-0.18, 0, 0);
  const legR = new THREE.Group(); legR.position.set(0.18, 0, 0);
  const bootMat = app.outfitStyle === "armor" ? mSteel : mRobeDk;
  legL.add(makePart(G.box, bootMat, 0.24, 0.44, 0.26, 0, -0.22, 0));
  legR.add(makePart(G.box, bootMat, 0.24, 0.44, 0.26, 0, -0.22, 0));
  if (!app.hasMount) {
    hips.add(legL, legR);
  }

  // Spine & Sculpted 3D Eastern Torso / Armor / Hanfu Robe
  const spine = new THREE.Group();
  hips.add(spine);
  if (app.outfitStyle === "armor") {
    spine.add(makePart(G.box, mRobe, 0.66, 0.62, 0.44, 0, 0.34, 0));
    spine.add(makePart(G.box, mGold, 0.70, 0.14, 0.48, 0, 0.14, 0));
    // Sculpted 3D armored shoulder pauldrons
    spine.add(makePart(G.sphere, mSteel, 0.36, 0.28, 0.36, -0.44, 0.56, 0));
    spine.add(makePart(G.sphere, mSteel, 0.36, 0.28, 0.36, 0.44, 0.56, 0));
    spine.add(makePart(G.box, mTrim, 0.30, 0.30, 0.48, 0, 0.42, 0));
  } else {
    // Layered flared Hanfu / Qing robe + crossed collar + hanging gold waist tassel
    spine.add(makePart(G.cone, mRobe, 0.88, 0.76, 0.70, 0, 0.32, 0));
    spine.add(makePart(G.box, mTrim, 0.62, 0.14, 0.54, 0, 0.22, 0));
    spine.add(makePart(G.box, mGold, 0.14, 0.34, 0.10, 0, 0.08, 0.26));
    spine.add(makePart(G.box, mTrim, 0.44, 0.24, 0.44, 0, 0.54, 0.04));
  }

  // 3D Back Relic / Floating Golden Bead Halo / Floating Swords / Scroll Pack / Banner!
  const backRelic = new THREE.Group();
  backRelic.position.set(0, 0.62, -0.32);
  spine.add(backRelic);
  if (app.backRelic === "gold_beads") {
    // True 3D orbiting golden bead halo ring behind head (just like 白朔 in screenshot!)
    backRelic.position.set(0, 1.05, -0.26);
    backRelic.add(makePart(G.torus, mGold, 1.15, 1.15, 0.65, 0, 0, 0));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      backRelic.add(makePart(G.sphere, mGold, 0.24, 0.24, 0.24, Math.cos(a) * 0.60, Math.sin(a) * 0.60, 0));
    }
  } else if (app.backRelic === "floating_swords") {
    backRelic.position.set(0, 0.92, -0.30);
    for (let i = -1; i <= 1; i++) {
      backRelic.add(makePart(G.box, toonMat("#dff4ff", "#7be8ff", 0.45), 0.10, 0.95, 0.06, i * 0.36, 0.12 - Math.abs(i) * 0.12, 0, 0, 0, -i * 0.24));
      backRelic.add(makePart(G.box, mGold, 0.24, 0.08, 0.08, i * 0.36, -0.26 - Math.abs(i) * 0.12, 0, 0, 0, -i * 0.24));
    }
  } else if (app.backRelic === "scroll_pack") {
    // Talisman scroll / apothecary wooden pack with yellow talisman paper (like screenshot!)
    backRelic.add(makePart(G.box, toonMat("#7d4a24"), 0.56, 0.72, 0.34, 0, 0.12, -0.10, 0.12, 0, 0));
    backRelic.add(makePart(G.box, mGold, 0.42, 0.54, 0.38, 0, 0.14, -0.10, 0.12, 0, 0));
    backRelic.add(makePart(G.box, toonMat("#d62828"), 0.24, 0.34, 0.40, 0, 0.14, -0.10, 0.12, 0, 0));
  } else if (app.backRelic === "war_banner") {
    backRelic.add(makePart(G.cyl, toonMat("#7d4a24"), 0.06, 1.45, 0.06, -0.22, 0.55, -0.06));
    backRelic.add(makePart(G.box, mTrim, 0.52, 0.68, 0.06, -0.46, 0.95, -0.06));
    backRelic.add(makePart(G.box, mGold, 0.22, 0.26, 0.08, -0.46, 0.95, -0.06));
  } else if (app.backRelic === "jade_ribbon") {
    backRelic.position.set(0, 0.85, -0.24);
    backRelic.add(makePart(G.torus, mGlow, 1.25, 0.95, 0.55, 0, 0.10, 0, 0.35, 0, 0));
  } else if (app.backRelic === "flame_cape") {
    backRelic.add(makePart(G.box, mRobeDk, 0.76, 0.85, 0.10, 0, -0.10, -0.06, 0.22, 0, 0));
    backRelic.add(makePart(G.box, mTrim, 0.68, 0.22, 0.12, 0, -0.44, -0.14, 0.22, 0, 0));
  } else if (app.backRelic === "fox_tails") {
    for (let i = -1; i <= 1; i++) {
      backRelic.add(makePart(G.cone, mHair, 0.30, 0.78, 0.30, i * 0.26, -0.10, -0.24, -0.85, 0, -i * 0.35));
    }
  }

  // Oversized Cute 2-Head-Tall 3D Chibi Head!
  const head = new THREE.Group();
  head.position.set(0, 0.72, 0);
  spine.add(head);

  // Rounded 3D chibi head cube with crisp pixel-art face texture on front (+Z)!
  const faceTex = getFaceTexture(skinHex, "#1a1224", app.hasMask, primaryDark, app.hasBeard, hairHex);
  const faceMat = new THREE.MeshToonMaterial({ map: faceTex, gradientMap: TOON_GRAD });
  const headMats = [mSkin, mSkin, mHair, mSkin, faceMat, mHair]; // +Z is index 4 (Front face!)
  const headMesh = new THREE.Mesh(G.box, headMats);
  headMesh.scale.set(0.76, 0.70, 0.72);
  headMesh.position.y = 0.36;
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  head.add(headMesh);

  // Sculpted 3D Hair Crown, Side Locks & Flowing Back Hair!
  head.add(makePart(G.box, mHair, 0.84, 0.28, 0.80, 0, 0.64, -0.02));
  head.add(makePart(G.box, mHair, 0.84, 0.42, 0.24, 0, 0.44, -0.30));
  head.add(makePart(G.box, mHair, 0.16, 0.36, 0.24, -0.38, 0.40, 0.22));
  head.add(makePart(G.box, mHair, 0.16, 0.36, 0.24, 0.38, 0.40, 0.22));
  if (app.longHair) {
    head.add(makePart(G.box, mHair, 0.78, 0.68, 0.22, 0, 0.06, -0.34, 0.16, 0, 0));
  }

  // 12 Iconic Sculpted 3D Eastern Headpieces!
  switch (app.headgear) {
    case "medicine_cap": // Cute colorful apothecary hat (like 阿藥 in screenshot!)
      head.add(makePart(G.cyl, mTrim, 0.56, 0.38, 0.56, 0, 0.88, 0));
      head.add(makePart(G.box, mGold, 0.38, 0.20, 0.58, 0, 0.88, 0.04));
      break;
    case "qing_official":
      head.add(makePart(G.cyl, mRobeDk, 1.18, 0.10, 1.18, 0, 0.76, 0));
      head.add(makePart(G.cone, mRobe, 0.72, 0.34, 0.72, 0, 0.94, 0));
      head.add(makePart(G.sphere, toonMat("#e63946"), 0.26, 0.14, 0.26, 0, 1.08, 0));
      head.add(makePart(G.sphere, mGold, 0.14, 0.14, 0.14, 0, 1.16, 0));
      break;
    case "bamboo_hat":
      head.add(makePart(G.cone, mGold, 1.48, 0.36, 1.48, 0, 0.86, 0));
      break;
    case "taoist_crown":
      head.add(makePart(G.cyl, mGold, 0.34, 0.28, 0.34, 0, 0.90, 0));
      head.add(makePart(G.cyl, mGold, 0.06, 0.85, 0.06, 0, 0.88, 0, 0, 0, Math.PI / 2));
      head.add(makePart(G.octa, mGlow, 0.18, 0.18, 0.18, 0, 0.92, 0.18));
      break;
    case "war_helm":
      head.add(makePart(G.sphere, mSteel, 0.88, 0.56, 0.88, 0, 0.66, 0));
      head.add(makePart(G.box, mGold, 0.16, 0.44, 0.14, -0.48, 0.88, 0, 0, 0, 0.38));
      head.add(makePart(G.box, mGold, 0.16, 0.44, 0.14, 0.48, 0.88, 0, 0, 0, -0.38));
      head.add(makePart(G.cone, toonMat("#e63946"), 0.22, 0.38, 0.22, 0, 1.08, 0));
      break;
    case "twin_buns":
    case "jade_hairpin":
      head.add(makePart(G.sphere, mHair, 0.34, 0.34, 0.34, -0.44, 0.78, 0));
      head.add(makePart(G.sphere, mHair, 0.34, 0.34, 0.34, 0.44, 0.78, 0));
      head.add(makePart(G.box, mTrim, 0.14, 0.14, 0.38, -0.44, 0.70, 0));
      head.add(makePart(G.box, mTrim, 0.14, 0.14, 0.38, 0.44, 0.70, 0));
      head.add(makePart(G.cyl, mGold, 0.05, 1.15, 0.05, 0, 0.82, 0, 0, 0, Math.PI / 2));
      break;
    case "fox_ears":
    case "wolf_ears":
      head.add(makePart(G.cone, mHair, 0.26, 0.42, 0.24, -0.28, 0.92, 0.04, 0, 0, 0.22));
      head.add(makePart(G.cone, mHair, 0.26, 0.42, 0.24, 0.28, 0.92, 0.04, 0, 0, -0.22));
      break;
    case "dragon_horns":
      head.add(makePart(G.cone, mGold, 0.20, 0.56, 0.20, -0.32, 0.96, 0.06, -0.25, 0, 0.38));
      head.add(makePart(G.cone, mGold, 0.20, 0.56, 0.20, 0.32, 0.96, 0.06, -0.25, 0, -0.38));
      break;
    case "hood":
      head.add(makePart(G.box, mRobeDk, 0.88, 0.82, 0.84, 0, 0.42, -0.06));
      break;
    default: // headband
      head.add(makePart(G.box, mTrim, 0.86, 0.14, 0.82, 0, 0.58, 0));
      head.add(makePart(G.octa, mGold, 0.18, 0.18, 0.12, 0, 0.58, 0.42));
      break;
  }

  // Articulated 3D Left & Right Arms + Sculpted 3D Weapon in Right Hand!
  const armL = new THREE.Group(); armL.position.set(-0.44, 0.56, 0);
  armL.add(makePart(G.box, mRobe, 0.22, 0.44, 0.22, 0, -0.18, 0));
  armL.add(makePart(G.sphere, mSkin, 0.20, 0.20, 0.20, 0, -0.40, 0));
  spine.add(armL);

  const armR = new THREE.Group(); armR.position.set(0.44, 0.56, 0);
  armR.add(makePart(G.box, mRobe, 0.22, 0.44, 0.22, 0, -0.18, 0));
  armR.add(makePart(G.sphere, mSkin, 0.20, 0.20, 0.20, 0, -0.40, 0));
  const weapon3D = build3DWeapon(app.weapon, primaryHex, trimHex, accentHex);
  weapon3D.position.set(0, -0.40, 0.14);
  weapon3D.rotation.x = Math.PI * 0.42; // Held forward ready for action!
  armR.add(weapon3D);
  spine.add(armR);

  // 3D Live Buff Auras (Blue Buff orbiting ice crystals, Red Buff fiery ring, Baron Buff royal cosmic star halo!)
  const buffGroup = new THREE.Group();
  root.add(buffGroup);

  const blueAura = new THREE.Group();
  blueAura.visible = false;
  const mBlueOrb = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const orb = new THREE.Mesh(G.octa, mBlueOrb);
    orb.scale.set(0.20, 0.28, 0.20);
    orb.position.set(Math.cos(a) * 0.78, 0.95, Math.sin(a) * 0.78);
    blueAura.add(orb);
  }
  buffGroup.add(blueAura);

  const redAura = new THREE.Group();
  redAura.visible = false;
  const mRedRing = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const rTorus = new THREE.Mesh(G.torus, mRedRing);
  rTorus.rotation.x = Math.PI / 2;
  rTorus.scale.set(1.45, 1.45, 0.45);
  rTorus.position.y = 0.22;
  redAura.add(rTorus);
  for (let i = 0; i < 2; i++) {
    const a = i * Math.PI;
    const sp = new THREE.Mesh(G.octa, mRedRing);
    sp.scale.set(0.18, 0.26, 0.18);
    sp.position.set(Math.cos(a) * 0.76, 0.55, Math.sin(a) * 0.76);
    redAura.add(sp);
  }
  buffGroup.add(redAura);

  const baronAura = new THREE.Group();
  baronAura.visible = false;
  const mBaronRing = new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false });
  const mBaronGold = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const bRing1 = new THREE.Mesh(G.torus, mBaronRing);
  bRing1.rotation.x = Math.PI / 2;
  bRing1.scale.set(1.72, 1.72, 0.42);
  bRing1.position.y = 0.28;
  baronAura.add(bRing1);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const gem = new THREE.Mesh(G.octa, i % 2 === 0 ? mBaronGold : mBaronRing);
    gem.scale.set(0.20, 0.30, 0.20);
    gem.position.set(Math.cos(a) * 0.92, 0.65, Math.sin(a) * 0.92);
    baronAura.add(gem);
  }
  buffGroup.add(baronAura);

  const stealthAura = new THREE.Group();
  stealthAura.visible = false;
  const mStealthRing = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false });
  const sRing = new THREE.Mesh(G.torus, mStealthRing);
  sRing.rotation.x = Math.PI / 2;
  sRing.scale.set(1.55, 1.55, 0.35);
  sRing.position.y = 0.16;
  stealthAura.add(sRing);
  buffGroup.add(stealthAura);

  // Subtle scale tuning so 3D chibi heroes read vividly on our Blender 3D Rift & ARAM Skybridge!
  root.scale.setScalar(0.95);

  return {
    kind: "HERO",
    root,
    bodyPivot,
    hips,
    spine,
    head,
    armL,
    armR,
    legL,
    legR,
    backRelic,
    weapon3D,
    mountRig,
    buffGroup,
    buffs: { blueAura, redAura, baronAura, stealthAura },
    _isStealth: false,
    _clonedMats: false,
    weaponType: app.weapon,
    backRelicType: app.backRelic,
    baseHipsY: hips.position.y,
  };
}

// -------------------- 3D VINE-WRAPPED WOODEN SPIRIT GOLEM MINIONS (DIRECTLY MATCHING SCREENSHOT!) --------------------

export function create3DMinionRig(minion) {
  const isBlue = minion.team === 0;
  const teamHex = isBlue ? "#38bdf8" : "#ef4444";
  const mTeam = toonMat(teamHex);
  const mWood = toonMat("#7c4e2d");
  const mWoodTop = toonMat("#d9c29c");
  const mVine = toonMat("#5cb83b");
  const mLeaf = toonMat("#7be04a");
  const mGold = toonMat("#f5c445");
  const mEye = toonMat(isBlue ? "#5ef2ff" : "#ffe65c", isBlue ? "#38bdf8" : "#ffaa22", 0.9);

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  const hips = new THREE.Group();
  hips.position.y = 0.34;
  bodyPivot.add(hips);

  const armL = new THREE.Group();
  const armR = new THREE.Group();
  const legL = new THREE.Group();
  const legR = new THREE.Group();

  if (minion.mtype === "MELEE") {
    // True 3D Vine-Wrapped Wooden Spirit Golem (literally the iconic golems from user's screenshot!)
    legL.position.set(-0.18, 0, 0);
    legR.position.set(0.18, 0, 0);
    legL.add(makePart(G.box, mWood, 0.22, 0.38, 0.22, 0, -0.18, 0));
    legR.add(makePart(G.box, mWood, 0.22, 0.38, 0.22, 0, -0.18, 0));
    hips.add(legL, legR);

    // Carved cylindrical tree-stump 3D torso + cut-wood top ring
    hips.add(makePart(G.cyl, mWood, 0.62, 0.88, 0.62, 0, 0.48, 0));
    hips.add(makePart(G.cyl, mWoodTop, 0.56, 0.08, 0.56, 0, 0.94, 0));
    // Criss-crossing wrapped green 3D vines around torso!
    hips.add(makePart(G.torus, mVine, 0.72, 0.72, 0.72, 0, 0.42, 0, 1.2, 0.35, 0));
    hips.add(makePart(G.torus, mVine, 0.72, 0.72, 0.72, 0, 0.62, 0, 1.9, -0.35, 0));
    // Team headband + glowing wooden doll eyes!
    hips.add(makePart(G.cyl, mTeam, 0.66, 0.14, 0.66, 0, 0.82, 0));
    hips.add(makePart(G.box, mEye, 0.11, 0.14, 0.08, -0.14, 0.64, 0.31));
    hips.add(makePart(G.box, mEye, 0.11, 0.14, 0.08, 0.14, 0.64, 0.31));
    // Sprouting green moss leaf puffs on both shoulders (just like screenshot!)
    hips.add(makePart(G.sphere, mLeaf, 0.34, 0.32, 0.34, -0.44, 0.92, 0));
    hips.add(makePart(G.sphere, mLeaf, 0.34, 0.32, 0.34, 0.44, 0.92, 0));
    // Articulated vine-wrapped swinging arms!
    armL.position.set(-0.38, 0.66, 0);
    armL.add(makePart(G.box, mVine, 0.20, 0.58, 0.20, 0, -0.22, 0.12, 0.75, 0, 0.2));
    armR.position.set(0.38, 0.66, 0);
    armR.add(makePart(G.box, mWood, 0.20, 0.58, 0.20, 0, -0.22, 0.12, 0.75, 0, -0.2));
    hips.add(armL, armR);
  } else if (minion.mtype === "RANGED") {
    // Floating 3D Paper-Talisman Spirit Doll
    hips.position.y = 0.58;
    hips.add(makePart(G.cone, mTeam, 0.64, 0.78, 0.64, 0, 0.25, 0));
    hips.add(makePart(G.sphere, mWoodTop, 0.52, 0.52, 0.52, 0, 0.74, 0));
    hips.add(makePart(G.box, mGold, 0.24, 0.42, 0.08, 0, 0.72, 0.28)); // Forehead talisman
    armR.position.set(0.38, 0.45, 0.15);
    armR.add(makePart(G.octa, mEye, 0.24, 0.24, 0.24, 0, 0, 0.15));
    hips.add(armR);
  } else {
    // 3D Wooden-Bronze Siege Cannon Golem!
    hips.position.y = 0.36;
    hips.add(makePart(G.box, mWood, 0.85, 0.52, 1.05, 0, 0.26, 0));
    hips.add(makePart(G.box, mTeam, 0.78, 0.24, 0.90, 0, 0.58, 0));
    hips.add(makePart(G.cyl, toonMat("#6f859e"), 0.32, 0.95, 0.32, 0, 0.66, 0.42, Math.PI / 2, 0, 0));
    hips.add(makePart(G.cyl, mGold, 0.48, 0.14, 0.48, -0.46, 0.04, 0.28, 0, 0, Math.PI / 2));
    hips.add(makePart(G.cyl, mGold, 0.48, 0.14, 0.48, 0.46, 0.04, 0.28, 0, 0, Math.PI / 2));
    hips.add(makePart(G.cyl, mGold, 0.48, 0.14, 0.48, -0.46, 0.04, -0.28, 0, 0, Math.PI / 2));
    hips.add(makePart(G.cyl, mGold, 0.48, 0.14, 0.48, 0.46, 0.04, -0.28, 0, 0, Math.PI / 2));
  }

  root.scale.setScalar(minion.mtype === "CANNON" ? 0.85 : 0.78);
  return { kind: "MINION", mtype: minion.mtype, root, bodyPivot, hips, armL, armR, legL, legR, baseHipsY: hips.position.y };
}

// -------------------- 3D ELEMENTAL JUNGLE MONSTERS & BOSSES --------------------

export function create3DMonsterRig(monster) {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  const k = monster.monsterKind;
  let wingL = null, wingR = null, orbRing = null;

  if (k === "BLUE_BUFF") {
    const mFur = toonMat("#c9e4f7");
    const mIce = toonMat("#4ddbff", "#24b6ff", 0.5);
    bodyPivot.add(makePart(G.box, mFur, 1.1, 0.82, 1.45, 0, 0.82, 0));
    bodyPivot.add(makePart(G.box, mFur, 0.88, 0.74, 0.78, 0, 1.12, 0.82));
    bodyPivot.add(makePart(G.cone, mIce, 0.34, 0.65, 0.34, 0, 1.45, -0.15, -0.3, 0, 0));
    bodyPivot.add(makePart(G.cone, mIce, 0.28, 0.55, 0.28, 0, 1.35, -0.55, -0.5, 0, 0));
    for (const [lx, lz] of [[-0.42, 0.48], [0.42, 0.48], [-0.42, -0.48], [0.42, -0.48]]) {
      bodyPivot.add(makePart(G.box, mFur, 0.32, 0.64, 0.32, lx, 0.32, lz));
    }
  } else if (k === "RED_BUFF") {
    const mFire = toonMat("#e64638", "#ff5522", 0.35);
    const mGold = toonMat("#ffd04d", "#ff9922", 0.4);
    bodyPivot.add(makePart(G.sphereHi, mFire, 0.95, 1.15, 0.95, 0, 1.35, 0));
    bodyPivot.add(makePart(G.sphere, mGold, 0.58, 0.58, 0.58, 0, 2.02, 0.24));
    wingL = makePart(G.box, mFire, 1.35, 0.16, 0.75, -0.85, 1.45, -0.05);
    wingR = makePart(G.box, mFire, 1.35, 0.16, 0.75, 0.85, 1.45, -0.05);
    bodyPivot.add(wingL, wingR);
  } else if (k === "DRAKE") {
    const mJade = toonMat("#2eb88a");
    const mGold = toonMat("#f5c445", "#c78b18", 0.25);
    bodyPivot.add(makePart(G.box, mJade, 1.15, 0.95, 1.75, 0, 1.45, 0));
    bodyPivot.add(makePart(G.box, mGold, 0.82, 0.32, 1.45, 0, 1.05, 0));
    bodyPivot.add(makePart(G.box, mJade, 0.82, 0.72, 0.95, 0, 2.05, 0.92));
    bodyPivot.add(makePart(G.cone, mGold, 0.22, 0.72, 0.22, -0.34, 2.55, 0.85, -0.3, 0, 0.35));
    bodyPivot.add(makePart(G.cone, mGold, 0.22, 0.72, 0.22, 0.34, 2.55, 0.85, -0.3, 0, -0.35));
    wingL = makePart(G.box, mJade, 2.05, 0.16, 1.15, -1.35, 1.75, 0);
    wingR = makePart(G.box, mJade, 2.05, 0.16, 1.15, 1.35, 1.75, 0);
    bodyPivot.add(wingL, wingR);
  } else if (k === "BARON") {
    const mCos = toonMat("#7c38a8", "#581c87", 0.3);
    const mGold = toonMat("#f7ca48", "#c78b18", 0.35);
    bodyPivot.add(makePart(G.cyl, mCos, 1.45, 2.35, 1.45, 0, 1.18, 0));
    bodyPivot.add(makePart(G.box, mCos, 1.25, 1.05, 1.15, 0, 2.48, 0.28));
    bodyPivot.add(makePart(G.cone, mGold, 0.30, 0.95, 0.30, -0.55, 3.22, 0.15, 0, 0, 0.35));
    bodyPivot.add(makePart(G.cone, toonMat("#4df0ff", "#4df0ff", 0.7), 0.32, 1.10, 0.32, 0, 3.35, 0.15));
    bodyPivot.add(makePart(G.cone, mGold, 0.30, 0.95, 0.30, 0.55, 3.22, 0.15, 0, 0, -0.35));
    orbRing = new THREE.Group();
    orbRing.position.set(0, 1.85, 0);
    const cols = ["#38bdf8", "#4ade80", "#f97316", "#facc15", "#e2e8f0"];
    cols.forEach((c, i) => {
      const a = (i / 5) * Math.PI * 2;
      orbRing.add(makePart(G.sphere, toonMat(c, c, 0.7), 0.36, 0.36, 0.36, Math.cos(a) * 1.55, 0, Math.sin(a) * 1.55));
    });
    bodyPivot.add(orbRing);
  } else {
    // Wolf
    const mWolf = toonMat("#3d7a47");
    bodyPivot.add(makePart(G.box, mWolf, 0.72, 0.56, 1.05, 0, 0.56, 0));
    bodyPivot.add(makePart(G.box, mWolf, 0.58, 0.50, 0.58, 0, 0.76, 0.62));
    bodyPivot.add(makePart(G.cone, mWolf, 0.20, 0.32, 0.20, -0.20, 1.10, 0.58));
    bodyPivot.add(makePart(G.cone, mWolf, 0.20, 0.32, 0.20, 0.20, 1.10, 0.58));
    for (const [lx, lz] of [[-0.26, 0.34], [0.26, 0.34], [-0.26, -0.34], [0.26, -0.34]]) {
      bodyPivot.add(makePart(G.box, mWolf, 0.22, 0.42, 0.22, lx, 0.21, lz));
    }
  }

  return { kind: "JUNGLE", monsterKind: k, root, bodyPivot, wingL, wingR, orbRing };
}

// -------------------- REAL-TIME 60FPS 3D SKELETAL ANIMATOR --------------------

export function animate3DRig(rig, u, tSec, cameraYawRad = 0) {
  const hf = u.hitFlash || 0;
  const hit = hf > 0.12;
  const pop = hit ? Math.min(1, hf * 3.0) : 0;

  // Smooth 360° 3D facing rotation toward movement / attack direction!
  const fx = u.fx !== undefined ? u.fx : (u.team === 0 ? 1 : -1);
  const fy = u.fy !== undefined ? u.fy : 0;
  const targetYaw = Math.atan2(fx, fy || 0.001);
  // Smooth shortest-angle lerp
  let diff = targetYaw - rig.root.rotation.y;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  rig.root.rotation.y += diff * 0.24;

  // Crisp 3D hit recoil squash-and-pop feedback!
  if (pop > 0) {
    rig.bodyPivot.scale.set(1 + pop * 0.12, 1 - pop * 0.11, 1 + pop * 0.12);
  } else {
    rig.bodyPivot.scale.set(1, 1, 1);
  }

  if (rig.kind === "HERO") {
    const st = u.animState || 0; // 0=IDLE, 1=WALK, 2=ATTACK, 3=CAST
    const walkWave = st === 1 ? Math.sin(tSec * 12.5) : 0;
    const bounce = st === 1 ? Math.abs(Math.cos(tSec * 12.5)) * 0.11 : Math.sin(tSec * 3.2 + u.heroId) * 0.03;

    rig.hips.position.y = rig.baseHipsY + bounce;
    rig.legL.rotation.x = walkWave * 0.72;
    rig.legR.rotation.x = -walkWave * 0.72;

    if (rig.mountRig) {
      const [fl, fr, bl, br] = rig.mountRig.legs;
      fl.rotation.x = walkWave * 0.65;
      br.rotation.x = walkWave * 0.65;
      fr.rotation.x = -walkWave * 0.65;
      bl.rotation.x = -walkWave * 0.65;
      rig.mountRig.head.rotation.x = Math.sin(tSec * 4) * 0.08;
      rig.mountRig.tail.rotation.y = Math.sin(tSec * 7) * 0.25;
    }

    // Back relic 3D animation (orbiting golden beads / floating swords!)
    if (rig.backRelicType === "gold_beads") {
      rig.backRelic.rotation.z = tSec * 1.4;
    } else if (rig.backRelicType === "floating_swords") {
      rig.backRelic.position.y = 0.92 + Math.sin(tSec * 3.5) * 0.09;
    }

    // Live 3D Buff Auras (Blue Buff / Red Buff / Baron Buff)
    if (rig.buffs) {
      const hasBlue = (u.blueBuff || u.buffBlue || 0) > 0;
      const hasRed = (u.redBuff || u.buffRed || 0) > 0;
      const hasBaron = (u.baronBuff || u.buffBaron || 0) > 0;
      rig.buffs.blueAura.visible = hasBlue;
      rig.buffs.redAura.visible = hasRed;
      rig.buffs.baronAura.visible = hasBaron;
      if (hasBlue) {
        rig.buffs.blueAura.rotation.y = tSec * 2.2;
        rig.buffs.blueAura.position.y = Math.sin(tSec * 4.0) * 0.07;
      }
      if (hasRed) {
        rig.buffs.redAura.rotation.y = -tSec * 2.6;
      }
      if (hasBaron) {
        rig.buffs.baronAura.rotation.y = tSec * 1.8;
        rig.buffs.baronAura.position.y = Math.sin(tSec * 3.0) * 0.08;
      }
      if (rig.buffs.stealthAura) {
        rig.buffs.stealthAura.visible = !!rig._isStealth;
        if (rig._isStealth) {
          rig.buffs.stealthAura.rotation.y = tSec * 1.4;
          const sc = 1.0 + Math.sin(tSec * 4.5) * 0.06;
          rig.buffs.stealthAura.scale.set(sc, 1, sc);
        }
      }
    }

    // Authentic 3D Attack / Cast / Hit-Recoil skeletal poses!
    if (st === 2) {
      const p = (tSec * 3.6) % 1.0;
      const swing = Math.sin(p * Math.PI);
      rig.spine.rotation.y = -0.35 + swing * 0.85;
      rig.spine.rotation.x = swing * 0.22;
      if (rig.weaponType === "spear" || rig.weaponType === "bow" || rig.weaponType === "needles") {
        rig.armR.rotation.x = -1.25;
        rig.armR.position.z = swing * 0.45;
      } else {
        rig.armR.rotation.x = -2.2 + p * 2.9;
        rig.armR.position.z = 0.1;
      }
      rig.armL.rotation.x = 0.45;
    } else if (st === 3) {
      rig.spine.rotation.y = Math.sin(tSec * 10) * 0.18;
      rig.spine.rotation.x = -0.14;
      rig.armR.rotation.x = -2.35;
      rig.armL.rotation.x = -2.15;
      rig.armR.position.z = 0;
    } else {
      rig.spine.rotation.y = walkWave * 0.14;
      rig.spine.rotation.x = st === 1 ? 0.12 : 0;
      rig.armL.rotation.x = -walkWave * 0.55;
      rig.armR.rotation.x = -0.35 + walkWave * 0.45;
      rig.armR.position.z = 0;
    }

    // Camera-yaw aware 3/4 chibi face bias so eyes stay expressive in BOTH 3-Lane and 36° ARAM angles!
    const relYaw = rig.root.rotation.y - cameraYawRad;
    rig.head.rotation.y = -Math.sin(relYaw) * 0.42;

    // Classic 3D knockback lean on hit
    rig.bodyPivot.rotation.x = hit ? -0.32 : 0;
  } else if (rig.kind === "MINION") {
    const w = Math.sin(tSec * 10.5 + (u.bob || 0));
    rig.hips.position.y = rig.baseHipsY + Math.abs(Math.cos(tSec * 10.5 + (u.bob || 0))) * 0.08;
    rig.legL.rotation.x = w * 0.65;
    rig.legR.rotation.x = -w * 0.65;
    rig.armL.rotation.x = -w * 0.55;
    rig.armR.rotation.x = w * 0.55;
    // Dramatic wooden golem knockback tumble
    rig.bodyPivot.rotation.x = hit ? -0.45 : 0.08;
    rig.bodyPivot.rotation.z = hit ? 0.22 : Math.sin(tSec * 6 + (u.bob || 0)) * 0.06;
  } else if (rig.kind === "JUNGLE") {
    const hover = (rig.monsterKind === "DRAKE" || rig.monsterKind === "RED_BUFF") ? Math.sin(tSec * 3.5) * 0.22 : 0;
    rig.bodyPivot.position.y = hover;
    rig.bodyPivot.rotation.x = hit ? -0.22 : 0;
    if (rig.wingL && rig.wingR) {
      const fl = Math.sin(tSec * 7.2) * 0.55;
      rig.wingL.rotation.z = fl;
      rig.wingR.rotation.z = -fl;
    }
    if (rig.orbRing) rig.orbRing.rotation.y = tSec * 1.8;
  }
}

const STEALTH_MAT_CACHE = new WeakMap();
function getStealthMaterial(origMat) {
  let sm = STEALTH_MAT_CACHE.get(origMat);
  if (!sm) {
    sm = origMat.clone();
    sm.transparent = true;
    sm.opacity = 0.44;
    sm.depthWrite = false;
    STEALTH_MAT_CACHE.set(origMat, sm);
  }
  return sm;
}

export function setRigStealth(rig, isStealth) {
  if (!rig || rig.kind !== "HERO") return;
  const flag = !!isStealth;
  if (rig._isStealth === flag) return;
  rig._isStealth = flag;
  rig.bodyPivot.traverse((obj) => {
    if (obj.isMesh && obj.material) {
      if (!obj._origMat) obj._origMat = obj.material;
      obj.material = flag ? getStealthMaterial(obj._origMat) : obj._origMat;
    }
  });
}

