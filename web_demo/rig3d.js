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

// Reusable low-poly stylized anatomical geometries for sleek humanoid silhouettes at 60fps
const G = {
  box:        new THREE.BoxGeometry(1, 1, 1),
  sphere:     new THREE.SphereGeometry(0.5, 10, 8),
  sphereHi:   new THREE.SphereGeometry(0.5, 16, 12),
  headSphere: new THREE.SphereGeometry(0.5, 18, 14),
  hairDome:   new THREE.SphereGeometry(0.52, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
  faceCurved: new THREE.CylinderGeometry(0.506, 0.445, 0.60, 16, 1, true, -Math.PI * 0.34, Math.PI * 0.68),
  capsule:    new THREE.CapsuleGeometry(0.5, 0.72, 6, 12),
  torso:      new THREE.CylinderGeometry(0.50, 0.32, 1, 12),
  pelvis:     new THREE.CylinderGeometry(0.32, 0.42, 1, 12),
  skirt:      new THREE.CylinderGeometry(0.34, 0.64, 1, 12),
  sleeve:     new THREE.CylinderGeometry(0.34, 0.56, 1, 10),
  cyl:        new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
  cone:       new THREE.ConeGeometry(0.5, 1, 10),
  cone4:      new THREE.ConeGeometry(0.5, 1, 4),
  torus:      new THREE.TorusGeometry(0.5, 0.12, 6, 14),
  octa:       new THREE.OctahedronGeometry(0.5, 0),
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

// Reusable crisp anime-humanoid face CanvasTexture wrapping smoothly around the rounded head
const FACE_TEX_CACHE = new Map();
function getFaceTexture(skinHex, eyeHex, hasMask, maskHex, hasBeard, beardHex) {
  const key = `${skinHex}_${eyeHex}_${hasMask}_${maskHex}_${hasBeard}_${beardHex}_v2`;
  if (FACE_TEX_CACHE.has(key)) return FACE_TEX_CACHE.get(key);
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 64, 64);

  // Expressive anime-humanoid eyes with upper lash, iris tone, and twin sparkles
  const drawEye = (cx) => {
    ctx.fillStyle = "#1a1120";
    ctx.fillRect(cx - 6, 23, 12, 3); // upper lash line
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(cx - 5, 26, 10, 9); // sclera
    ctx.fillStyle = eyeHex;
    ctx.fillRect(cx - 4, 26, 8, 9); // iris
    ctx.fillStyle = "#0e0814";
    ctx.fillRect(cx - 2, 28, 4, 5); // pupil
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(cx - 3, 27, 3, 3); // bright catchlight
    ctx.fillRect(cx + 1, 32, 2, 2); // lower sparkle
  };
  drawEye(20);
  drawEye(44);

  // Refined angled eyebrows
  ctx.fillStyle = "#2b1c26";
  ctx.fillRect(14, 18, 12, 2);
  ctx.fillRect(38, 18, 12, 2);

  // Subtle nose bridge shadow & soft rosy blush
  ctx.fillStyle = "rgba(155, 86, 68, 0.45)";
  ctx.fillRect(31, 35, 2, 4);
  ctx.fillStyle = "rgba(242, 128, 128, 0.45)";
  ctx.fillRect(10, 36, 8, 3);
  ctx.fillRect(46, 36, 8, 3);

  // Mouth / ninja mask / martial elder beard
  if (hasMask) {
    ctx.fillStyle = maskHex;
    ctx.fillRect(6, 38, 52, 24);
    ctx.fillStyle = "#1b121c";
    ctx.fillRect(6, 38, 52, 2);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(12, 43, 40, 2);
  } else if (hasBeard) {
    ctx.fillStyle = beardHex;
    ctx.fillRect(16, 44, 32, 18);
    ctx.fillRect(22, 40, 20, 6);
  } else {
    ctx.fillStyle = "#9c4e46";
    ctx.fillRect(27, 45, 10, 2);
    ctx.fillStyle = "rgba(210, 110, 105, 0.5)";
    ctx.fillRect(29, 47, 6, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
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
      grp.add(makePart(G.cyl, mWood, 0.08, 2.35, 0.08, 0, 0.62, 0));
      grp.add(makePart(G.cone, mTrim, 0.22, 0.30, 0.22, 0, 1.60, 0, Math.PI, 0, 0));
      grp.add(makePart(G.cone4, mSteelHi, 0.22, 0.72, 0.10, 0, 2.04, 0));
      grp.add(makePart(G.box, mGold, 0.32, 0.11, 0.11, 0.12, 1.72, 0, 0, 0, -0.45));
      break;
    case "folding_fan":
      grp.add(makePart(G.cyl, mWood, 0.09, 0.28, 0.09, 0, 0.08, 0));
      for (let i = -3; i <= 3; i++) {
        const a = i * 0.22;
        grp.add(makePart(G.box, i % 2 === 0 ? mGold : mTrim, 0.14, 0.72, 0.05, Math.sin(a) * 0.38, 0.22 + Math.cos(a) * 0.38, 0, 0, 0, -a));
      }
      break;
    case "sword":
    case "greatsword": {
      const len = weaponType === "greatsword" ? 1.65 : 1.24;
      const w = weaponType === "greatsword" ? 0.24 : 0.14;
      grp.add(makePart(G.cyl, mWood, 0.07, 0.36, 0.07, 0, 0, 0));
      grp.add(makePart(G.box, mGold, 0.42, 0.09, 0.12, 0, 0.20, 0));
      grp.add(makePart(G.box, mSteel, w, len, 0.06, 0, 0.24 + len * 0.5, 0));
      grp.add(makePart(G.cone4, mSteelHi, w * 1.1, 0.34, 0.07, 0, 0.24 + len + 0.15, 0));
      grp.add(makePart(G.box, mGlow, 0.05, len * 0.75, 0.08, 0, 0.24 + len * 0.45, 0));
      break;
    }
    case "saber":
      grp.add(makePart(G.cyl, mWood, 0.07, 0.36, 0.07, 0, 0, 0));
      grp.add(makePart(G.cyl, mGold, 0.24, 0.08, 0.24, 0, 0.20, 0));
      grp.add(makePart(G.box, mSteelHi, 0.20, 1.18, 0.06, 0.06, 0.80, 0, 0, 0, -0.14));
      break;
    case "twin_daggers":
      grp.add(makePart(G.box, mGold, 0.24, 0.08, 0.08, 0, 0.12, 0));
      grp.add(makePart(G.cone4, mSteelHi, 0.15, 0.88, 0.07, 0, 0.58, 0));
      grp.add(makePart(G.box, mGlow, 0.06, 0.56, 0.09, 0, 0.45, 0));
      break;
    case "axe":
      grp.add(makePart(G.cyl, mWood, 0.09, 1.65, 0.09, 0, 0.60, 0));
      grp.add(makePart(G.box, mSteel, 0.62, 0.48, 0.13, 0.18, 1.24, 0));
      grp.add(makePart(G.box, mSteelHi, 0.14, 0.56, 0.15, 0.48, 1.24, 0));
      grp.add(makePart(G.sphere, mGold, 0.24, 0.24, 0.24, 0, 1.24, 0));
      break;
    case "shield_sword":
      grp.add(makePart(G.cyl, toonMat(primaryHex), 0.78, 0.14, 0.94, 0.16, 0.36, 0.22, Math.PI / 2, 0, 0));
      grp.add(makePart(G.cyl, mGold, 0.50, 0.17, 0.64, 0.16, 0.36, 0.22, Math.PI / 2, 0, 0));
      grp.add(makePart(G.cone4, mSteelHi, 0.16, 0.98, 0.08, -0.18, 0.84, 0));
      break;
    case "bow":
      grp.add(makePart(G.torus, mWood, 0.98, 0.98, 0.52, 0, 0.45, 0.1, 0, Math.PI / 2, 0));
      grp.add(makePart(G.cyl, mGlow, 0.05, 1.18, 0.05, 0, 0.45, 0.35, Math.PI / 2, 0, 0));
      break;
    case "staff":
      grp.add(makePart(G.cyl, mWood, 0.08, 1.98, 0.08, 0, 0.60, 0));
      grp.add(makePart(G.torus, mGold, 0.42, 0.42, 0.42, 0, 1.70, 0));
      grp.add(makePart(G.octa, mGlow, 0.28, 0.36, 0.28, 0, 1.70, 0));
      break;
    case "guqin":
      grp.add(makePart(G.capsule, mWood, 0.26, 0.72, 0.14, 0, 0.44, 0.12));
      grp.add(makePart(G.box, mGold, 0.18, 0.88, 0.16, 0, 0.44, 0.12));
      break;
    case "talisman":
      grp.add(makePart(G.box, mGold, 0.42, 0.78, 0.06, 0, 0.48, 0));
      grp.add(makePart(G.box, toonMat("#e63946", "#ff4d4d", 0.4), 0.18, 0.46, 0.08, 0, 0.48, 0));
      break;
    case "umbrella":
      grp.add(makePart(G.cyl, mWood, 0.07, 1.45, 0.07, 0, 0.60, 0));
      grp.add(makePart(G.cone, mTrim, 1.18, 0.42, 1.18, 0, 1.32, 0));
      grp.add(makePart(G.sphere, mGold, 0.18, 0.18, 0.18, 0, 1.54, 0));
      break;
    case "gourd":
      grp.add(makePart(G.sphereHi, mGold, 0.48, 0.48, 0.48, 0, 0.25, 0));
      grp.add(makePart(G.sphereHi, mGold, 0.32, 0.34, 0.32, 0, 0.62, 0));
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

// -------------------- 3D SCULPTED SPIRIT TIGER / WOLF MOUNT --------------------

function build3DMount(mountHex, accentHex) {
  const mount = new THREE.Group();
  const mFur = toonMat(mountHex);
  const mMane = toonMat("#e88c30");
  const mBelly = toonMat("#fae3b8");
  const mNose = toonMat("#38b6ff");
  const mEye = toonMat("#ffffff", "#ffffff", 0.35);

  // Sculpted organic tiger torso & chest (rounded capsules instead of boxes)
  mount.add(makePart(G.capsule, mFur, 0.56, 0.68, 0.56, 0, 0.60, 0, Math.PI / 2, 0, 0));
  mount.add(makePart(G.sphereHi, mFur, 0.64, 0.58, 0.62, 0, 0.64, 0.32));
  mount.add(makePart(G.capsule, mBelly, 0.40, 0.54, 0.32, 0, 0.44, 0.02, Math.PI / 2, 0, 0));

  // Sculpted feline head facing +Z
  const head = new THREE.Group();
  head.position.set(0, 0.82, 0.72);
  head.add(makePart(G.sphereHi, mFur, 0.60, 0.54, 0.56, 0, 0, 0));
  head.add(makePart(G.torus, mMane, 0.62, 0.62, 0.85, 0, 0.02, -0.14));
  head.add(makePart(G.sphere, mNose, 0.24, 0.18, 0.22, 0, -0.06, 0.28));
  head.add(makePart(G.sphere, mEye, 0.11, 0.11, 0.08, -0.16, 0.08, 0.24));
  head.add(makePart(G.sphere, mEye, 0.11, 0.11, 0.08, 0.16, 0.08, 0.24));
  head.add(makePart(G.cone, mFur, 0.20, 0.26, 0.18, -0.22, 0.28, 0));
  head.add(makePart(G.cone, mFur, 0.20, 0.26, 0.18, 0.22, 0.28, 0));
  mount.add(head);

  // 4 sculpted rounded beast legs
  const legFL = makePart(G.capsule, mFur, 0.20, 0.34, 0.20, -0.25, 0.28, 0.38);
  const legFR = makePart(G.capsule, mFur, 0.20, 0.34, 0.20, 0.25, 0.28, 0.38);
  const legBL = makePart(G.capsule, mFur, 0.20, 0.34, 0.20, -0.25, 0.28, -0.38);
  const legBR = makePart(G.capsule, mFur, 0.20, 0.34, 0.20, 0.25, 0.28, -0.38);
  const tail = makePart(G.capsule, mMane, 0.13, 0.36, 0.13, 0, 0.72, -0.68, 1.05, 0, 0);
  mount.add(legFL, legFR, legBL, legBR, tail);

  return { group: mount, legs: [legFL, legFR, legBL, legBR], head, tail };
}

// -------------------- SCULPTED ANIME-HUMANOID 3D HERO RIG BUILDER (ALL 200 HEROES!) --------------------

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
  const skinHex = "#ffd4b4";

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

  // Natural Humanoid Pelvis / Hips (~3.6-head stylized athletic anime-humanoid proportions!)
  const hips = new THREE.Group();
  hips.position.y = app.hasMount ? 1.06 : 0.88;
  bodyPivot.add(hips);

  // Articulated Sculpted Humanoid Legs (Thigh + Calf + Boot + Cuff)
  const legL = new THREE.Group(); legL.position.set(-0.145, 0, 0);
  const legR = new THREE.Group(); legR.position.set(0.145, 0, 0);
  const thighMat = app.outfitStyle === "armor" ? mRobeDk : mRobe;
  const bootMat = app.outfitStyle === "armor" ? mSteel : mRobeDk;
  const buildLeg = (grp) => {
    grp.add(makePart(G.capsule, thighMat, 0.19, 0.27, 0.20, 0, -0.22, 0));
    grp.add(makePart(G.sphere, mGold, 0.15, 0.12, 0.16, 0, -0.42, 0.03)); // knee guard
    grp.add(makePart(G.capsule, bootMat, 0.16, 0.26, 0.17, 0, -0.60, -0.01));
    grp.add(makePart(G.sphere, bootMat, 0.17, 0.11, 0.26, 0, -0.81, 0.06)); // sculpted boot foot
  };
  buildLeg(legL);
  buildLeg(legR);
  if (!app.hasMount) {
    hips.add(legL, legR);
  } else {
    // Seated rider legs flanking the spirit beast
    legL.position.set(-0.32, -0.04, 0.05); legL.rotation.z = -0.25; legL.rotation.x = -0.35;
    legR.position.set(0.32, -0.04, 0.05); legR.rotation.z = 0.25; legR.rotation.x = -0.35;
    hips.add(legL, legR);
  }

  // Sculpted Waist, Pelvis & Athletic Tapered Humanoid Torso
  const spine = new THREE.Group();
  hips.add(spine);
  spine.add(makePart(G.pelvis, mRobeDk, 0.52, 0.22, 0.36, 0, 0.02, 0));
  if (app.outfitStyle === "armor") {
    // Athletic V-tapered armored torso + waist belt + side tassets + rounded pauldrons
    spine.add(makePart(G.torso, mRobe, 0.66, 0.66, 0.42, 0, 0.45, 0));
    spine.add(makePart(G.torso, mSteel, 0.56, 0.32, 0.45, 0, 0.56, 0.02)); // sculpted breastplate
    spine.add(makePart(G.cyl, mGold, 0.44, 0.11, 0.38, 0, 0.14, 0)); // waist belt
    spine.add(makePart(G.capsule, mTrim, 0.18, 0.22, 0.08, 0, -0.06, 0.20, -0.14, 0, 0)); // front loin guard
    spine.add(makePart(G.capsule, mRobeDk, 0.16, 0.24, 0.24, -0.27, -0.04, 0, 0, 0, -0.22)); // left tasset
    spine.add(makePart(G.capsule, mRobeDk, 0.16, 0.24, 0.24, 0.27, -0.04, 0, 0, 0, 0.22));  // right tasset
    // Curved shoulder pauldrons
    spine.add(makePart(G.sphereHi, mSteel, 0.32, 0.24, 0.32, -0.37, 0.72, 0));
    spine.add(makePart(G.sphereHi, mSteel, 0.32, 0.24, 0.32, 0.37, 0.72, 0));
    spine.add(makePart(G.octa, mGlow, 0.14, 0.18, 0.10, 0, 0.56, 0.24)); // chest spirit gem
  } else {
    // Graceful tapered Hanfu / martial robe + flared layered skirt + crossed lapel + jade waist tassel
    spine.add(makePart(G.torso, mRobe, 0.60, 0.66, 0.40, 0, 0.45, 0));
    spine.add(makePart(G.skirt, mRobe, 0.66, 0.52, 0.52, 0, -0.16, 0)); // flowing lower tunic skirt
    spine.add(makePart(G.cyl, mTrim, 0.46, 0.12, 0.38, 0, 0.15, 0)); // sash obi
    spine.add(makePart(G.capsule, mGold, 0.11, 0.26, 0.08, 0, -0.06, 0.22, -0.12, 0, 0)); // hanging waist tassel
    // Crossed V-collar lapel & shoulder mantle
    spine.add(makePart(G.capsule, mTrim, 0.12, 0.30, 0.10, -0.11, 0.62, 0.16, 0, 0, -0.45));
    spine.add(makePart(G.capsule, mTrim, 0.12, 0.30, 0.10, 0.11, 0.62, 0.16, 0, 0, 0.45));
    spine.add(makePart(G.sphereHi, mRobe, 0.26, 0.20, 0.26, -0.34, 0.71, 0));
    spine.add(makePart(G.sphereHi, mRobe, 0.26, 0.20, 0.26, 0.34, 0.71, 0));
  }

  // Sculpted Humanoid Neck
  spine.add(makePart(G.cyl, mSkin, 0.16, 0.18, 0.16, 0, 0.84, 0));

  // 3D Back Relic / Orbiting Golden Bead Halo / Floating Swords / Scroll Pack / Banner / Flowing Cape!
  const backRelic = new THREE.Group();
  backRelic.position.set(0, 0.72, -0.26);
  spine.add(backRelic);
  if (app.backRelic === "gold_beads") {
    backRelic.position.set(0, 1.18, -0.24);
    backRelic.add(makePart(G.torus, mGold, 1.10, 1.10, 0.58, 0, 0, 0));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      backRelic.add(makePart(G.sphere, mGold, 0.20, 0.20, 0.20, Math.cos(a) * 0.56, Math.sin(a) * 0.56, 0));
    }
  } else if (app.backRelic === "floating_swords") {
    backRelic.position.set(0, 1.06, -0.28);
    for (let i = -1; i <= 1; i++) {
      backRelic.add(makePart(G.box, toonMat("#dff4ff", "#7be8ff", 0.45), 0.09, 0.92, 0.05, i * 0.34, 0.10 - Math.abs(i) * 0.12, 0, 0, 0, -i * 0.24));
      backRelic.add(makePart(G.box, mGold, 0.22, 0.07, 0.07, i * 0.34, -0.26 - Math.abs(i) * 0.12, 0, 0, 0, -i * 0.24));
    }
  } else if (app.backRelic === "scroll_pack") {
    backRelic.add(makePart(G.capsule, toonMat("#7d4a24"), 0.42, 0.44, 0.26, 0, 0.02, -0.08, 0.10, 0, 0));
    backRelic.add(makePart(G.cyl, mGold, 0.14, 0.54, 0.14, -0.14, 0.18, -0.14, 0, 0, 0.22));
    backRelic.add(makePart(G.cyl, mTrim, 0.14, 0.54, 0.14, 0.14, 0.18, -0.14, 0, 0, -0.22));
  } else if (app.backRelic === "war_banner") {
    backRelic.add(makePart(G.cyl, toonMat("#7d4a24"), 0.055, 1.48, 0.055, -0.20, 0.55, -0.06));
    backRelic.add(makePart(G.box, mTrim, 0.48, 0.66, 0.04, -0.44, 0.94, -0.06));
    backRelic.add(makePart(G.octa, mGold, 0.18, 0.24, 0.06, -0.44, 0.94, -0.06));
  } else if (app.backRelic === "jade_ribbon") {
    backRelic.position.set(0, 0.96, -0.22);
    backRelic.add(makePart(G.torus, mGlow, 1.24, 0.96, 0.48, 0, 0.08, 0, 0.35, 0, 0));
  } else if (app.backRelic === "flame_cape") {
    // Tapered flowing cloak instead of a flat slab
    backRelic.add(makePart(G.skirt, mRobeDk, 0.66, 1.02, 0.16, 0, -0.34, -0.08, 0.22, 0, 0));
    backRelic.add(makePart(G.skirt, mTrim, 0.64, 0.20, 0.18, 0, -0.78, -0.18, 0.22, 0, 0));
  } else if (app.backRelic === "fox_tails") {
    for (let i = -1; i <= 1; i++) {
      backRelic.add(makePart(G.cone, mHair, 0.28, 0.82, 0.28, i * 0.24, -0.42, -0.20, -0.88, 0, -i * 0.35));
    }
  }

  // Sculpted Smooth Rounded Anime-Humanoid Head (ZERO boxy cube corners!)
  const head = new THREE.Group();
  head.position.set(0, 0.92, 0);
  spine.add(head);

  // Smooth oval humanoid head + curved front anime face overlay
  head.add(makePart(G.headSphere, mSkin, 0.54, 0.58, 0.52, 0, 0.28, 0));
  const faceTex = getFaceTexture(skinHex, "#1a1224", app.hasMask, primaryDark, app.hasBeard, hairHex);
  const faceMat = new THREE.MeshToonMaterial({ map: faceTex, gradientMap: TOON_GRAD, transparent: true, alphaTest: 0.08 });
  const faceMesh = makePart(G.faceCurved, faceMat, 0.548, 0.55, 0.528, 0, 0.26, 0.004);
  head.add(faceMesh);

  // Sculpted Curved 3D Hair Dome, Swept Bangs, Side Locks & Flowing Back Hair / Ponytail!
  head.add(makePart(G.hairDome, mHair, 0.585, 0.60, 0.575, 0, 0.30, -0.02, -0.14, 0, 0));
  // Swept front bangs framing forehead
  head.add(makePart(G.cone, mHair, 0.20, 0.24, 0.14, -0.12, 0.44, 0.24, 0.32, 0, -0.22));
  head.add(makePart(G.cone, mHair, 0.18, 0.22, 0.14, 0.02, 0.45, 0.26, 0.28, 0, 0.06));
  head.add(makePart(G.cone, mHair, 0.20, 0.24, 0.14, 0.14, 0.44, 0.23, 0.32, 0, 0.24));
  // Curved cheek-framing side locks
  head.add(makePart(G.capsule, mHair, 0.11, 0.24, 0.12, -0.26, 0.20, 0.10, 0.10, 0, -0.12));
  head.add(makePart(G.capsule, mHair, 0.11, 0.24, 0.12, 0.26, 0.20, 0.10, 0.10, 0, 0.12));
  // Back hair crown & flowing ponytail/strands
  head.add(makePart(G.capsule, mHair, 0.42, 0.26, 0.22, 0, 0.22, -0.21, 0.14, 0, 0));
  if (app.longHair) {
    head.add(makePart(G.skirt, mHair, 0.48, 0.68, 0.24, 0, -0.14, -0.26, 0.20, 0, 0));
  } else {
    // Sleek martial high ponytail
    head.add(makePart(G.cone, mHair, 0.22, 0.44, 0.22, 0, 0.28, -0.34, -2.55, 0, 0));
  }

  // 12 Iconic Sculpted 3D Eastern Headpieces (sized cleanly to the rounded humanoid head!)
  switch (app.headgear) {
    case "medicine_cap":
      head.add(makePart(G.cyl, mTrim, 0.44, 0.28, 0.44, 0, 0.68, -0.02));
      head.add(makePart(G.torus, mGold, 0.44, 0.44, 0.40, 0, 0.62, -0.02, Math.PI / 2, 0, 0));
      break;
    case "qing_official":
      head.add(makePart(G.cyl, mRobeDk, 0.92, 0.08, 0.92, 0, 0.58, -0.02));
      head.add(makePart(G.cone, mRobe, 0.56, 0.28, 0.56, 0, 0.72, -0.02));
      head.add(makePart(G.sphere, toonMat("#e63946"), 0.20, 0.12, 0.20, 0, 0.84, -0.02));
      head.add(makePart(G.sphere, mGold, 0.11, 0.11, 0.11, 0, 0.90, -0.02));
      break;
    case "bamboo_hat":
      head.add(makePart(G.cone, mGold, 1.24, 0.30, 1.24, 0, 0.66, -0.02));
      break;
    case "taoist_crown":
      head.add(makePart(G.cyl, mGold, 0.26, 0.22, 0.26, 0, 0.68, -0.02));
      head.add(makePart(G.cyl, mGold, 0.045, 0.68, 0.045, 0, 0.68, -0.02, 0, 0, Math.PI / 2));
      head.add(makePart(G.octa, mGlow, 0.14, 0.14, 0.14, 0, 0.70, 0.14));
      break;
    case "war_helm":
      head.add(makePart(G.hairDome, mSteel, 0.64, 0.62, 0.64, 0, 0.34, -0.02));
      head.add(makePart(G.cone, mGold, 0.12, 0.38, 0.10, -0.34, 0.68, 0.04, 0, 0, 0.38));
      head.add(makePart(G.cone, mGold, 0.12, 0.38, 0.10, 0.34, 0.68, 0.04, 0, 0, -0.38));
      head.add(makePart(G.cone, toonMat("#e63946"), 0.18, 0.34, 0.18, 0, 0.80, -0.04));
      break;
    case "twin_buns":
    case "jade_hairpin":
      head.add(makePart(G.sphereHi, mHair, 0.26, 0.26, 0.26, -0.32, 0.56, -0.04));
      head.add(makePart(G.sphereHi, mHair, 0.26, 0.26, 0.26, 0.32, 0.56, -0.04));
      head.add(makePart(G.torus, mTrim, 0.24, 0.24, 0.28, -0.32, 0.52, -0.04, Math.PI / 2, 0, 0));
      head.add(makePart(G.torus, mTrim, 0.24, 0.24, 0.28, 0.32, 0.52, -0.04, Math.PI / 2, 0, 0));
      head.add(makePart(G.cyl, mGold, 0.04, 0.92, 0.04, 0, 0.60, -0.04, 0, 0, Math.PI / 2));
      break;
    case "fox_ears":
    case "wolf_ears":
      head.add(makePart(G.cone, mHair, 0.20, 0.34, 0.18, -0.22, 0.68, 0.04, 0, 0, 0.24));
      head.add(makePart(G.cone, mHair, 0.20, 0.34, 0.18, 0.22, 0.68, 0.04, 0, 0, -0.24));
      break;
    case "dragon_horns":
      head.add(makePart(G.cone, mGold, 0.16, 0.48, 0.16, -0.24, 0.72, 0.06, -0.25, 0, 0.40));
      head.add(makePart(G.cone, mGold, 0.16, 0.48, 0.16, 0.24, 0.72, 0.06, -0.25, 0, -0.40));
      break;
    case "hood":
      head.add(makePart(G.sphereHi, mRobeDk, 0.68, 0.68, 0.68, 0, 0.32, -0.08));
      break;
    default: // headband
      head.add(makePart(G.torus, mTrim, 0.58, 0.58, 0.36, 0, 0.44, 0, Math.PI / 2, 0, 0));
      head.add(makePart(G.octa, mGold, 0.14, 0.14, 0.10, 0, 0.44, 0.29));
      break;
  }

  // Articulated Sculpted Humanoid Arms (Upper Arm + Forearm + Wrist Bracer + Hand) + 3D Weapon!
  const buildArm = (isRight) => {
    const arm = new THREE.Group();
    arm.position.set(isRight ? 0.36 : -0.36, 0.70, 0);
    if (app.outfitStyle === "armor") {
      arm.add(makePart(G.capsule, mRobe, 0.15, 0.24, 0.15, 0, -0.16, 0));
      arm.add(makePart(G.capsule, mSteel, 0.13, 0.22, 0.13, 0, -0.42, 0.05, -0.24, 0, 0));
    } else {
      arm.add(makePart(G.capsule, mRobe, 0.15, 0.22, 0.15, 0, -0.14, 0));
      arm.add(makePart(G.sleeve, mRobe, 0.24, 0.30, 0.24, 0, -0.38, 0.04, -0.22, 0, 0));
      arm.add(makePart(G.cyl, mTrim, 0.16, 0.06, 0.16, 0, -0.52, 0.08, -0.22, 0, 0));
    }
    arm.add(makePart(G.sphere, mSkin, 0.13, 0.13, 0.14, 0, -0.59, 0.10));
    return arm;
  };
  const armL = buildArm(false);
  spine.add(armL);

  const armR = buildArm(true);
  const weapon3D = build3DWeapon(app.weapon, primaryHex, trimHex, accentHex);
  weapon3D.position.set(0, -0.59, 0.16);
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
    orb.position.set(Math.cos(a) * 0.80, 1.15, Math.sin(a) * 0.80);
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
    sp.position.set(Math.cos(a) * 0.78, 0.65, Math.sin(a) * 0.78);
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
    gem.position.set(Math.cos(a) * 0.94, 0.75, Math.sin(a) * 0.94);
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

  // Tuned heroic scale so taller 3.6-head humanoid heroes read crisply on our Blender 3D Rift & ARAM Skybridge!
  root.scale.setScalar(0.88);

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
    if (!rig.mountRig) {
      rig.legL.rotation.x = walkWave * 0.68;
      rig.legR.rotation.x = -walkWave * 0.68;
    }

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
      rig.backRelic.position.y = 1.06 + Math.sin(tSec * 3.5) * 0.09;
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

