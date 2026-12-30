#!/usr/bin/env python3
"""
《五行靈域：百將亂鬥》 (WuXing Rift MOBA) — Blender 4.0+ 3D Environment Builder (Iteration 2 — Studio Polish)
Builds League-of-Legends-grade stylized 3D Eastern Five-Elements MOBA arenas:
  1) godot_project/assets/models/map_3lane_rift.glb  (+ blender/map_3lane_rift.blend)
  2) godot_project/assets/models/map_aram_bridge.glb (+ blender/map_aram_bridge.blend)
  3) godot_project/assets/models/turret_blue.glb, turret_red.glb, nexus_blue.glb, nexus_red.glb
  4) Denoised multi-angle Cycles inspection renders in blender/renders/

Key Technical & Art Features (glTF2-native for BOTH Three.js WebGL & Godot 4):
  - Procedural hand-painted 512x512 stylized PBR albedo & normal textures packed inside .glb
  - Per-vertex COLOR_0 biome blending (Snow NW, Jade East, Sandstone South, Volcanic SE, Wet River) + baked Contact AO
  - Zero Z-fighting continuous mitered 3D lane ribbons + raised beveled flagstones
  - Multi-tiered sculpted LoL jungle cliffs with overhanging turf caps & vertical stone shading
  - Hand-crafted Five-Elements landmarks (Frost Broadsword, Stepped Pyramid, Cracked Lava Volcano, Ancient World Tree)
  - Fortified Blue Jade & Red Crimson Bases with curved perimeter walls, 3 Paifang lane gates, & upturned-eave pagodas
  - ARAM Celestial Skybridge with true vaulted stone arches, restrained inlaid rune rings, weathered parapets, & floating spire islands
"""

import math
import os
import random
import struct
import zlib
from pathlib import Path

import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix

ROOT = Path(__file__).resolve().parent.parent
BLENDER_DIR = ROOT / "blender"
TEX_DIR = BLENDER_DIR / "textures"
RENDERS_DIR = BLENDER_DIR / "renders"
MODELS_DIR = ROOT / "godot_project" / "assets" / "models"

for d in (BLENDER_DIR, TEX_DIR, RENDERS_DIR, MODELS_DIR):
    d.mkdir(parents=True, exist_ok=True)


# -------------------- PROCEDURAL PAINTERLY TEXTURE SYNTHESIS (NUMPY -> PNG) --------------------

def _write_png_rgba(path: Path, arr_u8: np.ndarray):
    """Writes an (H, W, 4) uint8 numpy array to a compact PNG without external dependencies."""
    h, w, _ = arr_u8.shape
    raw = b"".join(b"\x00" + arr_u8[y].tobytes() for y in range(h))

    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, level=6))
        + chunk(b"IEND", b"")
    )
    path.write_bytes(png)


def _tileable_fbm(size, freqs, seed=1):
    """Fast tileable periodic multi-octave painterly value noise in [0, 1]."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:size, 0:size]
    u = x / float(size) * math.tau
    v = y / float(size) * math.tau
    out = np.zeros((size, size), dtype=np.float32)
    amp = 1.0
    total_amp = 0.0
    for f in freqs:
        # Sum 5 random directional periodic waves per octave for painterly organic strokes
        layer = np.zeros((size, size), dtype=np.float32)
        for _ in range(5):
            kx = int(rng.integers(-f, f + 1))
            ky = int(rng.integers(-f, f + 1))
            if kx == 0 and ky == 0:
                kx = f
            ph = float(rng.uniform(0, math.tau))
            layer += np.sin(kx * u + ky * v + ph)
        out += (layer / 5.0) * amp
        total_amp += amp
        amp *= 0.55
    out = out / max(1e-5, total_amp)
    out = (out - out.min()) / max(1e-5, (out.max() - out.min()))
    return out


def _height_to_normal(height_map: np.ndarray, strength=2.2):
    """Converts a tileable [0,1] height map to a tangent-space normal map (RGBA uint8)."""
    dx = (np.roll(height_map, -1, axis=1) - np.roll(height_map, 1, axis=1)) * strength
    dy = (np.roll(height_map, -1, axis=0) - np.roll(height_map, 1, axis=0)) * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(height_map)
    length = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx /= length
    ny /= length
    nz /= length
    rgba = np.zeros((*height_map.shape, 4), dtype=np.uint8)
    rgba[..., 0] = np.clip((nx * 0.5 + 0.5) * 255, 0, 255).astype(np.uint8)
    rgba[..., 1] = np.clip((ny * 0.5 + 0.5) * 255, 0, 255).astype(np.uint8)
    rgba[..., 2] = np.clip((nz * 0.5 + 0.5) * 255, 0, 255).astype(np.uint8)
    rgba[..., 3] = 255
    return rgba


def generate_stylized_textures():
    """Creates hand-painted stylized MOBA PBR textures saved in blender/textures/ and packed into .glb."""
    sz = 512

    # 1. Painterly Grass/Earth Brushwork Modulation (multiplied by Vertex Color COLOR_0!)
    n1 = _tileable_fbm(sz, [3, 6, 12, 24], seed=101)
    n2 = _tileable_fbm(sz, [4, 9, 18, 32], seed=202)
    # Soft hand-painted brush strokes (subtle warm/cool variation around neutral 0.88..1.05 so biomes stay crisp)
    lum = 0.80 + 0.28 * n1 + 0.10 * (n2 - 0.5)
    # Slight painterly tuft accents
    tufts = np.clip((n2 - 0.62) * 2.5, 0.0, 1.0)
    rgba = np.zeros((sz, sz, 4), dtype=np.uint8)
    rgba[..., 0] = np.clip((lum - 0.04 * tufts) * 238, 0, 255).astype(np.uint8)
    rgba[..., 1] = np.clip((lum + 0.04 * tufts) * 244, 0, 255).astype(np.uint8)
    rgba[..., 2] = np.clip((lum - 0.05 * tufts) * 232, 0, 255).astype(np.uint8)
    rgba[..., 3] = 255
    _write_png_rgba(TEX_DIR / "tex_terrain_paint.png", rgba)
    _write_png_rgba(TEX_DIR / "tex_terrain_normal.png", _height_to_normal(n1 * 0.6 + n2 * 0.4, strength=1.4))

    # 2. Weathered Carved Flagstone Cobbles (Lanes, Base Courtyards & ARAM Bridge)
    rows, cols = 8, 4
    y, x = np.mgrid[0:sz, 0:sz]
    u = x / float(sz)
    v = y / float(sz)
    warp = (_tileable_fbm(sz, [4, 8], seed=303) - 0.5) * 0.018
    row_f = (v + warp) * rows
    row_i = np.floor(row_f).astype(np.int32)
    stagger = (row_i % 2) * 0.5
    col_f = (u + warp) * cols + stagger
    col_i = np.floor(col_f).astype(np.int32)

    fu = col_f - np.floor(col_f)
    fv = row_f - np.floor(row_f)
    # Edge bevel & mortar groove
    edge_u = np.minimum(fu, 1.0 - fu)
    edge_v = np.minimum(fv, 1.0 - fv)
    edge_d = np.minimum(edge_u * 1.0, edge_v * 1.6)
    stone_mask = np.clip((edge_d - 0.035) / 0.055, 0.0, 1.0)
    # Per-stone subtle color & height variation
    stone_hash = ((row_i * 73 + col_i * 151) % 29) / 29.0
    grain = _tileable_fbm(sz, [6, 14, 28], seed=404)
    h_stone = stone_mask * (0.72 + 0.16 * stone_hash + 0.12 * grain)

    # Warm weathered stone albedo with darker mossy mortar
    r_ch = (0.32 + 0.44 * stone_mask) * (0.88 + 0.18 * stone_hash + 0.10 * (grain - 0.5))
    g_ch = (0.33 + 0.41 * stone_mask) * (0.88 + 0.16 * stone_hash + 0.10 * (grain - 0.5))
    b_ch = (0.30 + 0.37 * stone_mask) * (0.88 + 0.14 * stone_hash + 0.10 * (grain - 0.5))
    # Subtle highlight on beveled top-left rim of each stone
    bevel_hi = np.clip(1.0 - np.abs(edge_d - 0.09) * 18.0, 0.0, 1.0) * 0.08
    rgba_c = np.zeros((sz, sz, 4), dtype=np.uint8)
    rgba_c[..., 0] = np.clip((r_ch + bevel_hi) * 255, 0, 255).astype(np.uint8)
    rgba_c[..., 1] = np.clip((g_ch + bevel_hi) * 255, 0, 255).astype(np.uint8)
    rgba_c[..., 2] = np.clip((b_ch + bevel_hi) * 255, 0, 255).astype(np.uint8)
    rgba_c[..., 3] = 255
    _write_png_rgba(TEX_DIR / "tex_cobble_albedo.png", rgba_c)
    _write_png_rgba(TEX_DIR / "tex_cobble_normal.png", _height_to_normal(h_stone, strength=4.0))

    # 3. Stratified Stylized Rock Cliff Texture (neutral grey-tan so Vertex Colors tint per biome!)
    strata_warp = _tileable_fbm(sz, [3, 7, 15], seed=505)
    bands = np.sin((v * 10.0 + strata_warp * 1.8) * math.tau) * 0.5 + 0.5
    cracks = np.abs(_tileable_fbm(sz, [5, 11, 22], seed=606) - 0.5) * 2.0
    crack_dark = np.clip((cracks - 0.10) / 0.18, 0.0, 1.0)
    rock_h = (0.55 + 0.30 * bands + 0.15 * strata_warp) * (0.45 + 0.55 * crack_dark)
    rgba_r = np.zeros((sz, sz, 4), dtype=np.uint8)
    val = np.clip(0.55 + 0.45 * rock_h, 0.32, 1.0)
    rgba_r[..., 0] = np.clip(val * 238, 0, 255).astype(np.uint8)
    rgba_r[..., 1] = np.clip(val * 236, 0, 255).astype(np.uint8)
    rgba_r[..., 2] = np.clip(val * 232, 0, 255).astype(np.uint8)
    rgba_r[..., 3] = 255
    _write_png_rgba(TEX_DIR / "tex_cliff_strata.png", rgba_r)
    _write_png_rgba(TEX_DIR / "tex_cliff_normal.png", _height_to_normal(rock_h, strength=4.5))

    # 4. Glazed Eastern Roof Tiles (Liuliwa curved ribs)
    rib_u = np.sin(u * 18.0 * math.tau) * 0.5 + 0.5
    tier_v = (v * 12.0) % 1.0
    tile_h = (0.55 + 0.45 * rib_u) * (0.70 + 0.30 * tier_v)
    rgba_t = np.zeros((sz, sz, 4), dtype=np.uint8)
    t_lum = 0.68 + 0.32 * tile_h
    rgba_t[..., 0] = np.clip(t_lum * 245, 0, 255).astype(np.uint8)
    rgba_t[..., 1] = np.clip(t_lum * 245, 0, 255).astype(np.uint8)
    rgba_t[..., 2] = np.clip(t_lum * 248, 0, 255).astype(np.uint8)
    rgba_t[..., 3] = 255
    _write_png_rgba(TEX_DIR / "tex_roof_tiles.png", rgba_t)
    _write_png_rgba(TEX_DIR / "tex_roof_normal.png", _height_to_normal(tile_h, strength=3.2))

    # 5. Stylized Water Ripples & Caustics
    w1 = _tileable_fbm(sz, [4, 8, 16], seed=707)
    w2 = _tileable_fbm(sz, [5, 10, 20], seed=808)
    caustic = np.clip(1.0 - np.abs(w1 - w2) * 5.2, 0.0, 1.0) ** 2.2
    rgba_w = np.zeros((sz, sz, 4), dtype=np.uint8)
    rgba_w[..., 0] = np.clip((0.10 + 0.24 * caustic + 0.05 * w1) * 255, 0, 255).astype(np.uint8)
    rgba_w[..., 1] = np.clip((0.40 + 0.34 * caustic + 0.08 * w1) * 255, 0, 255).astype(np.uint8)
    rgba_w[..., 2] = np.clip((0.52 + 0.34 * caustic + 0.08 * w2) * 255, 0, 255).astype(np.uint8)
    rgba_w[..., 3] = 225
    _write_png_rgba(TEX_DIR / "tex_water_caustics.png", rgba_w)
    _write_png_rgba(TEX_DIR / "tex_water_normal.png", _height_to_normal(w1 * 0.5 + w2 * 0.5, strength=2.2))


# -------------------- SCENE & GLTF-NATIVE PBR MATERIAL HELPERS --------------------

def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 64
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.025
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"

    vt_items = [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items]
    scene.view_settings.view_transform = "AgX" if "AgX" in vt_items else "Filmic"
    look_items = [i.identifier for i in scene.view_settings.bl_rna.properties["look"].enum_items]
    if "AgX - Medium High Contrast" in look_items:
        scene.view_settings.look = "AgX - Medium High Contrast"
    elif "Medium High Contrast" in look_items:
        scene.view_settings.look = "Medium High Contrast"
    else:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.05


def _load_packed_image(filename: str, is_non_color=False):
    path = str(TEX_DIR / filename)
    img = bpy.data.images.get(filename)
    if img is None:
        img = bpy.data.images.load(path)
        img.name = filename
    img.colorspace_settings.name = "Non-Color" if is_non_color else "sRGB"
    try:
        img.pack()
    except Exception:
        pass
    return img


def make_gltf_mat(
    name,
    base_color=(1.0, 1.0, 1.0),
    roughness=0.78,
    metallic=0.0,
    emission=None,
    emission_strength=0.0,
    alpha=1.0,
    albedo_tex=None,
    normal_tex=None,
    normal_strength=0.75,
    use_vertex_color=False,
    uv_scale=(1.0, 1.0),
):
    """
    Creates a glTF2-native Principled BSDF material supporting:
      - Packed painterly albedo + normal image textures (exports cleanly into .glb!)
      - Vertex Color (COLOR_0) multiplication for biome blending & baked Contact AO!
    """
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic

    # Shared UV mapping node if any texture is used
    mapping_out = None
    if albedo_tex or normal_tex:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        mapping_out = mp.outputs["Vector"]

    color_out = None
    if albedo_tex:
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = _load_packed_image(albedo_tex, is_non_color=False)
        nt.links.new(mapping_out, tex_node.inputs["Vector"])
        color_out = tex_node.outputs["Color"]

        # Tint texture by base_color if base_color != white
        if any(abs(c - 1.0) > 0.01 for c in base_color[:3]):
            mix_t = nt.nodes.new("ShaderNodeMix")
            mix_t.data_type = "RGBA"
            mix_t.blend_type = "MULTIPLY"
            mix_t.inputs["Factor"].default_value = 1.0
            nt.links.new(color_out, mix_t.inputs["A"])
            mix_t.inputs["B"].default_value = (*base_color[:3], 1.0)
            color_out = mix_t.outputs["Result"]

    if use_vertex_color:
        vc_node = nt.nodes.new("ShaderNodeVertexColor")
        vc_node.layer_name = "Color"
        if color_out is not None:
            mix_vc = nt.nodes.new("ShaderNodeMix")
            mix_vc.data_type = "RGBA"
            mix_vc.blend_type = "MULTIPLY"
            mix_vc.inputs["Factor"].default_value = 1.0
            nt.links.new(color_out, mix_vc.inputs["A"])
            nt.links.new(vc_node.outputs["Color"], mix_vc.inputs["B"])
            color_out = mix_vc.outputs["Result"]
        else:
            color_out = vc_node.outputs["Color"]

    if color_out is not None:
        nt.links.new(color_out, bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*base_color[:3], 1.0)

    if normal_tex:
        ntex = nt.nodes.new("ShaderNodeTexImage")
        ntex.image = _load_packed_image(normal_tex, is_non_color=True)
        nt.links.new(mapping_out, ntex.inputs["Vector"])
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"

    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission[:3], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    return mat


def link_obj(obj, col=None):
    target = col if col else bpy.context.scene.collection
    target.objects.link(obj)
    return obj


def assign_box_uvs(bm, scale=0.35):
    """Assigns clean tri-planar/box-projected UVs to any bmesh so PBR textures never stretch."""
    uv_layer = bm.loops.layers.uv.verify()
    bm.normal_update()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * scale, co.z * scale)
            else:
                loop[uv_layer].uv = (co.x * scale, co.z * scale)


def create_mesh_obj(name, bm, mat=None, smooth=False, box_uv_scale=None):
    if box_uv_scale is not None:
        assign_box_uvs(bm, scale=box_uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    if mat:
        obj.data.materials.append(mat)
    return link_obj(obj)


# -------------------- POLYGON & GEOMETRY UTILITIES --------------------

def point_to_poly_dist(px, py, poly):
    """Minimum distance from 2D point (px, py) to polygon edges (0 if inside)."""
    # Ray-cast inside test
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > py) != (yj > py)) and (px < (xj - xi) * (py - yi) / (yj - yi + 1e-9) + xi):
            inside = not inside
        j = i
    if inside:
        return 0.0
    best = 1e9
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        dx, dy = x2 - x1, y2 - y1
        l2 = dx * dx + dy * dy + 1e-9
        t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / l2))
        d = math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
        if d < best:
            best = d
    return best


def lerp_rgb(a, b, t):
    t = max(0.0, min(1.0, t))
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def make_organic_cliff_poly(cx, cy, rx, ry, n_pts=12, rot=0.0, alcove_dir=None, seed=1):
    """Generates a natural 10-14 vertex organic Summoner's Rift cliff footprint (zero square cake blocks!)."""
    rng = random.Random(seed)
    pts = []
    for i in range(n_pts):
        ang = (i / float(n_pts)) * math.tau + rot
        r_mod = 1.0 + 0.16 * math.sin(ang * 2.0 + seed) + rng.uniform(-0.10, 0.10)
        # Carve an authentic LoL jungle camp alcove indentation on one side if requested
        if alcove_dir is not None:
            da = math.atan2(math.sin(ang - alcove_dir), math.cos(ang - alcove_dir))
            if abs(da) < 0.72:
                r_mod *= 0.62 + 0.38 * (abs(da) / 0.72) ** 2
        px = cx + math.cos(ang) * rx * r_mod
        py = cy + math.sin(ang) * ry * r_mod
        pts.append((px, py))
    return pts


# -------------------- UPGRADED STYLIZED 3D MOBA BUILDERS --------------------

def build_sculpted_rock_cliff(name, pts_2d, z_base, z_top, cliff_mat, top_mat, rock_bot_col, rock_top_col, rng, bevel_w=0.14):
    """
    Multi-tiered organic League-of-Legends rock cliff:
      - Tier 0: Flared rocky talus skirt gripping the ground
      - Tier 1: Stratified faceted cliff wall with vertical rock ribs
      - Tier 2: Overhanging beveled turf/snow/ash cap
      - Per-vertex COLOR_0 vertical gradient (dark mossy base -> sunlit rim!)
    """
    bm = bmesh.new()
    n = len(pts_2d)
    cx = sum(p[0] for p in pts_2d) / n
    cy = sum(p[1] for p in pts_2d) / n

    # 4 vertical tiers for authentic rock strata!
    ring_specs = [
        (z_base - 0.25, 1.15, 0.15),
        (z_base + (z_top - z_base) * 0.28, 1.07, 0.16),
        (z_base + (z_top - z_base) * 0.68, 0.99, 0.14),
        (z_top, 0.92, 0.06),
    ]
    rings = []
    for r_idx, (z_val, scale, jitter) in enumerate(ring_specs):
        ring = []
        for i, (px, py) in enumerate(pts_2d):
            rib = 1.0 + (0.06 if (i % 2 == 0 and r_idx in (1, 2)) else -0.02)
            vx = cx + (px - cx) * scale * rib + rng.uniform(-jitter, jitter)
            vy = cy + (py - cy) * scale * rib + rng.uniform(-jitter, jitter)
            vz = z_val + (rng.uniform(-0.07, 0.09) if r_idx in (1, 2) else 0.0)
            ring.append(bm.verts.new((vx, vy, vz)))
        rings.append(ring)

    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(rings[-1])
    bm.faces.new(list(reversed(rings[0])))

    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel_w, segments=1, affect="EDGES", clamp_overlap=True)

    # Paint vertical rock strata gradient into vertex colors (COLOR_0)
    col_layer = bm.loops.layers.color.new("Color")
    for f in bm.faces:
        for loop in f.loops:
            tz = max(0.0, min(1.0, (loop.vert.co.z - z_base) / max(0.2, z_top - z_base)))
            c = lerp_rgb(rock_bot_col, rock_top_col, tz ** 0.85)
            loop[col_layer] = (c[0], c[1], c[2], 1.0)

    cliff_obj = create_mesh_obj(name, bm, cliff_mat, smooth=False, box_uv_scale=0.35)

    # Overhanging beveled turf/snow/ash cap sitting proudly above cliff rim (zero Z-fighting!)
    bm_top = bmesh.new()
    bot_v, mid_v, top_v = [], [], []
    for (px, py) in pts_2d:
        tx = cx + (px - cx) * 0.96
        ty = cy + (py - cy) * 0.96
        bot_v.append(bm_top.verts.new((tx, ty, z_top - 0.02)))
        mid_v.append(bm_top.verts.new((cx + (px - cx) * 0.99, cy + (py - cy) * 0.99, z_top + 0.11)))
        top_v.append(bm_top.verts.new((cx + (px - cx) * 0.91, cy + (py - cy) * 0.91, z_top + 0.22)))
    for i in range(n):
        ni = (i + 1) % n
        bm_top.faces.new((bot_v[i], bot_v[ni], mid_v[ni], mid_v[i]))
        bm_top.faces.new((mid_v[i], mid_v[ni], top_v[ni], top_v[i]))
    bm_top.faces.new(top_v)
    create_mesh_obj(name + "_cap", bm_top, top_mat, smooth=False, box_uv_scale=0.25)

    # Half-buried accent boulders hugging the cliff skirt to break the ground seam
    for i in range(0, n, 3):
        px, py = pts_2d[i]
        bx = cx + (px - cx) * 1.15
        by = cy + (py - cy) * 1.15
        build_stylized_boulder(f"{name}_skirt_{i}", (bx, by, z_base + 0.12), rng.uniform(0.35, 0.68), cliff_mat, rng, tint=rock_bot_col)

    return cliff_obj


def build_stylized_boulder(name, pos, radius, mat, rng, tint=(0.45, 0.48, 0.50)):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=radius)
    col_layer = bm.loops.layers.color.new("Color")
    for v in bm.verts:
        v.co.x *= rng.uniform(0.78, 1.32)
        v.co.y *= rng.uniform(0.78, 1.32)
        v.co.z *= rng.uniform(0.52, 0.92)
        if v.co.z < -radius * 0.28:
            v.co.z = -radius * 0.28
    for f in bm.faces:
        for loop in f.loops:
            tz = max(0.0, min(1.0, (loop.vert.co.z + radius * 0.3) / (radius * 1.1)))
            c = lerp_rgb((tint[0] * 0.65, tint[1] * 0.65, tint[2] * 0.68), (min(1.0, tint[0] * 1.2), min(1.0, tint[1] * 1.2), min(1.0, tint[2] * 1.2)), tz)
            loop[col_layer] = (c[0], c[1], c[2], 1.0)
    obj = create_mesh_obj(name, bm, mat, smooth=False, box_uv_scale=0.55)
    obj.location = pos
    obj.rotation_euler = (0, 0, rng.uniform(0, math.tau))
    return obj


def build_stylized_tree(name, pos, scale, trunk_mat, leaf_dark_mat, leaf_hi_mat, rng, is_sakura=False):
    """Multi-branch Eastern Pine / Sakura tree with Y-forked limbs & rich 2-tone horizontal layered foliage."""
    bm_t = bmesh.new()
    # Curved main trunk
    bmesh.ops.create_cone(bm_t, cap_ends=True, cap_tris=False, segments=7, radius1=0.24 * scale, radius2=0.10 * scale, depth=1.60 * scale)
    for v in bm_t.verts:
        v.co.z += 0.78 * scale
        if v.co.z > 0.3 * scale:
            v.co.x += math.sin(v.co.z * 1.3) * 0.16 * scale
    # 2 spreading Y-forked limbs
    for ang, tilt, dz in [(0.4, 0.55, 1.15), (3.5, 0.50, 1.30)]:
        mat_b = (
            Matrix.Translation((math.cos(ang) * 0.25 * scale, math.sin(ang) * 0.25 * scale, dz * scale))
            @ Matrix.Rotation(ang, 4, "Z")
            @ Matrix.Rotation(tilt, 4, "Y")
        )
        bmesh.ops.create_cone(bm_t, cap_ends=True, cap_tris=False, segments=6, radius1=0.10 * scale, radius2=0.05 * scale, depth=0.75 * scale, matrix=mat_b)
    trunk = create_mesh_obj(name + "_trunk", bm_t, trunk_mat, smooth=False)
    trunk.location = pos

    # 2-Tone Canopy: shadow underside puffs + sunlit top cloud puffs (wind-swept Eastern silhouette)
    low_puffs = (
        [(0.0, 0.0, 1.62, 1.05), (0.68, 0.26, 1.48, 0.78), (-0.64, -0.28, 1.52, 0.76), (0.15, -0.58, 1.55, 0.70)]
        if is_sakura else
        [(0.0, 0.0, 1.28, 1.02), (0.58, 0.22, 1.42, 0.76), (-0.54, -0.28, 1.46, 0.72), (0.05, 0.10, 1.88, 0.78)]
    )
    hi_puffs = (
        [(0.12, 0.08, 2.02, 0.85), (0.55, 0.20, 1.78, 0.62), (-0.48, -0.18, 1.82, 0.60), (-0.16, 0.48, 2.15, 0.56)]
        if is_sakura else
        [(0.08, 0.05, 1.68, 0.82), (0.48, 0.18, 1.72, 0.56), (-0.40, -0.18, 1.75, 0.54), (0.10, -0.05, 2.30, 0.58), (0.20, 0.08, 2.62, 0.36)]
    )
    rot_z = rng.uniform(0, math.tau)
    for tag, puffs, mat_use in [("low", low_puffs, leaf_dark_mat), ("hi", hi_puffs, leaf_hi_mat)]:
        bm_l = bmesh.new()
        for (ox, oy, oz, rad) in puffs:
            ret = bmesh.ops.create_icosphere(bm_l, subdivisions=1, radius=rad * scale)
            for v in ret["verts"]:
                v.co.z *= 0.56
                v.co.x += ox * scale + rng.uniform(-0.07, 0.07) * scale
                v.co.y += oy * scale + rng.uniform(-0.07, 0.07) * scale
                v.co.z += oz * scale
        o = create_mesh_obj(f"{name}_{tag}", bm_l, mat_use, smooth=False)
        o.location = pos
        o.rotation_euler = (0, 0, rot_z)


def build_bush_clump(name, pos, size_xy, bush_mat, planter_mat, rng, add_planter=False):
    """
    Lush League-of-Legends Stealth Brush:
      - 48-64 curved 2-segment arched grass blades tightly clustered
      - Per-vertex vertical color gradient (deep shadow green roots -> vibrant sunlit emerald tips!)
      - Optional carved stone/earth bed underneath for unmistakable gameplay readability
    """
    sx, sy = size_xy
    if add_planter and planter_mat is not None:
        bm_p = bmesh.new()
        bmesh.ops.create_cube(bm_p, size=1.0, matrix=Matrix.Translation((0, 0, 0.04)) @ Matrix.Diagonal((sx + 0.22, sy + 0.22, 0.10, 1)))
        bmesh.ops.bevel(bm_p, geom=list(bm_p.edges), offset=0.04, segments=1, affect="EDGES", clamp_overlap=True)
        po = create_mesh_obj(name + "_bed", bm_p, planter_mat)
        po.location = pos

    bm = bmesh.new()
    col_layer = bm.loops.layers.color.new("Color")
    count = max(46, int(sx * sy * 22))
    root_col = (0.07, 0.20, 0.09, 1.0)
    mid_col  = (0.14, 0.36, 0.15, 1.0)
    tip_col  = (0.30, 0.56, 0.20, 1.0)

    for _ in range(count):
        # Elliptical cluster distribution so clumps feel lush and organic
        r_ang = rng.uniform(0, math.tau)
        r_rad = math.sqrt(rng.uniform(0.0, 1.0))
        bx = math.cos(r_ang) * sx * 0.46 * r_rad
        by = math.sin(r_ang) * sy * 0.46 * r_rad
        h = rng.uniform(0.55, 1.02) * (1.0 - 0.28 * r_rad)
        w = rng.uniform(0.11, 0.18)
        # Bend outward away from clump center + slight wind sway
        out_ang = math.atan2(by, bx) + rng.uniform(-0.45, 0.45)
        c, s = math.cos(out_ang), math.sin(out_ang)
        # Perpendicular blade width vector
        px, py = -s * w, c * w
        lean1 = rng.uniform(0.12, 0.24)
        lean2 = lean1 + rng.uniform(0.22, 0.42)

        v0 = bm.verts.new((bx - px, by - py, 0.02))
        v1 = bm.verts.new((bx + px, by + py, 0.02))
        v2 = bm.verts.new((bx + c * lean1 + px * 0.65, by + s * lean1 + py * 0.65, h * 0.54))
        v3 = bm.verts.new((bx + c * lean1 - px * 0.65, by + s * lean1 - py * 0.65, h * 0.54))
        v4 = bm.verts.new((bx + c * lean2, by + s * lean2, h))

        f1 = bm.faces.new((v0, v1, v2, v3))
        f2 = bm.faces.new((v3, v2, v4))
        for loop in f1.loops:
            loop[col_layer] = root_col if loop.vert in (v0, v1) else mid_col
        for loop in f2.loops:
            loop[col_layer] = tip_col if loop.vert == v4 else mid_col

    obj = create_mesh_obj(name, bm, bush_mat, smooth=False)
    obj.location = pos


def build_curved_pagoda_roof(bm, z_base, rx_bot, ry_bot, rx_top, ry_top, height, eave_lift=0.28):
    """Builds a true East Asian swept upturned-eave roof (*feiyan*) using a subdivided concave profile!"""
    # 4 vertical rings curving gracefully outward & lifting upward at the 4 corners!
    n_seg = 4  # square pagoda plan with 4 corners
    sub_per_side = 3
    total = n_seg * sub_per_side

    def perimeter_pt(idx, rx, ry):
        side = idx // sub_per_side
        t = (idx % sub_per_side) / float(sub_per_side)
        corners = [(-rx, -ry), (rx, -ry), (rx, ry), (-rx, ry)]
        c0 = corners[side]
        c1 = corners[(side + 1) % 4]
        x = c0[0] + (c1[0] - c0[0]) * t
        y = c0[1] + (c1[1] - c0[1]) * t
        # Cornerness is 1.0 at exact corners, 0.0 at side midpoints
        cornerness = abs(t - 0.5) * 2.0
        return x, y, cornerness

    rings = []
    # 4 profile tiers from eaves up to ridge
    tiers = [
        (0.00, 1.08, 1.00),   # Swept upturned outer eave lip
        (0.28, 0.78, 0.35),   # Concave mid-lower slope
        (0.66, 0.45, 0.10),   # Upper slope
        (1.00, 0.08, 0.00),   # Ridge cap
    ]
    for z_frac, r_frac, lift_w in tiers:
        rx = rx_top + (rx_bot - rx_top) * r_frac
        ry = ry_top + (ry_bot - ry_top) * r_frac
        ring = []
        for idx in range(total):
            x, y, cness = perimeter_pt(idx, rx, ry)
            z = z_base + height * z_frac + eave_lift * lift_w * (cness ** 1.6)
            # Flare corners outward slightly for unmistakable Chinese *feiyan* silhouette
            flare = 1.0 + 0.14 * lift_w * (cness ** 1.6)
            ring.append(bm.verts.new((x * flare, y * flare, z)))
        rings.append(ring)

    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for i in range(total):
            ni = (i + 1) % total
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(rings[-1])
    bm.faces.new(list(reversed(rings[0])))


def build_stone_lantern(name, pos, stone_mat, glow_mat, scale=1.0, add_light=False):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.34 * scale, radius2=0.24 * scale, depth=0.22 * scale, matrix=Matrix.Translation((0, 0, 0.11 * scale)))
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.14 * scale, radius2=0.12 * scale, depth=0.68 * scale, matrix=Matrix.Translation((0, 0, 0.52 * scale)))
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, 0.90 * scale)) @ Matrix.Diagonal((0.40 * scale, 0.40 * scale, 0.08 * scale, 1)))
    build_curved_pagoda_roof(bm, 1.18 * scale, 0.42 * scale, 0.42 * scale, 0.05 * scale, 0.05 * scale, 0.30 * scale, eave_lift=0.09 * scale)
    s_o = create_mesh_obj(name + "_stone", bm, stone_mat, box_uv_scale=1.0)
    s_o.location = pos

    bm_g = bmesh.new()
    bmesh.ops.create_cube(bm_g, size=0.24 * scale, matrix=Matrix.Translation((0, 0, 1.06 * scale)))
    g_o = create_mesh_obj(name + "_glow", bm_g, glow_mat)
    g_o.location = pos

    if add_light:
        ldata = bpy.data.lights.new(name + "_pt", type="POINT")
        ldata.energy = 32.0 * scale
        ldata.color = (1.0, 0.72, 0.32)
        ldata.shadow_soft_size = 0.45
        lobj = bpy.data.objects.new(name + "_pt", ldata)
        lobj.location = (pos[0], pos[1], pos[2] + 1.1 * scale)
        link_obj(lobj)


def build_pagoda_pavilion(name, pos, scale, wall_mat, wood_mat, roof_mat, gold_mat, glow_mat, rot_z=0.0):
    """Ornate East Asian Multi-Tier Temple Hall with curved upturned eaves, pillars, stairs & glowing lattice windows."""
    bm_wall = bmesh.new()
    # Stepped carved stone foundation + front entrance stairs
    bmesh.ops.create_cube(bm_wall, size=1.0, matrix=Matrix.Translation((0, 0, 0.28 * scale)) @ Matrix.Diagonal((3.8 * scale, 2.7 * scale, 0.56 * scale, 1)))
    for s in range(3):
        bmesh.ops.create_cube(bm_wall, size=1.0, matrix=Matrix.Translation((0, (1.52 + s * 0.24) * scale, (0.42 - s * 0.14) * scale)) @ Matrix.Diagonal((1.4 * scale, 0.28 * scale, 0.16 * scale, 1)))
    # Core temple sanctuary walls
    bmesh.ops.create_cube(bm_wall, size=1.0, matrix=Matrix.Translation((0, 0, 1.25 * scale)) @ Matrix.Diagonal((2.8 * scale, 1.85 * scale, 1.40 * scale, 1)))
    bmesh.ops.create_cube(bm_wall, size=1.0, matrix=Matrix.Translation((0, 0, 2.55 * scale)) @ Matrix.Diagonal((1.95 * scale, 1.32 * scale, 0.75 * scale, 1)))
    bmesh.ops.bevel(bm_wall, geom=list(bm_wall.edges), offset=0.04 * scale, segments=1, affect="EDGES", clamp_overlap=True)
    wall_o = create_mesh_obj(name + "_base", bm_wall, wall_mat, box_uv_scale=0.45)

    # Exposed lacquered columns wrapping the veranda
    bm_col = bmesh.new()
    for sx in (-1.55, -0.55, 0.55, 1.55):
        for sy in (-1.08, 1.08):
            bmesh.ops.create_cone(bm_col, cap_ends=True, cap_tris=False, segments=8, radius1=0.11 * scale, radius2=0.10 * scale, depth=1.50 * scale,
                                  matrix=Matrix.Translation((sx * scale, sy * scale, 1.28 * scale)))
    col_o = create_mesh_obj(name + "_pillars", bm_col, wood_mat)

    # Glowing lattice temple doorway & warm upper windows
    bm_gl = bmesh.new()
    bmesh.ops.create_cube(bm_gl, size=1.0, matrix=Matrix.Translation((0, 0.94 * scale, 1.12 * scale)) @ Matrix.Diagonal((0.92 * scale, 0.08 * scale, 1.05 * scale, 1)))
    bmesh.ops.create_cube(bm_gl, size=1.0, matrix=Matrix.Translation((0, 0.68 * scale, 2.55 * scale)) @ Matrix.Diagonal((0.85 * scale, 0.08 * scale, 0.44 * scale, 1)))
    gl_o = create_mesh_obj(name + "_windows", bm_gl, glow_mat)

    # 2-Tier true curved upturned-eave roofs!
    bm_roof = bmesh.new()
    build_curved_pagoda_roof(bm_roof, 1.92 * scale, 2.35 * scale, 1.65 * scale, 1.20 * scale, 0.85 * scale, 0.72 * scale, eave_lift=0.38 * scale)
    build_curved_pagoda_roof(bm_roof, 2.90 * scale, 1.68 * scale, 1.22 * scale, 0.32 * scale, 0.12 * scale, 0.82 * scale, eave_lift=0.32 * scale)
    roof_o = create_mesh_obj(name + "_roof", bm_roof, roof_mat, box_uv_scale=0.65)

    # Golden ridge ornaments & lotus spire finial
    bm_gold = bmesh.new()
    bmesh.ops.create_cube(bm_gold, size=1.0, matrix=Matrix.Translation((0, 0, 3.74 * scale)) @ Matrix.Diagonal((0.90 * scale, 0.16 * scale, 0.16 * scale, 1)))
    bmesh.ops.create_cone(bm_gold, cap_ends=True, cap_tris=False, segments=8, radius1=0.18 * scale, radius2=0.03 * scale, depth=0.65 * scale,
                          matrix=Matrix.Translation((0, 0, 4.10 * scale)))
    gold_o = create_mesh_obj(name + "_finial", bm_gold, gold_mat)

    for o in (wall_o, col_o, gl_o, roof_o, gold_o):
        o.location = pos
        o.rotation_euler = (0, 0, rot_z)


def build_paifang_gate(name, pos, rot_z, width, stone_mat, roof_mat, gold_mat, glow_mat):
    """Ornate East Asian Paifang Lane Archway Gate framing Blue/Red base exits (authentic LoL base gates!)."""
    hw = width * 0.52
    bm_s = bmesh.new()
    for side in (-1, 1):
        # Twin stepped stone plinths + tall pillars
        bmesh.ops.create_cube(bm_s, size=1.0, matrix=Matrix.Translation((side * hw, 0, 0.32)) @ Matrix.Diagonal((0.72, 0.72, 0.64, 1)))
        bmesh.ops.create_cone(bm_s, cap_ends=True, cap_tris=False, segments=8, radius1=0.22, radius2=0.19, depth=2.55,
                              matrix=Matrix.Translation((side * hw, 0, 1.75)))
    # Top lintel crossbeam
    bmesh.ops.create_cube(bm_s, size=1.0, matrix=Matrix.Translation((0, 0, 2.85)) @ Matrix.Diagonal((width + 0.9, 0.38, 0.34, 1)))
    bmesh.ops.bevel(bm_s, geom=list(bm_s.edges), offset=0.03, segments=1, affect="EDGES", clamp_overlap=True)
    so = create_mesh_obj(name + "_frame", bm_s, stone_mat, box_uv_scale=0.55)

    bm_r = bmesh.new()
    build_curved_pagoda_roof(bm_r, 3.00, width * 0.64, 0.78, width * 0.38, 0.14, 0.58, eave_lift=0.28)
    ro = create_mesh_obj(name + "_roof", bm_r, roof_mat, box_uv_scale=0.75)

    bm_g = bmesh.new()
    bmesh.ops.create_cube(bm_g, size=1.0, matrix=Matrix.Translation((0, 0, 2.48)) @ Matrix.Diagonal((1.05, 0.18, 0.44, 1)))
    go = create_mesh_obj(name + "_plaque", bm_g, gold_mat)

    bm_l = bmesh.new()
    for side in (-1, 1):
        bmesh.ops.create_icosphere(bm_l, subdivisions=1, radius=0.16, matrix=Matrix.Translation((side * (hw - 0.45), 0, 2.38)))
    lo = create_mesh_obj(name + "_lanterns", bm_l, glow_mat)

    for o in (so, ro, go, lo):
        o.location = pos
        o.rotation_euler = (0, 0, rot_z)


def build_continuous_mitered_lane(name, path_pts, width, slab_mat, curb_mat, z_top=0.06, rng=None):
    """
    ZERO Z-FIGHTING continuous mitered 3D paved stone lane ribbon:
      - Single continuous non-overlapping extruded road strip with mitered corners & clean flow UVs
      - Separate continuous non-overlapping outer raised curbs flanking left & right edges
      - Beveled accent stepping stones cleanly elevated above road top (z_bot = z_top + 0.008)
    """
    if rng is None:
        rng = random.Random(42)

    pts = [Vector((p[0], p[1], 0.0)) for p in path_pts]
    n = len(pts)

    # Compute smooth mitered left/right normals & cumulative distance along path
    left_dirs = []
    cum_dist = [0.0]
    for i in range(n):
        if i > 0:
            cum_dist.append(cum_dist[-1] + (pts[i] - pts[i - 1]).length)
        if i == 0:
            d = (pts[1] - pts[0]).normalized()
            left_dirs.append(Vector((-d.y, d.x, 0.0)))
        elif i == n - 1:
            d = (pts[-1] - pts[-2]).normalized()
            left_dirs.append(Vector((-d.y, d.x, 0.0)))
        else:
            d0 = (pts[i] - pts[i - 1]).normalized()
            d1 = (pts[i + 1] - pts[i]).normalized()
            n0 = Vector((-d0.y, d0.x, 0.0))
            n1 = Vector((-d1.y, d1.x, 0.0))
            m = (n0 + n1).normalized()
            dot = max(0.55, m.dot(n0))
            left_dirs.append(m / dot)

    def build_strip(bm, off_in, off_out, z_bot, z_hi, uv_u_scale=0.35, uv_v_scale=0.35):
        uv_layer = bm.loops.layers.uv.verify()
        rings = []
        for i in range(n):
            p = pts[i]
            ld = left_dirs[i]
            p_in  = p + ld * off_in
            p_out = p + ld * off_out
            v_it = bm.verts.new((p_in.x,  p_in.y,  z_hi))
            v_ot = bm.verts.new((p_out.x, p_out.y, z_hi))
            v_ob = bm.verts.new((p_out.x, p_out.y, z_bot))
            v_ib = bm.verts.new((p_in.x,  p_in.y,  z_bot))
            rings.append((v_it, v_ot, v_ob, v_ib))

        for i in range(n - 1):
            a0, a1, a2, a3 = rings[i]
            b0, b1, b2, b3 = rings[i + 1]
            # Top face
            f_top = bm.faces.new((a0, b0, b1, a1))
            u0, u1 = cum_dist[i] * uv_u_scale, cum_dist[i + 1] * uv_u_scale
            v_w = abs(off_out - off_in) * uv_v_scale
            f_top.loops[0][uv_layer].uv = (u0, 0.0)
            f_top.loops[1][uv_layer].uv = (u1, 0.0)
            f_top.loops[2][uv_layer].uv = (u1, v_w)
            f_top.loops[3][uv_layer].uv = (u0, v_w)
            # Outer & Inner side faces
            for fa in [
                bm.faces.new((a1, b1, b2, a2)),
                bm.faces.new((a3, b3, b0, a0)),
            ]:
                for lp in fa.loops:
                    lp[uv_layer].uv = (lp.vert.co.x * 0.35, lp.vert.co.z * 0.8)
        # End caps
        bm.faces.new((rings[0][0], rings[0][1], rings[0][2], rings[0][3]))
        bm.faces.new((rings[-1][1], rings[-1][0], rings[-1][3], rings[-1][2]))

    hw = width * 0.5
    bm_road = bmesh.new()
    build_strip(bm_road, -hw, hw, z_bot=-0.22, z_hi=z_top, uv_u_scale=0.32, uv_v_scale=0.32)
    create_mesh_obj(name + "_road", bm_road, slab_mat, smooth=False)

    # Separate raised beveled stone curbs cleanly outside [-hw, +hw] -> zero overlap!
    bm_curb = bmesh.new()
    build_strip(bm_curb, hw + 0.02, hw + 0.34, z_bot=-0.22, z_hi=z_top + 0.10, uv_u_scale=0.4, uv_v_scale=0.4)
    build_strip(bm_curb, -hw - 0.34, -hw - 0.02, z_bot=-0.22, z_hi=z_top + 0.10, uv_u_scale=0.4, uv_v_scale=0.4)
    bmesh.ops.bevel(bm_curb, geom=list(bm_curb.edges), offset=0.03, segments=1, affect="EDGES", clamp_overlap=True)
    create_mesh_obj(name + "_curb", bm_curb, curb_mat, smooth=False, box_uv_scale=0.45)

    # Subtle weathered accent stone slabs sitting cleanly ABOVE z_top (no coplanar intersection!)
    bm_accent = bmesh.new()
    for i in range(n - 1):
        p0, p1 = pts[i], pts[i + 1]
        seg = p1 - p0
        seg_len = seg.length
        if seg_len < 1.2:
            continue
        ang = math.atan2(seg.y, seg.x)
        rot = Matrix.Rotation(ang, 4, "Z")
        nx, ny = -seg.y / seg_len, seg.x / seg_len
        steps = max(1, int(seg_len / 2.2))
        for s in range(steps):
            t = (s + 0.5) / steps
            if (i == 0 and t < 0.18) or (i == n - 2 and t > 0.82):
                continue
            sp = p0.lerp(p1, t)
            lat = rng.choice([-0.24, 0.0, 0.24])
            tx = sp.x + nx * (lat * width)
            ty = sp.y + ny * (lat * width)
            bmesh.ops.create_cube(
                bm_accent, size=1.0,
                matrix=Matrix.Translation((tx, ty, z_top + 0.024)) @ rot @ Matrix.Diagonal((rng.uniform(0.75, 1.05), rng.uniform(0.60, 0.85), 0.032, 1))
            )
    if len(bm_accent.verts) > 0:
        bmesh.ops.bevel(bm_accent, geom=list(bm_accent.edges), offset=0.012, segments=1, affect="EDGES", clamp_overlap=True)
        create_mesh_obj(name + "_accents", bm_accent, curb_mat, smooth=False, box_uv_scale=0.6)
    else:
        bm_accent.free()


# -------------------- STANDALONE 3D TURRET & NEXUS MODELS (UPGRADED!) --------------------

def build_and_export_structures():
    """Creates ornate 3D East Asian Pagoda Turrets & Crystal Nexuses with curved eaves & packed stone/tile PBR textures."""
    specs = [
        ("turret_blue", False, (0.20, 0.50, 0.72), (0.26, 0.88, 1.0)),
        ("turret_red",  False, (0.68, 0.20, 0.18), (1.0, 0.44, 0.18)),
        ("nexus_blue",  True,  (0.18, 0.54, 0.68), (0.22, 0.92, 1.0)),
        ("nexus_red",   True,  (0.66, 0.16, 0.22), (1.0, 0.26, 0.30)),
    ]
    for name, is_nexus, roof_col, crystal_col in specs:
        reset_scene()
        stone_m = make_gltf_mat("stone", (0.72, 0.72, 0.68), roughness=0.80, albedo_tex="tex_cobble_albedo.png", normal_tex="tex_cobble_normal.png", normal_strength=0.6)
        dark_m  = make_gltf_mat("dark_stone", (0.36, 0.38, 0.42), roughness=0.84)
        roof_m  = make_gltf_mat("roof", roof_col, roughness=0.48, albedo_tex="tex_roof_tiles.png", normal_tex="tex_roof_normal.png", normal_strength=0.7)
        gold_m  = make_gltf_mat("gold", (0.88, 0.70, 0.28), roughness=0.32, metallic=0.68)
        crys_m  = make_gltf_mat("crystal", crystal_col, roughness=0.14, metallic=0.1, emission=crystal_col, emission_strength=2.4)

        if not is_nexus:
            bm_s = bmesh.new()
            bmesh.ops.create_cone(bm_s, cap_ends=True, cap_tris=False, segments=8, radius1=1.12, radius2=0.92, depth=0.46, matrix=Matrix.Translation((0, 0, 0.23)))
            bmesh.ops.create_cone(bm_s, cap_ends=True, cap_tris=False, segments=4, radius1=0.78, radius2=0.58, depth=1.65,
                                  matrix=Matrix.Translation((0, 0, 1.24)) @ Matrix.Rotation(math.pi / 4, 4, "Z"))
            bmesh.ops.create_cube(bm_s, size=1.0, matrix=Matrix.Translation((0, 0, 2.15)) @ Matrix.Diagonal((1.08, 1.08, 0.24, 1)))
            bmesh.ops.bevel(bm_s, geom=list(bm_s.edges), offset=0.04, segments=1, affect="EDGES", clamp_overlap=True)
            create_mesh_obj("turret_stone", bm_s, stone_m, box_uv_scale=0.65)

            bm_r = bmesh.new()
            build_curved_pagoda_roof(bm_r, 2.26, 1.18, 1.18, 0.36, 0.36, 0.62, eave_lift=0.26)
            create_mesh_obj("turret_roof", bm_r, roof_m, box_uv_scale=0.85)

            bm_g = bmesh.new()
            bmesh.ops.create_cone(bm_g, cap_ends=True, cap_tris=False, segments=8, radius1=0.45, radius2=0.38, depth=0.14, matrix=Matrix.Translation((0, 0, 2.90)))
            create_mesh_obj("turret_trim", bm_g, gold_m)

            bm_c = bmesh.new()
            bmesh.ops.create_cone(bm_c, cap_ends=True, cap_tris=False, segments=6, radius1=0.34, radius2=0.02, depth=0.66, matrix=Matrix.Translation((0, 0, 3.55)))
            bmesh.ops.create_cone(bm_c, cap_ends=True, cap_tris=False, segments=6, radius1=0.02, radius2=0.34, depth=0.42, matrix=Matrix.Translation((0, 0, 3.01)))
            create_mesh_obj("turret_crystal", bm_c, crys_m)
        else:
            bm_s = bmesh.new()
            bmesh.ops.create_cone(bm_s, cap_ends=True, cap_tris=False, segments=8, radius1=2.05, radius2=1.78, depth=0.45, matrix=Matrix.Translation((0, 0, 0.22)))
            bmesh.ops.create_cone(bm_s, cap_ends=True, cap_tris=False, segments=8, radius1=1.55, radius2=1.42, depth=0.34, matrix=Matrix.Translation((0, 0, 0.58)))
            for ang_d in (45, 135, 225, 315):
                a = math.radians(ang_d)
                bmesh.ops.create_cone(bm_s, cap_ends=True, cap_tris=False, segments=8, radius1=0.19, radius2=0.15, depth=2.05,
                                      matrix=Matrix.Translation((math.cos(a) * 1.22, math.sin(a) * 1.22, 1.70)))
            bmesh.ops.bevel(bm_s, geom=list(bm_s.edges), offset=0.03, segments=1, affect="EDGES", clamp_overlap=True)
            create_mesh_obj("nexus_base", bm_s, stone_m, box_uv_scale=0.5)

            bm_r = bmesh.new()
            build_curved_pagoda_roof(bm_r, 2.66, 1.85, 1.85, 0.85, 0.85, 0.72, eave_lift=0.34)
            build_curved_pagoda_roof(bm_r, 3.36, 1.15, 1.15, 0.18, 0.18, 0.68, eave_lift=0.22)
            create_mesh_obj("nexus_roof", bm_r, roof_m, box_uv_scale=0.75)

            bm_g = bmesh.new()
            bmesh.ops.create_cone(bm_g, cap_ends=True, cap_tris=False, segments=8, radius1=0.26, radius2=0.04, depth=0.65, matrix=Matrix.Translation((0, 0, 4.30)))
            create_mesh_obj("nexus_finial", bm_g, gold_m)

            bm_c = bmesh.new()
            bmesh.ops.create_cone(bm_c, cap_ends=True, cap_tris=False, segments=6, radius1=0.60, radius2=0.03, depth=1.10, matrix=Matrix.Translation((0, 0, 2.08)))
            bmesh.ops.create_cone(bm_c, cap_ends=True, cap_tris=False, segments=6, radius1=0.03, radius2=0.60, depth=0.82, matrix=Matrix.Translation((0, 0, 1.12)))
            create_mesh_obj("nexus_crystal", bm_c, crys_m)

        bpy.ops.export_scene.gltf(filepath=str(MODELS_DIR / f"{name}.glb"), export_format="GLB", export_yup=True)


# -------------------- LIGHTING & RENDER CAMERA --------------------

def setup_lighting(is_aram=False):
    # Warm golden directional sunlight casting dramatic League-of-Legends diagonal shadows!
    sun_data = bpy.data.lights.new("SunLight", type="SUN")
    sun_data.energy = 3.9 if not is_aram else 3.4
    sun_data.color = (1.0, 0.90, 0.74) if not is_aram else (0.90, 0.94, 1.0)
    sun_data.angle = math.radians(2.2)
    sun_obj = bpy.data.objects.new("SunLight", sun_data)
    sun_obj.rotation_euler = (math.radians(44), math.radians(-20), math.radians(34))
    link_obj(sun_obj)

    # Rich cool sky ambient world fill for warm-vs-cool contrast
    world = bpy.data.worlds.new("RiftWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.14, 0.24, 0.36, 1.0) if not is_aram else (0.06, 0.12, 0.24, 1.0)
    bg.inputs["Strength"].default_value = 0.75 if not is_aram else 0.70


def render_camera(name, loc, target, lens=36.0):
    cam_data = bpy.data.cameras.new(name)
    cam_data.type = "PERSP"
    cam_data.lens = lens
    cam_data.clip_end = 500.0
    cam_obj = bpy.data.objects.new(name, cam_data)
    cam_obj.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    link_obj(cam_obj)
    bpy.context.scene.camera = cam_obj
    out_file = RENDERS_DIR / f"{name}.png"
    bpy.context.scene.render.filepath = str(out_file)
    bpy.ops.render.render(write_still=True)
    return out_file


# -------------------- SCENE 1: 3-LANE FIVE-ELEMENTS RIFT (ITERATION 2) --------------------

def build_3lane_rift_3d():
    reset_scene()
    rng = random.Random(2026)

    # glTF2-Native Stylized PBR Materials (Painterly Albedo + Normal + Vertex Color Support!)
    m_terrain    = make_gltf_mat("m_terrain",    (1.0, 1.0, 1.0), roughness=0.88, albedo_tex="tex_terrain_paint.png", normal_tex="tex_terrain_normal.png", normal_strength=0.45, use_vertex_color=True, uv_scale=(14.0, 14.0))
    m_cliff_vc   = make_gltf_mat("m_cliff_vc",   (1.0, 1.0, 1.0), roughness=0.85, albedo_tex="tex_cliff_strata.png", normal_tex="tex_cliff_normal.png", normal_strength=0.85, use_vertex_color=True)
    m_grass_cap  = make_gltf_mat("m_grass_cap",  (0.24, 0.39, 0.23), roughness=0.86, albedo_tex="tex_terrain_paint.png", normal_tex="tex_terrain_normal.png", normal_strength=0.45)
    m_snow_cap   = make_gltf_mat("m_snow_cap",   (0.76, 0.84, 0.90), roughness=0.70, albedo_tex="tex_terrain_paint.png", normal_tex="tex_terrain_normal.png", normal_strength=0.35)
    m_sand_cap   = make_gltf_mat("m_sand_cap",   (0.62, 0.52, 0.35), roughness=0.82, albedo_tex="tex_terrain_paint.png", normal_tex="tex_terrain_normal.png", normal_strength=0.45)
    m_lava_cap   = make_gltf_mat("m_lava_cap",   (0.24, 0.19, 0.19), roughness=0.88, albedo_tex="tex_cliff_strata.png", normal_tex="tex_cliff_normal.png", normal_strength=0.65)
    m_lane_stone = make_gltf_mat("m_lane_stone", (0.76, 0.72, 0.64), roughness=0.80, albedo_tex="tex_cobble_albedo.png", normal_tex="tex_cobble_normal.png", normal_strength=0.75)
    m_lane_curb  = make_gltf_mat("m_lane_curb",  (0.56, 0.54, 0.50), roughness=0.82, albedo_tex="tex_cobble_albedo.png", normal_tex="tex_cobble_normal.png", normal_strength=0.65)
    m_bridge     = make_gltf_mat("m_bridge",     (0.74, 0.70, 0.62), roughness=0.76, albedo_tex="tex_cobble_albedo.png", normal_tex="tex_cobble_normal.png", normal_strength=0.65)
    m_bronze     = make_gltf_mat("m_bronze",     (0.52, 0.42, 0.24), roughness=0.45, metallic=0.55)
    m_gold       = make_gltf_mat("m_gold",       (0.86, 0.68, 0.26), roughness=0.34, metallic=0.62)
    m_water      = make_gltf_mat("m_water",      (0.82, 0.96, 1.0),  roughness=0.14, metallic=0.12, alpha=0.86, albedo_tex="tex_water_caustics.png", normal_tex="tex_water_normal.png", normal_strength=0.55, uv_scale=(12.0, 2.2))
    m_waterfall  = make_gltf_mat("m_waterfall",  (0.68, 0.90, 0.98), roughness=0.18, alpha=0.82, emission=(0.35, 0.75, 0.92), emission_strength=0.45)

    m_blue_base  = make_gltf_mat("m_blue_base",  (0.52, 0.62, 0.68), roughness=0.78, albedo_tex="tex_cobble_albedo.png", normal_tex="tex_cobble_normal.png", normal_strength=0.65)
    m_blue_wall  = make_gltf_mat("m_blue_wall",  (0.42, 0.50, 0.56), roughness=0.80, albedo_tex="tex_cliff_strata.png", normal_tex="tex_cliff_normal.png", normal_strength=0.55)
    m_blue_roof  = make_gltf_mat("m_blue_roof",  (0.18, 0.48, 0.66), roughness=0.48, albedo_tex="tex_roof_tiles.png", normal_tex="tex_roof_normal.png", normal_strength=0.70)
    m_blue_glow  = make_gltf_mat("m_blue_glow",  (0.24, 0.86, 1.0),  roughness=0.20, emission=(0.24, 0.86, 1.0), emission_strength=1.15)

    m_red_base   = make_gltf_mat("m_red_base",   (0.56, 0.44, 0.44), roughness=0.78, albedo_tex="tex_cobble_albedo.png", normal_tex="tex_cobble_normal.png", normal_strength=0.65)
    m_red_wall   = make_gltf_mat("m_red_wall",   (0.44, 0.32, 0.32), roughness=0.80, albedo_tex="tex_cliff_strata.png", normal_tex="tex_cliff_normal.png", normal_strength=0.55)
    m_red_roof   = make_gltf_mat("m_red_roof",   (0.68, 0.20, 0.18), roughness=0.48, albedo_tex="tex_roof_tiles.png", normal_tex="tex_roof_normal.png", normal_strength=0.70)
    m_red_glow   = make_gltf_mat("m_red_glow",   (1.0, 0.38, 0.22),  roughness=0.20, emission=(1.0, 0.38, 0.22), emission_strength=1.15)

    m_wood_dark  = make_gltf_mat("m_wood_dark",  (0.32, 0.14, 0.10), roughness=0.72)
    m_trunk      = make_gltf_mat("m_trunk",      (0.30, 0.20, 0.13), roughness=0.90)
    m_pine_dark  = make_gltf_mat("m_pine_dark",  (0.11, 0.28, 0.15), roughness=0.84)
    m_pine_hi    = make_gltf_mat("m_pine_hi",    (0.20, 0.44, 0.22), roughness=0.80)
    m_sakura_dk  = make_gltf_mat("m_sakura_dk",  (0.76, 0.40, 0.56), roughness=0.78)
    m_sakura_hi  = make_gltf_mat("m_sakura_hi",  (0.95, 0.68, 0.78), roughness=0.74)
    m_bush_vc    = make_gltf_mat("m_bush_vc",    (1.0, 1.0, 1.0),    roughness=0.80, use_vertex_color=True)
    m_lotus_pet  = make_gltf_mat("m_lotus_pet",  (0.96, 0.58, 0.76), roughness=0.45, emission=(0.96, 0.58, 0.76), emission_strength=0.28)
    m_pad_leaf   = make_gltf_mat("m_pad_leaf",   (0.14, 0.38, 0.18), roughness=0.78)
    m_lava_glow  = make_gltf_mat("m_lava_glow",  (1.0, 0.38, 0.06),  roughness=0.22, emission=(1.0, 0.38, 0.06), emission_strength=3.2)
    m_lantern_gl = make_gltf_mat("m_lantern_gl", (1.0, 0.80, 0.36),  roughness=0.20, emission=(1.0, 0.78, 0.32), emission_strength=2.6)
    m_sword_ice  = make_gltf_mat("m_sword_ice",  (0.68, 0.88, 0.98), roughness=0.22, metallic=0.68)
    m_sword_rune = make_gltf_mat("m_sword_rune", (0.30, 0.88, 1.0),  roughness=0.18, emission=(0.30, 0.88, 1.0), emission_strength=2.2)

    # 1. Pre-compute Organic Multi-Vertex Cliff Polygons FIRST (so Terrain can bake exact Contact AO around them!)
    cliff_defs = [
        # (name, polygon, cap_mat, rock_bot_col, rock_top_col, height)
        ("Cliff_NW_Sword",    make_organic_cliff_poly(-12.2,  3.2, 2.75, 2.95, 12, rot=0.2, alcove_dir=-0.6, seed=11), m_snow_cap,  (0.24, 0.30, 0.38), (0.50, 0.58, 0.68), 2.35),
        ("Cliff_W_Mid",       make_organic_cliff_poly(-11.0, -4.6, 2.55, 2.35, 12, rot=0.5, alcove_dir=0.8,  seed=12), m_grass_cap, (0.20, 0.26, 0.24), (0.42, 0.46, 0.44), 1.90),
        ("Cliff_S_Pyramid",   make_organic_cliff_poly( -2.0,-11.7, 3.05, 2.55, 12, rot=0.1, alcove_dir=1.6,  seed=13), m_sand_cap,  (0.30, 0.26, 0.20), (0.56, 0.49, 0.38), 2.05),
        ("Cliff_SE_Bot",      make_organic_cliff_poly(  7.0,-12.8, 2.65, 2.10, 12, rot=0.4, alcove_dir=2.1,  seed=14), m_lava_cap,  (0.18, 0.14, 0.15), (0.38, 0.30, 0.28), 1.85),
        ("Cliff_N_Top",       make_organic_cliff_poly( -6.8, 12.8, 2.85, 2.15, 12, rot=0.3, alcove_dir=-1.5, seed=15), m_snow_cap,  (0.24, 0.30, 0.38), (0.48, 0.56, 0.64), 2.05),
        ("Cliff_NC_Sakura",   make_organic_cliff_poly(  3.0, 12.2, 2.55, 2.35, 12, rot=0.2, alcove_dir=-1.9, seed=16), m_grass_cap, (0.20, 0.26, 0.25), (0.42, 0.47, 0.45), 1.90),
        ("Cliff_E_WorldTree", make_organic_cliff_poly( 11.4,  3.5, 2.95, 2.85, 12, rot=0.6, alcove_dir=3.0,  seed=17), m_grass_cap, (0.18, 0.26, 0.22), (0.40, 0.48, 0.40), 2.25),
        ("Cliff_SE_Volcano",  make_organic_cliff_poly( 12.8, -4.8, 2.65, 2.95, 12, rot=0.1, alcove_dir=2.5,  seed=18), m_lava_cap,  (0.16, 0.12, 0.13), (0.36, 0.26, 0.25), 2.35),
        # Organic curved Baron Pit Horseshoe Rock Wall (NW river)
        ("Cliff_Baron_Pit", [(-10.1, 8.8), (-9.2, 10.3), (-7.2, 11.0), (-5.2, 10.2), (-4.4, 8.8), (-5.4, 7.6), (-6.3, 8.7), (-7.2, 9.1), (-8.2, 8.7), (-9.0, 7.7)],
         m_snow_cap, (0.22, 0.28, 0.36), (0.46, 0.54, 0.62), 1.95),
        # Organic curved Drake Pit Horseshoe Rock Wall (SE river)
        ("Cliff_Drake_Pit", [(4.5, -8.8), (5.5, -10.3), (7.4, -11.0), (9.3, -10.2), (10.1, -8.8), (9.1, -7.6), (8.2, -8.7), (7.2, -9.1), (6.2, -8.7), (5.4, -7.7)],
         m_lava_cap, (0.18, 0.13, 0.14), (0.38, 0.28, 0.26), 1.95),
    ]
    all_cliff_polys = [c[1] for c in cliff_defs]

    # 2. 96x96 Sculpted Five-Elements Terrain with Sunken River, Outer Mountain Walls, Biome Vertex Colors & Baked Contact AO!
    bm_terr = bmesh.new()
    bmesh.ops.create_grid(bm_terr, x_segments=96, y_segments=96, size=26.0)
    uv_layer = bm_terr.loops.layers.uv.verify()
    col_layer = bm_terr.loops.layers.color.new("Color")

    # Desaturated Riot-style walkable ground palette (value 0.30-0.46 so 2.5D heroes & spells pop!)
    col_jade_grass = (0.22, 0.34, 0.21)
    col_frost_nw   = (0.42, 0.48, 0.54)
    col_sand_south = (0.46, 0.40, 0.28)
    col_lava_se    = (0.27, 0.21, 0.20)
    col_blue_sw    = (0.22, 0.32, 0.31)
    col_river_mud  = (0.12, 0.22, 0.25)
    col_rim_rock   = (0.19, 0.23, 0.26)

    for v in bm_terr.verts:
        x, y = v.co.x, v.co.y
        d_riv = abs(x + y) / math.sqrt(2.0)
        d_baron = math.hypot(x - (-7.2), y - 8.0)
        d_drake = math.hypot(x - 7.2, y - (-8.4))
        d_mid = math.hypot(x, y)

        z = 0.0
        # Smooth sunken diagonal riverbed all the way to the NW/SE waterfalls
        if d_riv < 2.85:
            t = max(0.0, 1.0 - d_riv / 2.85)
            # Slightly shallower directly under mid bridge arch while staying a true waterway
            depth = -0.78 if d_mid < 2.4 else -0.92
            z = depth * (t * t * (3.0 - 2.0 * t))
        if d_baron < 2.9:
            t = 1.0 - d_baron / 2.9
            z = min(z, -0.78 * t * t)
        if d_drake < 2.9:
            t = 1.0 - d_drake / 2.9
            z = min(z, -0.78 * t * t)

        # Subtle organic terrain micro-undulation outside lanes
        z += math.sin(x * 0.42) * math.cos(y * 0.42) * 0.045

        # Dramatic sculpted outer mountain ridge walls around the playable 40x40 perimeter!
        edge_d = max(abs(x), abs(y))
        if edge_d > 19.6:
            # Carve narrow gorge openings where the river enters NW and exits SE
            gorge_cut = 1.0 if d_riv > 3.2 else max(0.15, (d_riv / 3.2) ** 2)
            et = min(1.0, (edge_d - 19.6) / 4.2)
            crag = 1.0 + 0.35 * math.sin(x * 0.9 + y * 0.7) * math.cos(x * 0.5 - y * 0.8)
            z += (3.8 * (et ** 1.35) * crag) * gorge_cut
        v.co.z = z

    for f in bm_terr.faces:
        for loop in f.loops:
            vx, vy, vz = loop.vert.co.x, loop.vert.co.y, loop.vert.co.z
            loop[uv_layer].uv = ((vx + 26.0) / 52.0, (vy + 26.0) / 52.0)

            # Smooth Five-Elements biome blending across the Rift!
            c = col_jade_grass
            # NW Frost / Snowblade biome
            w_nw = max(0.0, min(1.0, (-vx - 1.0) / 11.0)) * max(0.0, min(1.0, (vy + 2.0) / 11.0))
            c = lerp_rgb(c, col_frost_nw, w_nw * 0.78)
            # South Golden Earth / Sandstone biome
            w_s = max(0.0, min(1.0, (-vy - 3.0) / 10.0)) * max(0.0, min(1.0, 1.0 - abs(vx + 1.5) / 10.5))
            c = lerp_rgb(c, col_sand_south, w_s * 0.75)
            # SE Volcanic Ash biome
            w_se = max(0.0, min(1.0, (vx - 2.0) / 10.0)) * max(0.0, min(1.0, (-vy - 1.0) / 10.0))
            c = lerp_rgb(c, col_lava_se, w_se * 0.85)
            # SW Blue Jade approach
            w_sw = max(0.0, min(1.0, (-vx - 8.0) / 10.0)) * max(0.0, min(1.0, (-vy - 8.0) / 10.0))
            c = lerp_rgb(c, col_blue_sw, w_sw * 0.55)

            # Wet dark riverbank transition
            d_riv = abs(vx + vy) / math.sqrt(2.0)
            if d_riv < 3.4:
                wt = max(0.0, 1.0 - d_riv / 3.4)
                c = lerp_rgb(c, col_river_mud, (wt ** 1.3) * 0.88)

            # Outer mountain rim rocky slate tint
            if vz > 0.45:
                rt = min(1.0, (vz - 0.45) / 2.2)
                c = lerp_rgb(c, col_rim_rock, rt * 0.82)

            # Baked Procedural Contact Ambient Occlusion around every jungle cliff!
            min_cd = 9.9
            for poly in all_cliff_polys:
                d = point_to_poly_dist(vx, vy, poly)
                if d < min_cd:
                    min_cd = d
            if min_cd < 1.35:
                ao = 0.66 + 0.34 * (min_cd / 1.35)
                c = (c[0] * ao, c[1] * ao, c[2] * ao)

            loop[col_layer] = (c[0], c[1], c[2], 1.0)

    create_mesh_obj("Terrain_Base", bm_terr, m_terrain, smooth=True)

    # 3. Shimmering 3D River Water Plane + Cascading NW/SE Mountain Gorge Waterfalls!
    bm_w = bmesh.new()
    bmesh.ops.create_grid(
        bm_w, x_segments=28, y_segments=8, size=1.0,
        matrix=Matrix.Translation((0, 0, -0.28)) @ Matrix.Rotation(-math.pi / 4, 4, "Z") @ Matrix.Diagonal((29.5, 2.75, 1.0, 1))
    )
    uv_w = bm_w.loops.layers.uv.verify()
    for f in bm_w.faces:
        for lp in f.loops:
            # UV along river axis
            rx = (lp.vert.co.x - lp.vert.co.y) * 0.04
            ry = (lp.vert.co.x + lp.vert.co.y) * 0.14
            lp[uv_w].uv = (rx, ry)
    create_mesh_obj("River_Water", bm_w, m_water, smooth=True)

    # NW & SE River Gorge Waterfall Cascades + Rock Culvert Arches (no abrupt blue square!)
    for wf_name, wx, wy, ang in [("Waterfall_NW", -19.8, 19.8, -math.pi / 4), ("Waterfall_SE", 19.8, -19.8, 3 * math.pi / 4)]:
        bm_wf = bmesh.new()
        bmesh.ops.create_cube(
            bm_wf, size=1.0,
            matrix=Matrix.Translation((wx, wy, 1.15)) @ Matrix.Rotation(ang, 4, "Z") @ Matrix.Rotation(math.radians(18), 4, "Y") @ Matrix.Diagonal((0.35, 3.2, 3.1, 1))
        )
        create_mesh_obj(wf_name, bm_wf, m_waterfall, smooth=True)
        # Flanking gorge boulders framing the waterfall
        for side in (-1, 1):
            bx = wx + side * 2.1 * math.cos(ang + math.pi / 2)
            by = wy + side * 2.1 * math.sin(ang + math.pi / 2)
            build_stylized_boulder(f"{wf_name}_rock_{side}", (bx, by, 0.8), 1.65, m_cliff_vc, rng, tint=(0.30, 0.36, 0.42))

    # Multi-petal 3D Lotus Blossoms & Notched Lily Pads + Riverbank Stones
    for idx, t in enumerate([i / 18.0 for i in range(-8, 9) if abs(i) > 1]):
        rx = t * 14.8 + rng.uniform(-0.85, 0.85)
        ry = -t * 14.8 + rng.uniform(-0.85, 0.85)
        # Notched lily pad
        bm_pad = bmesh.new()
        center = bm_pad.verts.new((0, 0, 0.0))
        ring_v = []
        for s in range(11):
            a = (s / 11.0) * (math.tau - 0.55)
            ring_v.append(bm_pad.verts.new((math.cos(a) * 0.36, math.sin(a) * 0.36, 0.0)))
        for s in range(len(ring_v) - 1):
            bm_pad.faces.new((center, ring_v[s], ring_v[s + 1]))
        po = create_mesh_obj(f"LilyPad_{idx}", bm_pad, m_pad_leaf)
        po.location = (rx, ry, -0.24)
        po.rotation_euler = (0, 0, rng.uniform(0, math.tau))

        # Sculpted 2-ring multi-petal lotus blossom!
        if rng.random() < 0.62:
            bm_fl = bmesh.new()
            for ring_i, (n_pet, tilt, r_p, h_p) in enumerate([(6, 0.95, 0.20, 0.14), (5, 0.45, 0.13, 0.16)]):
                for p_i in range(n_pet):
                    a = (p_i / float(n_pet)) * math.tau + ring_i * 0.4
                    mat_p = Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((r_p * 0.55, 0, 0.05)) @ Matrix.Rotation(tilt, 4, "Y") @ Matrix.Diagonal((0.06, 0.10, h_p, 1))
                    bmesh.ops.create_icosphere(bm_fl, subdivisions=1, radius=1.0, matrix=mat_p)
            fo = create_mesh_obj(f"Lotus_{idx}", bm_fl, m_lotus_pet)
            fo.location = (rx, ry, -0.23)

        # Mossy riverbank accent boulder on shore edge
        if idx % 2 == 0:
            side = 1 if idx % 4 == 0 else -1
            sx = rx + side * 2.15 * 0.707
            sy = ry + side * 2.15 * 0.707
            if math.hypot(sx, sy) > 3.6:
                build_stylized_boulder(f"RiverRock_{idx}", (sx, sy, -0.05), rng.uniform(0.32, 0.58), m_cliff_vc, rng, tint=(0.28, 0.34, 0.32))

    # 4. ZERO Z-FIGHTING Continuous Mitered 3D Lanes!
    def g2b(gx, gy):
        return ((gx - 2100.0) / 100.0, -(gy - 2100.0) / 100.0)

    # Terminate cleanly at base gate borders & mid bridge edge so ZERO slabs poke through plazas!
    top_pts = [g2b(400, 3020), g2b(400, 1450), g2b(440, 760), g2b(680, 460), g2b(1050, 400), g2b(2920, 410)]
    mid_sw  = [g2b(980, 3220), g2b(1480, 2720), g2b(1920, 2280)]
    mid_ne  = [g2b(2280, 1920), g2b(2720, 1480), g2b(3220, 980)]
    bot_pts = [g2b(1180, 3820), g2b(2880, 3820), g2b(3440, 3750), g2b(3740, 3440), g2b(3810, 2850), g2b(3810, 1180)]

    build_continuous_mitered_lane("Lane_Top",    top_pts, width=2.45, slab_mat=m_lane_stone, curb_mat=m_lane_curb, rng=rng)
    build_continuous_mitered_lane("Lane_Mid_SW", mid_sw,  width=2.60, slab_mat=m_lane_stone, curb_mat=m_lane_curb, rng=rng)
    build_continuous_mitered_lane("Lane_Mid_NE", mid_ne,  width=2.60, slab_mat=m_lane_stone, curb_mat=m_lane_curb, rng=rng)
    build_continuous_mitered_lane("Lane_Bot",    bot_pts, width=2.45, slab_mat=m_lane_stone, curb_mat=m_lane_curb, rng=rng)

    # 5. Iconic Low-Arched Eastern Mid-Lane Stone Bridge & Carved Bronze Medallion!
    # Subtle arched bridge deck spanning river cleanly above water
    bm_br = bmesh.new()
    bmesh.ops.create_cube(bm_br, size=1.0, matrix=Matrix.Translation((0, 0, -0.02)) @ Matrix.Rotation(math.pi / 4, 4, "Z") @ Matrix.Diagonal((5.6, 3.6, 0.24, 1)))
    bmesh.ops.create_cone(bm_br, cap_ends=True, cap_tris=False, segments=24, radius1=2.55, radius2=2.42, depth=0.22, matrix=Matrix.Translation((0, 0, 0.04)))
    bmesh.ops.bevel(bm_br, geom=list(bm_br.edges), offset=0.04, segments=1, affect="EDGES", clamp_overlap=True)
    create_mesh_obj("Mid_Bridge_Deck", bm_br, m_bridge, box_uv_scale=0.45)

    # Restrained carved stone-and-bronze inlaid Five-Elements ring (low-contrast so heroes pop!)
    bm_med = bmesh.new()
    for r_out, r_in, dz in [(1.88, 1.66, 0.165), (0.86, 0.72, 0.168)]:
        ring_top, ring_bot = [], []
        for s in range(24):
            a = (s / 24.0) * math.tau
            ring_top.append((bm_med.verts.new((math.cos(a) * r_out, math.sin(a) * r_out, dz)), bm_med.verts.new((math.cos(a) * r_in, math.sin(a) * r_in, dz))))
        for s in range(24):
            ns = (s + 1) % 24
            bm_med.faces.new((ring_top[s][0], ring_top[ns][0], ring_top[ns][1], ring_top[s][1]))
    create_mesh_obj("Mid_Bronze_Inlay", bm_med, m_bronze)

    # Open Carved Stone Balustrades (pillars tucked cleanly under top rail — ZERO coplanar overlap!)
    m_lantern_st = make_gltf_mat("m_lantern_st", (0.64, 0.62, 0.56), roughness=0.72)
    bm_bal = bmesh.new()
    for side in (-1, 1):
        off = side * 2.15
        cx_r, cy_r = -off * 0.707, off * 0.707
        rot_b = Matrix.Rotation(math.pi / 4, 4, "Z")
        # Low base curb & slender carved top rail
        bmesh.ops.create_cube(bm_bal, size=1.0, matrix=Matrix.Translation((cx_r, cy_r, 0.18)) @ rot_b @ Matrix.Diagonal((4.8, 0.30, 0.18, 1)))
        bmesh.ops.create_cube(bm_bal, size=1.0, matrix=Matrix.Translation((cx_r, cy_r, 0.66)) @ rot_b @ Matrix.Diagonal((4.9, 0.26, 0.12, 1)))
        # 5 carved baluster posts cleanly stopping at z=0.60 below top rail
        for d in (-2.2, -1.1, 0.0, 1.1, 2.2):
            px = cx_r + d * 0.707
            py = cy_r + d * 0.707
            bmesh.ops.create_cube(bm_bal, size=1.0, matrix=Matrix.Translation((px, py, 0.41)) @ rot_b @ Matrix.Diagonal((0.24, 0.24, 0.42, 1)))
    bmesh.ops.bevel(bm_bal, geom=list(bm_bal.edges), offset=0.025, segments=1, affect="EDGES", clamp_overlap=True)
    create_mesh_obj("Mid_Bridge_Balustrades", bm_bal, m_bridge, box_uv_scale=0.7)

    for lx, ly in [(-2.65, 0.75), (2.65, -0.75), (-0.75, 2.65), (0.75, -2.65)]:
        build_stone_lantern(f"MidLantern_{lx}_{ly}", (lx, ly, 0.12), m_lantern_st, m_lantern_gl, scale=0.82, add_light=True)

    # 6. Fortified Blue Jade Citadel (SW) & Red Crimson Fortress (NE) with Curved Walls, 3 Paifang Gates & Upturned Pagoda!
    for side_name, gx, gy, base_m, wall_m, roof_m, glow_m, rot_z in [
        ("BlueBase", 525, 3675, m_blue_base, m_blue_wall, m_blue_roof, m_blue_glow, math.pi / 4),
        ("RedBase",  3612, 588, m_red_base,  m_red_wall,  m_red_roof,  m_red_glow, -3 * math.pi / 4),
    ]:
        bx, by = g2b(gx, gy)
        sign = -1 if side_name == "BlueBase" else 1  # Points into corner behind base

        # Textured stepped octagonal stone courtyard
        bm_b = bmesh.new()
        bmesh.ops.create_cone(bm_b, cap_ends=True, cap_tris=False, segments=16, radius1=6.6, radius2=6.35, depth=0.34, matrix=Matrix.Translation((bx, by, 0.10)))
        bmesh.ops.create_cone(bm_b, cap_ends=True, cap_tris=False, segments=16, radius1=3.25, radius2=3.08, depth=0.14, matrix=Matrix.Translation((bx, by, 0.30)))
        bmesh.ops.bevel(bm_b, geom=list(bm_b.edges), offset=0.04, segments=1, affect="EDGES", clamp_overlap=True)
        create_mesh_obj(side_name + "_Courtyard", bm_b, base_m, box_uv_scale=0.35)

        # Restrained concentric stone-and-glow Nexus Altar Ring (NOT a flat glowing pancake!)
        bm_ring = bmesh.new()
        for s in range(24):
            a0 = (s / 24.0) * math.tau
            a1 = ((s + 1) / 24.0) * math.tau
            v0 = bm_ring.verts.new((bx + math.cos(a0) * 1.95, by + math.sin(a0) * 1.95, 0.39))
            v1 = bm_ring.verts.new((bx + math.cos(a1) * 1.95, by + math.sin(a1) * 1.95, 0.39))
            v2 = bm_ring.verts.new((bx + math.cos(a1) * 1.62, by + math.sin(a1) * 1.62, 0.39))
            v3 = bm_ring.verts.new((bx + math.cos(a0) * 1.62, by + math.sin(a0) * 1.62, 0.39))
            bm_ring.faces.new((v0, v1, v2, v3))
        create_mesh_obj(side_name + "_AltarRing", bm_ring, glow_m)

        # Curved Defensive Perimeter Citadel Walls with 3 Paifang Lane Gate Openings!
        # Gate angles facing outwards toward Top, Mid, Bot lanes
        gate_angles = (
            [math.radians(86), math.radians(45), math.radians(4)]
            if side_name == "BlueBase" else
            [math.radians(184), math.radians(225), math.radians(266)]
        )
        bm_fw = bmesh.new()
        # Wall segments between gates
        wall_arcs = (
            [(math.radians(16), math.radians(33)), (math.radians(57), math.radians(74))]
            if side_name == "BlueBase" else
            [(math.radians(196), math.radians(213)), (math.radians(237), math.radians(254))]
        )
        for a_start, a_end in wall_arcs:
            segs = 4
            for k in range(segs):
                a0 = a_start + (a_end - a_start) * (k / segs)
                a1 = a_start + (a_end - a_start) * ((k + 1) / segs)
                am = 0.5 * (a0 + a1)
                p0 = Vector((bx + math.cos(a0) * 6.3, by + math.sin(a0) * 6.3, 0.0))
                p1 = Vector((bx + math.cos(a1) * 6.3, by + math.sin(a1) * 6.3, 0.0))
                sl = (p1 - p0).length
                ang = math.atan2(p1.y - p0.y, p1.x - p0.x)
                mid = (p0 + p1) * 0.5
                bmesh.ops.create_cube(bm_fw, size=1.0, matrix=Matrix.Translation((mid.x, mid.y, 0.92)) @ Matrix.Rotation(ang, 4, "Z") @ Matrix.Diagonal((sl + 0.15, 0.65, 1.55, 1)))
                # Crenellation merlon cap
                bmesh.ops.create_cube(bm_fw, size=1.0, matrix=Matrix.Translation((mid.x, mid.y, 1.82)) @ Matrix.Rotation(ang, 4, "Z") @ Matrix.Diagonal((sl * 0.55, 0.72, 0.32, 1)))
        bmesh.ops.bevel(bm_fw, geom=list(bm_fw.edges), offset=0.04, segments=1, affect="EDGES", clamp_overlap=True)
        create_mesh_obj(side_name + "_FortWalls", bm_fw, wall_m, box_uv_scale=0.45)

        for gi, ga in enumerate(gate_angles):
            gx_p = bx + math.cos(ga) * 6.35
            gy_p = by + math.sin(ga) * 6.35
            build_paifang_gate(f"{side_name}_Gate_{gi}", (gx_p, gy_p, 0.16), ga + math.pi / 2, 2.35, wall_m, roof_m, m_gold, m_lantern_gl)

        # Ornate Multi-Tier Curved-Eave Pagoda Temple Hall behind the Fountain
        hall_pos = (bx + sign * 3.5, by + sign * 3.5, 0.24)
        build_pagoda_pavilion(side_name + "_Hall", hall_pos, 1.25, base_m, m_wood_dark, roof_m, m_gold, m_lantern_gl, rot_z=rot_z - math.pi / 2)
        # Warm base shrine point light
        ldata = bpy.data.lights.new(side_name + "_light", type="POINT")
        ldata.energy = 65.0
        ldata.color = (0.35, 0.85, 1.0) if side_name == "BlueBase" else (1.0, 0.45, 0.25)
        lobj = bpy.data.objects.new(side_name + "_light", ldata)
        lobj.location = (bx, by, 2.2)
        link_obj(lobj)

    # 7. Build All Organic Multi-Tiered Jungle Cliffs!
    for cname, pts, cap_mat, r_bot, r_top, h in cliff_defs:
        build_sculpted_rock_cliff(cname, pts, 0.0, h, m_cliff_vc, cap_mat, r_bot, r_top, rng)

    # 8. Hand-Crafted Five-Elements Hero Landmarks (Zero Primitives!)
    # (a) NW Snowblade Mountain Peaks + Beveled Frost Broadsword with Rune Fuller & Winged Crossguard!
    for pi, (px, py, rad, ph) in enumerate([(-13.4, 4.4, 1.45, 2.6), (-10.9, 4.8, 1.25, 2.1), (-13.1, 1.6, 1.15, 1.7)]):
        bm_pk = bmesh.new()
        bmesh.ops.create_cone(bm_pk, cap_ends=True, cap_tris=False, segments=7, radius1=rad, radius2=0.14, depth=ph, matrix=Matrix.Translation((px, py, 2.35 + ph * 0.45)))
        col_l = bm_pk.loops.layers.color.new("Color")
        for f in bm_pk.faces:
            for lp in f.loops:
                tz = max(0.0, min(1.0, (lp.vert.co.z - 2.35) / ph))
                c = lerp_rgb((0.36, 0.45, 0.56), (0.86, 0.92, 0.98), tz ** 0.7)
                lp[col_l] = (*c, 1.0)
        create_mesh_obj(f"NW_SnowPeak_{pi}", bm_pk, m_cliff_vc, box_uv_scale=0.5)

    sw_origin = Matrix.Translation((-12.0, 3.1, 2.35)) @ Matrix.Rotation(math.radians(-12), 4, "Z") @ Matrix.Rotation(math.radians(9), 4, "Y")
    # Diamond-section beveled broadsword blade
    bm_bl = bmesh.new()
    v_b = [bm_bl.verts.new(p) for p in [(-0.46, 0, 0.0), (0, 0.16, 0.0), (0.46, 0, 0.0), (0, -0.16, 0.0)]]
    v_m = [bm_bl.verts.new(p) for p in [(-0.56, 0, 3.4), (0, 0.20, 3.4), (0.56, 0, 3.4), (0, -0.20, 3.4)]]
    for i in range(4):
        ni = (i + 1) % 4
        bm_bl.faces.new((v_b[i], v_b[ni], v_m[ni], v_m[i]))
    bm_bl.faces.new(v_m)
    bmesh.ops.transform(bm_bl, matrix=sw_origin, verts=bm_bl.verts)
    create_mesh_obj("Landmark_GiantSword_Blade", bm_bl, m_sword_ice)

    # Glowing frost rune fuller running down the center of the blade
    bm_rf = bmesh.new()
    bmesh.ops.create_cube(bm_rf, size=1.0, matrix=sw_origin @ Matrix.Translation((0, 0, 1.85)) @ Matrix.Diagonal((0.14, 0.36, 2.65, 1)))
    create_mesh_obj("Landmark_GiantSword_Rune", bm_rf, m_sword_rune)

    # Ornate arched winged golden crossguard + ribbed grip + gem pommel
    bm_hg = bmesh.new()
    bmesh.ops.create_cube(bm_hg, size=1.0, matrix=sw_origin @ Matrix.Translation((0, 0, 3.52)) @ Matrix.Diagonal((1.45, 0.44, 0.34, 1)))
    for side in (-1, 1):
        bmesh.ops.create_cube(
            bm_hg, size=1.0,
            matrix=sw_origin @ Matrix.Translation((side * 0.96, 0, 3.74)) @ Matrix.Rotation(side * math.radians(-26), 4, "Y") @ Matrix.Diagonal((0.78, 0.34, 0.26, 1))
        )
    bmesh.ops.create_cone(bm_hg, cap_ends=True, cap_tris=False, segments=8, radius1=0.18, radius2=0.15, depth=1.15, matrix=sw_origin @ Matrix.Translation((0, 0, 4.25)))
    bmesh.ops.create_icosphere(bm_hg, subdivisions=1, radius=0.30, matrix=sw_origin @ Matrix.Translation((0, 0, 4.92)))
    bmesh.ops.bevel(bm_hg, geom=list(bm_hg.edges), offset=0.03, segments=1, affect="EDGES", clamp_overlap=True)
    create_mesh_obj("Landmark_GiantSword_Hilt", bm_hg, m_gold)

    # (b) South Golden Stepped Pyramid with Grand Central Staircase, Corner Pillars & Sanctuary Brazier!
    px_c, py_c, pz_0 = -2.0, -11.7, 2.10
    bm_pyr = bmesh.new()
    for step in range(5):
        w = 3.75 - step * 0.62
        bmesh.ops.create_cube(bm_pyr, size=1.0, matrix=Matrix.Translation((px_c, py_c, pz_0 + 0.22 + step * 0.42)) @ Matrix.Diagonal((w, w, 0.42, 1)))
    # Grand front staircase + flanking stepped balustrades facing North toward Mid!
    for st in range(10):
        sy = py_c + 2.02 - st * 0.14
        sz = pz_0 + 0.10 + st * 0.205
        bmesh.ops.create_cube(bm_pyr, size=1.0, matrix=Matrix.Translation((px_c, sy, sz)) @ Matrix.Diagonal((0.95, 0.22, 0.22, 1)))
    for side in (-0.56, 0.56):
        bmesh.ops.create_cube(bm_pyr, size=1.0, matrix=Matrix.Translation((px_c + side, py_c + 1.38, pz_0 + 1.05)) @ Matrix.Rotation(math.radians(36), 4, "X") @ Matrix.Diagonal((0.20, 2.35, 0.32, 1)))
    # Top sanctuary corner columns
    for sx in (-0.52, 0.52):
        for sy in (-0.52, 0.52):
            bmesh.ops.create_cube(bm_pyr, size=1.0, matrix=Matrix.Translation((px_c + sx, py_c + sy, pz_0 + 2.52)) @ Matrix.Diagonal((0.22, 0.22, 0.72, 1)))
    bmesh.ops.bevel(bm_pyr, geom=list(bm_pyr.edges), offset=0.025, segments=1, affect="EDGES", clamp_overlap=True)
    create_mesh_obj("Landmark_GoldenPyramid", bm_pyr, m_sand_cap, box_uv_scale=0.5)

    bm_pb = bmesh.new()
    bmesh.ops.create_cone(bm_pb, cap_ends=True, cap_tris=False, segments=8, radius1=0.38, radius2=0.18, depth=0.35, matrix=Matrix.Translation((px_c, py_c, pz_0 + 2.28)))
    create_mesh_obj("Landmark_Pyramid_Brazier", bm_pb, m_gold)
    bm_pf = bmesh.new()
    bmesh.ops.create_icosphere(bm_pf, subdivisions=1, radius=0.28, matrix=Matrix.Translation((px_c, py_c, pz_0 + 2.66)))
    create_mesh_obj("Landmark_Pyramid_Flame", bm_pf, m_lantern_gl)

    # (c) SE Jagged Volcanic Caldera with Sunken Magma Crater & 4 Branching Glowing Lava Fissures!
    vx_c, vy_c, vz_0 = 12.8, -4.8, 2.35
    bm_vol = bmesh.new()
    col_vl = bm_vol.loops.layers.color.new("Color")
    v_rings = []
    # Outer skirt -> mid crag -> jagged caldera rim -> sunken inner crater floor!
    specs_v = [(0.0, 2.45, 0.22), (1.15, 1.75, 0.25), (2.45, 1.05, 0.26), (1.72, 0.62, 0.08)]
    for r_i, (dz, rad, jit) in enumerate(specs_v):
        ring = []
        for s in range(14):
            a = (s / 14.0) * math.tau
            rm = rad * (1.0 + 0.16 * math.sin(a * 3.0 + r_i) + rng.uniform(-0.08, 0.08))
            z_j = rng.uniform(-0.18, 0.28) if r_i == 2 else rng.uniform(-0.08, 0.08)
            ring.append(bm_vol.verts.new((vx_c + math.cos(a) * rm, vy_c + math.sin(a) * rm, vz_0 + dz + z_j)))
        v_rings.append(ring)
    for r_i in range(len(v_rings) - 1):
        for s in range(14):
            ns = (s + 1) % 14
            bm_vol.faces.new((v_rings[r_i][s], v_rings[r_i][ns], v_rings[r_i + 1][ns], v_rings[r_i + 1][s]))
    bm_vol.faces.new(v_rings[-1])
    for f in bm_vol.faces:
        for lp in f.loops:
            tz = max(0.0, min(1.0, (lp.vert.co.z - vz_0) / 2.6))
            c = lerp_rgb((0.14, 0.10, 0.11), (0.34, 0.20, 0.18), tz)
            lp[col_vl] = (*c, 1.0)
    create_mesh_obj("Landmark_Volcano", bm_vol, m_cliff_vc, box_uv_scale=0.45)

    # Sunken glowing magma core + 4 continuous tapered molten lava ribbons snaking down the caldera slopes!
    bm_lav = bmesh.new()
    bmesh.ops.create_cone(bm_lav, cap_ends=True, cap_tris=False, segments=12, radius1=0.78, radius2=0.74, depth=0.14, matrix=Matrix.Translation((vx_c, vy_c, vz_0 + 1.88)))
    for ang_d in (135, 195, 250, 320):
        a = math.radians(ang_d)
        prev_ring = None
        for seg in range(10):
            t = seg / 9.0
            r = 0.88 + t * 1.62
            z_s = vz_0 + 2.24 - t * 2.18
            wiggle = math.sin(t * 4.5) * 0.15
            w_half = 0.15 * (1.0 - 0.45 * t)
            cx_l = vx_c + math.cos(a) * r - math.sin(a) * wiggle
            cy_l = vy_c + math.sin(a) * r + math.cos(a) * wiggle
            nx_l, ny_l = -math.sin(a) * w_half, math.cos(a) * w_half
            v_l = bm_lav.verts.new((cx_l - nx_l, cy_l - ny_l, z_s + 0.08))
            v_r = bm_lav.verts.new((cx_l + nx_l, cy_l + ny_l, z_s + 0.08))
            if prev_ring is not None:
                bm_lav.faces.new((prev_ring[0], prev_ring[1], v_r, v_l))
            prev_ring = (v_l, v_r)
    create_mesh_obj("Landmark_Volcano_Lava", bm_lav, m_lava_glow)

    # Volcanic orange crater point light
    v_light = bpy.data.lights.new("VolcanoGlow", type="POINT")
    v_light.energy = 120.0
    v_light.color = (1.0, 0.38, 0.08)
    v_lobj = bpy.data.objects.new("VolcanoGlow", v_light)
    v_lobj.location = (vx_c, vy_c, vz_0 + 2.8)
    link_obj(v_lobj)

    # (d) Colossal East Ancient World Tree with 7 Sweeping Root Buttresses, Spirit Shrine Door & Broad Layered Umbrella Canopy!
    wx_t, wy_t, wz_t = 11.4, 3.5, 2.25
    bm_wt = bmesh.new()
    # Massive gnarled central trunk
    bmesh.ops.create_cone(bm_wt, cap_ends=True, cap_tris=False, segments=10, radius1=1.18, radius2=0.68, depth=3.8, matrix=Matrix.Translation((wx_t, wy_t, wz_t + 1.80)))
    # 7 sweeping exposed buttress roots gripping the cliff plateau!
    for ri in range(7):
        a = (ri / 7.0) * math.tau + 0.2
        bmesh.ops.create_cone(
            bm_wt, cap_ends=True, cap_tris=False, segments=6, radius1=0.36, radius2=0.14, depth=2.15,
            matrix=Matrix.Translation((wx_t + math.cos(a) * 1.15, wy_t + math.sin(a) * 1.15, wz_t + 0.55)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(math.radians(52), 4, "Y")
        )
    # 4 massive upper boughs spreading out to support the umbrella canopy
    for bi in range(4):
        a = (bi / 4.0) * math.tau + 0.45
        bmesh.ops.create_cone(
            bm_wt, cap_ends=True, cap_tris=False, segments=7, radius1=0.34, radius2=0.18, depth=2.1,
            matrix=Matrix.Translation((wx_t + math.cos(a) * 0.95, wy_t + math.sin(a) * 0.95, wz_t + 3.55)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(math.radians(48), 4, "Y")
        )
    create_mesh_obj("Landmark_WorldTree_Trunk", bm_wt, m_trunk)

    # Glowing spirit shrine alcove tucked between World Tree roots
    bm_sh = bmesh.new()
    bmesh.ops.create_cube(bm_sh, size=1.0, matrix=Matrix.Translation((wx_t - 0.95, wy_t - 0.45, wz_t + 0.72)) @ Matrix.Rotation(math.radians(24), 4, "Z") @ Matrix.Diagonal((0.35, 0.72, 1.15, 1)))
    create_mesh_obj("Landmark_WorldTree_ShrineGlow", bm_sh, m_lantern_gl)

    # Broad multi-tiered emerald/jade umbrella canopy (radius ~3.4m!)
    bm_wld, bm_wlh = bmesh.new(), bmesh.new()
    for (ox, oy, oz, rx, ry, rz) in [
        (0.0, 0.0, 4.45, 2.9, 2.7, 1.15), (1.75, 0.85, 4.15, 1.85, 1.65, 0.95),
        (-1.65, -0.95, 4.20, 1.90, 1.75, 0.95), (-0.95, 1.65, 4.35, 1.75, 1.65, 0.92), (1.10, -1.60, 4.10, 1.65, 1.60, 0.88),
    ]:
        ret = bmesh.ops.create_icosphere(bm_wld, subdivisions=2, radius=1.0)
        for v in ret["verts"]:
            v.co.x = wx_t + ox + v.co.x * rx
            v.co.y = wy_t + oy + v.co.y * ry
            v.co.z = wz_t + oz + v.co.z * rz
    for (ox, oy, oz, rx, ry, rz) in [
        (0.15, 0.10, 5.40, 2.35, 2.15, 0.95), (1.35, 0.65, 4.95, 1.45, 1.35, 0.78),
        (-1.25, -0.75, 5.05, 1.50, 1.40, 0.80), (0.0, 0.0, 6.05, 1.45, 1.35, 0.70),
    ]:
        ret = bmesh.ops.create_icosphere(bm_wlh, subdivisions=2, radius=1.0)
        for v in ret["verts"]:
            v.co.x = wx_t + ox + v.co.x * rx
            v.co.y = wy_t + oy + v.co.y * ry
            v.co.z = wz_t + oz + v.co.z * rz
    create_mesh_obj("Landmark_WorldTree_CanopyLow", bm_wld, m_pine_dark)
    create_mesh_obj("Landmark_WorldTree_CanopyHi",  bm_wlh, m_pine_hi)

    # 9. Lush Eastern Pine & Sakura Forest Clusters across Cliffs & Outer Mountain Perimeter!
    tree_spots = [
        # On jungle cliffs
        (-14.2, 4.6, 2.35, 1.05, False), (-10.4, 1.4, 2.35, 0.95, False),
        (-12.4, -3.8, 1.90, 1.08, True), (-9.6, -5.6, 1.90, 1.02, False),
        (-4.0, -10.8, 2.05, 0.92, False), (0.2, -12.6, 2.05, 1.02, True),
        (5.4, -12.2, 1.85, 0.95, False), (8.4, -13.2, 1.85, 0.92, False),
        (-8.2, 13.4, 2.05, 1.08, False), (-5.2, 12.0, 2.05, 1.02, True),
        (1.6, 13.2, 1.90, 1.12, True), (4.2, 11.2, 1.90, 1.02, False),
        (9.4, 4.6, 2.25, 1.05, True), (13.4, 2.0, 2.25, 1.02, False),
        # Rich framing perimeter forest sitting along the sculpted canyon rim!
        (-20.4, 12.5, 1.2, 1.40, False), (-20.4, 6.0, 1.1, 1.30, True), (-20.4, -1.0, 1.2, 1.35, False), (-20.4, -8.5, 1.1, 1.40, False),
        (-12.5, 20.4, 1.2, 1.40, False), (-4.0, 20.4, 1.2, 1.30, True), (4.5, 20.4, 1.1, 1.35, False), (12.0, 20.4, 1.2, 1.35, True),
        (20.4, 11.0, 1.2, 1.35, False), (20.4, 3.5, 1.1, 1.30, True), (20.4, -4.5, 1.2, 1.35, False), (20.4, -12.0, 1.1, 1.30, False),
        (-11.0, -20.4, 1.2, 1.35, False), (-2.5, -20.4, 1.1, 1.30, True), (6.0, -20.4, 1.2, 1.35, False), (13.5, -20.4, 1.1, 1.30, False),
    ]
    for i, (tx, ty, tz, sc, sak) in enumerate(tree_spots):
        dk, hi = (m_sakura_dk, m_sakura_hi) if sak else (m_pine_dark, m_pine_hi)
        build_stylized_tree(f"Tree_{i}", (tx, ty, tz), sc, m_trunk, dk, hi, rng, is_sakura=sak)

    # 10. Lush LoL Stealth Brush Clumps along River Banks & Side Lanes!
    bush_spots = [
        ((-4.1, 1.9, 0.0), (2.0, 1.35)),
        ((4.1, -1.9, 0.0), (2.0, 1.35)),
        ((-15.0, 10.8, 0.0), (1.45, 2.2)),
        ((10.8, -15.0, 0.0), (2.2, 1.45)),
        ((-6.2, -15.2, 0.0), (2.1, 1.35)),
        ((15.2, 6.2, 0.0), (1.35, 2.1)),
    ]
    for i, (bpos, bsz) in enumerate(bush_spots):
        build_bush_clump(f"Bush_{i}", bpos, bsz, m_bush_vc, None, rng, add_planter=False)

    # Save .blend & Export .glb (with embedded packed textures + COLOR_0 vertex colors!)
    bpy.ops.wm.save_as_mainfile(filepath=str(BLENDER_DIR / "map_3lane_rift.blend"))
    bpy.ops.export_scene.gltf(filepath=str(MODELS_DIR / "map_3lane_rift.glb"), export_format="GLB", export_yup=True)

    if "--export-only" not in os.sys.argv:
        setup_lighting(is_aram=False)
        render_camera("rift_mid_lol_cam",     (0.0, -10.5, 13.5), (0.0, 0.5, 0.0), lens=36.0)
        render_camera("rift_blue_base",       (-15.5, -24.5, 13.2), (-14.2, -14.2, 0.4), lens=35.0)
        render_camera("rift_overview",        (0.0, -29.0, 36.5), (0.0, 0.0, 0.0), lens=31.0)
        render_camera("rift_landmarks_close", (11.5, -15.5, 14.2), (10.2, -1.2, 2.0), lens=35.0)


# -------------------- SCENE 2: ARAM CELESTIAL SKYBRIDGE (ITERATION 2) --------------------

def build_aram_bridge_3d():
    reset_scene()
    rng = random.Random(777)

    # Desaturated cool stone bridge palette so 2.5D heroes & colorful spell VFX pop cleanly!
    m_stone_deck = make_gltf_mat("a_stone_deck", (0.56, 0.58, 0.60), roughness=0.80, albedo_tex="tex_cobble_albedo.png", normal_tex="tex_cobble_normal.png", normal_strength=0.78)
    m_stone_hi   = make_gltf_mat("a_stone_hi",   (0.68, 0.68, 0.66), roughness=0.78, albedo_tex="tex_cobble_albedo.png", normal_tex="tex_cobble_normal.png", normal_strength=0.70)
    m_stone_trim = make_gltf_mat("a_stone_trim", (0.44, 0.47, 0.52), roughness=0.82, albedo_tex="tex_cliff_strata.png", normal_tex="tex_cliff_normal.png", normal_strength=0.65)
    m_arch_dark  = make_gltf_mat("a_arch_dark",  (0.28, 0.32, 0.39), roughness=0.86, albedo_tex="tex_cliff_strata.png", normal_tex="tex_cliff_normal.png", normal_strength=0.75)
    m_spire_vc   = make_gltf_mat("a_spire_vc",   (1.0, 1.0, 1.0),    roughness=0.86, albedo_tex="tex_cliff_strata.png", normal_tex="tex_cliff_normal.png", normal_strength=0.75, use_vertex_color=True)
    m_slate_dark = make_gltf_mat("a_slate_dark", (0.24, 0.27, 0.32), roughness=0.76, albedo_tex="tex_cobble_albedo.png", normal_tex="tex_cobble_normal.png", normal_strength=0.60)
    m_bronze     = make_gltf_mat("a_bronze",     (0.58, 0.46, 0.24), roughness=0.40, metallic=0.60)
    m_gold       = make_gltf_mat("a_gold",       (0.86, 0.68, 0.28), roughness=0.34, metallic=0.65)
    m_cloud      = make_gltf_mat("a_cloud",      (0.62, 0.74, 0.88), roughness=0.95, alpha=0.36)
    m_blue_roof  = make_gltf_mat("a_blue_roof",  (0.18, 0.48, 0.66), roughness=0.48, albedo_tex="tex_roof_tiles.png", normal_tex="tex_roof_normal.png", normal_strength=0.70)
    m_red_roof   = make_gltf_mat("a_red_roof",   (0.66, 0.18, 0.20), roughness=0.48, albedo_tex="tex_roof_tiles.png", normal_tex="tex_roof_normal.png", normal_strength=0.70)
    m_blue_ban   = make_gltf_mat("a_blue_ban",   (0.14, 0.46, 0.72), roughness=0.72)
    m_red_ban    = make_gltf_mat("a_red_ban",    (0.68, 0.18, 0.18), roughness=0.72)
    m_blue_glow  = make_gltf_mat("a_blue_glow",  (0.24, 0.82, 1.0),  roughness=0.20, emission=(0.24, 0.82, 1.0), emission_strength=0.85)
    m_red_glow   = make_gltf_mat("a_red_glow",   (1.0, 0.36, 0.22),  roughness=0.20, emission=(1.0, 0.36, 0.22), emission_strength=0.85)
    m_lantern_gl = make_gltf_mat("a_lantern_gl", (1.0, 0.78, 0.34),  roughness=0.20, emission=(1.0, 0.76, 0.32), emission_strength=2.6)
    m_bush_vc    = make_gltf_mat("a_bush_vc",    (1.0, 1.0, 1.0),    roughness=0.80, use_vertex_color=True)
    m_wood_dark  = make_gltf_mat("a_wood_dark",  (0.30, 0.14, 0.10), roughness=0.74)
    m_trunk      = make_gltf_mat("a_trunk",      (0.28, 0.20, 0.14), roughness=0.90)
    m_pine_dark  = make_gltf_mat("a_pine_dark",  (0.12, 0.28, 0.18), roughness=0.84)
    m_pine_hi    = make_gltf_mat("a_pine_hi",    (0.20, 0.42, 0.26), roughness=0.80)

    # 1. Carved Stone Bridge Deck + Overhanging Beveled Cornices (X ∈ [-18.2, +18.2], Y ∈ [-3.2, +3.2])
    bm_deck = bmesh.new()
    bmesh.ops.create_cube(bm_deck, size=1.0, matrix=Matrix.Translation((0, 0, -0.38)) @ Matrix.Diagonal((36.6, 6.7, 0.76, 1)))
    # Stepped overhanging cornice molding beneath parapets
    for sy in (-3.45, 3.45):
        bmesh.ops.create_cube(bm_deck, size=1.0, matrix=Matrix.Translation((0, sy, -0.22)) @ Matrix.Diagonal((36.8, 0.55, 0.32, 1)))
    bmesh.ops.bevel(bm_deck, geom=list(bm_deck.edges), offset=0.05, segments=1, affect="EDGES", clamp_overlap=True)
    create_mesh_obj("ARAM_Bridge_Deck", bm_deck, m_stone_deck, box_uv_scale=0.35)

    # Subtle weathered raised paving flagstones with clean beveled joints (zero Z-fighting!)
    bm_tiles = bmesh.new()
    for gx in range(-16, 17, 2):
        for gy in (-2.25, -0.76, 0.76, 2.25):
            # Subtle battle-scarred slight vertical offset
            dz = rng.uniform(-0.008, 0.010)
            bmesh.ops.create_cube(
                bm_tiles, size=1.0,
                matrix=Matrix.Translation((gx + rng.uniform(-0.05, 0.05), gy + rng.uniform(-0.04, 0.04), 0.024 + dz))
                @ Matrix.Diagonal((rng.uniform(1.62, 1.84), rng.uniform(1.16, 1.34), 0.042, 1))
            )
    bmesh.ops.bevel(bm_tiles, geom=list(bm_tiles.edges), offset=0.015, segments=1, affect="EDGES", clamp_overlap=True)
    create_mesh_obj("ARAM_Flagstones", bm_tiles, m_stone_hi, box_uv_scale=0.55)

    # 2. Heavy Vaulted Stone Bridge Piers + True Semicircular Arches & Corbels!
    bm_piers = bmesh.new()
    pier_xs = list(range(-15, 16, 5))
    for px in pier_xs:
        # Tapered heavy stone pier descending into the chasm
        bmesh.ops.create_cube(bm_piers, size=1.0, matrix=Matrix.Translation((px, 0, -5.0)) @ Matrix.Diagonal((1.45, 6.7, 9.0, 1)))
        for sy in (-3.55, 3.55):
            # Sculpted side buttress + stone corbel bracket
            bmesh.ops.create_cube(bm_piers, size=1.0, matrix=Matrix.Translation((px, sy, -3.2)) @ Matrix.Diagonal((1.12, 0.72, 5.4, 1)))
            bmesh.ops.create_cube(bm_piers, size=1.0, matrix=Matrix.Translation((px, sy * 1.04, -0.58)) @ Matrix.Diagonal((0.92, 0.85, 0.52, 1)))

    # True multi-segment vaulted semicircular stone arches connecting every adjacent pair of piers!
    for i in range(len(pier_xs) - 1):
        cx_a = 0.5 * (pier_xs[i] + pier_xs[i + 1])
        arch_r = 1.92
        n_seg = 10
        for s in range(n_seg):
            a0 = math.pi * (s / float(n_seg))
            a1 = math.pi * ((s + 1) / float(n_seg))
            am = 0.5 * (a0 + a1)
            ax = cx_a + math.cos(am) * arch_r
            az = -2.65 + math.sin(am) * arch_r
            seg_len = arch_r * (math.pi / n_seg) * 1.18
            # Vaulted arch ring spanning bridge width
            bmesh.ops.create_cube(
                bm_piers, size=1.0,
                matrix=Matrix.Translation((ax, 0, az)) @ Matrix.Rotation(am - math.pi / 2, 4, "Y") @ Matrix.Diagonal((seg_len, 6.4, 0.58, 1))
            )
            # Spandrel masonry filling between arch top and bridge deck underside
            sp_h = max(0.2, -0.65 - az)
            if sp_h > 0.25:
                bmesh.ops.create_cube(
                    bm_piers, size=1.0,
                    matrix=Matrix.Translation((ax, 0, az + sp_h * 0.5)) @ Matrix.Diagonal((seg_len * 0.95, 6.0, sp_h, 1))
                )
    bmesh.ops.bevel(bm_piers, geom=list(bm_piers.edges), offset=0.05, segments=1, affect="EDGES", clamp_overlap=True)
    create_mesh_obj("ARAM_Bridge_Arches", bm_piers, m_arch_dark, box_uv_scale=0.32)

    # 3. Beveled Ornate Side Parapets, Overhanging Capstones, Hanging Faction Banners & Warm Stone Lanterns!
    bm_rails = bmesh.new()
    for sy in (-3.34, 3.34):
        # Continuous parapet wall with subtle weathered break gap at x=6 (Howling Abyss storytelling!)
        for (x0, x1) in [(-18.2, 5.2), (6.8, 18.2)] if sy > 0 else [(-18.2, -6.8), (-5.2, 18.2)]:
            cx_w = 0.5 * (x0 + x1)
            lw = x1 - x0
            bmesh.ops.create_cube(bm_rails, size=1.0, matrix=Matrix.Translation((cx_w, sy, 0.34)) @ Matrix.Diagonal((lw, 0.42, 0.68, 1)))
            bmesh.ops.create_cube(bm_rails, size=1.0, matrix=Matrix.Translation((cx_w, sy, 0.72)) @ Matrix.Diagonal((lw + 0.08, 0.54, 0.12, 1)))
        # Crumbled low masonry at the weathered breach
        bx_gap = 6.0 if sy > 0 else -6.0
        bmesh.ops.create_cube(bm_rails, size=1.0, matrix=Matrix.Translation((bx_gap, sy, 0.14)) @ Matrix.Diagonal((1.4, 0.40, 0.28, 1)))

        for px in range(-16, 17, 2):
            if abs(px - bx_gap) < 0.9:
                continue
            bmesh.ops.create_cube(bm_rails, size=1.0, matrix=Matrix.Translation((px, sy, 0.52)) @ Matrix.Diagonal((0.52, 0.58, 0.96, 1)))
            bmesh.ops.create_cube(bm_rails, size=1.0, matrix=Matrix.Translation((px, sy, 1.04)) @ Matrix.Diagonal((0.62, 0.68, 0.12, 1)))
    bmesh.ops.bevel(bm_rails, geom=list(bm_rails.edges), offset=0.03, segments=1, affect="EDGES", clamp_overlap=True)
    create_mesh_obj("ARAM_Parapets", bm_rails, m_stone_trim, box_uv_scale=0.55)

    # Warm glowing Eastern stone lanterns along both parapets (smooth carved stone roofs!)
    m_lantern_st = make_gltf_mat("a_lantern_st", (0.62, 0.62, 0.60), roughness=0.70)
    m_soil_dark  = make_gltf_mat("a_soil_dark",  (0.15, 0.12, 0.09), roughness=0.92)
    for lx in range(-12, 13, 4):
        build_stone_lantern(f"AramLanternN_{lx}", (lx, 3.34, 1.08), m_lantern_st, m_lantern_gl, scale=0.68, add_light=(lx % 8 == 0))
        build_stone_lantern(f"AramLanternS_{lx}", (lx, -3.34, 1.08), m_lantern_st, m_lantern_gl, scale=0.68, add_light=(lx % 8 != 0))

    # Hanging Blue (West) & Red (East) Silk Faction Banners along the outer parapet edges!
    for side_b, x_list, bmat in [("Blue", [-14, -10, -6], m_blue_ban), ("Red", [6, 10, 14], m_red_ban)]:
        bm_bn = bmesh.new()
        for bx in x_list:
            for sy in (-3.72, 3.72):
                bmesh.ops.create_cube(bm_bn, size=1.0, matrix=Matrix.Translation((bx, sy, -0.85)) @ Matrix.Diagonal((0.72, 0.05, 1.85, 1)))
        create_mesh_obj(f"ARAM_Banners_{side_b}", bm_bn, bmat)

    # 4. RESTRAINED Recessed Carved-Stone & Thin Elemental Glow-Ring Medallions (Hero Readability First!)
    elem_cols = [
        (0.24, 0.76, 0.96),  # Water
        (0.28, 0.78, 0.44),  # Wood
        (0.95, 0.44, 0.20),  # Fire
        (0.88, 0.72, 0.30),  # Earth
        (0.76, 0.86, 0.96),  # Metal
    ]
    for i, col in enumerate(elem_cols):
        mx = -9.6 + i * 4.8
        # Dark carved slate inlay disc (low value so 2.5D chibi heroes pop cleanly above it!)
        bm_sl = bmesh.new()
        bmesh.ops.create_cone(bm_sl, cap_ends=True, cap_tris=False, segments=24, radius1=1.38, radius2=1.35, depth=0.05, matrix=Matrix.Translation((mx, 0, 0.036)))
        create_mesh_obj(f"ARAM_MedallionSlate_{i}", bm_sl, m_slate_dark, box_uv_scale=0.6)

        # Aged bronze outer border ring
        bm_br = bmesh.new()
        for s in range(24):
            a0, a1 = (s / 24.0) * math.tau, ((s + 1) / 24.0) * math.tau
            bm_br.faces.new((
                bm_br.verts.new((mx + math.cos(a0) * 1.46, math.sin(a0) * 1.46, 0.068)),
                bm_br.verts.new((mx + math.cos(a1) * 1.46, math.sin(a1) * 1.46, 0.068)),
                bm_br.verts.new((mx + math.cos(a1) * 1.32, math.sin(a1) * 1.32, 0.068)),
                bm_br.verts.new((mx + math.cos(a0) * 1.32, math.sin(a0) * 1.32, 0.068)),
            ))
        create_mesh_obj(f"ARAM_MedallionBronze_{i}", bm_br, m_bronze)

        # Thin subtle glowing elemental rune trim ring (emission <= 0.65!)
        em = make_gltf_mat(f"a_elem_ring_{i}", col, roughness=0.25, emission=col, emission_strength=0.65)
        bm_er = bmesh.new()
        for r_out, r_in in [(1.14, 1.03), (0.48, 0.39)]:
            for s in range(24):
                a0, a1 = (s / 24.0) * math.tau, ((s + 1) / 24.0) * math.tau
                bm_er.faces.new((
                    bm_er.verts.new((mx + math.cos(a0) * r_out, math.sin(a0) * r_out, 0.072)),
                    bm_er.verts.new((mx + math.cos(a1) * r_out, math.sin(a1) * r_out, 0.072)),
                    bm_er.verts.new((mx + math.cos(a1) * r_in,  math.sin(a1) * r_in,  0.072)),
                    bm_er.verts.new((mx + math.cos(a0) * r_in,  math.sin(a0) * r_in,  0.072)),
                ))
        create_mesh_obj(f"ARAM_MedallionGlow_{i}", bm_er, em)

    # 5. Blue & Red Spawn Shrines (Carved Concentric Stone Rings + Paifang Gates + Back Pagoda Halls!)
    for tag, sx, roof_m, glow_m, rot_z in [
        ("Blue", -15.4, m_blue_roof, m_blue_glow, -math.pi / 2),
        ("Red",   15.4, m_red_roof,  m_red_glow,   math.pi / 2),
    ]:
        # Dark slate concentric shrine altar + restrained glowing ring
        bm_sh = bmesh.new()
        bmesh.ops.create_cone(bm_sh, cap_ends=True, cap_tris=False, segments=24, radius1=2.15, radius2=2.05, depth=0.08, matrix=Matrix.Translation((sx, 0, 0.045)))
        create_mesh_obj(f"ARAM_ShrineSlate_{tag}", bm_sh, m_slate_dark, box_uv_scale=0.5)

        bm_rg = bmesh.new()
        for s in range(24):
            a0, a1 = (s / 24.0) * math.tau, ((s + 1) / 24.0) * math.tau
            bm_rg.faces.new((
                bm_rg.verts.new((sx + math.cos(a0) * 1.88, math.sin(a0) * 1.88, 0.095)),
                bm_rg.verts.new((sx + math.cos(a1) * 1.88, math.sin(a1) * 1.88, 0.095)),
                bm_rg.verts.new((sx + math.cos(a1) * 1.62, math.sin(a1) * 1.62, 0.095)),
                bm_rg.verts.new((sx + math.cos(a0) * 1.62, math.sin(a0) * 1.62, 0.095)),
            ))
        create_mesh_obj(f"ARAM_ShrineRing_{tag}", bm_rg, glow_m)

        # Ornate Paifang Gate framing each side of the skybridge + Back Pagoda Sanctuary!
        gate_x = sx + (2.4 if tag == "Blue" else -2.4)
        build_paifang_gate(f"ARAM_Gate_{tag}", (gate_x, 0, 0.05), math.pi / 2, 5.2, m_stone_trim, roof_m, m_gold, m_lantern_gl)
        build_pagoda_pavilion(f"ARAM_Hall_{tag}", (sx + (-2.8 if tag == "Blue" else 2.8), 0, 0.06), 1.15, m_stone_hi, m_wood_dark, roof_m, m_gold, m_lantern_gl, rot_z=rot_z)

    # 6. Lush ARAM Stealth Bushes inside Dark Earth Planters along Parapets!
    for i, (bx, by) in enumerate([(-4.8, 2.42), (4.8, 2.42), (-1.4, -2.42), (1.4, -2.42)]):
        build_bush_clump(f"ARAM_Bush_{i}", (bx, by, 0.04), (2.45, 1.05), m_bush_vc, m_soil_dark, rng, add_planter=True)

    # 7. Dramatic Floating Inverted Spire Islands with Gnarled Pines, Ruined Shrine Pagodas & Layered Mist Sea!
    spire_specs = [
        (-13.5,  8.6, -2.6, 2.6, 6.2, True),
        ( -0.5,  9.2, -2.0, 3.0, 7.2, True),
        ( 12.2,  8.2, -2.8, 2.4, 5.8, False),
        (-11.2, -8.8, -3.0, 2.8, 6.5, False),
        (  3.8, -9.4, -2.4, 3.1, 7.0, True),
        ( 14.2, -8.6, -3.2, 2.5, 6.0, False),
    ]
    for idx, (ix, iy, iz, rad, depth, has_shrine) in enumerate(spire_specs):
        bm_sp = bmesh.new()
        col_l = bm_sp.loops.layers.color.new("Color")
        # Wide mossy/snowy plateau top tapering sharply down to a jagged rocky stalactite tip!
        tiers = [
            (0.0,     rad * 0.96),
            (-0.7,    rad * 1.08),
            (-2.2,    rad * 0.78),
            (-4.2,    rad * 0.44),
            (-depth,  0.14),
        ]
        rings = []
        for t_i, (dz, r_t) in enumerate(tiers):
            ring = []
            for s in range(9):
                a = (s / 9.0) * math.tau + idx * 0.5
                rm = r_t * (1.0 + rng.uniform(-0.18, 0.22))
                ring.append(bm_sp.verts.new((math.cos(a) * rm, math.sin(a) * rm, dz + rng.uniform(-0.22, 0.22))))
            rings.append(ring)
        for r_i in range(len(rings) - 1):
            for s in range(9):
                ns = (s + 1) % 9
                bm_sp.faces.new((rings[r_i][s], rings[r_i][ns], rings[r_i + 1][ns], rings[r_i + 1][s]))
        bm_sp.faces.new(rings[0])
        bm_sp.faces.new(list(reversed(rings[-1])))

        for f in bm_sp.faces:
            for lp in f.loops:
                tz = max(0.0, min(1.0, (lp.vert.co.z + depth) / depth))
                c = lerp_rgb((0.14, 0.19, 0.28), (0.58, 0.65, 0.72), tz ** 1.3)
                lp[col_l] = (*c, 1.0)
        sp_o = create_mesh_obj(f"FloatingSpire_{idx}", bm_sp, m_spire_vc, box_uv_scale=0.35)
        sp_o.location = (ix, iy, iz)

        # Gnarled mountain pines + miniature Eastern ruined pavilion/lantern on select spires!
        build_stylized_tree(f"SpirePine_{idx}_a", (ix - rad * 0.35, iy + rad * 0.18, iz), 1.05, m_trunk, m_pine_dark, m_pine_hi, rng)
        if has_shrine:
            build_pagoda_pavilion(f"SpireShrine_{idx}", (ix + rad * 0.28, iy - rad * 0.15, iz - 0.05), 0.42, m_stone_hi, m_wood_dark, m_blue_roof if ix < 0 else m_red_roof, m_gold, m_lantern_gl, rot_z=rng.uniform(0, math.tau))
        else:
            build_stylized_tree(f"SpirePine_{idx}_b", (ix + rad * 0.32, iy - rad * 0.22, iz), 0.78, m_trunk, m_pine_dark, m_pine_hi, rng)

    # Wide, soft multi-stratum cloud ribbons floating in the chasm abyss (replacing blobby spheres!)
    bm_cl = bmesh.new()
    for c_i in range(14):
        cx = rng.uniform(-22.0, 22.0)
        cy = rng.uniform(-16.0, 16.0)
        if abs(cy) < 4.5:
            cy = 7.5 if cy >= 0 else -7.5
        cz = rng.choice([-4.8, -7.2, -9.8]) + rng.uniform(-0.5, 0.5)
        sx = rng.uniform(4.2, 8.8)
        sy = rng.uniform(1.8, 3.6)
        ret = bmesh.ops.create_icosphere(bm_cl, subdivisions=2, radius=1.0)
        for v in ret["verts"]:
            v.co.x = cx + v.co.x * sx
            v.co.y = cy + v.co.y * sy
            v.co.z = cz + v.co.z * 0.55
    create_mesh_obj("ARAM_Chasm_Mist", bm_cl, m_cloud, smooth=True)

    # Save .blend & Export .glb
    bpy.ops.wm.save_as_mainfile(filepath=str(BLENDER_DIR / "map_aram_bridge.blend"))
    bpy.ops.export_scene.gltf(filepath=str(MODELS_DIR / "map_aram_bridge.glb"), export_format="GLB", export_yup=True)

    if "--export-only" not in os.sys.argv:
        setup_lighting(is_aram=True)
        render_camera("aram_bridge_lol_cam", (0.0, -9.5, 11.8), (0.0, 0.2, 0.0), lens=36.0)
        render_camera("aram_overview",       (0.0, -18.5, 21.5), (0.0, 0.0, -0.5), lens=32.0)


def main():
    print("[WuXing 3D Builder v2] Generating hand-painted stylized PBR textures...")
    generate_stylized_textures()
    print("[WuXing 3D Builder v2] Exporting upgraded 3D Turrets & Nexuses...")
    build_and_export_structures()
    print("[WuXing 3D Builder v2] Building upgraded 3-Lane Five-Elements Rift...")
    build_3lane_rift_3d()
    print("[WuXing 3D Builder v2] Building upgraded ARAM Celestial Skybridge...")
    build_aram_bridge_3d()
    print("[WuXing 3D Builder v2] ALL 3D SCENES, .GLB MODELS & DENOISED RENDERS COMPLETE!")


if __name__ == "__main__":
    main()
