/**
 * 《五行靈域：百將亂鬥》 (WuXing Rift MOBA) — TRUE 3D Skeletal Pixel-Art Engine (`3D骨架像素`)
 *
 * Two-Pass Low-Res Pixelation + 1px GLSL Depth/Silhouette Outline Pipeline:
 *  - Pass 1A: Renders full Blender 3D arena + 3D articulated skeletal heroes/golems/bosses + shadows
 *             into a low-resolution NearestFilter WebGLRenderTarget (+ DepthTexture).
 *  - Pass 1B: Renders 3D skeletal units + structures into a crisp Character Mask + Depth target.
 *  - Pass 2:  Full-screen GLSL Fragment Shader upscales via NearestFilter while painting razor-sharp
 *             1-pixel dark-plum (#1b121c) silhouette outlines AND internal 3D depth-crease lines
 *             around every articulated 3D hero, limb, weapon, spirit mount, wooden golem & turret!
 */
import * as THREE from "three";
import { GLTFLoader } from "./vendor/GLTFLoader.js";
import { createPixelAoEGridCanvas } from "./pixelRig.js";
import {
  create3DHeroRig,
  create3DMinionRig,
  create3DMonsterRig,
  animate3DRig,
} from "./rig3d.js";

const PIXEL_OUTLINE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const PIXEL_OUTLINE_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tScene;
  uniform sampler2D tSceneDepth;
  uniform sampler2D tUnit;
  uniform sampler2D tUnitDepth;
  uniform vec2 uTexelSize;
  uniform float uNear;
  uniform float uFar;
  uniform float uEnablePixelOutline;
  varying vec2 vUv;

  float linearizeDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
  }

  void main() {
    // Snap UV strictly to low-res texel center for razor-sharp Nearest pixel grid!
    vec2 snappedUv = (floor(vUv / uTexelSize) + 0.5) * uTexelSize;
    vec4 sceneCol = texture2D(tScene, snappedUv);

    if (uEnablePixelOutline < 0.5) {
      gl_FragColor = vec4(pow(clamp(sceneCol.rgb * 1.15, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
      return;
    }

    vec4 uC = texture2D(tUnit, snappedUv);
    float dSceneC = linearizeDepth(texture2D(tSceneDepth, snappedUv).r);
    float dUnitC  = linearizeDepth(texture2D(tUnitDepth, snappedUv).r);

    // 4-neighbor cardinal texel offsets (exact crisp 1px pixel-art outline!)
    vec2 offL = vec2(-uTexelSize.x, 0.0);
    vec2 offR = vec2( uTexelSize.x, 0.0);
    vec2 offU = vec2(0.0,  uTexelSize.y);
    vec2 offD = vec2(0.0, -uTexelSize.y);

    float aL = texture2D(tUnit, snappedUv + offL).a;
    float aR = texture2D(tUnit, snappedUv + offR).a;
    float aU = texture2D(tUnit, snappedUv + offU).a;
    float aD = texture2D(tUnit, snappedUv + offD).a;

    float dUL = linearizeDepth(texture2D(tUnitDepth, snappedUv + offL).r);
    float dUR = linearizeDepth(texture2D(tUnitDepth, snappedUv + offR).r);
    float dUU = linearizeDepth(texture2D(tUnitDepth, snappedUv + offU).r);
    float dUD = linearizeDepth(texture2D(tUnitDepth, snappedUv + offD).r);

    float dSL = linearizeDepth(texture2D(tSceneDepth, snappedUv + offL).r);
    float dSR = linearizeDepth(texture2D(tSceneDepth, snappedUv + offR).r);
    float dSU = linearizeDepth(texture2D(tSceneDepth, snappedUv + offU).r);
    float dSD = linearizeDepth(texture2D(tSceneDepth, snappedUv + offD).r);

    vec3 outlineDark = vec3(0.106, 0.071, 0.110); // #1b121c deep plum-charcoal 1px outline!
    vec3 outCol = sceneCol.rgb;

    // 1. Crisp 1-pixel EXTERNAL silhouette outline strictly around 3D skeletal heroes, mounts, golems & turrets
    bool isOutsideUnit = (uC.a < 0.5);
    bool touchesVisibleUnit =
      (aL > 0.5 && dUL <= dSL + 0.40) ||
      (aR > 0.5 && dUR <= dSR + 0.40) ||
      (aU > 0.5 && dUU <= dSU + 0.40) ||
      (aD > 0.5 && dUD <= dSD + 0.40);

    if (isOutsideUnit && touchesVisibleUnit) {
      outCol = outlineDark;
    } else if (!isOutsideUnit && dUnitC <= dSceneC + 0.30) {
      // 2. Crisp 1-pixel INTERNAL depth-crease lines (separating weapons, heads & overlapping limbs/golems)
      float maxJump = max(
        max(max(dUL - dUnitC, dUR - dUnitC), max(dUU - dUnitC, dUD - dUnitC)),
        0.0
      );
      if (maxJump > 0.42) {
        outCol = mix(outCol, outlineDark, 0.80);
      } else {
        outCol *= 1.15;
      }
    }

    // Proper linear -> sRGB gamma encoding for luminous, clean studio colors!
    outCol = pow(clamp(outCol * 1.14, 0.0, 1.0), vec3(1.0 / 2.2));
    gl_FragColor = vec4(outCol, 1.0);
  }
`;

export class WuXing3DRenderer {
  constructor(canvasEl) {
    this.canvas = canvasEl;
    this.ready = false;
    this.failed = false;
    this.mode = null;

    this.mapHalfW = 50.4;
    this.mapHalfH = 50.4;
    this.worldScale = 2.4;
    this.camDist = 18.8;     // Authentic LoL tactical field-of-view over the enlarged 100m 3D arena!
    this.qualityPreset = 0;  // 0 = 精細像素 (fine crisp), 1 = 復古像素 (retro), 2 = 高畫質 3D (native HD + 1px toon outline)

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: false,
        alpha: false,
        powerPreference: "high-performance",
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.06;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    } catch (err) {
      console.warn("[WuXing3D] WebGL init failed, falling back to 2D canvas:", err);
      this.failed = true;
      return;
    }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1b2a);
    this.scene.fog = new THREE.FogExp2(0x132638, 0.0042);

    this.camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.5, 260);
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.08);

    // Crisp Cel-Shaded Directional Sun + Cool Sky Fill
    this.hemiLight = new THREE.HemisphereLight(0x9bd2ff, 0x263d2d, 0.96);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffecc9, 2.35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 85;
    const sc = 24;
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    this.sunLight.shadow.bias = -0.0006;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.mapGroup = new THREE.Group();
    this.structuresGroup = new THREE.Group();
    this.unitsGroup = new THREE.Group();
    this.vfxGroup = new THREE.Group();
    this.scene.add(this.mapGroup, this.structuresGroup, this.unitsGroup, this.vfxGroup);

    // Two-pass Fine Pixelation + 1px GLSL Outline Post-Process Setup
    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postMat = new THREE.ShaderMaterial({
      vertexShader: PIXEL_OUTLINE_VERT,
      fragmentShader: PIXEL_OUTLINE_FRAG,
      uniforms: {
        tScene: { value: null },
        tSceneDepth: { value: null },
        tUnit: { value: null },
        tUnitDepth: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 720, 1 / 405) },
        uNear: { value: this.camera.near },
        uFar: { value: this.camera.far },
        uEnablePixelOutline: { value: 1.0 },
      },
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMat);
    this.postScene.add(quad);

    this.rtScene = null;
    this.rtUnit = null;
    this._rebuildRenderTargets(window.innerWidth, window.innerHeight);

    this.loader = new GLTFLoader();
    this.glbCache = new Map();
    this.aoeTexCache = new Map();
    this.towerMeshes = new Map();
    this.unitRigs = new Map();
    this.animatedRiver = null;
    this.animatedSpires = [];
    this.animatedMist = null;

    this.geoPlane = new THREE.PlaneGeometry(1, 1);
    this.geoCircle = new THREE.CircleGeometry(1, 20);
    this.geoRing = new THREE.RingGeometry(0.84, 1.0, 24);
    this.geoSphere = new THREE.SphereGeometry(1, 10, 8);
    this.geoBeam = new THREE.CylinderGeometry(0.06, 0.06, 1, 6, 1, true);
    this.matShadow = new THREE.MeshBasicMaterial({
      color: 0x050912,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });

    this.vfxMeshes = [];
    this.ready = true;
  }

  _rebuildRenderTargets(w, h) {
    if (this.rtScene) { this.rtScene.depthTexture?.dispose(); this.rtScene.dispose(); }
    if (this.rtUnit) { this.rtUnit.depthTexture?.dispose(); this.rtUnit.dispose(); }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const aspect = w / Math.max(1, h);
    let lowW, lowH;
    if (this.qualityPreset === 2) {
      // Native HD + crisp 1px toon outlines
      lowW = Math.max(320, Math.round(w * dpr));
      lowH = Math.max(180, Math.round(h * dpr));
    } else if (this.qualityPreset === 1) {
      // Classic retro pixel density (~440px height/width balanced)
      const targetLong = 460;
      lowW = aspect >= 1 ? targetLong : Math.round(targetLong * aspect);
      lowH = aspect >= 1 ? Math.round(targetLong / aspect) : targetLong;
    } else {
      // Fine crisp pixel-art default (~740px long edge — razor-sharp, zero chunky Lego blocks!)
      const targetLong = 740;
      lowW = aspect >= 1 ? targetLong : Math.round(targetLong * aspect);
      lowH = aspect >= 1 ? Math.round(targetLong / aspect) : targetLong;
    }
    lowW = Math.max(240, lowW);
    lowH = Math.max(160, lowH);

    const makeRT = () => {
      const dt = new THREE.DepthTexture(lowW, lowH);
      dt.type = THREE.UnsignedShortType;
      dt.minFilter = THREE.NearestFilter;
      dt.magFilter = THREE.NearestFilter;
      const rt = new THREE.WebGLRenderTarget(lowW, lowH, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        generateMipmaps: false,
        format: THREE.RGBAFormat,
        depthBuffer: true,
        depthTexture: dt,
      });
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      return rt;
    };

    this.rtScene = makeRT();
    this.rtUnit = makeRT();

    this.postMat.uniforms.tScene.value = this.rtScene.texture;
    this.postMat.uniforms.tSceneDepth.value = this.rtScene.depthTexture;
    this.postMat.uniforms.tUnit.value = this.rtUnit.texture;
    this.postMat.uniforms.tUnitDepth.value = this.rtUnit.depthTexture;
    this.postMat.uniforms.uTexelSize.value.set(1 / lowW, 1 / lowH);
    this.postMat.uniforms.uEnablePixelOutline.value = 1.0;
  }

  cyclePixelScale() {
    this.qualityPreset = (this.qualityPreset + 1) % 3;
    this._rebuildRenderTargets(window.innerWidth, window.innerHeight);
    return ["精細像素", "復古像素", "高畫質 3D"][this.qualityPreset];
  }

  resize(w, h) {
    if (this.failed || !this.renderer) return;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this._rebuildRenderTargets(w, h);
  }

  adjustZoom(deltaY) {
    this.camDist = Math.max(9.5, Math.min(25.5, this.camDist + deltaY * 0.012));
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
    this.worldScale = match.cfg.worldScale || 1.0;
    this.mapHalfW = match.cfg.w / 200.0;
    this.mapHalfH = match.cfg.h / 200.0;
    this.groundPlane.constant = -(0.06 * this.worldScale);

    if (this.mode === "ARAM") {
      this.scene.background.setHex(0x0b1628);
      this.scene.fog = new THREE.FogExp2(0x102038, 0.0055);
      this.sunLight.color.setHex(0xe8f2ff);
      this.sunLight.intensity = 2.25;
      this.hemiLight.color.setHex(0x88befc);
      this.hemiLight.groundColor.setHex(0x1c2a3c);
      this.hemiLight.intensity = 0.98;
    } else {
      this.scene.background.setHex(0x162b3a);
      this.scene.fog = new THREE.FogExp2(0x1c3442, 0.0040);
      this.sunLight.color.setHex(0xffebd0);
      this.sunLight.intensity = 2.45;
      this.hemiLight.color.setHex(0x9bd2ff);
      this.hemiLight.groundColor.setHex(0x28402b);
      this.hemiLight.intensity = 0.94;
    }

    this._clearGroup(this.mapGroup);
    this._clearGroup(this.structuresGroup);
    this._clearGroup(this.unitsGroup);
    this.towerMeshes.clear();
    this.unitRigs.clear();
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
      mapRoot.scale.setScalar(this.worldScale);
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
        const baseElev = (t.nexus ? 0.28 : 0.06) * this.worldScale;
        inst.position.copy(this.g2w(t.x, t.y, baseElev));
        inst.scale.setScalar(t.nexus ? 1.38 : 1.05);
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

  _getOrCreateUnitRig(u) {
    let entry = this.unitRigs.get(u);
    if (entry) return entry;

    const container = new THREE.Group();

    const shRad = u.kind === "HERO" ? 0.56 : u.kind === "JUNGLE" ? (u.monsterKind === "BARON" ? 1.15 : u.monsterKind === "DRAKE" ? 0.96 : 0.72) : (u.mtype === "CANNON" ? 0.48 : 0.36);
    const shadowMesh = new THREE.Mesh(this.geoCircle, this.matShadow);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.09;
    shadowMesh.scale.setScalar(shRad);
    container.add(shadowMesh);

    let ringMesh = null;
    if (u.kind === "HERO") {
      const col = u.isPlayer ? 0xfacc15 : (u.team === 0 ? 0x38bdf8 : 0xe84057);
      const rMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: u.isPlayer ? 0.92 : 0.62, side: THREE.DoubleSide, depthWrite: false });
      ringMesh = new THREE.Mesh(this.geoRing, rMat);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.11;
      ringMesh.scale.setScalar(0.68);
      container.add(ringMesh);
    }

    // Build TRUE 3D Articulated Skeletal Rig!
    let rig;
    if (u.kind === "HERO") rig = create3DHeroRig(u.data);
    else if (u.kind === "MINION") rig = create3DMinionRig(u);
    else rig = create3DMonsterRig(u);

    container.add(rig.root);
    this.unitsGroup.add(container);

    entry = { rig, container, ringMesh, shadowMesh };
    this.unitRigs.set(u, entry);
    return entry;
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
    const groundY = 0.06 * this.worldScale + 0.09;

    match.clickPings.forEach((p) => {
      const t = p.age / 0.45;
      const mat = new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: Math.max(0, 1 - t), side: THREE.DoubleSide, depthWrite: false });
      mat._ephemeral = true;
      const m = new THREE.Mesh(this.geoRing, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.copy(this.g2w(p.x, p.y, groundY));
      m.scale.setScalar(0.28 + t * 0.65);
      addVfx(m);
    });

    match.zones.forEach((z) => {
      const r3 = Math.max(0.45, z.r / 100.0);
      const pos = this.g2w(z.x, z.y, groundY);
      const hexStr = z.col || "#ef4444";
      if (z.kind === "SLASH") {
        const a = Math.max(0, 1 - z.age / z.dur);
        const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(hexStr), transparent: true, opacity: a * 0.88, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
        mat._ephemeral = true;
        const m = new THREE.Mesh(this.geoRing, mat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(pos.x, groundY + 0.65, pos.z);
        m.scale.setScalar(r3 * (0.8 + (1 - a) * 0.4));
        addVfx(m);
      } else if (z.kind === "LIGHTNING") {
        const a = Math.max(0, 1 - z.age / z.dur);
        const mat = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: a, blending: THREE.AdditiveBlending, depthWrite: false });
        mat._ephemeral = true;
        const bolt = new THREE.Mesh(this.geoBeam, mat);
        bolt.position.set(pos.x, groundY + 2.2, pos.z);
        bolt.scale.set(2.2, 4.4, 2.2);
        addVfx(bolt);
      } else {
        const gridTex = this._getPixelAoETexture(hexStr);
        const mat = new THREE.MeshBasicMaterial({ map: gridTex, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false });
        mat._ephemeral = true;
        const disc = new THREE.Mesh(this.geoPlane, mat);
        disc.rotation.x = -Math.PI / 2;
        disc.position.copy(pos);
        disc.scale.set(r3 * 2, r3 * 2, 1);
        addVfx(disc);
      }
    });

    match.towers.forEach((t) => {
      if (!t.alive) return;
      if (!t.nexus && t.team !== match.player.team && Math.hypot(t.x - match.player.x, t.y - match.player.y) < 620) {
        const danger = t.target === match.player;
        const gridTex = this._getPixelAoETexture(danger ? "#ef4444" : "#fb923c");
        const mat = new THREE.MeshBasicMaterial({ map: gridTex, transparent: true, opacity: danger ? 0.85 : 0.45, side: THREE.DoubleSide, depthWrite: false });
        mat._ephemeral = true;
        const ring = new THREE.Mesh(this.geoPlane, mat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.copy(this.g2w(t.x, t.y, groundY));
        ring.scale.set(8.6, 8.6, 1);
        addVfx(ring);
      }
      if (t.target && t.target.alive) {
        const start = this.g2w(t.x, t.y, groundY + 3.65);
        const end = this.g2w(t.target.x, t.target.y, groundY + 0.85);
        const diff = new THREE.Vector3().subVectors(end, start);
        const len = diff.length();
        const mat = new THREE.MeshBasicMaterial({ color: t.team === 0 ? 0x38bdf8 : 0xf87171, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false });
        mat._ephemeral = true;
        const beam = new THREE.Mesh(this.geoBeam, mat);
        beam.position.copy(start).addScaledVector(diff, 0.5);
        beam.scale.set(1.2, len, 1.2);
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
        addVfx(beam);
      }
    });

    match.projectiles.forEach((p) => {
      const pos = this.g2w(p.x, p.y, groundY + 0.82);
      const rad = Math.min(0.34, Math.max(0.16, p.r / 115.0));
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(p.col || "#60a5fa"), transparent: true, opacity: 0.96, blending: THREE.AdditiveBlending });
      mat._ephemeral = true;
      const orb = new THREE.Mesh(this.geoSphere, mat);
      orb.position.copy(pos);
      orb.scale.setScalar(rad);
      addVfx(orb);
    });

    match.particles.forEach((pt) => {
      const a = Math.max(0, 1 - pt.age / pt.dur);
      const pos = this.g2w(pt.x, pt.y, groundY + 0.65 + (1 - a) * 0.95);
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(pt.col || "#fde047"), transparent: true, opacity: a, blending: THREE.AdditiveBlending });
      mat._ephemeral = true;
      const sp = new THREE.Mesh(this.geoSphere, mat);
      sp.position.copy(pos);
      sp.scale.setScalar(Math.max(0.06, (pt.r / 38.0) * a));
      addVfx(sp);
    });
  }

  render(match) {
    if (this.failed || !this.ready || !match) return;

    const tSec = match.elapsed || 0;

    // 1. Update LoL ~48° Pitch 3D Camera (ARAM uses +36° yaw so bridge flows Bottom-Left -> Top-Right!)
    this.cameraYawRad = this.mode === "ARAM" ? THREE.MathUtils.degToRad(36) : 0;
    const target = this.g2w(match.camX, match.camY, 0.35);
    const pitchRad = THREE.MathUtils.degToRad(48);
    const camY = Math.sin(pitchRad) * this.camDist;
    const camBack = Math.cos(pitchRad) * this.camDist;
    const offX = -Math.sin(this.cameraYawRad) * camBack;
    const offZ = Math.cos(this.cameraYawRad) * camBack;
    this.camera.position.set(target.x + offX, camY, target.z + offZ);
    this.camera.lookAt(target);

    this.sunLight.position.set(target.x + 12, 22, target.z + 14);
    this.sunLight.target.position.copy(target);

    // 2. Environment Animations
    if (this.animatedRiver && this.animatedRiver.material && this.animatedRiver.material.map) {
      this.animatedRiver.material.map.offset.x = (tSec * 0.035) % 1;
      this.animatedRiver.material.map.offset.y = (tSec * 0.015) % 1;
    }
    for (const sp of this.animatedSpires) sp.obj.position.y = sp.baseY + Math.sin(tSec * 0.65 + sp.phase) * 0.24;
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

    // 4. Sync & Animate ALL TRUE 3D Articulated Skeletal Units!
    const aliveSet = new Set();
    const allUnits = [
      ...match.heroes.filter((h) => h.alive),
      ...match.minions.filter((m) => m.alive),
      ...match.monsters.filter((m) => m.alive),
    ];

    allUnits.forEach((u) => {
      aliveSet.add(u);
      const entry = this._getOrCreateUnitRig(u);
      entry.container.visible = true;

      let elev = 0.06 * this.worldScale;
      if (this.mode === "THREE_LANE") {
        const wx = u.x / 100.0 - this.mapHalfW;
        const wz = u.y / 100.0 - this.mapHalfH;
        const dRiv = Math.abs(wx - wz) / Math.SQRT2;
        if (dRiv < 2.2 * this.worldScale && Math.hypot(wx, wz) > 2.6 * this.worldScale) {
          elev = -0.22 * this.worldScale;
        }
      }
      entry.container.position.copy(this.g2w(u.x, u.y, elev));
      animate3DRig(entry.rig, u, tSec);
    });

    for (const [u, entry] of this.unitRigs.entries()) {
      if (!aliveSet.has(u)) {
        if (u.kind === "HERO") {
          entry.container.visible = false;
        } else {
          this.unitsGroup.remove(entry.container);
          this.unitRigs.delete(u);
        }
      }
    }

    // 5. Sync 3D + Pixel-Grid VFX
    this._syncVfx(match);

    // 6. TWO-PASS PIXELATION + 1PX GLSL OUTLINE RENDER!
    this.renderer.setRenderTarget(this.rtScene);
    this.renderer.setClearAlpha(1.0);
    this.renderer.render(this.scene, this.camera);

    const savedBg = this.scene.background;
    const savedFog = this.scene.fog;
    this.scene.background = null;
    this.scene.fog = null;
    this.mapGroup.visible = false;
    this.vfxGroup.visible = false;
    for (const entry of this.unitRigs.values()) {
      entry.shadowMesh.visible = false;
      if (entry.ringMesh) entry.ringMesh.visible = false;
    }

    this.renderer.setRenderTarget(this.rtUnit);
    this.renderer.setClearColor(0x000000, 0.0);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);

    this.scene.background = savedBg;
    this.scene.fog = savedFog;
    this.mapGroup.visible = true;
    this.vfxGroup.visible = true;
    for (const entry of this.unitRigs.values()) {
      entry.shadowMesh.visible = true;
      if (entry.ringMesh) entry.ringMesh.visible = true;
    }

    // Pass 2: Full-Screen NearestFilter Composite + 1px Dark Outline!
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }
}
