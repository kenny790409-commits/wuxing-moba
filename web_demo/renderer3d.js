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
  setRigStealth,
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
    this.ambientGroup = new THREE.Group();
    this.scene.add(this.mapGroup, this.structuresGroup, this.unitsGroup, this.vfxGroup, this.ambientGroup);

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
    this.ambientMotes = null;
    this.shakeTime = 0;
    this.shakeDur = 0.001;
    this.shakeMag = 0;
    this._lastRenderT = 0;

    this.geoPlane = new THREE.PlaneGeometry(1, 1);
    this.geoCircle = new THREE.CircleGeometry(1, 20);
    this.geoRing = new THREE.RingGeometry(0.84, 1.0, 24);
    this.geoStarRing = new THREE.RingGeometry(0.76, 1.0, 6);
    this.geoCrescent = new THREE.RingGeometry(0.42, 1.0, 18, 1, -Math.PI * 0.48, Math.PI * 0.96);
    this.geoCrescentInner = new THREE.RingGeometry(0.74, 0.96, 18, 1, -Math.PI * 0.38, Math.PI * 0.76);
    this.geoPillar = new THREE.CylinderGeometry(0.82, 1.0, 1.0, 16, 1, true);
    this.geoSphere = new THREE.SphereGeometry(1, 10, 8);
    this.geoBeam = new THREE.CylinderGeometry(0.06, 0.06, 1, 6, 1, true);
    this.geoBox = new THREE.BoxGeometry(1, 1, 1);
    this.geoCone = new THREE.ConeGeometry(0.5, 1, 6);
    this.matShadow = new THREE.MeshBasicMaterial({
      color: 0x050912,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });

    // Crisp glowing spirit mote texture for ambient fireflies / ARAM starlight snow
    const mc = document.createElement("canvas");
    mc.width = 16; mc.height = 16;
    const mctx = mc.getContext("2d");
    const gr = mctx.createRadialGradient(8, 8, 1, 8, 8, 7.5);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.45, "rgba(255,255,255,0.75)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    mctx.fillStyle = gr;
    mctx.fillRect(0, 0, 16, 16);
    this.moteTex = new THREE.CanvasTexture(mc);

    this.vfxMeshes = [];
    this.ready = true;
  }

  triggerShake(mag = 0.28, dur = 0.22) {
    if (this.failed) return;
    if (mag >= this.shakeMag || this.shakeTime <= 0) {
      this.shakeMag = Math.min(0.6, mag);
      this.shakeDur = Math.max(0.05, dur);
      this.shakeTime = this.shakeDur;
    }
  }

  _initAmbientMotes() {
    this._clearGroup(this.ambientGroup);
    if (this.ambientMotes) {
      this.ambientMotes.geo.dispose();
      this.ambientMotes.mat.dispose();
      this.ambientMotes = null;
    }
    const isAram = this.mode === "ARAM";
    const count = isAram ? 64 : 52;
    const positions = new Float32Array(count * 3);
    const seeds = [];
    for (let i = 0; i < count; i++) {
      const s = {
        ox: (Math.random() - 0.5) * 28,
        oy: 0.6 + Math.random() * 4.8,
        oz: (Math.random() - 0.5) * 28,
        vx: isAram ? (-0.9 - Math.random() * 0.7) : ((Math.random() - 0.5) * 0.45),
        vy: isAram ? (-0.55 - Math.random() * 0.45) : (0.15 + Math.random() * 0.22),
        vz: isAram ? (0.4 + Math.random() * 0.5) : ((Math.random() - 0.5) * 0.45),
        ph: Math.random() * Math.PI * 2,
      };
      seeds.push(s);
      positions[i * 3] = s.ox;
      positions[i * 3 + 1] = s.oy;
      positions[i * 3 + 2] = s.oz;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: isAram ? 0xbae6fd : 0xfef08a,
      map: this.moteTex,
      size: isAram ? 0.36 : 0.42,
      transparent: true,
      opacity: isAram ? 0.72 : 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.ambientGroup.add(points);
    this.ambientMotes = { points, geo, mat, seeds, isAram };
  }

  _updateAmbientMotes(target, tSec) {
    if (!this.ambientMotes) return;
    const { geo, seeds, isAram } = this.ambientMotes;
    const pos = geo.attributes.position.array;
    const wrap = (v, span) => ((((v + span * 0.5) % span) + span) % span) - span * 0.5;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const rx = wrap(s.ox + s.vx * tSec + Math.sin(tSec * 0.9 + s.ph) * 0.7, 28);
      const rz = wrap(s.oz + s.vz * tSec + Math.cos(tSec * 0.8 + s.ph) * 0.7, 28);
      let ry = isAram
        ? (((s.oy + s.vy * tSec) % 5.4) + 5.4) % 5.4 + 0.3
        : 0.45 + (((s.oy + s.vy * tSec) % 4.4) + 4.4) % 4.4 + Math.sin(tSec * 2.2 + s.ph) * 0.25;
      pos[i * 3] = target.x + rx;
      pos[i * 3 + 1] = ry;
      pos[i * 3 + 2] = target.z + rz;
    }
    geo.attributes.position.needsUpdate = true;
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
    this._initAmbientMotes();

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

  _renderUltSpec(z, pos, r3, prog, groundY, addVfx) {
    const a = Math.max(0, 1 - Math.pow(prog, 1.65));
    const fac = z.faction || "metal_snowblade";
    const baseCol = new THREE.Color(z.col || "#7be3ff");
    const mkMat = (col, op, dbl = true) => {
      const m = new THREE.MeshBasicMaterial({
        color: col, transparent: true, opacity: Math.max(0, Math.min(1, op)),
        side: dbl ? THREE.DoubleSide : THREE.FrontSide, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      m._ephemeral = true;
      return m;
    };

    // Universal dramatic ground seal + expanding shockwave
    const outerRing = new THREE.Mesh(this.geoRing, mkMat(baseCol, a * 0.9));
    outerRing.rotation.set(-Math.PI / 2, 0, prog * 3.5);
    outerRing.position.set(pos.x, groundY + 0.08, pos.z);
    outerRing.scale.setScalar(r3 * (0.45 + prog * 0.95));
    addVfx(outerRing);

    if (fac === "metal_snowblade") {
      // 【金・雪劍宗】巨型天降冰霜巨劍 + 六柄環繞飛劍！
      const drop = Math.min(1, prog / 0.34);
      const ease = 1 - Math.pow(1 - drop, 3);
      const swordY = groundY + (1 - ease) * 9.5 + 1.85;
      const blade = new THREE.Mesh(this.geoBox, mkMat(0xbae6fd, a * 0.95, false));
      blade.position.set(pos.x, swordY, pos.z);
      blade.scale.set(0.55, 3.6, 0.18);
      addVfx(blade);
      const tip = new THREE.Mesh(this.geoCone, mkMat(0xffffff, a, false));
      tip.position.set(pos.x, swordY - 2.25, pos.z);
      tip.rotation.x = Math.PI;
      tip.scale.set(0.65, 1.0, 0.25);
      addVfx(tip);
      const guard = new THREE.Mesh(this.geoBox, mkMat(0xfacc15, a * 0.95, false));
      guard.position.set(pos.x, swordY + 1.9, pos.z);
      guard.scale.set(1.55, 0.24, 0.32);
      addVfx(guard);
      // 6 orbiting flying frost swords
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + prog * 4.5;
        const rad = r3 * (0.45 + prog * 0.55);
        const sw = new THREE.Mesh(this.geoCone, mkMat(0x7dd3fc, a * 0.9, false));
        sw.position.set(pos.x + Math.cos(ang) * rad, groundY + 1.2 + Math.sin(prog * 8 + i) * 0.35, pos.z + Math.sin(ang) * rad);
        sw.rotation.set(Math.PI, -ang, 0.35);
        sw.scale.set(0.32, 1.45, 0.18);
        addVfx(sw);
      }
    } else if (fac === "water_pagoda") {
      // 【水・青蓮水閣】八瓣盛開青蓮法陣 + 雙層螺旋水柱！
      const bloom = Math.min(1, prog * 2.4);
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + prog * 1.4;
        const distP = r3 * 0.48 * bloom;
        const pet = new THREE.Mesh(this.geoCone, mkMat(i % 2 === 0 ? 0x38bdf8 : 0x5eead4, a * 0.85, false));
        pet.position.set(pos.x + Math.cos(ang) * distP, groundY + 0.45 * bloom, pos.z + Math.sin(ang) * distP);
        pet.rotation.order = "YXZ";
        pet.rotation.y = -ang + Math.PI / 2;
        pet.rotation.x = 0.72 * bloom;
        pet.scale.set(0.75, 1.45 * bloom, 0.22);
        addVfx(pet);
      }
      const pil = new THREE.Mesh(this.geoPillar, mkMat(0x7dd3fc, a * 0.42));
      pil.position.set(pos.x, groundY + 2.1, pos.z);
      pil.scale.set(r3 * 0.45, 4.2, r3 * 0.45);
      addVfx(pil);
    } else if (fac === "wood_worldtree") {
      // 【木・古樹靈森】六根翡翠建木靈柱破土 + 生命花環！
      const rise = Math.min(1, prog * 3.0);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + 0.3;
        const rad = r3 * 0.78;
        const h = (1.8 + (i % 2) * 0.9) * rise;
        const spire = new THREE.Mesh(this.geoCone, mkMat(i % 2 === 0 ? 0x4ade80 : 0x86efac, a * 0.92, false));
        spire.position.set(pos.x + Math.cos(ang) * rad, groundY + h * 0.5, pos.z + Math.sin(ang) * rad);
        spire.scale.set(0.55, h, 0.55);
        addVfx(spire);
      }
      const crown = new THREE.Mesh(this.geoStarRing, mkMat(0xfef08a, a * 0.85));
      crown.rotation.set(-Math.PI / 2, 0, -prog * 3.2);
      crown.position.set(pos.x, groundY + 0.3 + prog * 1.4, pos.z);
      crown.scale.setScalar(r3 * 0.85);
      addVfx(crown);
    } else if (fac === "fire_caldera") {
      // 【火・赤焰熔域】赤炎天隕流星墜落 + 雙層熔岩爆裂柱！
      if (prog < 0.36) {
        const t = prog / 0.36;
        const meteor = new THREE.Mesh(this.geoSphere, mkMat(0xf97316, 0.96, false));
        meteor.position.set(pos.x + (1 - t) * 4.5, groundY + (1 - t) * 10.5 + 0.6, pos.z - (1 - t) * 3.0);
        meteor.scale.setScalar(0.85 + t * 0.45);
        addVfx(meteor);
        const core = new THREE.Mesh(this.geoSphere, mkMat(0xfef08a, 1.0, false));
        core.position.copy(meteor.position);
        core.scale.setScalar(0.48);
        addVfx(core);
      } else {
        const bProg = (prog - 0.36) / 0.64;
        const bA = Math.max(0, 1 - bProg);
        const pil = new THREE.Mesh(this.geoPillar, mkMat(0xef4444, bA * 0.55));
        pil.position.set(pos.x, groundY + 2.4, pos.z);
        pil.scale.set(r3 * (0.55 + bProg * 0.4), 4.8, r3 * (0.55 + bProg * 0.4));
        addVfx(pil);
        const shock = new THREE.Mesh(this.geoRing, mkMat(0xfacc15, bA * 0.95));
        shock.rotation.x = -Math.PI / 2;
        shock.position.set(pos.x, groundY + 0.2, pos.z);
        shock.scale.setScalar(r3 * (0.4 + bProg * 1.15));
        addVfx(shock);
      }
    } else if (fac === "earth_pyramid") {
      // 【土・黃金古殿】五座黃金方尖碑拔地而起 + 大地裂震波！
      const rise = Math.min(1, prog * 3.2);
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const rad = r3 * 0.72;
        const h = 2.6 * rise;
        const mono = new THREE.Mesh(this.geoBox, mkMat(0xf59e0b, a * 0.92, false));
        mono.position.set(pos.x + Math.cos(ang) * rad, groundY + h * 0.5, pos.z + Math.sin(ang) * rad);
        mono.rotation.y = -ang;
        mono.scale.set(0.55, h, 0.55);
        addVfx(mono);
        const cap = new THREE.Mesh(this.geoCone, mkMat(0xfef08a, a * 0.95, false));
        cap.position.set(pos.x + Math.cos(ang) * rad, groundY + h + 0.35, pos.z + Math.sin(ang) * rad);
        cap.scale.set(0.62, 0.75, 0.62);
        addVfx(cap);
      }
    } else if (fac === "mortal_citadel") {
      // 【人・青瓦古城】皇城御前赤金戰旗光柱 + 四方龍鱗戰印！
      const pil = new THREE.Mesh(this.geoPillar, mkMat(0xf43f5e, a * 0.45));
      pil.position.set(pos.x, groundY + 2.5, pos.z);
      pil.scale.set(0.75, 5.0, 0.75);
      addVfx(pil);
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + prog * 3.2;
        const rad = r3 * 0.8;
        const seal = new THREE.Mesh(this.geoBox, mkMat(0xfacc15, a * 0.92, false));
        seal.position.set(pos.x + Math.cos(ang) * rad, groundY + 1.15, pos.z + Math.sin(ang) * rad);
        seal.rotation.set(0, -ang, 0.25);
        seal.scale.set(0.45, 1.35, 0.14);
        addVfx(seal);
      }
      const cres = new THREE.Mesh(this.geoCrescent, mkMat(0xfda4af, a * 0.92));
      cres.rotation.set(-Math.PI / 2, 0, prog * 7.5);
      cres.position.set(pos.x, groundY + 0.65, pos.z);
      cres.scale.setScalar(r3 * 0.95);
      addVfx(cres);
    } else if (fac === "abyss_maelstrom") {
      // 【溟・滄溟漩渦】三層深海漩渦水龍捲 + 三道海雷狂劈！
      for (let k = 0; k < 3; k++) {
        const ring = new THREE.Mesh(this.geoRing, mkMat(k === 1 ? 0x67e8f9 : 0x0ea5e9, a * 0.85));
        ring.rotation.set(-Math.PI / 2, 0, (k % 2 === 0 ? 1 : -1) * prog * (5 + k * 2));
        ring.position.set(pos.x, groundY + 0.35 + k * 1.15, pos.z);
        ring.scale.setScalar(r3 * (0.45 + k * 0.32));
        addVfx(ring);
      }
      for (let i = 0; i < 3; i++) {
        const ang = (i / 3) * Math.PI * 2 + prog * 2.5;
        const rad = r3 * 0.68;
        const bolt = new THREE.Mesh(this.geoBeam, mkMat(0xe0f2fe, a * 0.95, false));
        bolt.position.set(pos.x + Math.cos(ang) * rad, groundY + 2.4, pos.z + Math.sin(ang) * rad);
        bolt.scale.set(1.8, 4.8, 1.8);
        addVfx(bolt);
      }
    } else {
      // 【玄・天機散修】太極八卦星斗陣 + 八張環繞符籙 + 天降紫金神光！
      const star = new THREE.Mesh(this.geoStarRing, mkMat(0xd8b4fe, a * 0.95));
      star.rotation.set(-Math.PI / 2, 0, -prog * 4.2);
      star.position.set(pos.x, groundY + 0.16, pos.z);
      star.scale.setScalar(r3 * 0.92);
      addVfx(star);
      const beam = new THREE.Mesh(this.geoPillar, mkMat(0xc084fc, a * 0.48));
      beam.position.set(pos.x, groundY + 2.8, pos.z);
      beam.scale.set(r3 * 0.38, 5.6, r3 * 0.38);
      addVfx(beam);
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + prog * 3.8;
        const rad = r3 * 0.85;
        const tal = new THREE.Mesh(this.geoBox, mkMat(i % 2 === 0 ? 0xfacc15 : 0xe879f9, a * 0.92, false));
        tal.position.set(pos.x + Math.cos(ang) * rad, groundY + 0.9 + Math.sin(prog * 7 + i) * 0.4, pos.z + Math.sin(ang) * rad);
        tal.rotation.y = -ang + Math.PI / 2;
        tal.scale.set(0.32, 0.72, 0.08);
        addVfx(tal);
      }
    }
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
    const tSec = match.elapsed || 0;
    const upVec = new THREE.Vector3(0, 1, 0);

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

    // 0. Nearby Brush Stealth Perimeter Rings (lights up bright emerald when player hides inside!)
    if (match.cfg && match.cfg.brushes && match.player) {
      match.cfg.brushes.forEach((b) => {
        const dP = Math.hypot(b.x - match.player.x, b.y - match.player.y);
        if (dP > 1350) return;
        const inside = match.player.inBrush === b.id;
        const mat = new THREE.MeshBasicMaterial({
          color: inside ? 0x34d399 : 0x22c55e,
          transparent: true,
          opacity: inside ? (0.48 + Math.sin(tSec * 5) * 0.12) : 0.22,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        mat._ephemeral = true;
        const ring = new THREE.Mesh(this.geoRing, mat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.copy(this.g2w(b.x, b.y, groundY + 0.04));
        ring.scale.setScalar(b.r / 100.0);
        addVfx(ring);
      });
    }

    // 1. Hero Recall Portal Rings + Rising Teleport Light Pillar!
    match.heroes.forEach((h) => {
      if (!h.alive || !h.recalling) return;
      if (h.team !== match.player.team && h.hiddenFromEnemy) return;
      const pos = this.g2w(h.x, h.y, groundY);
      const prog = Math.min(1, Math.max(0, (4 - (h.recallTimer || 0)) / 4));
      const mOuter = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
      mOuter._ephemeral = true;
      const r1 = new THREE.Mesh(this.geoRing, mOuter);
      r1.rotation.set(-Math.PI / 2, 0, tSec * 3.2);
      r1.position.set(pos.x, groundY + 0.06, pos.z);
      r1.scale.setScalar(1.05 - prog * 0.25);
      addVfx(r1);

      const mStar = new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.78, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
      mStar._ephemeral = true;
      const r2 = new THREE.Mesh(this.geoStarRing, mStar);
      r2.rotation.set(-Math.PI / 2, 0, -tSec * 2.4);
      r2.position.set(pos.x, groundY + 0.14, pos.z);
      r2.scale.setScalar(0.82 + Math.sin(tSec * 8) * 0.06);
      addVfx(r2);

      const mPil = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.24 + prog * 0.25, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
      mPil._ephemeral = true;
      const pil = new THREE.Mesh(this.geoPillar, mPil);
      pil.position.set(pos.x, groundY + 1.85, pos.z);
      pil.scale.set(0.68, 3.7, 0.68);
      addVfx(pil);
    });

    // 2. Skill Zones (Crescent Slashes, Jagged Smite Lightning, Level-Up Pillars, Blast Detonations!)
    match.zones.forEach((z) => {
      const r3 = Math.max(0.45, (z.r || 90) / 100.0);
      const pos = this.g2w(z.x, z.y, groundY);
      const hexStr = z.col || "#ef4444";
      const dur = Math.max(0.05, z.dur || 0.3);
      const prog = Math.min(1, z.age / dur);

      if (z.kind === "SLASH") {
        // True curved 3D glowing crescent blade-arc sweeping across z.ang!
        const a = Math.max(0, 1 - prog);
        const ang = -(z.ang || 0) + (-0.32 + prog * 0.68);
        const rad = r3 * (0.82 + prog * 0.34);

        const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(hexStr), transparent: true, opacity: a * 0.92, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
        mat._ephemeral = true;
        const arc = new THREE.Mesh(this.geoCrescent, mat);
        arc.rotation.order = "YXZ";
        arc.rotation.x = -Math.PI / 2;
        arc.rotation.z = ang;
        arc.position.set(pos.x, groundY + 0.72, pos.z);
        arc.scale.setScalar(rad);
        addVfx(arc);

        const matIn = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: a * 0.95, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
        matIn._ephemeral = true;
        const arcIn = new THREE.Mesh(this.geoCrescentInner, matIn);
        arcIn.rotation.order = "YXZ";
        arcIn.rotation.x = -Math.PI / 2;
        arcIn.rotation.z = ang;
        arcIn.position.set(pos.x, groundY + 0.76, pos.z);
        arcIn.scale.setScalar(rad * 1.03);
        addVfx(arcIn);
      } else if (z.kind === "LIGHTNING") {
        // 3-segment jagged golden Smite lightning bolt + expanding ground shockwave ring!
        const a = Math.max(0, 1 - prog);
        const pts = [
          new THREE.Vector3(pos.x + 0.18, groundY + 5.2, pos.z - 0.12),
          new THREE.Vector3(pos.x - 0.32, groundY + 3.4, pos.z + 0.22),
          new THREE.Vector3(pos.x + 0.26, groundY + 1.6, pos.z - 0.18),
          new THREE.Vector3(pos.x, groundY + 0.08, pos.z),
        ];
        for (let i = 0; i < pts.length - 1; i++) {
          const diff = new THREE.Vector3().subVectors(pts[i + 1], pts[i]);
          const len = diff.length();
          const mOut = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: a * 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
          mOut._ephemeral = true;
          const seg = new THREE.Mesh(this.geoBeam, mOut);
          seg.position.copy(pts[i]).addScaledVector(diff, 0.5);
          seg.scale.set(2.4, len, 2.4);
          seg.quaternion.setFromUnitVectors(upVec, diff.clone().normalize());
          addVfx(seg);

          const mCore = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: a, blending: THREE.AdditiveBlending, depthWrite: false });
          mCore._ephemeral = true;
          const core = new THREE.Mesh(this.geoBeam, mCore);
          core.position.copy(seg.position);
          core.scale.set(0.95, len, 0.95);
          core.quaternion.copy(seg.quaternion);
          addVfx(core);
        }
        const mShock = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: a * 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
        mShock._ephemeral = true;
        const shock = new THREE.Mesh(this.geoRing, mShock);
        shock.rotation.x = -Math.PI / 2;
        shock.position.set(pos.x, groundY + 0.10, pos.z);
        shock.scale.setScalar(0.35 + prog * 1.45);
        addVfx(shock);
      } else if (z.kind === "LEVELUP") {
        // Radiant golden Level-Up light pillar + rotating hexagonal rune ring!
        const a = Math.max(0, 1 - prog);
        const mPil = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: a * 0.45, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
        mPil._ephemeral = true;
        const pil = new THREE.Mesh(this.geoPillar, mPil);
        pil.position.set(pos.x, groundY + 2.2, pos.z);
        pil.scale.set(0.85 * (1 - prog * 0.35), 4.4, 0.85 * (1 - prog * 0.35));
        addVfx(pil);

        const mRun = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: a * 0.95, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
        mRun._ephemeral = true;
        const run = new THREE.Mesh(this.geoStarRing, mRun);
        run.rotation.set(-Math.PI / 2, 0, prog * 5.0);
        run.position.set(pos.x, groundY + 0.12 + prog * 1.6, pos.z);
        run.scale.setScalar(0.75 + prog * 0.95);
        addVfx(run);
      } else if (z.kind === "ULT_SPEC") {
        this._renderUltSpec(z, pos, r3, prog, groundY, addVfx);
      } else {
        const gridTex = this._getPixelAoETexture(hexStr);
        const mat = new THREE.MeshBasicMaterial({ map: gridTex, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false });
        mat._ephemeral = true;
        const disc = new THREE.Mesh(this.geoPlane, mat);
        disc.rotation.x = -Math.PI / 2;
        disc.position.copy(pos);
        disc.scale.set(r3 * 2, r3 * 2, 1);
        addVfx(disc);

        // Rising energy detonation pillar & shockwave when BLAST explodes!
        if (z.kind === "BLAST" && (z.done || prog >= 0.85)) {
          const detA = Math.max(0, 1 - Math.max(0, (z.age - dur) / 0.25));
          const mPil = new THREE.MeshBasicMaterial({ color: new THREE.Color(hexStr), transparent: true, opacity: detA * 0.48, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
          mPil._ephemeral = true;
          const pil = new THREE.Mesh(this.geoPillar, mPil);
          pil.position.set(pos.x, groundY + 1.65, pos.z);
          pil.scale.set(r3 * 0.72, 3.3, r3 * 0.72);
          addVfx(pil);

          const mRing = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: detA * 0.85, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
          mRing._ephemeral = true;
          const ring = new THREE.Mesh(this.geoRing, mRing);
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(pos.x, groundY + 0.14, pos.z);
          ring.scale.setScalar(r3 * (0.9 + (1 - detA) * 0.45));
          addVfx(ring);
        }
      }
    });

    // 3. Turret Range Ring, Crystal Charge Glow & Dual-Core Laser Beam!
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
        const heroLock = t.target.kind === "HERO";
        const beamCol = heroLock ? 0xff3b5c : (t.team === 0 ? 0x38bdf8 : 0xf87171);

        // Pulsing turret crystal charge sphere!
        const pulse = 0.34 + Math.sin(tSec * 14) * 0.08 + (heroLock ? 0.10 : 0);
        const mChg = new THREE.MeshBasicMaterial({ color: beamCol, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
        mChg._ephemeral = true;
        const chg = new THREE.Mesh(this.geoSphere, mChg);
        chg.position.copy(start);
        chg.scale.setScalar(pulse);
        addVfx(chg);

        const mOut = new THREE.MeshBasicMaterial({ color: beamCol, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
        mOut._ephemeral = true;
        const beam = new THREE.Mesh(this.geoBeam, mOut);
        beam.position.copy(start).addScaledVector(diff, 0.5);
        beam.scale.set(heroLock ? 1.55 : 1.15, len, heroLock ? 1.55 : 1.15);
        beam.quaternion.setFromUnitVectors(upVec, diff.clone().normalize());
        addVfx(beam);

        const mCore = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
        mCore._ephemeral = true;
        const core = new THREE.Mesh(this.geoBeam, mCore);
        core.position.copy(beam.position);
        core.scale.set(0.45, len, 0.45);
        core.quaternion.copy(beam.quaternion);
        addVfx(core);
      }
    });

    // 4. Dual-Core Glowing Projectiles + Tapered Multi-Orb Motion Trails!
    match.projectiles.forEach((p) => {
      const pos = this.g2w(p.x, p.y, groundY + 0.82);
      const rad = Math.min(0.38, Math.max(0.17, (p.r || 14) / 108.0));
      const pCol = new THREE.Color(p.col || "#60a5fa");

      const matOut = new THREE.MeshBasicMaterial({ color: pCol, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false });
      matOut._ephemeral = true;
      const orb = new THREE.Mesh(this.geoSphere, matOut);
      orb.position.copy(pos);
      orb.scale.setScalar(rad * 1.28);
      addVfx(orb);

      const matCore = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.98, blending: THREE.AdditiveBlending, depthWrite: false });
      matCore._ephemeral = true;
      const core = new THREE.Mesh(this.geoSphere, matCore);
      core.position.copy(pos);
      core.scale.setScalar(rad * 0.56);
      addVfx(core);

      if (p.trail && p.trail.length > 1) {
        const step = Math.max(1, Math.floor(p.trail.length / 4));
        for (let i = 0; i < p.trail.length - 1; i += step) {
          const tp = p.trail[i];
          const ratio = (i + 1) / p.trail.length;
          const mTr = new THREE.MeshBasicMaterial({ color: pCol, transparent: true, opacity: ratio * 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
          mTr._ephemeral = true;
          const tr = new THREE.Mesh(this.geoSphere, mTr);
          tr.position.copy(this.g2w(tp.x, tp.y, groundY + 0.82));
          tr.scale.setScalar(rad * (0.28 + ratio * 0.65));
          addVfx(tr);
        }
      }
    });

    // 5. Additive Spark / Impact Particles
    match.particles.forEach((pt) => {
      const a = Math.max(0, 1 - pt.age / pt.dur);
      const pos = this.g2w(pt.x, pt.y, groundY + 0.65 + (1 - a) * 0.95);
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(pt.col || "#fde047"), transparent: true, opacity: a, blending: THREE.AdditiveBlending, depthWrite: false });
      mat._ephemeral = true;
      const sp = new THREE.Mesh(this.geoSphere, mat);
      sp.position.copy(pos);
      sp.scale.setScalar(Math.max(0.06, (pt.r / 36.0) * a));
      addVfx(sp);
    });
  }

  render(match) {
    if (this.failed || !this.ready || !match) return;

    const tSec = match.elapsed || 0;
    const frameDt = Math.max(0, Math.min(0.05, tSec - this._lastRenderT));
    this._lastRenderT = tSec;

    // 1. Update LoL ~48° Pitch 3D Camera (ARAM uses +36° yaw so bridge flows Bottom-Left -> Top-Right!)
    this.cameraYawRad = this.mode === "ARAM" ? THREE.MathUtils.degToRad(36) : 0;
    const target = this.g2w(match.camX, match.camY, 0.35);

    // Subtle damped camera micro-shake on Ultimates / Kills / Boss Slams
    let shakeX = 0, shakeZ = 0;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - frameDt);
      const s = (this.shakeTime / this.shakeDur);
      const amp = this.shakeMag * s * s;
      shakeX = (Math.random() - 0.5) * 2 * amp;
      shakeZ = (Math.random() - 0.5) * 2 * amp;
    }

    const pitchRad = THREE.MathUtils.degToRad(48);
    const camY = Math.sin(pitchRad) * this.camDist;
    const camBack = Math.cos(pitchRad) * this.camDist;
    const offX = -Math.sin(this.cameraYawRad) * camBack;
    const offZ = Math.cos(this.cameraYawRad) * camBack;
    this.camera.position.set(target.x + offX + shakeX, camY, target.z + offZ + shakeZ);
    this.camera.lookAt(target.x + shakeX * 0.5, target.y, target.z + shakeZ * 0.5);

    this.sunLight.position.set(target.x + 12, 22, target.z + 14);
    this.sunLight.target.position.copy(target);

    // 2. Environment Animations + Ambient Spirit Motes / ARAM Starlight Snow
    if (this.animatedRiver && this.animatedRiver.material && this.animatedRiver.material.map) {
      this.animatedRiver.material.map.offset.x = (tSec * 0.035) % 1;
      this.animatedRiver.material.map.offset.y = (tSec * 0.015) % 1;
    }
    for (const sp of this.animatedSpires) sp.obj.position.y = sp.baseY + Math.sin(tSec * 0.65 + sp.phase) * 0.24;
    if (this.animatedMist) this.animatedMist.position.x = Math.sin(tSec * 0.12) * 1.4;
    this._updateAmbientMotes(target, tSec);

    // 3. Sync 3D Turrets & Nexuses
    match.towers.forEach((t) => {
      const tm = this.towerMeshes.get(t);
      if (!tm) return;
      tm.root.visible = t.alive;
      if (t.alive && tm.crystal) {
        const spin = (t.target && t.target.alive) ? 4.2 : 1.6;
        tm.crystal.rotation.y = tSec * spin;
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
      const hiddenEnemy = u.kind === "HERO" && u.team !== match.player.team && !!u.hiddenFromEnemy;
      entry.container.visible = !hiddenEnemy;
      if (hiddenEnemy) return;

      if (u.kind === "HERO") {
        const translucent = !!(u.stealthed && ((u.brushRevealTimer || 0) <= 0 || (u.status && u.status.stealth > 0)));
        setRigStealth(entry.rig, translucent);
      }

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
      animate3DRig(entry.rig, u, tSec, this.cameraYawRad);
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
    this.ambientGroup.visible = false;
    const hiddenForOutline = [];
    for (const entry of this.unitRigs.values()) {
      entry.shadowMesh.visible = false;
      if (entry.ringMesh) entry.ringMesh.visible = false;
      if (entry.rig && entry.rig.buffGroup) entry.rig.buffGroup.visible = false;
      if (entry.rig && entry.rig._isStealth && entry.container.visible) {
        entry.container.visible = false;
        hiddenForOutline.push(entry);
      }
    }

    this.renderer.setRenderTarget(this.rtUnit);
    this.renderer.setClearColor(0x000000, 0.0);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);

    this.scene.background = savedBg;
    this.scene.fog = savedFog;
    this.mapGroup.visible = true;
    this.vfxGroup.visible = true;
    this.ambientGroup.visible = true;
    for (const entry of this.unitRigs.values()) {
      entry.shadowMesh.visible = true;
      if (entry.ringMesh) entry.ringMesh.visible = true;
      if (entry.rig && entry.rig.buffGroup) entry.rig.buffGroup.visible = true;
    }
    for (const entry of hiddenForOutline) {
      entry.container.visible = true;
    }

    // Pass 2: Full-Screen NearestFilter Composite + 1px Dark Outline!
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }
}
