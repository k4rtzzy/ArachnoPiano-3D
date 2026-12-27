"""
Procedural Hard-Surface Blender 5.3 Generator for the Realistic Robotic Piano Spider.

Run headless via:
  blender --background --python scripts/build_spider_model.py

Outputs:
  - public/models/spider/robo-spider.glb  (modular PBR assemblies for Three.js IK)
  - artifacts_preview/spider_*.png        (EEVEE studio verification renders when --render is passed)
"""

import math
import os
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
GLB_OUT_PATH = os.path.join(PROJECT_ROOT, "public", "models", "spider", "robo-spider.glb")
PREVIEW_DIR = os.path.join(PROJECT_ROOT, "artifacts_preview")

# Exact hip offsets in Three.js coordinates (X=right, Y=up, Z=forward)
LEG_HIPS_THREE = [
    ("L5", (-0.34, 0.02, -0.22)),
    ("L4", (-0.40, 0.03, -0.10)),
    ("L3", (-0.42, 0.04,  0.03)),
    ("L2", (-0.38, 0.04,  0.16)),
    ("L1", (-0.28, 0.03,  0.27)),
    ("R1", ( 0.28, 0.03,  0.27)),
    ("R2", ( 0.38, 0.04,  0.16)),
    ("R3", ( 0.42, 0.04,  0.03)),
    ("R4", ( 0.40, 0.03, -0.10)),
    ("R5", ( 0.34, 0.02, -0.22)),
]

REF_FEMUR_LEN = 1.22
REF_TIBIA_LEN = 1.24
REF_TARSUS_LEN = 1.04


def three_to_blender(v):
    """Converts Three.js (x, y, z) to Blender (x, -z, y) so glTF export_yup restores exact coords."""
    return Vector((v[0], -v[2], v[1]))


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def ensure_collection(name, parent=None):
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    if parent is None:
        bpy.context.scene.collection.children.link(col)
    else:
        parent.children.link(col)
    return col


# ---------------------------------------------------------------------------
# Procedural PBR Image Texture Generators (Packed into GLB)
# ---------------------------------------------------------------------------

def make_carbon_fiber_textures(size=512):
    """Generates seamless 2x2 twill carbon-fiber albedo, roughness, and normal images."""
    y_idx, x_idx = np.mgrid[0:size, 0:size]
    cell = size // 16
    u = (x_idx % cell) / float(cell)
    v = (y_idx % cell) / float(cell)

    tx = (x_idx // (cell // 2)) % 4
    ty = (y_idx // (cell // 2)) % 4
    warp = ((tx + ty) % 4) < 2

    strand_x = 0.5 + 0.5 * np.sin(v * math.pi * 8.0)
    strand_y = 0.5 + 0.5 * np.sin(u * math.pi * 8.0)
    tow_profile_x = np.sin(((x_idx % (cell // 2)) / (cell / 2.0)) * math.pi)
    tow_profile_y = np.sin(((y_idx % (cell // 2)) / (cell / 2.0)) * math.pi)

    height = np.where(warp, 0.55 * tow_profile_x + 0.15 * strand_x, 0.45 * tow_profile_y + 0.12 * strand_y)
    height = np.clip(height, 0.0, 1.0)

    lum = np.where(warp, 0.062 + 0.042 * height, 0.030 + 0.022 * height)
    albedo = np.zeros((size, size, 4), dtype=np.float32)
    albedo[..., 0] = lum * 0.96
    albedo[..., 1] = lum * 1.00
    albedo[..., 2] = lum * 1.08
    albedo[..., 3] = 1.0

    rough_val = np.where(warp, 0.22 + 0.16 * (1.0 - height), 0.30 + 0.18 * (1.0 - height))
    rough = np.zeros((size, size, 4), dtype=np.float32)
    rough[..., 0] = rough_val
    rough[..., 1] = rough_val
    rough[..., 2] = rough_val
    rough[..., 3] = 1.0

    gy, gx = np.gradient(height)
    strength = 1.6
    nx = -gx * strength
    ny = -gy * strength
    nz = np.ones_like(height)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz)
    normal = np.zeros((size, size, 4), dtype=np.float32)
    normal[..., 0] = (nx / norm) * 0.5 + 0.5
    normal[..., 1] = (ny / norm) * 0.5 + 0.5
    normal[..., 2] = (nz / norm) * 0.5 + 0.5
    normal[..., 3] = 1.0

    def to_img(name, arr, colorspace="sRGB"):
        img = bpy.data.images.new(name, width=size, height=size, alpha=False)
        img.colorspace_settings.name = colorspace
        img.pixels.foreach_set(arr.ravel())
        img.pack()
        return img

    return (
        to_img("Tex_Carbon_Albedo", albedo, "sRGB"),
        to_img("Tex_Carbon_Rough", rough, "Non-Color"),
        to_img("Tex_Carbon_Normal", normal, "Non-Color"),
    )


def make_brushed_metal_textures(size=512):
    """Generates seamless anisotropic brushed titanium roughness & normal maps."""
    rng = np.random.default_rng(42)
    streaks = rng.normal(0.0, 1.0, (size, 16))
    streaks_full = np.repeat(streaks, size // 16, axis=1)
    fine = rng.normal(0.0, 0.35, (size, size // 2))
    fine_full = np.repeat(fine, 2, axis=1)
    micro = rng.normal(0.0, 0.12, (size, size))

    h = 0.55 * streaks_full + 0.30 * fine_full + 0.15 * micro
    h = (h - h.min()) / (h.max() - h.min() + 1e-6)

    rough_val = np.clip(0.22 + 0.16 * h, 0.12, 0.48)
    rough = np.zeros((size, size, 4), dtype=np.float32)
    rough[..., 0] = rough_val
    rough[..., 1] = rough_val
    rough[..., 2] = rough_val
    rough[..., 3] = 1.0

    gy, gx = np.gradient(h)
    strength = 0.65
    nx = -gx * strength
    ny = -gy * strength
    nz = np.ones_like(h)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz)
    normal = np.zeros((size, size, 4), dtype=np.float32)
    normal[..., 0] = (nx / norm) * 0.5 + 0.5
    normal[..., 1] = (ny / norm) * 0.5 + 0.5
    normal[..., 2] = (nz / norm) * 0.5 + 0.5
    normal[..., 3] = 1.0

    def to_img(name, arr):
        img = bpy.data.images.new(name, width=size, height=size, alpha=False)
        img.colorspace_settings.name = "Non-Color"
        img.pixels.foreach_set(arr.ravel())
        img.pack()
        return img

    return to_img("Tex_Metal_Rough", rough), to_img("Tex_Metal_Normal", normal)


# ---------------------------------------------------------------------------
# Material Factory
# ---------------------------------------------------------------------------

def build_materials():
    cf_albedo, cf_rough, cf_normal = make_carbon_fiber_textures(512)
    bm_rough, bm_normal = make_brushed_metal_textures(512)

    mats = {}

    def new_pbr(name):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return mat, nt, bsdf

    def attach_tex(nt, img, scale=6.0):
        coord = nt.nodes.new("ShaderNodeTexCoord")
        mapping = nt.nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (scale, scale, scale)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(coord.outputs["UV"], mapping.inputs["Vector"])
        nt.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
        return tex

    # 1. Woven Carbon-Fiber Composite Armor
    m, nt, bsdf = new_pbr("Mat_CarbonArmor")
    t_col = attach_tex(nt, cf_albedo, 10.0)
    t_rgh = attach_tex(nt, cf_rough, 10.0)
    t_nrm = attach_tex(nt, cf_normal, 10.0)
    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 0.55
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t_rgh.outputs["Color"], bsdf.inputs["Roughness"])
    nt.links.new(t_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Metallic"].default_value = 0.14
    bsdf.inputs["Coat Weight"].default_value = 0.72
    bsdf.inputs["Coat Roughness"].default_value = 0.12
    mats["carbon"] = m

    # 2. CNC Brushed Titanium (Gunmetal Aerospace Frame)
    m, nt, bsdf = new_pbr("Mat_BrushedTitanium")
    t_rgh = attach_tex(nt, bm_rough, 5.0)
    t_nrm = attach_tex(nt, bm_normal, 5.0)
    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 0.28
    bsdf.inputs["Base Color"].default_value = (0.24, 0.27, 0.31, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.92
    nt.links.new(t_rgh.outputs["Color"], bsdf.inputs["Roughness"])
    nt.links.new(t_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])
    mats["titanium"] = m

    # 3. Matte Hard-Anodized Chassis
    m, nt, bsdf = new_pbr("Mat_DarkAnodized")
    t_rgh = attach_tex(nt, bm_rough, 6.0)
    bsdf.inputs["Base Color"].default_value = (0.045, 0.052, 0.065, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.78
    nt.links.new(t_rgh.outputs["Color"], bsdf.inputs["Roughness"])
    bsdf.inputs["Coat Weight"].default_value = 0.15
    bsdf.inputs["Coat Roughness"].default_value = 0.32
    mats["anodized"] = m

    # 4. Anodized Hydraulic Crimson
    m, nt, bsdf = new_pbr("Mat_HydraulicCrimson")
    t_rgh = attach_tex(nt, bm_rough, 4.0)
    bsdf.inputs["Base Color"].default_value = (0.48, 0.035, 0.11, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.86
    nt.links.new(t_rgh.outputs["Color"], bsdf.inputs["Roughness"])
    bsdf.inputs["Coat Weight"].default_value = 0.55
    bsdf.inputs["Coat Roughness"].default_value = 0.09
    mats["crimson"] = m

    # 5. Hard-Chrome Precision Shafts & Pins
    m, nt, bsdf = new_pbr("Mat_ChromePiston")
    bsdf.inputs["Base Color"].default_value = (0.86, 0.89, 0.93, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.98
    bsdf.inputs["Roughness"].default_value = 0.08
    mats["chrome"] = m

    # 6. CNC Machined Brass Fittings & Stator Windings
    m, nt, bsdf = new_pbr("Mat_MachinedBrass")
    bsdf.inputs["Base Color"].default_value = (0.76, 0.49, 0.14, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.93
    bsdf.inputs["Roughness"].default_value = 0.22
    mats["brass"] = m

    # 7. Vulcanized Elastomer Rubber Grip & Bellows
    m, nt, bsdf = new_pbr("Mat_RubberGrip")
    bsdf.inputs["Base Color"].default_value = (0.018, 0.020, 0.025, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.88
    mats["rubber"] = m

    # 8. Deep Sapphire Optical Camera Glass Dome (clear dark tint + crisp specular)
    m, nt, bsdf = new_pbr("Mat_OpticGlass")
    bsdf.inputs["Base Color"].default_value = (0.01, 0.025, 0.05, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.05
    bsdf.inputs["Roughness"].default_value = 0.02
    bsdf.inputs["IOR"].default_value = 1.76
    bsdf.inputs["Coat Weight"].default_value = 1.0
    bsdf.inputs["Coat Roughness"].default_value = 0.015
    bsdf.inputs["Alpha"].default_value = 0.16
    if hasattr(m, "surface_render_method"):
        m.surface_render_method = "BLENDED"
    elif hasattr(m, "blend_method"):
        m.blend_method = "BLEND"
    mats["glass"] = m

    # 9. Optical Emissive Sensor Ring / Status LED
    m, nt, bsdf = new_pbr("Mat_EmissiveAccent")
    bsdf.inputs["Base Color"].default_value = (0.12, 0.82, 1.0, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.1
    bsdf.inputs["Roughness"].default_value = 0.15
    bsdf.inputs["Emission Color"].default_value = (0.12, 0.82, 1.0, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 3.2
    mats["emissive"] = m

    # 10. Core Power Amber/Magenta Vent Glow
    m, nt, bsdf = new_pbr("Mat_CoreGlow")
    bsdf.inputs["Base Color"].default_value = (0.92, 0.24, 0.78, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.1
    bsdf.inputs["Roughness"].default_value = 0.2
    bsdf.inputs["Emission Color"].default_value = (0.92, 0.24, 0.78, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 2.4
    mats["core_glow"] = m

    return mats


# ---------------------------------------------------------------------------
# BMesh Hard-Surface Modeling Utilities
# ---------------------------------------------------------------------------

def finalize_mesh_obj(name, bm, mat_slots, collection, smooth=True, auto_uv=True, bevel_width=0.0):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    for m in mat_slots:
        obj.data.materials.append(m)

    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True

    if bevel_width > 0.0:
        bev = obj.modifiers.new("Bevel", "BEVEL")
        bev.width = bevel_width
        bev.segments = 2
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(32.0)
        bev.harden_normals = False

    if auto_uv and len(obj.data.vertices) > 0:
        bm_uv = bmesh.new()
        bm_uv.from_mesh(obj.data)
        uv_layer = bm_uv.loops.layers.uv.verify()
        for f in bm_uv.faces:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for loop in f.loops:
                co = loop.vert.co
                if az >= ax and az >= ay:
                    u, v = co.x, co.y
                elif ax >= ay and ax >= az:
                    u, v = co.y, co.z
                else:
                    u, v = co.x, co.z
                loop[uv_layer].uv = (u * 1.4, v * 1.4)
        bm_uv.to_mesh(obj.data)
        bm_uv.free()

    return obj


def join_objects(objs, name, collection, smooth_angle_deg=36.0):
    if not objs:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = name

    for mod in list(joined.modifiers):
        if mod.type == "BEVEL":
            bpy.ops.object.modifier_apply(modifier=mod.name)

    bm = bmesh.new()
    bm.from_mesh(joined.data)
    angle_rad = math.radians(smooth_angle_deg)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            if e.link_faces[0].normal.angle(e.link_faces[1].normal, 0.0) > angle_rad:
                e.smooth = False
            else:
                e.smooth = True
    bm.to_mesh(joined.data)
    bm.free()

    es = joined.modifiers.new("EdgeSplit", "EDGE_SPLIT")
    es.use_edge_angle = False
    es.use_edge_sharp = True
    bpy.ops.object.modifier_apply(modifier=es.name)

    for p in joined.data.polygons:
        p.use_smooth = True

    for col in list(joined.users_collection):
        col.objects.unlink(joined)
    collection.objects.link(joined)
    return joined


def add_box(bm, center, size, mat_idx=0, rot_euler=(0, 0, 0)):
    rot = Euler(rot_euler, "XYZ").to_matrix().to_4x4()
    scale = Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    xf = Matrix.Translation(center) @ rot @ scale
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=xf)
    for v in res["verts"]:
        for f in v.link_faces:
            f.material_index = mat_idx
    return res["verts"]


def add_cyl(bm, p0, p1, r0, r1=None, segs=20, mat_idx=0, cap=True):
    if r1 is None:
        r1 = r0
    v0 = Vector(p0)
    v1 = Vector(p1)
    d = v1 - v0
    length = d.length
    if length < 1e-6:
        return []
    mid = (v0 + v1) * 0.5
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    xf = Matrix.Translation(mid) @ q.to_matrix().to_4x4()
    res = bmesh.ops.create_cone(
        bm,
        cap_ends=cap,
        cap_tris=False,
        segments=segs,
        radius1=r0,
        radius2=r1,
        depth=length,
        matrix=xf,
    )
    for v in res["verts"]:
        for f in v.link_faces:
            f.material_index = mat_idx
    return res["verts"]


def add_ring_torus(bm, center, normal_dir, major_r, minor_r, maj_segs=24, min_segs=10, mat_idx=0):
    q = Vector((0, 0, 1)).rotation_difference(Vector(normal_dir).normalized())
    xf = Matrix.Translation(center) @ q.to_matrix().to_4x4()
    rings = []
    for i in range(maj_segs):
        theta = 2.0 * math.pi * i / maj_segs
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(min_segs):
            phi = 2.0 * math.pi * j / min_segs
            r = major_r + minor_r * math.cos(phi)
            z = minor_r * math.sin(phi)
            ring.append(bm.verts.new(xf @ Vector((r * ct, r * st, z))))
        rings.append(ring)

    for i in range(maj_segs):
        i2 = (i + 1) % maj_segs
        for j in range(min_segs):
            j2 = (j + 1) % min_segs
            f = bm.faces.new((rings[i][j], rings[i2][j], rings[i2][j2], rings[i][j2]))
            f.material_index = mat_idx


def add_uv_sphere(bm, center, radius, u_segs=24, v_segs=14, mat_idx=0, scale=(1, 1, 1), rot=(0, 0, 0)):
    xf = Matrix.Translation(center) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    res = bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=radius, matrix=xf)
    for v in res["verts"]:
        for f in v.link_faces:
            f.material_index = mat_idx
    return res["verts"]


def add_lofted_shell(bm, profiles, closed_u=True, cap_ends=True, mat_idx=0):
    rings = []
    for pts in profiles:
        ring = [bm.verts.new(Vector(p)) for p in pts]
        rings.append(ring)

    n_rings = len(rings)
    n_pts = len(rings[0])
    for r in range(n_rings - 1):
        for i in range(n_pts):
            i2 = (i + 1) % n_pts if closed_u else min(i + 1, n_pts - 1)
            if not closed_u and i == n_pts - 1:
                continue
            f = bm.faces.new((rings[r][i], rings[r][i2], rings[r + 1][i2], rings[r + 1][i]))
            f.material_index = mat_idx

    if cap_ends and closed_u:
        bm.faces.new(list(reversed(rings[0]))).material_index = mat_idx
        bm.faces.new(rings[-1]).material_index = mat_idx


def add_clevis_fork(bm, origin, fork_axis, forward_dir, gap, ear_thick, radius, reach, mat_idx=0, pin_mat=None):
    fa = Vector(fork_axis).normalized()
    fd = Vector(forward_dir).normalized()
    up = fa.cross(fd).normalized()
    rot = Matrix((fa, fd, up)).transposed().to_4x4()
    orig = Vector(origin)

    for sign in (-1.0, 1.0):
        offset_x = sign * (gap * 0.5 + ear_thick * 0.5)
        p_arm = orig + (rot @ Vector((offset_x, -reach * 0.5, 0.0)))
        bm_tmp = bmesh.new()
        bmesh.ops.create_cube(
            bm_tmp,
            size=1.0,
            matrix=Matrix.Translation(p_arm) @ rot @ Matrix.Diagonal((ear_thick, reach, radius * 1.9, 1.0)),
        )
        for f in bm_tmp.faces:
            f.material_index = mat_idx
        me = bpy.data.meshes.new("_tmp_clevis")
        bm_tmp.to_mesh(me)
        bm_tmp.free()
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)

        p_a = orig + fa * (offset_x - ear_thick * 0.5)
        p_b = orig + fa * (offset_x + ear_thick * 0.5)
        add_cyl(bm, p_a, p_b, radius, radius, segs=18, mat_idx=mat_idx)

    if pin_mat is not None:
        pin_half = gap * 0.5 + ear_thick * 1.25
        add_cyl(bm, orig - fa * pin_half, orig + fa * pin_half, radius * 0.44, radius * 0.44, segs=14, mat_idx=pin_mat)


def add_helical_spring(bm, start, end, coil_r, wire_r, turns=6.0, steps_per_turn=14, mat_idx=0):
    p0 = Vector(start)
    p1 = Vector(end)
    axis = p1 - p0
    length = axis.length
    if length < 1e-5:
        return
    u_dir = axis.normalized()
    ref = Vector((1, 0, 0)) if abs(u_dir.x) < 0.9 else Vector((0, 1, 0))
    n_dir = u_dir.cross(ref).normalized()
    b_dir = u_dir.cross(n_dir).normalized()

    total_steps = int(turns * steps_per_turn)
    ring_segs = 8
    rings = []

    for i in range(total_steps + 1):
        t = i / float(total_steps)
        ang = t * turns * 2.0 * math.pi
        ca, sa = math.cos(ang), math.sin(ang)
        center = p0 + u_dir * (t * length) + (n_dir * ca + b_dir * sa) * coil_r
        tang = (u_dir * (length / (turns * 2.0 * math.pi)) + (-n_dir * sa + b_dir * ca) * coil_r).normalized()
        rad_out = (n_dir * ca + b_dir * sa).normalized()
        ortho = tang.cross(rad_out).normalized()

        ring = []
        for j in range(ring_segs):
            phi = 2.0 * math.pi * j / ring_segs
            pt = center + (rad_out * math.cos(phi) + ortho * math.sin(phi)) * wire_r
            ring.append(bm.verts.new(pt))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for j in range(ring_segs):
            j2 = (j + 1) % ring_segs
            f = bm.faces.new((rings[i][j], rings[i][j2], rings[i + 1][j2], rings[i + 1][j]))
            f.material_index = mat_idx

    bm.faces.new(list(reversed(rings[0]))).material_index = mat_idx
    bm.faces.new(rings[-1]).material_index = mat_idx


def add_bezier_tube(bm, pts, radius, segs_along=16, segs_ring=10, mat_idx=0):
    p0, p1, p2, p3 = [Vector(p) for p in pts]
    rings = []
    prev_n = None
    for i in range(segs_along + 1):
        t = i / float(segs_along)
        omt = 1.0 - t
        pos = (omt**3) * p0 + 3 * (omt**2) * t * p1 + 3 * omt * (t**2) * p2 + (t**3) * p3
        tang = (
            3 * (omt**2) * (p1 - p0)
            + 6 * omt * t * (p2 - p1)
            + 3 * (t**2) * (p3 - p2)
        ).normalized()
        if prev_n is None:
            ref = Vector((0, 0, 1)) if abs(tang.z) < 0.9 else Vector((1, 0, 0))
            n_vec = tang.cross(ref).normalized()
        else:
            n_vec = (prev_n - tang * prev_n.dot(tang)).normalized()
        prev_n = n_vec
        b_vec = tang.cross(n_vec).normalized()

        ring = []
        for j in range(segs_ring):
            phi = 2.0 * math.pi * j / segs_ring
            ring.append(bm.verts.new(pos + (n_vec * math.cos(phi) + b_vec * math.sin(phi)) * radius))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for j in range(segs_ring):
            j2 = (j + 1) % segs_ring
            f = bm.faces.new((rings[i][j], rings[i][j2], rings[i + 1][j2], rings[i + 1][j]))
            f.material_index = mat_idx


# ---------------------------------------------------------------------------
# Spider Part Builders (Blender space: +X=right, -Y=forward, +Z=up)
# ---------------------------------------------------------------------------

def build_cephalothorax(col, mats):
    mat_list = [
        mats["carbon"], mats["titanium"], mats["anodized"], mats["crimson"],
        mats["chrome"], mats["brass"], mats["rubber"], mats["glass"],
        mats["emissive"], mats["core_glow"],
    ]
    parts = []

    # 1. Sculpted Titanium Structural Subframe
    bm_frame = bmesh.new()
    stations = [
        ( 0.30, 0.14, 0.22, 0.14,  0.09,  0.02, -0.05),
        ( 0.20, 0.26, 0.36, 0.24,  0.12,  0.03, -0.07),
        ( 0.06, 0.34, 0.44, 0.31,  0.15,  0.04, -0.08),
        (-0.10, 0.34, 0.43, 0.30,  0.16,  0.04, -0.08),
        (-0.24, 0.26, 0.34, 0.23,  0.13,  0.03, -0.06),
        (-0.36, 0.17, 0.22, 0.15,  0.10,  0.02, -0.04),
    ]
    profiles = []
    for yb, wt, wm, wb, zt, zm, zb in stations:
        profiles.append([
            (-wt * 0.72, yb, zt),
            ( wt * 0.72, yb, zt),
            ( wm,        yb, zm + 0.02),
            ( wm * 0.96, yb, zm - 0.02),
            ( wb,        yb, zb),
            (-wb,        yb, zb),
            (-wm * 0.96, yb, zm - 0.02),
            (-wm,        yb, zm + 0.02),
        ])
    add_lofted_shell(bm_frame, profiles, closed_u=True, cap_ends=True, mat_idx=2)

    # Ventral capacitor pack & heat-sink fins
    add_box(bm_frame, (0, 0.02, -0.095), (0.34, 0.42, 0.045), mat_idx=1)
    for fi in range(-5, 6):
        add_box(bm_frame, (fi * 0.028, 0.02, -0.122), (0.008, 0.36, 0.016), mat_idx=1)

    # Rear Pedicel Cardan gimbal socket housing (at y_blender = +0.34, z = +0.04)
    add_cyl(bm_frame, (0, 0.27, 0.04), (0, 0.35, 0.04), 0.105, 0.088, segs=22, mat_idx=1)
    add_ring_torus(bm_frame, (0, 0.345, 0.04), (0, 1, 0), 0.082, 0.012, maj_segs=24, min_segs=10, mat_idx=4)

    parts.append(finalize_mesh_obj("Cephalo_Chassis", bm_frame, mat_list, col, bevel_width=0.004))

    # 2. Dorsal Layered Carbon-Fiber Carapace
    bm_armor = bmesh.new()
    hood_stations = [
        ( 0.28, 0.12, 0.16, 0.12, 0.12),
        ( 0.14, 0.24, 0.30, 0.18, 0.15),
        (-0.04, 0.28, 0.34, 0.20, 0.17),
        (-0.22, 0.22, 0.28, 0.17, 0.15),
        (-0.34, 0.13, 0.17, 0.12, 0.11),
    ]
    hood_profiles = []
    for yb, wt, wb, zt, zb in hood_stations:
        hood_profiles.append([
            (-wt * 0.5, yb, zt + 0.015),
            ( wt * 0.5, yb, zt + 0.015),
            ( wb,       yb, zb),
            ( wb * 0.88, yb, zb - 0.03),
            (-wb * 0.88, yb, zb - 0.03),
            (-wb,       yb, zb),
        ])
    add_lofted_shell(bm_armor, hood_profiles, closed_u=True, cap_ends=True, mat_idx=0)

    for side in (-1.0, 1.0):
        flank_stations = [
            ( 0.22, 0.24, 0.35, 0.09, 0.04),
            ( 0.05, 0.28, 0.44, 0.13, 0.05),
            (-0.14, 0.26, 0.41, 0.13, 0.05),
            (-0.28, 0.18, 0.29, 0.10, 0.04),
        ]
        f_prof = []
        for yb, x_in, x_out, z_top, z_bot in flank_stations:
            f_prof.append([
                (side * x_in,  yb, z_top),
                (side * x_out, yb, z_bot + 0.03),
                (side * x_out, yb, z_bot),
                (side * (x_in + 0.03), yb, z_bot - 0.02),
            ])
        add_lofted_shell(bm_armor, f_prof, closed_u=True, cap_ends=True, mat_idx=0)

    # Dorsal titanium rails & hydraulic manifold
    for side in (-1.0, 1.0):
        add_box(bm_armor, (side * 0.10, 0.02, 0.205), (0.026, 0.44, 0.022), mat_idx=1, rot_euler=(-0.03, 0, 0))
        add_cyl(bm_armor, (side * 0.10, 0.22, 0.20), (side * 0.10, -0.18, 0.212), 0.013, 0.013, segs=12, mat_idx=4)
    add_box(bm_armor, (0, 0.06, 0.195), (0.13, 0.24, 0.030), mat_idx=2)
    for i in range(5):
        y_port = 0.14 - i * 0.042
        for side in (-1.0, 1.0):
            add_cyl(bm_armor, (side * 0.042, y_port, 0.205), (side * 0.062, y_port, 0.215), 0.007, 0.007, segs=8, mat_idx=5)

    add_box(bm_armor, (0, -0.14, 0.206), (0.070, 0.016, 0.008), mat_idx=8)
    add_box(bm_armor, (0, 0.22, 0.185), (0.10, 0.014, 0.009), mat_idx=9)

    parts.append(finalize_mesh_obj("Cephalo_Armor", bm_armor, mat_list, col, bevel_width=0.004))

    # 3. 10 Hip Bearing Sockets + 10 Upper Shoulder Clevis Lugs + Braided Hydraulic Lines
    bm_hips = bmesh.new()
    for leg_id, hip_three in LEG_HIPS_THREE:
        side = -1.0 if leg_id.startswith("L") else 1.0
        hp = three_to_blender(hip_three)
        inward = Vector((-side * 0.055, 0.0, 0.015))
        add_cyl(bm_hips, hp + inward, hp + Vector((0, 0, -0.022)), 0.066, 0.060, segs=20, mat_idx=1)
        add_ring_torus(bm_hips, hp + Vector((0, 0, -0.012)), (0, 0, 1), 0.056, 0.006, maj_segs=20, min_segs=8, mat_idx=5)

        # Shoulder hydraulic lug at exact Three.js anchor: hipOffset + (-side * 0.055, +0.135, 0)
        sh_three = (hip_three[0] - side * 0.055, hip_three[1] + 0.135, hip_three[2])
        sh = three_to_blender(sh_three)
        add_cyl(bm_hips, hp + Vector((-side * 0.075, 0.0, 0.055)), sh, 0.022, 0.018, segs=12, mat_idx=2)
        out_dir = Vector((side * 0.9, -hp.y * 0.5, 0.3)).normalized()
        add_clevis_fork(bm_hips, sh, (0, 1, 0), out_dir, gap=0.020, ear_thick=0.007, radius=0.016, reach=0.028, mat_idx=1, pin_mat=4)

        p_man = Vector((side * 0.058, hp.y * 0.55, 0.208))
        p_c1 = Vector((side * 0.16, hp.y * 0.72, 0.225))
        p_c2 = Vector((side * 0.25, hp.y * 0.92, hp.z + 0.11))
        add_bezier_tube(bm_hips, [p_man, p_c1, p_c2, sh + Vector((0, 0, -0.015))], radius=0.0065, segs_along=14, segs_ring=8, mat_idx=6)

    parts.append(finalize_mesh_obj("Cephalo_Hips", bm_hips, mat_list, col, bevel_width=0.002))

    # 4. Multi-Lens Optical Sensor Head & Articulated Chelicerae
    bm_head = bmesh.new()
    # Lofted sculpted sensor head housing + swept aerodynamic visor brow
    head_stations = [
        (-0.34, 0.14, 0.17, 0.135, -0.02),
        (-0.44, 0.14, 0.165, 0.140, -0.015),
        (-0.53, 0.10, 0.13, 0.125,  0.005),
        (-0.56, 0.07, 0.10, 0.105,  0.025),
    ]
    h_prof = []
    for yb, wt, wb, zt, zb in head_stations:
        h_prof.append([
            (-wt * 0.65, yb, zt),
            ( wt * 0.65, yb, zt),
            ( wb,        yb, (zt + zb) * 0.5 + 0.015),
            ( wb * 0.85, yb, zb),
            (-wb * 0.85, yb, zb),
            (-wb,        yb, (zt + zb) * 0.5 + 0.015),
        ])
    add_lofted_shell(bm_head, h_prof, closed_u=True, cap_ends=True, mat_idx=0)

    # Angled chamfered titanium brow crest above eyes
    brow_prof = [
        [(-0.11, -0.37, 0.135), (0.11, -0.37, 0.135), (0.145, -0.37, 0.115), (-0.145, -0.37, 0.115)],
        [(-0.11, -0.50, 0.142), (0.11, -0.50, 0.142), (0.140, -0.50, 0.118), (-0.140, -0.50, 0.118)],
        [(-0.07, -0.57, 0.122), (0.07, -0.57, 0.122), (0.095, -0.57, 0.105), (-0.095, -0.57, 0.105)],
    ]
    add_lofted_shell(bm_head, brow_prof, closed_u=True, cap_ends=True, mat_idx=1)

    def build_optic_pod(center, aim_dir, outer_r, barrel_len):
        c = Vector(center)
        d = Vector(aim_dir).normalized()
        # Outer anodized titanium lens barrel
        add_cyl(bm_head, c - d * barrel_len * 0.65, c + d * barrel_len * 0.35, outer_r, outer_r * 0.95, segs=26, mat_idx=2)
        # Machined brass focus collar
        add_ring_torus(bm_head, c + d * (barrel_len * 0.25), d, outer_r * 0.94, outer_r * 0.07, maj_segs=26, min_segs=8, mat_idx=5)
        # Deep matte black optical baffle cavity (recessed behind iris)
        add_cyl(bm_head, c + d * (barrel_len * 0.02), c + d * (barrel_len * 0.24), outer_r * 0.80, outer_r * 0.80, segs=24, mat_idx=6)
        # Inner stepped aperture ring
        add_ring_torus(bm_head, c + d * (barrel_len * 0.28), d, outer_r * 0.62, outer_r * 0.05, maj_segs=24, min_segs=8, mat_idx=1)
        # Glowing precision iris ring (clearly visible inside glass dome)
        add_ring_torus(bm_head, c + d * (barrel_len * 0.32), d, outer_r * 0.42, outer_r * 0.070, maj_segs=24, min_segs=8, mat_idx=8)
        # Inner dark optical pupil dome
        add_uv_sphere(bm_head, c + d * (barrel_len * 0.27), outer_r * 0.24, u_segs=16, v_segs=10, mat_idx=6)
        # Outer sapphire glass dome lens (placed cleanly in front of iris)
        q_lens = Vector((0, 0, 1)).rotation_difference(d).to_euler()
        add_uv_sphere(
            bm_head,
            c + d * (barrel_len * 0.35),
            outer_r * 0.76,
            u_segs=22,
            v_segs=12,
            mat_idx=7,
            scale=(1.0, 1.0, 0.42),
            rot=q_lens,
        )

    for side in (-1.0, 1.0):
        # 2 Primary Anterior Median Eyes (AME) - cleanly protruding from front sensor bay
        build_optic_pod(
            center=(side * 0.068, -0.558, 0.056),
            aim_dir=(side * 0.14, -1.0, -0.04),
            outer_r=0.048,
            barrel_len=0.062,
        )
        # 2 Secondary Anterior Lateral Eyes (ALE)
        build_optic_pod(
            center=(side * 0.144, -0.505, 0.072),
            aim_dir=(side * 0.48, -0.88, -0.04),
            outer_r=0.028,
            barrel_len=0.046,
        )
        # 2 Posterior Lateral Sensor Pods (PME)
        build_optic_pod(
            center=(side * 0.162, -0.405, 0.098),
            aim_dir=(side * 0.74, -0.66, 0.08),
            outer_r=0.022,
            barrel_len=0.040,
        )

        # Articulated Mechanical Mandibles / Chelicerae
        m_root = Vector((side * 0.062, -0.48, -0.005))
        m_mid = Vector((side * 0.078, -0.565, -0.048))
        m_tip = Vector((side * 0.036, -0.595, -0.095))
        add_cyl(bm_head, m_root - Vector((side * 0.015, 0, 0)), m_root + Vector((side * 0.015, 0, 0)), 0.018, 0.018, segs=12, mat_idx=1)
        add_cyl(bm_head, m_root, m_mid, 0.022, 0.015, segs=10, mat_idx=2)
        add_cyl(bm_head, m_mid, m_tip, 0.014, 0.0035, segs=10, mat_idx=4)
        add_cyl(bm_head, (side * 0.050, -0.43, -0.022), m_mid + Vector((0, 0.008, 0.008)), 0.006, 0.005, segs=8, mat_idx=3)

    parts.append(finalize_mesh_obj("Cephalo_Head", bm_head, mat_list, col, bevel_width=0.002))

    return join_objects(parts, "Cephalothorax", col)


def build_abdomen(col, mats):
    mat_list = [
        mats["carbon"], mats["titanium"], mats["anodized"], mats["crimson"],
        mats["chrome"], mats["brass"], mats["rubber"], mats["glass"],
        mats["emissive"], mats["core_glow"],
    ]
    parts = []

    # 1. Cardan Universal Joint + Ribbed Bellows
    bm_waist = bmesh.new()
    add_cyl(bm_waist, (0, -0.02, 0), (0, 0.06, 0), 0.046, 0.052, segs=18, mat_idx=4)
    add_cyl(bm_waist, (-0.055, 0.0, 0), (0.055, 0.0, 0), 0.016, 0.016, segs=12, mat_idx=5)
    add_cyl(bm_waist, (0, 0.0, -0.050), (0, 0.0, 0.050), 0.016, 0.016, segs=12, mat_idx=5)
    for bi in range(4):
        yb = 0.028 + bi * 0.022
        add_ring_torus(bm_waist, (0, yb, 0), (0, 1, 0), 0.064, 0.013, maj_segs=20, min_segs=10, mat_idx=6)
    for side in (-1.0, 1.0):
        add_cyl(bm_waist, (side * 0.070, -0.01, 0.022), (side * 0.110, 0.14, 0.050), 0.012, 0.012, segs=10, mat_idx=3)
        add_cyl(bm_waist, (side * 0.110, 0.14, 0.050), (side * 0.135, 0.21, 0.068), 0.007, 0.007, segs=10, mat_idx=4)
    parts.append(finalize_mesh_obj("Abdomen_Waist", bm_waist, mat_list, col, bevel_width=0.002))

    # 2. Inner Power-Core Frame & Lateral Cooling Slit Louvers
    bm_core = bmesh.new()
    core_stations = [
        (0.10, 0.09, 0.12,  0.07, -0.06),
        (0.24, 0.20, 0.25,  0.14, -0.10),
        (0.44, 0.24, 0.29,  0.16, -0.12),
        (0.66, 0.21, 0.26,  0.14, -0.10),
        (0.84, 0.12, 0.15,  0.08, -0.05),
        (0.95, 0.05, 0.07,  0.04, -0.02),
    ]
    c_prof = []
    for yb, wt, wm, zt, zb in core_stations:
        c_prof.append([
            (-wt * 0.65, yb, zt),
            ( wt * 0.65, yb, zt),
            ( wm,        yb, (zt + zb) * 0.5 + 0.02),
            ( wm * 0.80, yb, zb + 0.02),
            ( wt * 0.50, yb, zb),
            (-wt * 0.50, yb, zb),
            (-wm * 0.80, yb, zb + 0.02),
            (-wm,        yb, (zt + zb) * 0.5 + 0.02),
        ])
    add_lofted_shell(bm_core, c_prof, closed_u=True, cap_ends=True, mat_idx=2)

    for fi in range(-4, 5):
        add_box(bm_core, (fi * 0.030, 0.48, -0.118), (0.008, 0.40, 0.022), mat_idx=1)

    for side in (-1.0, 1.0):
        for vi in range(4):
            yv = 0.29 + vi * 0.115
            w_scale = 1.0 - abs(vi - 1.5) * 0.10
            add_box(bm_core, (side * 0.258 * w_scale, yv, 0.015), (0.035, 0.068, 0.026), mat_idx=9, rot_euler=(0, 0, side * 0.18))
            add_box(bm_core, (side * 0.275 * w_scale, yv, 0.015), (0.008, 0.074, 0.006), mat_idx=1, rot_euler=(0, 0, side * 0.18))

    add_cyl(bm_core, (0, 0.90, 0.01), (0, 1.00, 0.005), 0.060, 0.038, segs=18, mat_idx=1)
    add_ring_torus(bm_core, (0, 0.985, 0.006), (0, 1, 0), 0.038, 0.007, maj_segs=18, min_segs=8, mat_idx=8)
    add_cyl(bm_core, (0, 0.96, 0.006), (0, 1.015, 0.006), 0.022, 0.016, segs=14, mat_idx=6)

    parts.append(finalize_mesh_obj("Abdomen_Core", bm_core, mat_list, col, bevel_width=0.003))

    # 3. Sleek Overlapping Carbon-Titanium Dorsal Tergite Plates
    bm_plates = bmesh.new()
    segments = [
        (0.11, 0.28, 0.20, 0.26, 0.095, 0.145),
        (0.25, 0.44, 0.27, 0.31, 0.145, 0.185),
        (0.41, 0.60, 0.29, 0.31, 0.175, 0.190),
        (0.57, 0.76, 0.26, 0.28, 0.165, 0.155),
        (0.73, 0.91, 0.17, 0.18, 0.125, 0.095),
    ]
    for idx, (y0, y1, w0, w1, z0, z1) in enumerate(segments):
        ym = (y0 + y1) * 0.5
        wm = max(w0, w1) * 1.03
        zm = max(z0, z1) + 0.016
        plate_prof = [
            [(-w0 * 0.55, y0, z0), (w0 * 0.55, y0, z0), (w0, y0, z0 - 0.055), (w0 * 0.85, y0, z0 - 0.085), (-w0 * 0.85, y0, z0 - 0.085), (-w0, y0, z0 - 0.055)],
            [(-wm * 0.58, ym, zm), (wm * 0.58, ym, zm), (wm, ym, zm - 0.065), (wm * 0.85, ym, zm - 0.095), (-wm * 0.85, ym, zm - 0.095), (-wm, ym, zm - 0.065)],
            [(-w1 * 0.55, y1, z1 + 0.012), (w1 * 0.55, y1, z1 + 0.012), (w1, y1, z1 - 0.042), (w1 * 0.85, y1, z1 - 0.070), (-w1 * 0.85, y1, z1 - 0.070), (-w1, y1, z1 - 0.042)],
        ]
        add_lofted_shell(bm_plates, plate_prof, closed_u=True, cap_ends=True, mat_idx=0 if idx % 2 == 0 else 1)

    for side in (-1.0, 1.0):
        add_bezier_tube(
            bm_plates,
            [(side * 0.065, 0.12, 0.105), (side * 0.085, 0.36, 0.205), (side * 0.075, 0.66, 0.185), (side * 0.038, 0.90, 0.085)],
            radius=0.010,
            segs_along=14,
            segs_ring=8,
            mat_idx=4,
        )
        add_bezier_tube(
            bm_plates,
            [(side * 0.085, -0.02, -0.02), (side * 0.165, 0.05, -0.08), (side * 0.21, 0.18, -0.07), (side * 0.17, 0.28, -0.03)],
            radius=0.010,
            segs_along=14,
            segs_ring=8,
            mat_idx=6,
        )

    parts.append(finalize_mesh_obj("Abdomen_Plates", bm_plates, mat_list, col, bevel_width=0.003))
    return join_objects(parts, "Abdomen", col)


def build_coxa_turret(col, mats):
    mat_list = [mats["carbon"], mats["titanium"], mats["anodized"], mats["chrome"], mats["brass"], mats["emissive"]]
    bm = bmesh.new()

    add_cyl(bm, (0, 0, -0.042), (0, 0, 0.044), 0.052, 0.048, segs=22, mat_idx=2)
    add_ring_torus(bm, (0, 0, 0.036), (0, 0, 1), 0.047, 0.007, maj_segs=22, min_segs=8, mat_idx=1)
    add_cyl(bm, (0, 0, 0.044), (0, 0, 0.058), 0.036, 0.030, segs=18, mat_idx=1)
    add_ring_torus(bm, (0, 0, 0.056), (0, 0, 1), 0.020, 0.0035, maj_segs=18, min_segs=6, mat_idx=5)
    for bi in range(6):
        ang = bi * math.pi / 3.0
        bx, by = math.cos(ang) * 0.028, math.sin(ang) * 0.028
        add_cyl(bm, (bx, by, 0.052), (bx, by, 0.062), 0.004, 0.004, segs=6, mat_idx=3)

    add_clevis_fork(
        bm,
        origin=(0, 0, 0),
        fork_axis=(1, 0, 0),
        forward_dir=(0, -1, 0),
        gap=0.040,
        ear_thick=0.013,
        radius=0.038,
        reach=0.052,
        mat_idx=1,
        pin_mat=3,
    )

    obj = finalize_mesh_obj("CoxaTurret", bm, mat_list, col, bevel_width=0.0018)
    return join_objects([obj], "CoxaTurret", col)


def build_knee_servo(col, mats):
    """Sleek high-torque harmonic drive rotary servo drum (proportionally scaled!)."""
    mat_list = [mats["carbon"], mats["titanium"], mats["anodized"], mats["chrome"], mats["brass"], mats["emissive"]]
    bm = bmesh.new()

    # Main harmonic drive drum along X (width 0.064, radius 0.043)
    add_cyl(bm, (-0.032, 0, 0), (0.032, 0, 0), 0.043, 0.043, segs=24, mat_idx=2)
    for sign in (-1.0, 1.0):
        add_cyl(bm, (sign * 0.030, 0, 0), (sign * 0.040, 0, 0), 0.040, 0.034, segs=22, mat_idx=1)
        add_ring_torus(bm, (sign * 0.031, 0, 0), (1, 0, 0), 0.038, 0.004, maj_segs=22, min_segs=8, mat_idx=4)
        add_cyl(bm, (sign * 0.038, 0, 0), (sign * 0.046, 0, 0), 0.018, 0.016, segs=18, mat_idx=3)
        add_ring_torus(bm, (sign * 0.042, 0, 0), (1, 0, 0), 0.018, 0.0028, maj_segs=20, min_segs=6, mat_idx=5)
        for bi in range(8):
            ang = bi * 2.0 * math.pi / 8.0
            by, bz = math.cos(ang) * 0.031, math.sin(ang) * 0.031
            add_cyl(bm, (sign * 0.035, by, bz), (sign * 0.042, by, bz), 0.0032, 0.0032, segs=6, mat_idx=3)

    add_cyl(bm, (-0.048, 0, 0), (0.048, 0, 0), 0.012, 0.012, segs=14, mat_idx=3)

    obj = finalize_mesh_obj("KneeServo", bm, mat_list, col, bevel_width=0.0014)
    return join_objects([obj], "KneeServo", col)


def build_femur_spar(col, mats):
    mat_list = [mats["carbon"], mats["titanium"], mats["anodized"], mats["chrome"], mats["brass"], mats["rubber"]]
    bm = bmesh.new()
    L = REF_FEMUR_LEN

    add_cyl(bm, (-0.019, 0, 0), (0.019, 0, 0), 0.032, 0.032, segs=18, mat_idx=1)
    add_cyl(bm, (-0.019, 0, L), (0.019, 0, L), 0.032, 0.032, segs=18, mat_idx=1)

    for side in (-1.0, 1.0):
        rail_prof = [
            [(side * 0.013, -0.022, 0.02), (side * 0.024, -0.022, 0.02), (side * 0.024, 0.022, 0.02), (side * 0.013, 0.022, 0.02)],
            [(side * 0.020, -0.038, L * 0.35), (side * 0.034, -0.038, L * 0.35), (side * 0.034, 0.032, L * 0.35), (side * 0.020, 0.032, L * 0.35)],
            [(side * 0.018, -0.035, L * 0.72), (side * 0.032, -0.035, L * 0.72), (side * 0.032, 0.028, L * 0.72), (side * 0.018, 0.028, L * 0.72)],
            [(side * 0.013, -0.022, L - 0.02), (side * 0.024, -0.022, L - 0.02), (side * 0.024, 0.022, L - 0.02), (side * 0.013, 0.022, L - 0.02)],
        ]
        add_lofted_shell(bm, rail_prof, closed_u=True, cap_ends=True, mat_idx=1)

    for ti in range(6):
        z_pos = L * (0.14 + ti * 0.14)
        add_box(bm, (0, 0.0, z_pos), (0.040, 0.028, 0.020), mat_idx=2)
        if ti < 5:
            z_next = L * (0.14 + (ti + 1) * 0.14)
            y_a = -0.020 if ti % 2 == 0 else 0.020
            y_b = 0.020 if ti % 2 == 0 else -0.020
            add_cyl(bm, (0, y_a, z_pos), (0, y_b, z_next), 0.007, 0.007, segs=8, mat_idx=2)

    shroud_prof = [
        [(-0.020, -0.028, 0.08), (0.020, -0.028, 0.08), (0.032, -0.010, 0.08), (-0.032, -0.010, 0.08)],
        [(-0.028, -0.054, L * 0.36), (0.028, -0.054, L * 0.36), (0.040, -0.020, L * 0.36), (-0.040, -0.020, L * 0.36)],
        [(-0.025, -0.050, L * 0.72), (0.025, -0.050, L * 0.72), (0.037, -0.018, L * 0.72), (-0.037, -0.018, L * 0.72)],
        [(-0.018, -0.028, L - 0.08), (0.018, -0.028, L - 0.08), (0.030, -0.010, L - 0.08), (-0.030, -0.010, L - 0.08)],
    ]
    add_lofted_shell(bm, shroud_prof, closed_u=True, cap_ends=True, mat_idx=0)

    add_bezier_tube(
        bm,
        [(0.034, -0.018, 0.10), (0.043, -0.032, L * 0.35), (0.041, -0.028, L * 0.70), (0.032, -0.014, L - 0.10)],
        radius=0.006,
        segs_along=14,
        segs_ring=8,
        mat_idx=5,
    )

    obj = finalize_mesh_obj("FemurSpar", bm, mat_list, col, bevel_width=0.0018)
    return join_objects([obj], "FemurSpar", col)


def build_drive_collar(name, col, mats, lug_dir_y=-1.0, lug_dist=0.056):
    """Unscaled CNC clamp collar + single clevis horn for piston attachments."""
    mat_list = [mats["carbon"], mats["titanium"], mats["anodized"], mats["chrome"], mats["brass"]]
    bm = bmesh.new()

    add_box(bm, (0, 0, 0), (0.076, 0.082, 0.046), mat_idx=2)
    for side in (-1.0, 1.0):
        add_cyl(bm, (side * 0.038, -0.024, 0), (side * 0.043, -0.024, 0), 0.005, 0.005, segs=6, mat_idx=3)
        add_cyl(bm, (side * 0.038,  0.024, 0), (side * 0.043,  0.024, 0), 0.005, 0.005, segs=6, mat_idx=3)

    orig = Vector((0, lug_dir_y * lug_dist, 0.0))
    add_box(bm, (0, lug_dir_y * (lug_dist * 0.5), 0.0), (0.038, lug_dist, 0.032), mat_idx=1)
    add_clevis_fork(
        bm,
        origin=orig,
        fork_axis=(1, 0, 0),
        forward_dir=(0, lug_dir_y, 0),
        gap=0.020,
        ear_thick=0.007,
        radius=0.015,
        reach=0.026,
        mat_idx=1,
        pin_mat=3,
    )

    obj = finalize_mesh_obj(name, bm, mat_list, col, bevel_width=0.0015)
    return join_objects([obj], name, col)


def build_tibia_spar(col, mats):
    mat_list = [mats["carbon"], mats["titanium"], mats["anodized"], mats["chrome"], mats["brass"]]
    bm = bmesh.new()
    L = REF_TIBIA_LEN

    add_cyl(bm, (-0.016, 0, 0), (0.016, 0, 0), 0.028, 0.028, segs=18, mat_idx=1)
    add_cyl(bm, (-0.014, 0, L), (0.014, 0, L), 0.022, 0.022, segs=16, mat_idx=1)

    dorsal_prof = [
        [(-0.016, -0.026, 0.02), (0.016, -0.026, 0.02), (0.020, -0.005, 0.02), (-0.020, -0.005, 0.02)],
        [(-0.020, -0.048, L * 0.25), (0.020, -0.048, L * 0.25), (0.023, -0.022, L * 0.25), (-0.023, -0.022, L * 0.25)],
        [(-0.016, -0.040, L * 0.65), (0.016, -0.040, L * 0.65), (0.019, -0.016, L * 0.65), (-0.019, -0.016, L * 0.65)],
        [(-0.012, -0.020, L - 0.02), (0.012, -0.020, L - 0.02), (0.014, -0.004, L - 0.02), (-0.014, -0.004, L - 0.02)],
    ]
    add_lofted_shell(bm, dorsal_prof, closed_u=True, cap_ends=True, mat_idx=0)

    ventral_prof = [
        [(-0.014, 0.007, 0.02), (0.014, 0.007, 0.02), (0.014, 0.024, 0.02), (-0.014, 0.024, 0.02)],
        [(-0.016, 0.016, L * 0.28), (0.016, 0.016, L * 0.28), (0.016, 0.034, L * 0.28), (-0.016, 0.034, L * 0.28)],
        [(-0.014, 0.010, L * 0.68), (0.014, 0.010, L * 0.68), (0.014, 0.026, L * 0.68), (-0.014, 0.026, L * 0.68)],
        [(-0.010, 0.004, L - 0.02), (0.010, 0.004, L - 0.02), (0.010, 0.018, L - 0.02), (-0.010, 0.018, L - 0.02)],
    ]
    add_lofted_shell(bm, ventral_prof, closed_u=True, cap_ends=True, mat_idx=1)

    for ti in range(7):
        t0 = 0.08 + ti * 0.125
        t1 = t0 + 0.125
        z0 = L * t0
        z1 = L * min(0.94, t1)
        w = 0.013 * (1.0 - 0.25 * t0)
        add_box(bm, (0, 0.0, z0), (w * 2.1, 0.050 * (1.0 - 0.25 * t0), 0.016), mat_idx=2)
        add_cyl(bm, (-w * 1.1, 0, z0), (w * 1.1, 0, z0), 0.0055, 0.0055, segs=10, mat_idx=4)
        if ti < 6:
            y_a = -0.024 if ti % 2 == 0 else 0.020
            y_b = 0.020 if ti % 2 == 0 else -0.024
            add_cyl(bm, (0, y_a, z0), (0, y_b, z1), 0.0068, 0.0068, segs=8, mat_idx=1)

    obj = finalize_mesh_obj("TibiaSpar", bm, mat_list, col, bevel_width=0.0016)
    return join_objects([obj], "TibiaSpar", col)


def build_tarsus_spar(col, mats):
    mat_list = [mats["carbon"], mats["titanium"], mats["anodized"], mats["chrome"], mats["brass"], mats["rubber"]]
    bm = bmesh.new()
    L = REF_TARSUS_LEN

    add_cyl(bm, (-0.013, 0, 0), (0.013, 0, 0), 0.022, 0.022, segs=16, mat_idx=1)
    add_cyl(bm, (0, 0, 0.014), (0, 0, L * 0.62), 0.024, 0.018, segs=16, mat_idx=0)
    add_box(bm, (0, -0.018, L * 0.26), (0.014, 0.014, L * 0.44), mat_idx=1)
    add_cyl(bm, (0, 0, L * 0.58), (0, 0, L * 0.63), 0.027, 0.025, segs=18, mat_idx=2)
    add_cyl(bm, (0, 0, L * 0.63), (0, 0, L * 0.65), 0.022, 0.022, segs=16, mat_idx=4)
    add_cyl(bm, (0, 0, L * 0.62), (0, 0, L * 0.96), 0.010, 0.009, segs=14, mat_idx=3)

    add_helical_spring(
        bm,
        start=(0, 0, L * 0.645),
        end=(0, 0, L * 0.875),
        coil_r=0.019,
        wire_r=0.0038,
        turns=6.0,
        steps_per_turn=14,
        mat_idx=1,
    )
    add_cyl(bm, (0, 0, L * 0.875), (0, 0, L * 0.905), 0.023, 0.016, segs=16, mat_idx=2)

    obj = finalize_mesh_obj("TarsusSpar", bm, mat_list, col, bevel_width=0.0014)
    return join_objects([obj], "TarsusSpar", col)


def build_striker_tip(col, mats):
    mat_list = [mats["titanium"], mats["anodized"], mats["chrome"], mats["rubber"], mats["emissive"]]
    bm = bmesh.new()

    add_uv_sphere(bm, (0, 0, -0.010), 0.020, u_segs=20, v_segs=12, mat_idx=3, scale=(0.95, 0.95, 0.72))
    add_cyl(bm, (0, 0, -0.015), (0, 0, -0.065), 0.022, 0.017, segs=18, mat_idx=1)
    add_ring_torus(bm, (0, 0, -0.035), (0, 0, 1), 0.0215, 0.0032, maj_segs=20, min_segs=8, mat_idx=4)
    add_cyl(bm, (0, 0, -0.065), (0, 0, -0.090), 0.017, 0.012, segs=16, mat_idx=0)

    obj = finalize_mesh_obj("StrikerTip", bm, mat_list, col, bevel_width=0.0012)
    return join_objects([obj], "StrikerTip", col)


def build_actuator_parts(col, mats):
    mat_list = [mats["crimson"], mats["titanium"], mats["anodized"], mats["chrome"], mats["brass"]]

    # 1. ActuatorBarrel (z = 0 .. 0.31)
    bm_bar = bmesh.new()
    add_cyl(bm_bar, (-0.009, 0, 0), (0.009, 0, 0), 0.014, 0.014, segs=16, mat_idx=1)
    add_cyl(bm_bar, (0, 0, 0.012), (0, 0, 0.042), 0.016, 0.020, segs=18, mat_idx=2)
    add_cyl(bm_bar, (0.014, 0, 0.034), (0.025, 0, 0.034), 0.0055, 0.0055, segs=10, mat_idx=4)
    add_cyl(bm_bar, (0, 0, 0.042), (0, 0, 0.285), 0.019, 0.0185, segs=20, mat_idx=0)
    add_cyl(bm_bar, (0, 0, 0.280), (0, 0, 0.310), 0.0215, 0.020, segs=18, mat_idx=4)
    add_ring_torus(bm_bar, (0, 0, 0.308), (0, 0, 1), 0.016, 0.0032, maj_segs=18, min_segs=8, mat_idx=2)
    obj_bar = join_objects([finalize_mesh_obj("ActuatorBarrel", bm_bar, mat_list, col, bevel_width=0.001)], "ActuatorBarrel", col)

    # 2. ActuatorMidSleeve (intermediate telescoping cylinder stage, length = 0.24)
    bm_mid = bmesh.new()
    add_cyl(bm_mid, (0, 0, -0.12), (0, 0, 0.12), 0.014, 0.014, segs=18, mat_idx=1)
    add_cyl(bm_mid, (0, 0, 0.105), (0, 0, 0.128), 0.017, 0.016, segs=18, mat_idx=4)
    obj_mid = join_objects([finalize_mesh_obj("ActuatorMidSleeve", bm_mid, mat_list, col, bevel_width=0.001)], "ActuatorMidSleeve", col)

    # 3. ActuatorRod (z = 0 .. -0.30)
    bm_rod = bmesh.new()
    add_cyl(bm_rod, (-0.008, 0, 0), (0.008, 0, 0), 0.013, 0.013, segs=16, mat_idx=1)
    add_cyl(bm_rod, (0, 0, -0.010), (0, 0, -0.030), 0.013, 0.015, segs=14, mat_idx=4)
    add_cyl(bm_rod, (0, 0, -0.028), (0, 0, -0.300), 0.0095, 0.0095, segs=16, mat_idx=3)
    obj_rod = join_objects([finalize_mesh_obj("ActuatorRod", bm_rod, mat_list, col, bevel_width=0.001)], "ActuatorRod", col)

    return obj_bar, obj_mid, obj_rod


# ---------------------------------------------------------------------------
# EEVEE Studio Verification Render
# ---------------------------------------------------------------------------

def render_verification_shots(export_col, parts_map):
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 800
    scene.view_settings.view_transform = "AgX" if "AgX" in [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"

    # Hide base unposed parts collection from render!
    export_col.hide_render = True

    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = [n for n in world.node_tree.nodes if n.type == "BACKGROUND"][0]
    bg.inputs["Color"].default_value = (0.04, 0.045, 0.06, 1.0)
    bg.inputs["Strength"].default_value = 0.85

    def add_light(name, ltype, loc, rot_deg, energy, size=2.0, color=(1, 1, 1)):
        ld = bpy.data.lights.new(name, type=ltype)
        ld.energy = energy
        ld.color = color
        if ltype == "AREA":
            ld.size = size
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)

    add_light("Key", "AREA", (1.8, -2.6, 2.8), (48, 12, 32), 280, 2.2, (0.98, 0.99, 1.0))
    add_light("Fill", "AREA", (-2.6, -2.0, 1.8), (58, -10, -45), 120, 2.5, (0.78, 0.88, 1.0))
    add_light("Rim", "AREA", (0.0, 2.8, 1.9), (-55, 0, 180), 220, 2.0, (0.92, 0.96, 1.0))

    prev_col = ensure_collection("PreviewAssembly")
    tmp_objs = []

    def inst(part_obj, loc, quat=None, scale=(1, 1, 1)):
        o = bpy.data.objects.new(part_obj.name + "_prev", part_obj.data)
        o.location = loc
        if quat is not None:
            o.rotation_mode = "QUATERNION"
            o.rotation_quaternion = quat
        o.scale = scale
        prev_col.objects.link(o)
        tmp_objs.append(o)
        return o

    body_z = 0.98
    inst(parts_map["Cephalothorax"], (0, 0, body_z))
    inst(parts_map["Abdomen"], (0, 0.34, body_z + 0.04))

    bm_g = bmesh.new()
    bmesh.ops.create_grid(bm_g, x_segments=1, y_segments=1, size=5.0)
    g_obj = finalize_mesh_obj("PreviewFloor", bm_g, [], prev_col, smooth=False, auto_uv=False)
    tmp_objs.append(g_obj)

    tips_three = [
        (-1.85, 0.14, 0.22), (-1.35, 0.14, 0.34), (-0.90, 0.14, 0.42), (-0.50, 0.14, 0.48), (-0.18, 0.14, 0.52),
        ( 0.18, 0.14, 0.52), ( 0.50, 0.14, 0.48), ( 0.90, 0.14, 0.42), ( 1.35, 0.14, 0.34), ( 1.85, 0.14, 0.22),
    ]
    lengths_list = [
        (1.32, 1.35, 1.15), (1.26, 1.28, 1.08), (1.22, 1.24, 1.04), (1.18, 1.20, 1.00), (1.14, 1.16, 0.96),
        (1.14, 1.16, 0.96), (1.18, 1.20, 1.00), (1.22, 1.24, 1.04), (1.26, 1.28, 1.08), (1.32, 1.35, 1.15),
    ]
    poles_three = [
        (-0.75, 1.35, -0.35), (-0.70, 1.40, -0.15), (-0.60, 1.45, 0.05), (-0.48, 1.48, 0.22), (-0.32, 1.45, 0.35),
        ( 0.32, 1.45,  0.35), ( 0.48, 1.48,  0.22), ( 0.60, 1.45, 0.05), ( 0.70, 1.40, -0.15), ( 0.75, 1.35, -0.35),
    ]

    def frame_quat_consistent(pA, pB, pole_vec):
        """
        Builds quaternion in Blender space where:
          - local +Z = normalize(pB - pA) (bone length axis)
          - local -Y = dorsal direction (guaranteed dot(-Y, pole_vec) > 0!)
          - local +X = hinge axle perpendicular to bending plane
        """
        z_ax = (pB - pA).normalized()
        # Start with y_bl = -dorsal (pointing ventral, away from pole)
        x_ax = z_ax.cross(pole_vec).normalized()
        if x_ax.length < 1e-4:
            x_ax = Vector((1, 0, 0))
        y_ax = z_ax.cross(x_ax).normalized()
        # Ensure dorsal (-y_ax) aligns with +pole_vec!
        if (-y_ax).dot(pole_vec) < 0:
            x_ax = -x_ax
            y_ax = -y_ax
        m = Matrix((x_ax, y_ax, z_ax)).transposed().to_3x3()
        return m.to_quaternion()

    for idx, (leg_id, hip_three) in enumerate(LEG_HIPS_THREE):
        side = -1.0 if leg_id.startswith("L") else 1.0
        p0 = three_to_blender(hip_three) + Vector((0, 0, body_z))
        p3 = three_to_blender(tips_three[idx])
        pole = three_to_blender(poles_three[idx]).normalized()
        l0, l1, l2 = lengths_list[idx]

        chord = p3 - p0
        dir_n = chord.normalized()
        plane_n = dir_n.cross(pole).normalized()
        plane_up = plane_n.cross(dir_n).normalized()
        if plane_up.dot(pole) < 0:
            plane_up = -plane_up

        # Elevated arched knee1 via FABRIK-like upward apex
        # Blend chord + upward-outward pole so knee1 always rises high above hip
        apex_dir = (Vector((dir_n.x * 0.45, dir_n.y * 0.45, 0.0)) + pole * 1.15).normalized()
        p1 = p0 + apex_dir * l0

        # Exact 2-bone triangle solution for p2 arched ABOVE chord p1->p3 (toward +pole!)
        v13 = p3 - p1
        d13 = min(l1 + l2 - 0.02, max(abs(l1 - l2) + 0.02, v13.length))
        dir13 = v13.normalized()
        cos_a = max(-0.99, min(0.99, (l1 * l1 + d13 * d13 - l2 * l2) / (2.0 * l1 * d13)))
        sin_a = math.sqrt(max(0.0, 1.0 - cos_a * cos_a))
        # Perpendicular in bending plane pointing toward +pole
        out13 = (pole - dir13 * pole.dot(dir13)).normalized()
        p2 = p1 + (dir13 * cos_a + out13 * sin_a) * l1

        # Coxa yaw
        horiz = Vector((p1.x - p0.x, p1.y - p0.y, 0.0)).normalized()
        coxa_q = Vector((0, -1, 0)).rotation_difference(horiz)
        inst(parts_map["CoxaTurret"], p0, coxa_q)

        qf = frame_quat_consistent(p0, p1, pole)
        inst(parts_map["FemurSpar"], p0, qf, (1, 1, l0 / REF_FEMUR_LEN))
        inst(parts_map["FemurDorsalCollar"], p0.lerp(p1, 0.44), qf)
        inst(parts_map["FemurVentralCollar"], p0.lerp(p1, 0.68), qf)
        inst(parts_map["KneeServo"], p1, qf)

        qt = frame_quat_consistent(p1, p2, pole)
        inst(parts_map["TibiaSpar"], p1, qt, (1, 1, l1 / REF_TIBIA_LEN))
        inst(parts_map["TibiaCollar"], p1.lerp(p2, 0.26), qt)
        inst(parts_map["KneeServo"], p2, qt)

        qr = frame_quat_consistent(p2, p3, pole)
        inst(parts_map["TarsusSpar"], p2, qr, (1, 1, l2 / REF_TARSUS_LEN))
        inst(parts_map["StrikerTip"], p3, qr)

        # Actuator 1: shoulder -> femur dorsal collar (-Y_local)
        sh = three_to_blender((hip_three[0] - side * 0.055, hip_three[1] + 0.135, hip_three[2])) + Vector((0, 0, body_z))
        dorsal_f = (qf @ Vector((0, -1, 0))).normalized()
        fem_lug = p0.lerp(p1, 0.44) + dorsal_f * 0.056
        q_a1 = Vector((0, 0, 1)).rotation_difference((fem_lug - sh).normalized())
        inst(parts_map["ActuatorBarrel"], sh, q_a1)
        inst(parts_map["ActuatorMidSleeve"], sh.lerp(fem_lug, 0.5), q_a1)
        inst(parts_map["ActuatorRod"], fem_lug, q_a1)

        # Actuator 2: femur ventral collar (+Y_local) -> tibia ventral collar (+Y_local)
        ventral_f = (qf @ Vector((0, 1, 0))).normalized()
        ventral_t = (qt @ Vector((0, 1, 0))).normalized()
        f_base = p0.lerp(p1, 0.68) + ventral_f * 0.056
        t_horn = p1.lerp(p2, 0.26) + ventral_t * 0.056
        q_a2 = Vector((0, 0, 1)).rotation_difference((t_horn - f_base).normalized())
        inst(parts_map["ActuatorBarrel"], f_base, q_a2)
        inst(parts_map["ActuatorMidSleeve"], f_base.lerp(t_horn, 0.5), q_a2)
        inst(parts_map["ActuatorRod"], t_horn, q_a2)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 48
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    prev_col.objects.link(cam_obj)
    scene.camera = cam_obj

    shots = [
        ("front_3q.png", (2.2, -3.6, 2.35), (0, -0.05, 0.72)),
        ("side.png", (3.6, 0.05, 1.15), (0, 0.15, 0.78)),
        ("head_closeup.png", (0.42, -1.28, 1.15), (0, -0.38, 0.96)),
    ]
    for fname, cloc, ctarget in shots:
        cam_obj.location = cloc
        direction = Vector(ctarget) - Vector(cloc)
        cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(PREVIEW_DIR, fname)
        bpy.ops.render.render(write_still=True)

    for o in tmp_objs + [cam_obj]:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.collections.remove(prev_col)


def main():
    do_render = "--render" in sys.argv
    clear_scene()
    mats = build_materials()
    export_col = ensure_collection("RoboSpider_Parts")

    parts = {
        "Cephalothorax": build_cephalothorax(export_col, mats),
        "Abdomen": build_abdomen(export_col, mats),
        "CoxaTurret": build_coxa_turret(export_col, mats),
        "FemurSpar": build_femur_spar(export_col, mats),
        "FemurDorsalCollar": build_drive_collar("FemurDorsalCollar", export_col, mats, lug_dir_y=-1.0, lug_dist=0.056),
        "FemurVentralCollar": build_drive_collar("FemurVentralCollar", export_col, mats, lug_dir_y=1.0, lug_dist=0.056),
        "KneeServo": build_knee_servo(export_col, mats),
        "TibiaSpar": build_tibia_spar(export_col, mats),
        "TibiaCollar": build_drive_collar("TibiaCollar", export_col, mats, lug_dir_y=1.0, lug_dist=0.056),
        "TarsusSpar": build_tarsus_spar(export_col, mats),
        "StrikerTip": build_striker_tip(export_col, mats),
    }
    bar, mid, rod = build_actuator_parts(export_col, mats)
    parts["ActuatorBarrel"] = bar
    parts["ActuatorMidSleeve"] = mid
    parts["ActuatorRod"] = rod

    os.makedirs(os.path.dirname(GLB_OUT_PATH), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in parts.values():
        obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT_PATH,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )
    print(f"EXPORTED GLB: {GLB_OUT_PATH}")

    if do_render:
        render_verification_shots(export_col, parts)
        print(f"RENDERED PREVIEWS TO: {PREVIEW_DIR}")


if __name__ == "__main__":
    main()
