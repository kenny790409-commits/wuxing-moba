/**
 * 《五行靈域：百將亂鬥》 (WuXing Rift MOBA) — Real-Time Three.js 3D Engine
 * Loads real Blender-authored .glb 3D arenas (3-Lane Rift & ARAM Skybridge),
 * 3D Pagoda Turrets & Crystal Nexuses, real-time dynamic sun shadows,
 * 2.5D upright Q-chibi billboard heroes (with 4x4 animation sheets), minions,
 * jungle bosses, 3D glowing spells/AoE rings, and LoL ~55° camera + Raycaster input!
 */
import * as THREE from "three";
import { GLTFLoader } from "./vendor/GLTFLoader.js";

const FLAGSHIP_ANIM_IDS = new Set([1, 26, 51, 76, 101, 126, 151, 176, 200]);

export class WuXing3DRenderer {
  constructor(canvasEl) {
    this.canvas = canvasEl;
    this.ready = false;
    this.failed = false;
    this.mode = null;
    this.loadingPromise = null;

    // Gameplay -> 3D Y-up world scale (1 meter = 100 gameplay units)
    this.mapHalfW = 21.0;
    this.mapHalfH = 21.0;
    this.camDist = 17.5; // Scroll-zoomable LoL camera distance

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
    this.scene.fog = new THREE.FogExp2(0x132638, 0.0085);

    this.camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.5, 220);
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.08);

    // Lights: Warm LoL sunlight + Cool sky fill + Hemisphere bounce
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

    // Scene containers
    this.mapGroup = new THREE.Group();
    this.structuresGroup = new THREE.Group();
    this.unitsGroup = new THREE.Group();
    this.vfxGroup = new THREE.Group();
    this.scene.add(this.mapGroup, this.structuresGroup, this.unitsGroup, this.vfxGroup);

    // Caches
    this.loader = new GLTFLoader();
    this.texLoader = new THREE.TextureLoader();
    this.glbCache = new Map();
    this.texCache = new Map();
    this.towerMeshes = new Map();
    this.unitVisuals = new Map(); // unit object -> { group, spriteMesh, ringMesh, shadowMesh, buffMeshes, sheetTex }
    this.animatedRiver = null;
    this.animatedSpires = [];
    this.animatedMist = null;

    // Shared geometries for fast 60fps VFX & billboard quads
    this.geoPlane = new THREE.PlaneGeometry(1, 1);
    this.geoCircle = new THREE.CircleGeometry(1, 24);
    this.geoRing = new THREE.RingGeometry(0.84, 1.0, 28);
    this.geoSphere = new THREE.SphereGeometry(1, 12, 10);
    this.geoBeam = new THREE.CylinderGeometry(0.06, 0.06, 1, 6, 1, true);
    this.matShadow = new THREE.MeshBasicMaterial({
      color: 0x040810,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    // Dynamic VFX pool (rebuilt cleanly each frame with reusable geometries)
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
    this.camDist = Math.max(11.5, Math.min(26.5, this.camDist + deltaY * 0.012));
  }

  // Gameplay (gx, gy) -> Three.js Y-up (wx, wy, wz)
  g2w(gx, gy, elev = 0.0) {
    return new THREE.Vector3(gx / 100.0 - this.mapHalfW, elev, gy / 100.0 - this.mapHalfH);
  }

  // Three.js Y-up (wx, wz) -> Gameplay (gx, gy)
  w2g(wx, wz) {
    return { x: (wx + this.mapHalfW) * 100.0, y: (wz + this.mapHalfH) * 100.0 };
  }

  // Raycast mouse screen coordinate onto the 3D battleground plane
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

  // Project 3D unit point into 2D screen canvas coordinates for crisp HUD bars & floating text
  worldToScreen(gx, gy, elevMeters = 0.0) {
    if (this.failed) return null;
    const p = this.g2w(gx, gy, elevMeters);
    p.project(this.camera);
    if (p.z > 1.0) return null; // Behind camera
    return {
      x: (p.x * 0.5 + 0.5) * this.canvas.clientWidth,
      y: (-p.y * 0.5 + 0.5) * this.canvas.clientHeight,
      scale: Math.max(0.55, Math.min(1.45, 16.5 / Math.max(6, this.camera.position.distanceTo(this.g2w(gx, gy, elevMeters))))),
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

  _getTexture(url, cloneForSheet = false) {
    let base = this.texCache.get(url);
    if (!base) {
      base = this.texLoader.load(url);
      base.colorSpace = THREE.SRGBColorSpace;
      base.magFilter = THREE.LinearFilter;
      base.minFilter = THREE.LinearMipmapLinearFilter;
      this.texCache.set(url, base);
    }
    if (cloneForSheet) {
      const c = base.clone();
      c.needsUpdate = true;
      c.repeat.set(0.25, 0.25);
      c.wrapS = THREE.ClampToEdgeWrapping;
      c.wrapT = THREE.ClampToEdgeWrapping;
      return c;
    }
    return base;
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  preloadModels() {
    if (this.failed) return;
    const urls = [
      "godot_project/assets/models/map_3lane_rift.glb",
      "godot_project/assets/models/map_aram_bridge.glb",
      "godot_project/assets/models/turret_blue.glb",
      "godot_project/assets/models/turret_red.glb",
      "godot_project/assets/models/nexus_blue.glb",
      "godot_project/assets/models/nexus_red.glb",
    ];
    urls.forEach((u) => { this._loadGlb(u).catch(() => {}); });
    FLAGSHIP_ANIM_IDS.forEach((id) => {
      this._getTexture(`godot_project/assets/sprites/animations/hero_${String(id).padStart(3, "0")}_sheet.png`, false);
    });
  }

  async loadMatchArena(match) {
    if (this.failed) return;
    this.mode = match.cfg.mode;
    this.mapHalfW = match.cfg.w / 200.0;
    this.mapHalfH = match.cfg.h / 200.0;

    // Atmosphere & lighting tuned per mode
    if (this.mode === "ARAM") {
      this.scene.background.setHex(0x0b1628);
      this.scene.fog = new THREE.FogExp2(0x102038, 0.011);
      this.sunLight.color.setHex(0xe2eeff);
      this.sunLight.intensity = 2.15;
      this.hemiLight.color.setHex(0x7eb6f7);
      this.hemiLight.groundColor.setHex(0x1b2738);
      this.hemiLight.intensity = 0.95;
    } else {
      this.scene.background.setHex(0x162b3a);
      this.scene.fog = new THREE.FogExp2(0x1c3442, 0.0072);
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

      // Clone and mount the 3D Blender arena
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
          if (obj.name === "River_Water") {
            this.animatedRiver = obj;
          }
          if (obj.name.startsWith("FloatingSpire_")) {
            this.animatedSpires.push({ obj, baseY: obj.position.y, phase: this.animatedSpires.length * 1.1 });
          }
          if (obj.name === "ARAM_Chasm_Mist") {
            this.animatedMist = obj;
          }
        }
      });
      this.mapGroup.add(mapRoot);

      // Instantiate real 3D Blender Pagoda Turrets & Crystal Nexuses at exact match tower coordinates!
      match.towers.forEach((t) => {
        const proto = t.nexus ? (t.team === 0 ? nbProto : nrProto) : (t.team === 0 ? tbProto : trProto);
        const inst = proto.clone(true);
        const pos = this.g2w(t.x, t.y, t.nexus ? 0.28 : 0.08);
        inst.position.copy(pos);
        // Scale to crisp LoL proportions relative to 42m map
        const sc = t.nexus ? 0.72 : 0.62;
        inst.scale.setScalar(sc);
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

    // Soft ground shadow disc
    const shRad = u.kind === "HERO" ? 0.56 : u.kind === "JUNGLE" ? (u.monsterKind === "BARON" ? 1.1 : u.monsterKind === "DRAKE" ? 0.95 : 0.72) : (u.mtype === "CANNON" ? 0.44 : 0.34);
    const shadowMesh = new THREE.Mesh(this.geoCircle, this.matShadow);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.09;
    shadowMesh.scale.setScalar(shRad);
    group.add(shadowMesh);

    // Selection / Team ground ring for heroes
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

    // Upright 2.5D Q-Chibi Billboard Sprite Plane
    let texUrl = "";
    let isSheet = false;
    let spriteH = 1.52;
    if (u.kind === "HERO") {
      if (FLAGSHIP_ANIM_IDS.has(u.heroId)) {
        texUrl = `godot_project/assets/sprites/animations/hero_${String(u.heroId).padStart(3, "0")}_sheet.png`;
        isSheet = true;
      } else {
        texUrl = `godot_project/assets/sprites/heroes/hero_${String(u.heroId).padStart(3, "0")}.png`;
      }
      spriteH = 1.62;
    } else if (u.kind === "MINION") {
      texUrl = `godot_project/assets/sprites/world/minion_${u.team === 0 ? "blue" : "red"}_${u.mtype.toLowerCase()}.png`;
      spriteH = u.mtype === "CANNON" ? 1.25 : 0.96;
    } else if (u.kind === "JUNGLE") {
      const mp = {
        BLUE_BUFF: "monster_blue_buff",
        RED_BUFF: "monster_red_buff",
        WOLF: "monster_wolf",
        DRAKE: "monster_drake",
        BARON: "monster_baron",
      };
      texUrl = `godot_project/assets/sprites/world/${mp[u.monsterKind] || "monster_wolf"}.png`;
      spriteH = u.monsterKind === "BARON" ? 3.1 : u.monsterKind === "DRAKE" ? 2.75 : u.monsterKind === "WOLF" ? 1.75 : 2.25;
    }

    const tex = this._getTexture(texUrl, isSheet);
    const spMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.15,
      side: THREE.DoubleSide,
    });
    const spriteMesh = new THREE.Mesh(this.geoPlane, spMat);
    spriteMesh.scale.set(spriteH, spriteH, 1);
    spriteMesh.position.y = spriteH * 0.48 + 0.08;
    group.add(spriteMesh);

    this.unitsGroup.add(group);
    vis = { group, spriteMesh, ringMesh, shadowMesh, spriteH, isSheet, tex, mat: spMat };
    this.unitVisuals.set(u, vis);
    return vis;
  }

  _syncVfx(match) {
    // Clear previous frame dynamic VFX meshes cleanly (geometries are shared, only small mats disposed)
    for (const m of this.vfxMeshes) {
      this.vfxGroup.remove(m);
      if (m.material && m.material._ephemeral) m.material.dispose();
    }
    this.vfxMeshes.length = 0;

    const addVfx = (mesh) => {
      this.vfxGroup.add(mesh);
      this.vfxMeshes.push(mesh);
    };

    // 1. Move click emerald rings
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

    // 2. Ground Zones, AoE Blasts, Slash Arcs & Shrines
    match.zones.forEach((z) => {
      const r3 = Math.max(0.35, z.r / 100.0);
      const pos = this.g2w(z.x, z.y, 0.14);
      const col = new THREE.Color(z.col || "#38bdf8");
      if (z.kind === "SLASH") {
        const a = Math.max(0, 1 - z.age / z.dur);
        const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: a * 0.78, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
        mat._ephemeral = true;
        const m = new THREE.Mesh(this.geoRing, mat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(pos.x, 0.65, pos.z);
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
        const fillMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.20, side: THREE.DoubleSide, depthWrite: false });
        fillMat._ephemeral = true;
        const disc = new THREE.Mesh(this.geoCircle, fillMat);
        disc.rotation.x = -Math.PI / 2;
        disc.position.copy(pos);
        disc.scale.setScalar(r3);
        addVfx(disc);

        const ringMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
        ringMat._ephemeral = true;
        const ring = new THREE.Mesh(this.geoRing, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(pos.x, 0.16, pos.z);
        ring.scale.setScalar(r3);
        addVfx(ring);
      }
    });

    // 3. Enemy Turret Range Warning Rings + Active Turret Laser Beams
    match.towers.forEach((t) => {
      if (!t.alive) return;
      if (!t.nexus && t.team !== match.player.team && Math.hypot(t.x - match.player.x, t.y - match.player.y) < 580) {
        const danger = t.target === match.player;
        const mat = new THREE.MeshBasicMaterial({ color: danger ? 0xef4444 : 0xfb923c, transparent: true, opacity: danger ? 0.72 : 0.34, side: THREE.DoubleSide, depthWrite: false });
        mat._ephemeral = true;
        const ring = new THREE.Mesh(this.geoRing, mat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.copy(this.g2w(t.x, t.y, 0.13));
        ring.scale.setScalar(4.3);
        addVfx(ring);
      }
      if (t.target && t.target.alive) {
        const start = this.g2w(t.x, t.y, 2.25);
        const end = this.g2w(t.target.x, t.target.y, 0.75);
        const diff = new THREE.Vector3().subVectors(end, start);
        const len = diff.length();
        const mat = new THREE.MeshBasicMaterial({ color: t.team === 0 ? 0x38bdf8 : 0xf87171, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false });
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
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(p.col || "#60a5fa"), transparent: true, opacity: 0.94, blending: THREE.AdditiveBlending });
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

    // 1. Update LoL ~55° Pitch 3D Camera centered smoothly on match.camX / match.camY
    const target = this.g2w(match.camX, match.camY, 0.2);
    const pitchRad = THREE.MathUtils.degToRad(53);
    const camY = Math.sin(pitchRad) * this.camDist;
    const camBackZ = Math.cos(pitchRad) * this.camDist;
    this.camera.position.set(target.x, camY, target.z + camBackZ);
    this.camera.lookAt(target);

    // Keep directional sun shadow frustum centered on camera target for crisp real-time shadows everywhere!
    this.sunLight.position.set(target.x + 14, 24, target.z + 12);
    this.sunLight.target.position.copy(target);

    // 2. Subtle living environment animations (water caustics scroll, floating ARAM spires, rotating nexus crystals!)
    if (this.animatedRiver && this.animatedRiver.material && this.animatedRiver.material.map) {
      this.animatedRiver.material.map.offset.x = (tSec * 0.035) % 1;
      this.animatedRiver.material.map.offset.y = (tSec * 0.015) % 1;
    }
    for (const sp of this.animatedSpires) {
      sp.obj.position.y = sp.baseY + Math.sin(tSec * 0.65 + sp.phase) * 0.24;
    }
    if (this.animatedMist) {
      this.animatedMist.position.x = Math.sin(tSec * 0.12) * 1.4;
    }

    // 3. Sync 3D Turrets & Nexuses visibility + crystal levitation spin
    match.towers.forEach((t) => {
      const tm = this.towerMeshes.get(t);
      if (!tm) return;
      tm.root.visible = t.alive;
      if (t.alive && tm.crystal) {
        tm.crystal.rotation.y = tSec * 1.6;
        tm.crystal.position.y = tm.baseCrystalY + Math.sin(tSec * 2.8) * 0.12;
      }
    });

    // 4. Sync all alive 2.5D upright Q-chibi billboard units (Heroes, Minions, Jungle Bosses)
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

      // Ground height adjustment (river is recessed at -0.25, lanes at +0.06)
      let elev = 0.06;
      if (this.mode === "THREE_LANE") {
        const wx = u.x / 100.0 - this.mapHalfW;
        const wz = u.y / 100.0 - this.mapHalfH;
        const dRiv = Math.abs(wx - wz) / Math.SQRT2;
        if (dRiv < 2.2 && Math.hypot(wx, wz) > 2.6) elev = -0.22;
      }
      vis.group.position.copy(this.g2w(u.x, u.y, elev));

      // Make sprite plane face the camera cleanly (upright 2.5D billboard with LoL readability!)
      vis.spriteMesh.quaternion.copy(this.camera.quaternion);

      // Horizontal flip + walk bob + 4x4 animation sheet UV frame!
      const flip = (u.fx !== undefined && u.fx < -0.1) ? -1 : 1;
      let bob = 0;
      if (u.kind === "HERO") {
        if (vis.isSheet) {
          const fps = u.animState >= 1 ? 8 : 4;
          const colFrame = Math.floor(u.animTimer * fps) % 4;
          // Three.js UV origin is bottom-left; row 0 of PNG is top -> offset.y = (3 - animState) * 0.25
          vis.tex.offset.set(colFrame * 0.25, (3 - u.animState) * 0.25);
        } else {
          bob = Math.abs(Math.sin(u.walkBob || 0)) * 0.14;
        }
        vis.mat.opacity = u.status && u.status.stealth > 0 ? 0.42 : 1.0;
      } else if (u.kind === "MINION") {
        bob = Math.abs(Math.sin(u.bob || 0)) * 0.08;
      } else if (u.kind === "JUNGLE") {
        if (u.monsterKind === "DRAKE" || u.monsterKind === "RED_BUFF") {
          bob = Math.sin(tSec * 3.5) * 0.16 + 0.16;
        }
      }

      // Hit flash brightness feedback
      if (u.hitFlash > 0.15) {
        vis.mat.color.setRGB(1.65, 1.35, 1.35);
      } else {
        vis.mat.color.setRGB(1, 1, 1);
      }

      vis.spriteMesh.scale.set(vis.spriteH * flip, vis.spriteH, 1);
      vis.spriteMesh.position.y = vis.spriteH * 0.48 + 0.08 + bob;
    });

    // Hide dead/despawned units & prune dead minions/monsters
    for (const [u, vis] of this.unitVisuals.entries()) {
      if (!aliveSet.has(u)) {
        if (u.kind === "HERO") {
          vis.group.visible = false;
        } else {
          this.unitsGroup.remove(vis.group);
          if (vis.mat) vis.mat.dispose();
          this.unitVisuals.delete(u);
        }
      }
    }

    // 5. Sync 3D Spell VFX
    this._syncVfx(match);

    // 6. Render 3D WebGL frame!
    this.renderer.render(this.scene, this.camera);
  }
}
