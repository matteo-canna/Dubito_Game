"""
Headless Blender 4.5 LTS asset generator for Liar's Bar 3D Demo.
Generates editable .blend files in blender/sources/ and optimized .glb files in client/public/models/:
  - Props: revolver, whiskey_glass, ashtray, whiskey_bottle, cage_lamp
  - Organic sculpted Characters (modular TorsoMesh / HeadMesh / JawMesh): scubby, foxy, bristle, toar

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python blender/generate_assets.py
"""

import os
import math
import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCES_DIR = os.path.join(ROOT, "blender", "sources")
MODELS_DIR = os.path.join(ROOT, "client", "public", "models")

os.makedirs(SOURCES_DIR, exist_ok=True)
os.makedirs(MODELS_DIR, exist_ok=True)


def clear_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat)


def make_pbr_mat(name, base_color, roughness=0.5, metallic=0.0, alpha=1.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def shade_smooth(obj):
    if obj.type != "MESH":
        return
    for poly in obj.data.polygons:
        poly.use_smooth = True


def add_subsurf(obj, levels=2):
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    shade_smooth(obj)


def add_bevel(obj, width=0.008, segments=2):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    shade_smooth(obj)


def join_objects(objs, final_name, origin=(0, 0, 0)):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    for o in objs:
        bpy.context.view_layer.objects.active = o
        for mod in list(o.modifiers):
            try:
                bpy.ops.object.modifier_apply(modifier=mod.name)
            except Exception:
                pass
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = final_name
    # Set pivot cleanly to desired origin
    bpy.context.scene.cursor.location = origin
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    joined.location = (0, 0, 0)
    shade_smooth(joined)
    return joined


def export_asset(name):
    blend_path = os.path.join(SOURCES_DIR, f"{name}.blend")
    glb_path = os.path.join(MODELS_DIR, f"{name}.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )
    print(f"[Blender] Exported {glb_path}")


# ─────────────────────────────────────────────────────────────
# PROPS
# ─────────────────────────────────────────────────────────────

def build_revolver():
    clear_scene()
    gun_metal = make_pbr_mat("GunMetal", (0.14, 0.16, 0.20), roughness=0.25, metallic=0.94)
    dark_steel = make_pbr_mat("DarkSteel", (0.06, 0.07, 0.09), roughness=0.35, metallic=0.90)
    wood_grip = make_pbr_mat("WalnutGrip", (0.24, 0.11, 0.05), roughness=0.52, metallic=0.05)
    brass = make_pbr_mat("BrassSight", (0.76, 0.56, 0.20), roughness=0.24, metallic=0.95)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.0, 0.0))
    frame = bpy.context.active_object
    frame.name = "Frame"
    frame.scale = (0.022, 0.068, 0.036)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(frame, 0.004, 2)
    frame.data.materials.append(gun_metal)

    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.014, depth=0.21, location=(0, -0.155, 0.018), rotation=(math.pi / 2, 0, 0))
    barrel = bpy.context.active_object
    barrel.name = "Barrel"
    barrel.data.materials.append(gun_metal)
    shade_smooth(barrel)

    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.006, depth=0.14, location=(0, -0.125, -0.002), rotation=(math.pi / 2, 0, 0))
    rod = bpy.context.active_object
    rod.name = "EjectorRod"
    rod.data.materials.append(dark_steel)
    shade_smooth(rod)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.245, 0.036))
    sight = bpy.context.active_object
    sight.name = "FrontSight"
    sight.scale = (0.004, 0.014, 0.01)
    bpy.ops.object.transform_apply(scale=True)
    sight.data.materials.append(brass)

    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.031, depth=0.064, location=(0, -0.015, 0.012), rotation=(math.pi / 2, 0, 0))
    cyl = bpy.context.active_object
    cyl.name = "Cylinder"
    cyl.data.materials.append(dark_steel)
    shade_smooth(cyl)

    bpy.ops.mesh.primitive_torus_add(major_radius=0.024, minor_radius=0.0045, location=(0, 0.015, -0.035), rotation=(0, math.pi / 2, 0))
    guard = bpy.context.active_object
    guard.name = "TriggerGuard"
    guard.data.materials.append(dark_steel)
    shade_smooth(guard)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.062, 0.026), rotation=(-0.45, 0, 0))
    hammer = bpy.context.active_object
    hammer.name = "Hammer"
    hammer.scale = (0.009, 0.018, 0.024)
    bpy.ops.object.transform_apply(scale=True)
    hammer.data.materials.append(dark_steel)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.072, -0.072), rotation=(-0.38, 0, 0))
    grip = bpy.context.active_object
    grip.name = "Grip"
    grip.scale = (0.021, 0.032, 0.068)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(grip, 0.006, 3)
    grip.data.materials.append(wood_grip)

    export_asset("revolver")


def build_whiskey_glass():
    clear_scene()
    glass_mat = make_pbr_mat("CrystalGlass", (0.92, 0.90, 0.86), roughness=0.07, metallic=0.06, alpha=0.38)
    whiskey_mat = make_pbr_mat("AmberWhiskey", (0.68, 0.28, 0.04), roughness=0.12, metallic=0.0, alpha=0.88)
    ice_mat = make_pbr_mat("IceCube", (0.86, 0.94, 0.99), roughness=0.16, metallic=0.0, alpha=0.72)

    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.043, depth=0.095, location=(0, 0, 0.0475))
    glass = bpy.context.active_object
    glass.name = "GlassBody"
    solid = glass.modifiers.new("Solidify", "SOLIDIFY")
    solid.thickness = 0.004
    glass.data.materials.append(glass_mat)
    shade_smooth(glass)

    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.037, depth=0.042, location=(0, 0, 0.032))
    liquid = bpy.context.active_object
    liquid.name = "WhiskeyLiquid"
    liquid.data.materials.append(whiskey_mat)
    shade_smooth(liquid)

    bpy.ops.mesh.primitive_cube_add(size=0.025, location=(0.006, -0.004, 0.046), rotation=(0.3, 0.5, 0.2))
    ice = bpy.context.active_object
    ice.name = "IceCube"
    add_bevel(ice, 0.003, 2)
    ice.data.materials.append(ice_mat)

    export_asset("whiskey_glass")


def build_whiskey_bottle():
    clear_scene()
    amber_glass = make_pbr_mat("BottleGlass", (0.34, 0.14, 0.03), roughness=0.1, metallic=0.08, alpha=0.92)
    label_mat = make_pbr_mat("BottleLabel", (0.84, 0.74, 0.54), roughness=0.75, metallic=0.02)
    cork_mat = make_pbr_mat("Cork", (0.52, 0.36, 0.20), roughness=0.9, metallic=0.0)
    gold_foil = make_pbr_mat("GoldFoil", (0.78, 0.58, 0.22), roughness=0.28, metallic=0.9)

    # Square-shouldered bourbon bottle
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.095))
    body = bpy.context.active_object
    body.scale = (0.048, 0.048, 0.095)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(body, 0.012, 3)
    body.data.materials.append(amber_glass)

    # Tapered neck
    bpy.ops.mesh.primitive_cone_add(vertices=18, radius1=0.045, radius2=0.018, depth=0.065, location=(0, 0, 0.215))
    shoulder = bpy.context.active_object
    shoulder.data.materials.append(amber_glass)
    shade_smooth(shoulder)

    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.017, depth=0.06, location=(0, 0, 0.27))
    neck = bpy.context.active_object
    neck.data.materials.append(amber_glass)
    shade_smooth(neck)

    # Gold neck band + cork stopper
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.019, depth=0.024, location=(0, 0, 0.285))
    foil = bpy.context.active_object
    foil.data.materials.append(gold_foil)
    shade_smooth(foil)

    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.016, depth=0.024, location=(0, 0, 0.308))
    cork = bpy.context.active_object
    cork.data.materials.append(cork_mat)
    shade_smooth(cork)

    # Front vintage bourbon label
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.049, 0.10))
    label = bpy.context.active_object
    label.scale = (0.036, 0.002, 0.052)
    bpy.ops.object.transform_apply(scale=True)
    label.data.materials.append(label_mat)

    export_asset("whiskey_bottle")


def build_ashtray():
    clear_scene()
    brass = make_pbr_mat("AgedBrass", (0.55, 0.41, 0.18), roughness=0.30, metallic=0.90)
    ash_mat = make_pbr_mat("Ash", (0.20, 0.19, 0.18), roughness=0.95, metallic=0.0)
    paper = make_pbr_mat("CigPaper", (0.92, 0.89, 0.82), roughness=0.85, metallic=0.0)
    filter_mat = make_pbr_mat("CigFilter", (0.72, 0.42, 0.16), roughness=0.8, metallic=0.0)
    ember = make_pbr_mat("CigaretteEmberMat", (0.95, 0.18, 0.04), roughness=0.45, emission=(1.0, 0.2, 0.03), emission_strength=3.0)

    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.088, depth=0.026, location=(0, 0, 0.013))
    dish = bpy.context.active_object
    dish.name = "AshtrayDish"
    dish.data.materials.append(brass)
    shade_smooth(dish)

    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.068, depth=0.008, location=(0, 0, 0.024))
    ash = bpy.context.active_object
    ash.name = "AshBed"
    ash.data.materials.append(ash_mat)

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.0045, depth=0.065, location=(0.032, 0.025, 0.032), rotation=(0.12, math.pi / 2 - 0.18, 0.55))
    cig = bpy.context.active_object
    cig.name = "CigaretteBody"
    cig.data.materials.append(paper)
    shade_smooth(cig)

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.0046, depth=0.02, location=(0.062, 0.042, 0.036), rotation=(0.12, math.pi / 2 - 0.18, 0.55))
    filt = bpy.context.active_object
    filt.name = "CigaretteFilter"
    filt.data.materials.append(filter_mat)
    shade_smooth(filt)

    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.005, location=(0.005, 0.009, 0.029))
    tip = bpy.context.active_object
    tip.name = "CigaretteEmber"
    tip.data.materials.append(ember)

    export_asset("ashtray")


def build_cage_lamp():
    clear_scene()
    enamel_dark = make_pbr_mat("EnamelDark", (0.11, 0.12, 0.11), roughness=0.35, metallic=0.78)
    enamel_inner = make_pbr_mat("EnamelWarm", (0.78, 0.65, 0.42), roughness=0.45, metallic=0.2)
    brass = make_pbr_mat("AgedBrassLamp", (0.58, 0.42, 0.18), roughness=0.32, metallic=0.92)

    # Industrial top dome + cone shade (centered around z=0 at bulb height)
    bpy.ops.mesh.primitive_cone_add(vertices=28, radius1=0.46, radius2=0.14, depth=0.28, location=(0, 0, 0.14))
    shade = bpy.context.active_object
    shade.name = "LampShade"
    solid = shade.modifiers.new("Solidify", "SOLIDIFY")
    solid.thickness = 0.012
    shade.data.materials.append(enamel_dark)
    shade_smooth(shade)

    # Brass socket neck
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.075, depth=0.14, location=(0, 0, 0.30))
    cap = bpy.context.active_object
    cap.data.materials.append(brass)
    shade_smooth(cap)

    # Industrial metal wire cage around bulb
    bpy.ops.mesh.primitive_torus_add(major_radius=0.16, minor_radius=0.007, location=(0, 0, -0.06))
    ring1 = bpy.context.active_object
    ring1.data.materials.append(brass)
    shade_smooth(ring1)

    bpy.ops.mesh.primitive_torus_add(major_radius=0.11, minor_radius=0.006, location=(0, 0, -0.15))
    ring2 = bpy.context.active_object
    ring2.data.materials.append(brass)
    shade_smooth(ring2)

    for i in range(6):
        ang = (i * math.pi * 2) / 6
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=8,
            radius=0.0055,
            depth=0.24,
            location=(math.cos(ang) * 0.14, math.sin(ang) * 0.14, -0.05),
            rotation=(math.sin(ang) * 0.28, -math.cos(ang) * 0.28, 0)
        )
        rib = bpy.context.active_object
        rib.data.materials.append(brass)
        shade_smooth(rib)

    # Inner reflector ring
    bpy.ops.mesh.primitive_torus_add(major_radius=0.455, minor_radius=0.014, location=(0, 0, 0.005))
    rim = bpy.context.active_object
    rim.data.materials.append(enamel_inner)
    shade_smooth(rim)

    export_asset("cage_lamp")


# ─────────────────────────────────────────────────────────────
# ORGANIC SCULPTED CHARACTERS (Blender 4.5 Subsurf + Modular Parts)
# Coordinate convention:
#   Blender (X, Y, Z) -> Three.js (X, Z, -Y)
#   So building facing -Y in Blender faces +Z in Three.js!
#   TorsoMesh origin = (0, 0, 0) at waist (matches bodyPivot)
#   HeadMesh  origin = (0, 0, 0) at head center (matches headGroup)
#   JawMesh   origin = (0, 0, 0) at jaw hinge (matches jawPivot)
# ─────────────────────────────────────────────────────────────

def build_organic_torso(spec, jacket_mat, shirt_mat, accent_mat, fur_mat):
    scale = spec["torso_scale"]
    parts = []

    # Sculpted curved chest & waist (subdivided cube sculpted by proportions)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.34))
    chest = bpy.context.active_object
    chest.scale = (0.24 * scale, 0.165 * scale, 0.31)
    bpy.ops.object.transform_apply(scale=True)
    add_subsurf(chest, 2)
    chest.data.materials.append(jacket_mat)
    parts.append(chest)

    # Broad upper back / trapezius hump
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.22 * scale, location=(0, 0.03, 0.50))
    upper = bpy.context.active_object
    upper.scale = (1.16, 0.82, 0.72)
    bpy.ops.object.transform_apply(scale=True)
    upper.data.materials.append(jacket_mat)
    shade_smooth(upper)
    parts.append(upper)

    # Sculpted rounded shoulders
    for side in (-1, 1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.115 * scale, location=(side * 0.24 * scale, 0.0, 0.56))
        sh = bpy.context.active_object
        sh.scale = (1.05, 0.95, 1.0)
        bpy.ops.object.transform_apply(scale=True)
        sh.data.materials.append(jacket_mat)
        shade_smooth(sh)
        parts.append(sh)

    # Open jacket lapels + shirt V + tie / apron
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.145 * scale, 0.43))
    shirt = bpy.context.active_object
    shirt.scale = (0.095 * scale, 0.04, 0.18)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(shirt, 0.01, 2)
    shirt.data.materials.append(shirt_mat)
    parts.append(shirt)

    if spec["id"] == "bristle":
        # Butcher apron bib across chest
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.165 * scale, 0.33))
        apron = bpy.context.active_object
        apron.scale = (0.17 * scale, 0.025, 0.24)
        bpy.ops.object.transform_apply(scale=True)
        add_bevel(apron, 0.008, 2)
        apron.data.materials.append(accent_mat)
        parts.append(apron)
    else:
        # Tie or scarf
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.165 * scale, 0.40))
        tie = bpy.context.active_object
        tie.scale = (0.028, 0.018, 0.16)
        bpy.ops.object.transform_apply(scale=True)
        add_bevel(tie, 0.006, 2)
        tie.data.materials.append(accent_mat)
        parts.append(tie)

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(side * 0.095 * scale, -0.155 * scale, 0.45), rotation=(0, side * 0.24, 0))
        lapel = bpy.context.active_object
        lapel.scale = (0.048, 0.026, 0.16)
        bpy.ops.object.transform_apply(scale=True)
        add_bevel(lapel, 0.008, 2)
        lapel.data.materials.append(jacket_mat)
        parts.append(lapel)

    # Raised noir jacket collar wrapping around neck
    bpy.ops.mesh.primitive_torus_add(major_radius=0.135 * scale, minor_radius=0.032, location=(0, 0.01, 0.62))
    collar = bpy.context.active_object
    collar.scale = (1.05, 0.95, 1.35)
    bpy.ops.object.transform_apply(scale=True)
    collar.data.materials.append(accent_mat if spec["id"] == "scubby" else jacket_mat)
    shade_smooth(collar)
    parts.append(collar)

    # Furry chest tuft peeking at V-neck
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.065, location=(0, -0.13 * scale, 0.59))
    tuft = bpy.context.active_object
    tuft.data.materials.append(fur_mat)
    shade_smooth(tuft)
    parts.append(tuft)

    return join_objects(parts, "TorsoMesh", origin=(0, 0, 0))


def build_character(spec):
    clear_scene()
    fur_mat = make_pbr_mat("FurMat", spec["fur"], roughness=0.86, metallic=0.02)
    fur_dark = make_pbr_mat("FurDarkMat", tuple(max(0.02, c * 0.55) for c in spec["fur"]), roughness=0.88, metallic=0.02)
    snout_mat = make_pbr_mat("SnoutMat", spec["snout"], roughness=0.78, metallic=0.03)
    jacket_mat = make_pbr_mat("JacketMat", spec["jacket"], roughness=0.58, metallic=0.14)
    shirt_mat = make_pbr_mat("ShirtMat", (0.82, 0.77, 0.69), roughness=0.85, metallic=0.02)
    accent_mat = make_pbr_mat("AccentMat", spec["accent"], roughness=0.48, metallic=0.22)
    dark_mat = make_pbr_mat("DarkDetailMat", (0.05, 0.04, 0.04), roughness=0.28, metallic=0.18)
    horn_mat = make_pbr_mat("HornMat", (0.86, 0.80, 0.68), roughness=0.38, metallic=0.05)
    brass_mat = make_pbr_mat("BrassRingMat", (0.82, 0.58, 0.18), roughness=0.22, metallic=0.94)

    # 1. TORSO
    build_organic_torso(spec, jacket_mat, shirt_mat, accent_mat, fur_mat)

    # 2. ORGANIC SCULPTED HEAD (centered at (0,0,0), facing -Y in Blender -> +Z in Three.js!)
    head_parts = []
    cid = spec["id"]

    # Base cranium with Subsurf organic curvature
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.01, 0.02))
    cran = bpy.context.active_object
    if cid == "toar":
        cran.scale = (0.175, 0.165, 0.17)
    elif cid == "foxy":
        cran.scale = (0.155, 0.155, 0.155)
    elif cid == "bristle":
        cran.scale = (0.175, 0.16, 0.165)
    else:
        cran.scale = (0.155, 0.165, 0.16)
    bpy.ops.object.transform_apply(scale=True)
    add_subsurf(cran, 2)
    cran.data.materials.append(fur_mat)
    head_parts.append(cran)

    # Sculpted fur cheek tufts / cheekbones
    for side in (-1, 1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.092, location=(side * 0.125, -0.055, -0.03))
        cheek = bpy.context.active_object
        cheek.scale = (1.15 if cid == "foxy" else 1.0, 0.9, 0.82)
        bpy.ops.object.transform_apply(scale=True)
        cheek.data.materials.append(snout_mat if cid == "foxy" else fur_mat)
        shade_smooth(cheek)
        head_parts.append(cheek)

    # Deep recessed noir eye sockets
    for side in (-1, 1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=10, radius=0.048, location=(side * 0.076, -0.138, 0.036))
        sock = bpy.context.active_object
        sock.data.materials.append(dark_mat)
        shade_smooth(sock)
        head_parts.append(sock)

    # Species-specific organic snout, nose & ears/horns
    if cid == "foxy":
        # Sleek tapered fox muzzle
        bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=0.082, radius2=0.026, depth=0.22, location=(0, -0.21, -0.022), rotation=(math.pi / 2, 0, 0))
        muzzle = bpy.context.active_object
        add_subsurf(muzzle, 1)
        muzzle.data.materials.append(snout_mat)
        head_parts.append(muzzle)

        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.025, location=(0, -0.325, -0.015))
        nose = bpy.context.active_object
        nose.data.materials.append(dark_mat)
        shade_smooth(nose)
        head_parts.append(nose)

        # Tall sculpted fox ears with dark tips + inner pink/light ear
        for side in (-1, 1):
            bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.074, radius2=0.012, depth=0.26, location=(side * 0.115, 0.01, 0.22), rotation=(0.12, side * 0.22, 0))
            ear = bpy.context.active_object
            ear.scale = (0.85, 0.55, 1.0)
            bpy.ops.object.transform_apply(scale=True)
            ear.data.materials.append(fur_mat)
            shade_smooth(ear)
            head_parts.append(ear)

            bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.036, radius2=0.008, depth=0.10, location=(side * 0.135, 0.005, 0.305), rotation=(0.12, side * 0.22, 0))
            tip = bpy.context.active_object
            tip.data.materials.append(dark_mat)
            shade_smooth(tip)
            head_parts.append(tip)

    elif cid == "bristle":
        # Sculpted boar/pig flat snout with flared rim + nostrils + tusks!
        bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.084, depth=0.12, location=(0, -0.195, -0.022), rotation=(math.pi / 2, 0, 0))
        snout = bpy.context.active_object
        add_bevel(snout, 0.016, 2)
        snout.data.materials.append(snout_mat)
        head_parts.append(snout)

        for side in (-1, 1):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.02, location=(side * 0.032, -0.258, -0.022))
            nost = bpy.context.active_object
            nost.scale = (0.85, 0.6, 1.15)
            bpy.ops.object.transform_apply(scale=True)
            nost.data.materials.append(dark_mat)
            head_parts.append(nost)

            # Droopy heavy pig ears
            bpy.ops.mesh.primitive_cube_add(size=1, location=(side * 0.185, -0.03, 0.105), rotation=(-0.35, side * 0.52, side * 0.15))
            ear = bpy.context.active_object
            ear.scale = (0.068, 0.045, 0.022)
            bpy.ops.object.transform_apply(scale=True)
            add_subsurf(ear, 2)
            ear.data.materials.append(fur_mat)
            head_parts.append(ear)

    elif cid == "toar":
        # Massive bull muzzle + curved multi-segment horns + brass septum ring
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.185, -0.035))
        snout = bpy.context.active_object
        snout.scale = (0.115, 0.09, 0.072)
        bpy.ops.object.transform_apply(scale=True)
        add_subsurf(snout, 2)
        snout.data.materials.append(snout_mat)
        head_parts.append(snout)

        bpy.ops.mesh.primitive_torus_add(major_radius=0.036, minor_radius=0.0085, location=(0, -0.275, -0.072), rotation=(math.pi / 2, 0, 0))
        ring = bpy.context.active_object
        ring.data.materials.append(brass_mat)
        shade_smooth(ring)
        head_parts.append(ring)

        # Curved 2-segment horns sweeping outward then forward-upward
        for side in (-1, 1):
            bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=0.048, radius2=0.032, depth=0.16, location=(side * 0.21, -0.01, 0.12), rotation=(0.1, side * 1.15, 0))
            h1 = bpy.context.active_object
            h1.data.materials.append(horn_mat)
            shade_smooth(h1)
            head_parts.append(h1)

            bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=0.032, radius2=0.008, depth=0.17, location=(side * 0.30, -0.06, 0.20), rotation=(-0.45, side * 0.32, 0))
            h2 = bpy.context.active_object
            h2.data.materials.append(horn_mat)
            shade_smooth(h2)
            head_parts.append(h2)

    else:
        # Scubby: rugged watchdog snout, wet black nose, floppy leather-dark ears
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.195, -0.025))
        snout = bpy.context.active_object
        snout.scale = (0.08, 0.10, 0.056)
        bpy.ops.object.transform_apply(scale=True)
        add_subsurf(snout, 2)
        snout.data.materials.append(snout_mat)
        head_parts.append(snout)

        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=10, radius=0.034, location=(0, -0.295, 0.004))
        nose = bpy.context.active_object
        nose.scale = (1.15, 0.85, 0.85)
        bpy.ops.object.transform_apply(scale=True)
        nose.data.materials.append(dark_mat)
        shade_smooth(nose)
        head_parts.append(nose)

        for side in (-1, 1):
            bpy.ops.mesh.primitive_cube_add(size=1, location=(side * 0.185, 0.01, 0.015), rotation=(0.08, side * -0.28, 0))
            ear = bpy.context.active_object
            ear.scale = (0.034, 0.052, 0.115)
            bpy.ops.object.transform_apply(scale=True)
            add_subsurf(ear, 2)
            ear.data.materials.append(fur_dark)
            head_parts.append(ear)

    join_objects(head_parts, "HeadMesh", origin=(0, 0, 0))

    # 3. SCULPTED ARTICULATED JAW (pivots at (0,0,0) -> mounted in jawPivot!)
    jaw_parts = []
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.085, -0.012))
    jaw = bpy.context.active_object
    jaw.scale = (0.072 if cid != "toar" else 0.095, 0.085, 0.028)
    bpy.ops.object.transform_apply(scale=True)
    add_subsurf(jaw, 2)
    jaw.data.materials.append(snout_mat)
    jaw_parts.append(jaw)

    if cid == "bristle":
        # Two curved boar tusks poking up from jaw!
        for side in (-1, 1):
            bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.012, radius2=0.003, depth=0.055, location=(side * 0.062, -0.14, 0.02), rotation=(-0.25, side * -0.25, 0))
            tusk = bpy.context.active_object
            tusk.data.materials.append(horn_mat)
            shade_smooth(tusk)
            jaw_parts.append(tusk)

    join_objects(jaw_parts, "JawMesh", origin=(0, 0, 0))

    export_asset(cid)


CHARACTER_SPECS = [
    {
        "id": "scubby",
        "torso_scale": 1.02,
        "fur": (0.42, 0.29, 0.18),
        "snout": (0.64, 0.50, 0.35),
        "jacket": (0.10, 0.11, 0.13),
        "accent": (0.48, 0.07, 0.07),
    },
    {
        "id": "foxy",
        "torso_scale": 0.88,
        "fur": (0.58, 0.18, 0.08),
        "snout": (0.85, 0.74, 0.62),
        "jacket": (0.08, 0.06, 0.11),
        "accent": (0.36, 0.08, 0.52),
    },
    {
        "id": "bristle",
        "torso_scale": 1.16,
        "fur": (0.76, 0.50, 0.46),
        "snout": (0.82, 0.58, 0.54),
        "jacket": (0.16, 0.12, 0.11),
        "accent": (0.34, 0.08, 0.08),
    },
    {
        "id": "toar",
        "torso_scale": 1.22,
        "fur": (0.14, 0.11, 0.10),
        "snout": (0.26, 0.21, 0.18),
        "jacket": (0.20, 0.06, 0.08),
        "accent": (0.72, 0.38, 0.06),
    },
]


def build_dice_cup():
    clear_scene()
    leather = make_pbr_mat("CupLeather", (0.20, 0.09, 0.06), roughness=0.58, metallic=0.06)
    felt_inner = make_pbr_mat("CupFeltInner", (0.09, 0.22, 0.14), roughness=0.95, metallic=0.0)
    brass = make_pbr_mat("CupBrassRim", (0.68, 0.50, 0.18), roughness=0.28, metallic=0.92)

    # Inverted leather dice shaker cup sitting upside-down on the table (z=0 at rim, z=0.145 at top)
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.072, radius2=0.056, depth=0.145, location=(0, 0, 0.0725))
    cup = bpy.context.active_object
    cup.name = "DiceCupBody"
    solid = cup.modifiers.new("Solidify", "SOLIDIFY")
    solid.thickness = 0.006
    cup.data.materials.append(leather)
    shade_smooth(cup)

    # Brass decorative rings near rim & base
    bpy.ops.mesh.primitive_torus_add(major_radius=0.073, minor_radius=0.0045, location=(0, 0, 0.012))
    rim1 = bpy.context.active_object
    rim1.data.materials.append(brass)
    shade_smooth(rim1)

    bpy.ops.mesh.primitive_torus_add(major_radius=0.058, minor_radius=0.004, location=(0, 0, 0.135))
    rim2 = bpy.context.active_object
    rim2.data.materials.append(brass)
    shade_smooth(rim2)

    # Top leather cap
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.056, depth=0.008, location=(0, 0, 0.144))
    cap = bpy.context.active_object
    cap.data.materials.append(felt_inner)
    shade_smooth(cap)

    export_asset("dice_cup")


def build_poison_vial():
    clear_scene()
    glass = make_pbr_mat("PoisonGlass", (0.85, 0.96, 0.88), roughness=0.08, metallic=0.06, alpha=0.35)
    toxic = make_pbr_mat(
        "ToxicLiquid",
        (0.10, 0.92, 0.25),
        roughness=0.14,
        metallic=0.0,
        alpha=0.92,
        emission=(0.12, 1.0, 0.28),
        emission_strength=2.8,
    )
    cork = make_pbr_mat("PoisonCork", (0.45, 0.30, 0.16), roughness=0.92, metallic=0.0)
    label = make_pbr_mat("PoisonLabel", (0.14, 0.12, 0.10), roughness=0.8, metallic=0.05)

    # Apothecary bulbous vial body
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=14, radius=0.036, location=(0, 0, 0.036))
    bulb = bpy.context.active_object
    bulb.name = "VialGlass"
    bulb.scale = (1.0, 1.0, 1.08)
    bpy.ops.object.transform_apply(scale=True)
    bulb.data.materials.append(glass)
    shade_smooth(bulb)

    # Glowing emerald poison liquid inside
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.030, location=(0, 0, 0.032))
    liq = bpy.context.active_object
    liq.name = "PoisonLiquid"
    liq.scale = (1.0, 1.0, 0.95)
    bpy.ops.object.transform_apply(scale=True)
    liq.data.materials.append(toxic)
    shade_smooth(liq)

    # Narrow neck + lip
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.013, depth=0.042, location=(0, 0, 0.085))
    neck = bpy.context.active_object
    neck.data.materials.append(glass)
    shade_smooth(neck)

    bpy.ops.mesh.primitive_torus_add(major_radius=0.014, minor_radius=0.003, location=(0, 0, 0.105))
    lip = bpy.context.active_object
    lip.data.materials.append(glass)
    shade_smooth(lip)

    # Cork stopper
    bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=0.010, radius2=0.013, depth=0.022, location=(0, 0, 0.114))
    stopper = bpy.context.active_object
    stopper.data.materials.append(cork)
    shade_smooth(stopper)

    # Dark poison band around waist
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.0365, depth=0.018, location=(0, 0, 0.038))
    band = bpy.context.active_object
    band.data.materials.append(label)
    shade_smooth(band)

    export_asset("poison_vial")


if __name__ == "__main__":
    build_revolver()
    build_whiskey_glass()
    build_whiskey_bottle()
    build_ashtray()
    build_cage_lamp()
    build_dice_cup()
    build_poison_vial()
    for sp in CHARACTER_SPECS:
        build_character(sp)
    print("[Blender] All 11 props & organic character models exported successfully!")
