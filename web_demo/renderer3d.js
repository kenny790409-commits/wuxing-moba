/**
 * 《五行靈域：百將亂鬥》 (WuXing Rift MOBA) — Real-Time Three.js HD-2D 3D Engine
 * Combines:
 *  - Blender-authored .glb 3D Arenas (3-Lane Five-Elements Rift & ARAM Skybridge)
 *  - Blender 3D Pagoda Turrets & Crystal Nexuses with real-time dynamic sun shadows
 *  - Procedural Modular Pixel-Art Skeletal Rigs (NearestFilter crisp pixels!) for
 *    ALL 200 Heroes, Wooden Spirit Golem Minions, & 5 Elemental Jungle Bosses
 *  - Dotted Pixel-Grid AoE Indicators (matching classic Eastern pixel action RPGs!)
 *  - LoL ~53° 3D camera + Scroll Zoom + Raycaster ground input
 */
import * as THREE from "three";
import { GLTFLoader } from "./vendor/GLTFLoader.js";
import {
  renderHeroToCanvas,
  renderMinionToCanvas,
  renderMonsterToCanvas,
  createPixelAoEGridCanvas,
} from "./pixelRig.js";

export class WuXing3DRenderer {
  constructor(canvasEl) {
    this.canvas = canvasEl;
    this.ready = false;
    this.failed = false;
    this.mode = null;

    this.mapHalfW = 21.0;
    this.mapHalfH = 21.0;
    this.camDist = 16.5;

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    } catch (err) {
      console.warn("[WuXing3D] WebGL init failed, falling back to 2D canvas:", err);
      this.failed = true;
      return;
    }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1b2a);
    this.scene.fog = new THREE.FogExp2(0x132638, 0.0082);

    this.camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.5, 220);
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.08);

    this.hemiLight = new THREE.HemisphereLight(0x8ec5fc, 0x243b2c, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe9c2, 2.35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 70;
    const sc = 18;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.mapGroup = new THREE.Group();
    this.structuresGroup = new THREE.Group();
    this.unitsGroup = new THREE.Group();
    this.vfxGroup = new THREE.Group();
    this.scene.add(this.mapGroup, this.structuresGroup, this.unitsGroup, this.vfxGroup);

    this.loader = new GLTFLoader();
    this.glbCache = new Map();
    this.aoeTexCache = new Map();
    this.towerMeshes = new Map();
    this.unitVisuals = new Map();
    this.animatedRiver = null;
    this.animatedSpires = [];
    this.animatedMist = null;

    this.geoPlane = new THREE.PlaneGeometry(1, 1);
    this.geoCircle = new THREE.CircleGeometry(1, 24);
    this.geoRing = new THREE.RingGeometry(0.84, 1.0, 28);
    this.geoSphere = new THREE.SphereGeometry(1, 10, 8);
    this.geoBeam = new THREE.CylinderGeometry(0.06, 0.06, 1, 6, 1, true);
    this.matShadow = new THREE.MeshBasicMaterial({
      color: 0x040810,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });

    this.vfxMeshes = [];
    this.ready = true;
  }

  resize(w, h) {
    if (this.failed || !this.renderer) return;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  adjustZoom(deltaY) {
    this.camDist = Math.max(10.5, Math.min(26.5, this.camDist + deltaY * 0.012));
  }

  g2w(gx, gy, elev = 0.0) {
    return new THREE.Vector3(gx / 100.0 - this.mapHalfW, elev, gy / 100.0 - this.mapHalfH);
  }

  w2g(wx, wz) {
    return { x: (wx + this.mapHalfW) * 100.0, y: (wz + this.mapHalfH) * 100.0 };
  }

  screenToWorld(clientX, clientY) {
    if (this.failed) return null;
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      return this.w2g(hit.x, hit.z);
    }
    return null;
  }

  worldToScreen(gx, gy, elevMeters = 0.0) {
    if (this.failed) return null;
    const p = this.g2w(gx, gy, elevMeters);
    p.project(this.camera);
    if (p.z > 1.0) return null;
    return {
      x: (p.x * 0.5 + 0.5) * this.canvas.clientWidth,
      y: (-p.y * 0.5 + 0.5) * this.canvas.clientHeight,
    };
  }

  async _loadGlb(url) {
    if (this.glbCache.has(url)) return this.glbCache.get(url);
    const p = new Promise((resolve, reject) => {
      this.loader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
    });
    this.glbCache.set(url, p);
    return p;
  }

  _getPixelAoETexture(hexColor) {
    let tex = this.aoeTexCache.get(hexColor);
    if (!tex) {
      const c = createPixelAoEGridCanvas(hexColor);
      tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.aoeTexCache.set(hexColor, tex);
    }
    return tex;
  }

  _clearGroup(group) {
    while (group.children.length > 0) group.remove(group.children[0]);
  }

  preloadModels() {
    if (this.failed) return;
    // Only the 6 Blender .glb models need network preload — all 200 heroes, minions & bosses are 100% procedural!
    const urls = [
      "godot_project/assets/models/map_3lane_rift.glb",
      "godot_project/assets/models/map_aram_bridge.glb",
      "godot_project/assets/models/turret_blue.glb",
      "godot_project/assets/models/turret_red.glb",
      "godot_project/assets/models/nexus_blue.glb",
      "godot_project/assets/models/nexus_red.glb",
    ];
    urls.forEach((u) => { this._loadGlb(u).catch(() => {}); });
  }

  async loadMatchArena(match) {
    if (this.failed) return;
    this.mode = match.cfg.mode;
    this.mapHalfW = match.cfg.w / 200.0;
    this.mapHalfH = match.cfg.h / 200.0;

    if (this.mode === "ARAM") {
      this.scene.background.setHex(0x0b1628);
      this.scene.fog = new THREE.FogExp2(0x102038, 0.0105);
      this.sunLight.color.setHex(0xe2eeff);
      this.sunLight.intensity = 2.15;
      this.hemiLight.color.setHex(0x7eb6f7);
      this.hemiLight.groundColor.setHex(0x1b2738);
      this.hemiLight.intensity = 0.95;
    } else {
      this.scene.background.setHex(0x162b3a);
      this.scene.fog = new THREE.FogExp2(0x1c3442, 0.0070);
      this.sunLight.color.setHex(0xffe7bd);
      this.sunLight.intensity = 2.45;
      this.hemiLight.color.setHex(0x9bd2ff);
      this.hemiLight.groundColor.setHex(0x283e28);
      this.hemiLight.intensity = 0.90;
    }

    this._clearGroup(this.mapGroup);
    this._clearGroup(this.structuresGroup);
    this._clearGroup(this.unitsGroup);
    this.towerMeshes.clear();
    // Dispose previous match dynamic pixel rig textures cleanly
    for (const vis of this.unitVisuals.values()) {
      if (vis.tex) vis.tex.dispose();
      if (vis.mat) vis.mat.dispose();
    }
    this.unitVisuals.clear();
    this.animatedRiver = null;
    this.animatedSpires = [];
    this.animatedMist = null;

    const mapUrl =
      this.mode === "ARAM"
        ? "godot_project/assets/models/map_aram_bridge.glb"
        : "godot_project/assets/models/map_3lane_rift.glb";

    try {
      const [mapProto, tbProto, trProto, nbProto, nrProto] = await Promise.all([
        this._loadGlb(mapUrl),
        this._loadGlb("godot_project/assets/models/turret_blue.glb"),
        this._loadGlb("godot_project/assets/models/turret_red.glb"),
        this._loadGlb("godot_project/assets/models/nexus_blue.glb"),
        this._loadGlb("godot_project/assets/models/nexus_red.glb"),
      ]);

      const mapRoot = mapProto.clone(true);
      mapRoot.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = !obj.name.includes("Terrain") && !obj.name.includes("River_Water") && !obj.name.includes("Chasm_Mist");
          obj.receiveShadow = true;
          if (obj.material) {
            const hasVC = Boolean(obj.geometry && obj.geometry.attributes && obj.geometry.attributes.color);
            if (hasVC && !obj.material.vertexColors) {
              obj.material = obj.material.clone();
              obj.material.vertexColors = true;
              obj.material.needsUpdate = true;
            }
            if (obj.name.includes("Bush") && !obj.name.includes("_bed")) {
              obj.material = obj.material.clone();
              obj.material.side = THREE.DoubleSide;
              if (!hasVC) obj.material.color.setHex(0x287634);
              obj.material.needsUpdate = true;
            }
          }
          if (obj.name === "River_Water") this.animatedRiver = obj;
          if (obj.name.startsWith("FloatingSpire_")) {
            this.animatedSpires.push({ obj, baseY: obj.position.y, phase: this.animatedSpires.length * 1.1 });
          }
          if (obj.name === "ARAM_Chasm_Mist") this.animatedMist = obj;
        }
      });
      this.mapGroup.add(mapRoot);

      match.towers.forEach((t) => {
        const proto = t.nexus ? (t.team === 0 ? nbProto : nrProto) : (t.team === 0 ? tbProto : trProto);
        const inst = proto.clone(true);
        inst.position.copy(this.g2w(t.x, t.y, t.nexus ? 0.28 : 0.08));
        inst.scale.setScalar(t.nexus ? 0.72 : 0.62);
        let crystalObj = null;
        inst.traverse((c) => {
          if (c.isMesh) {
            c.castShadow = true;
            c.receiveShadow = true;
            if (c.name.includes("crystal")) crystalObj = c;
          }
        });
        this.structuresGroup.add(inst);
        this.towerMeshes.set(t, { root: inst, crystal: crystalObj, baseCrystalY: crystalObj ? crystalObj.position.y : 0 });
      });
    } catch (err) {
      console.error("[WuXing3D] Failed loading Blender .glb scenes:", err);
      this.failed = true;
    }
  }

  _getOrCreateUnitVisual(u) {
    let vis = this.unitVisuals.get(u);
    if (vis) return vis;

    const group = new THREE.Group();

    const shRad = u.kind === "HERO" ? 0.56 : u.kind === "JUNGLE" ? (u.monsterKind === "BARON" ? 1.15 : u.monsterKind === "DRAKE" ? 0.96 : 0.74) : (u.mtype === "CANNON" ? 0.46 : 0.36);
    const shadowMesh = new THREE.Mesh(this.geoCircle, this.matShadow);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.09;
    shadowMesh.scale.setScalar(shRad);
    group.add(shadowMesh);

    // Dotted pixel-style selection ring beneath heroes (just like screenshot's green dotted circle!)
    let ringMesh = null;
    if (u.kind === "HERO") {
      const col = u.isPlayer ? 0xfacc15 : (u.team === 0 ? 0x38bdf8 : 0xe84057);
      const rMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: u.isPlayer ? 0.92 : 0.62, side: THREE.DoubleSide, depthWrite: false });
      ringMesh = new THREE.Mesh(this.geoRing, rMat);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.11;
      ringMesh.scale.setScalar(0.64);
      group.add(ringMesh);
    }

    // Dedicated crisp offscreen pixel canvas (48x48 for heroes/minions, 64x64 for jungle bosses)
    const pixSz = u.kind === "JUNGLE" ? 64 : 48;
    const pCanvas = document.createElement("canvas");
    pCanvas.width = pixSz;
    pCanvas.height = pixSz;
    const pCtx = pCanvas.getContext("2d");

    // STRICT NearestFilter for razor-sharp HD-2D pixel art (zero blurry interpolation!)
    const tex = new THREE.CanvasTexture(pCanvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;

    const spriteH =
      u.kind === "HERO" ? 1.88 :
      u.kind === "MINION" ? (u.mtype === "CANNON" ? 1.38 : 1.18) :
      (u.monsterKind === "BARON" ? 3.2 : u.monsterKind === "DRAKE" ? 2.8 : u.monsterKind === "WOLF" ? 1.85 : 2.35);

    const spMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
    });
    const spriteMesh = new THREE.Mesh(this.geoPlane, spMat);
    spriteMesh.scale.set(spriteH, spriteH, 1);
    spriteMesh.position.y = spriteH * 0.44 + 0.08;
    group.add(spriteMesh);

    this.unitsGroup.add(group);
    vis = { group, spriteMesh, ringMesh, shadowMesh, spriteH, pCanvas, pCtx, tex, mat: spMat, lastRedraw: -99, lastState: -1, lastFlash: false };
    this.unitVisuals.set(u, vis);
    return vis;
  }

  _syncVfx(match) {
    for (const m of this.vfxMeshes) {
      this.vfxGroup.remove(m);
      if (m.material && m.material._ephemeral) m.material.dispose();
    }
    this.vfxMeshes.length = 0;

    const addVfx = (mesh) => {
      this.vfxGroup.add(mesh);
      this.vfxMeshes.push(mesh);
    };

    // 1. Move click emerald pixel rings
    match.clickPings.forEach((p) => {
      const t = p.age / 0.45;
      const mat = new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: Math.max(0, 1 - t), side: THREE.DoubleSide, depthWrite: false });
      mat._ephemeral = true;
      const m = new THREE.Mesh(this.geoRing, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.copy(this.g2w(p.x, p.y, 0.14));
      m.scale.setScalar(0.24 + t * 0.55);
      addVfx(m);
    });

    // 2. Ground Zones & AoE Blasts with Dotted Pixel-Grid Warning Circles (like screenshot's red grid circle!)
    match.zones.forEach((z) => {
      const r3 = Math.max(0.4, z.r / 100.0);
      const pos = this.g2w(z.x, z.y, 0.14);
      const hexStr = z.col || "#ef4444";
      if (z.kind === "SLASH") {
        const a = Math.max(0, 1 - z.age / z.dur);
        const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(hexStr), transparent: true, opacity: a * 0.85, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
        mat._ephemeral = true;
        const m = new THREE.Mesh(this.geoRing, mat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(pos.x, 0.72, pos.z);
        m.scale.setScalar(r3 * (0.8 + (1 - a) * 0.4));
        addVfx(m);
      } else if (z.kind === "LIGHTNING") {
        const a = Math.max(0, 1 - z.age / z.dur);
        const mat = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: a, blending: THREE.AdditiveBlending, depthWrite: false });
        mat._ephemeral = true;
        const bolt = new THREE.Mesh(this.geoBeam, mat);
        bolt.position.set(pos.x, 2.2, pos.z);
        bolt.scale.set(2.2, 4.4, 2.2);
        addVfx(bolt);
      } else {
        const gridTex = this._getPixelAoETexture(hexStr);
        const mat = new THREE.MeshBasicMaterial({ map: gridTex, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
        mat._ephemeral = true;
        const disc = new THREE.Mesh(this.geoPlane, mat);
        disc.rotation.x = -Math.PI / 2;
        disc.position.copy(pos);
        disc.scale.set(r3 * 2, r3 * 2, 1);
        addVfx(disc);
      }
    });

    // 3. Enemy Turret Dotted Pixel Warning Zone + Laser Beams
    match.towers.forEach((t) => {
      if (!t.alive) return;
      if (!t.nexus && t.team !== match.player.team && Math.hypot(t.x - match.player.x, t.y - match.player.y) < 580) {
        const danger = t.target === match.player;
        const gridTex = this._getPixelAoETexture(danger ? "#ef4444" : "#fb923c");
        const mat = new THREE.MeshBasicMaterial({ map: gridTex, transparent: true, opacity: danger ? 0.85 : 0.45, side: THREE.DoubleSide, depthWrite: false });
        mat._ephemeral = true;
        const ring = new THREE.Mesh(this.geoPlane, mat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.copy(this.g2w(t.x, t.y, 0.13));
        ring.scale.set(8.6, 8.6, 1);
        addVfx(ring);
      }
      if (t.target && t.target.alive) {
        const start = this.g2w(t.x, t.y, 2.25);
        const end = this.g2w(t.target.x, t.target.y, 0.75);
        const diff = new THREE.Vector3().subVectors(end, start);
        const len = diff.length();
        const mat = new THREE.MeshBasicMaterial({ color: t.team === 0 ? 0x38bdf8 : 0xf87171, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
        mat._ephemeral = true;
        const beam = new THREE.Mesh(this.geoBeam, mat);
        beam.position.copy(start).addScaledVector(diff, 0.5);
        beam.scale.set(1.1, len, 1.1);
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
        addVfx(beam);
      }
    });

    // 4. 3D Glowing Spell Projectiles
    match.projectiles.forEach((p) => {
      const pos = this.g2w(p.x, p.y, 0.88);
      const rad = Math.min(0.32, Math.max(0.14, p.r / 120.0));
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(p.col || "#60a5fa"), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending });
      mat._ephemeral = true;
      const orb = new THREE.Mesh(this.geoSphere, mat);
      orb.position.copy(pos);
      orb.scale.setScalar(rad);
      addVfx(orb);
    });

    // 5. 3D Spark Particles
    match.particles.forEach((pt) => {
      const a = Math.max(0, 1 - pt.age / pt.dur);
      const pos = this.g2w(pt.x, pt.y, 0.65 + (1 - a) * 0.95);
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(pt.col || "#fde047"), transparent: true, opacity: a, blending: THREE.AdditiveBlending });
      mat._ephemeral = true;
      const sp = new THREE.Mesh(this.geoSphere, mat);
      sp.position.copy(pos);
      sp.scale.setScalar(Math.max(0.05, (pt.r / 42.0) * a));
      addVfx(sp);
    });
  }

  render(match) {
    if (this.failed || !this.ready || !match) return;

    const tSec = match.elapsed || 0;

    // 1. Update LoL ~53° Pitch 3D Camera
    const target = this.g2w(match.camX, match.camY, 0.2);
    const pitchRad = THREE.MathUtils.degToRad(53);
    const camY = Math.sin(pitchRad) * this.camDist;
    const camBackZ = Math.cos(pitchRad) * this.camDist;
    this.camera.position.set(target.x, camY, target.z + camBackZ);
    this.camera.lookAt(target);

    this.sunLight.position.set(target.x + 14, 24, target.z + 12);
    this.sunLight.target.position.copy(target);

    // 2. Environment Animations
    if (this.animatedRiver && this.animatedRiver.material && this.animatedRiver.material.map) {
      this.animatedRiver.material.map.offset.x = (tSec * 0.035) % 1;
      this.animatedRiver.material.map.offset.y = (tSec * 0.015) % 1;
    }
    for (const sp of this.animatedSpires) {
      sp.obj.position.y = sp.baseY + Math.sin(tSec * 0.65 + sp.phase) * 0.24;
    }
    if (this.animatedMist) this.animatedMist.position.x = Math.sin(tSec * 0.12) * 1.4;

    // 3. Sync 3D Turrets & Nexuses
    match.towers.forEach((t) => {
      const tm = this.towerMeshes.get(t);
      if (!tm) return;
      tm.root.visible = t.alive;
      if (t.alive && tm.crystal) {
        tm.crystal.rotation.y = tSec * 1.6;
        tm.crystal.position.y = tm.baseCrystalY + Math.sin(tSec * 2.8) * 0.12;
      }
    });

    // 4. Sync ALL Procedural Animated HD-2D Pixel Rigs (Heroes, Wooden Golem Minions, Jungle Bosses!)
    const aliveSet = new Set();
    const allUnits = [
      ...match.heroes.filter((h) => h.alive),
      ...match.minions.filter((m) => m.alive),
      ...match.monsters.filter((m) => m.alive),
    ];

    allUnits.forEach((u) => {
      aliveSet.add(u);
      const vis = this._getOrCreateUnitVisual(u);
      vis.group.visible = true;

      let elev = 0.06;
      if (this.mode === "THREE_LANE") {
        const wx = u.x / 100.0 - this.mapHalfW;
        const wz = u.y / 100.0 - this.mapHalfH;
        const dRiv = Math.abs(wx - wz) / Math.SQRT2;
        if (dRiv < 2.2 && Math.hypot(wx, wz) > 2.6) elev = -0.22;
      }
      vis.group.position.copy(this.g2w(u.x, u.y, elev));
      vis.spriteMesh.quaternion.copy(this.camera.quaternion);

      const flip = (u.fx !== undefined && u.fx < -0.1) ? -1 : 1;
      vis.spriteMesh.scale.set(vis.spriteH * flip, vis.spriteH, 1);

      // Update pixel skeletal frame at crisp 15fps (or immediately on state/hit change) for ultra-smooth 60fps WebGL!
      const isFlashing = (u.hitFlash || 0) > 0.18;
      const curState = u.kind === "HERO" ? u.animState : 0;
      const fpsInterval = u.kind === "HERO" ? 0.065 : 0.095;
      if (tSec - vis.lastRedraw >= fpsInterval || curState !== vis.lastState || isFlashing !== vis.lastFlash) {
        if (u.kind === "HERO") {
          renderHeroToCanvas(u.data, u.animState, tSec, u.hitFlash || 0, vis.pCanvas, vis.pCtx);
          vis.mat.opacity = u.status && u.status.stealth > 0 ? 0.42 : 1.0;
        } else if (u.kind === "MINION") {
          renderMinionToCanvas(u, tSec, vis.pCanvas, vis.pCtx);
        } else if (u.kind === "JUNGLE") {
          renderMonsterToCanvas(u, tSec, vis.pCanvas, vis.pCtx);
        }
        vis.tex.needsUpdate = true;
        vis.lastRedraw = tSec;
        vis.lastState = curState;
        vis.lastFlash = isFlashing;
      }
    });

    for (const [u, vis] of this.unitVisuals.entries()) {
      if (!aliveSet.has(u)) {
        if (u.kind === "HERO") {
          vis.group.visible = false;
        } else {
          this.unitsGroup.remove(vis.group);
          if (vis.tex) vis.tex.dispose();
          if (vis.mat) vis.mat.dispose();
          this.unitVisuals.delete(u);
        }
      }
    }

    // 5. Sync 3D + Pixel-Grid VFX & Render WebGL
    this._syncVfx(match);
    this.renderer.render(this.scene, this.camera);
  }
}
