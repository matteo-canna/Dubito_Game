"""
Headless Blender 4.5 LTS asset generator for Liar's Bar 3D Demo.
Uses Blender Voxel Remesh + Smooth + Decimate for seamless, organically sculpted
character anatomy faithful to the original Liar's Bar cast:
  - Scubby: Dark Rottweiler/watchdog in black tank top + gold chain + tan markings
  - Foxy:   Slender gothic red fox in black dress + silver cross + cream ruffs + fingerless gloves
  - Bristle: Heavy butcher pig in tight white tee + thick black beard + floppy ears
  - Toar:   Hulking dark water buffalo in fitted black shirt + massive curved ribbed horns + nose ring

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


def apply_all_modifiers(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception:
            pass


def join_objects(objs, final_name, origin=(0, 0, 0)):
    for o in objs:
        apply_all_modifiers(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = final_name
    bpy.context.scene.cursor.location = origin
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    joined.location = (0, 0, 0)
    shade_smooth(joined)
    return joined


def voxel_sculpt_fuse(objs, name, material, voxel_size=0.011, smooth_iters=8, decimate_ratio=0.35, origin=(0, 0, 0), cutters=None):
    """
    Fuses anatomical blocking primitives into ONE seamless, organically sculpted mesh
    using Blender's Voxel Remesh + optional recessed Boolean carving + Smooth + Decimate.
    Always validates mesh data so glTF exports with zero warnings.
    """
    fused = join_objects(objs, name, origin=origin)
    fused.data.materials.clear()
    fused.data.materials.append(material)

    remesh = fused.modifiers.new("VoxelRemesh", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = voxel_size
    remesh.use_smooth_shade = True
    apply_all_modifiers(fused)

    if cutters:
        for idx, cutter in enumerate(cutters):
            apply_all_modifiers(cutter)
            mod = fused.modifiers.new(f"Carve_{idx}", "BOOLEAN")
            mod.operation = "DIFFERENCE"
            mod.object = cutter
            apply_all_modifiers(fused)
            bpy.data.objects.remove(cutter, do_unlink=True)
        # Re-voxel slightly to heal any boolean tris cleanly & smooth orbital rims organically!
        remesh2 = fused.modifiers.new("VoxelHeal", "REMESH")
        remesh2.mode = "VOXEL"
        remesh2.voxel_size = voxel_size * 1.05
        remesh2.use_smooth_shade = True
        apply_all_modifiers(fused)

    smooth = fused.modifiers.new("SculptSmooth", "SMOOTH")
    smooth.factor = 0.52
    smooth.iterations = max(2, smooth_iters - 3)

    dec = fused.modifiers.new("Optimize", "DECIMATE")
    dec.ratio = max(0.14, min(0.72, decimate_ratio * 0.78))

    apply_all_modifiers(fused)
    fused.data.validate(verbose=False)
    shade_smooth(fused)
    return fused


def boolean_carve(target, cutter):
    """Carves smooth recessed eye sockets / brow valleys into the sculpted head."""
    apply_all_modifiers(cutter)
    mod = target.modifiers.new("Carve", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.object = cutter
    apply_all_modifiers(target)
    bpy.data.objects.remove(cutter, do_unlink=True)
    shade_smooth(target)


def add_ellipsoid(loc, scale, rot=(0, 0, 0), segs=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=12, radius=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    return o


def add_box(loc, scale, rot=(0, 0, 0), subsurf=1):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    if subsurf > 0:
        add_subsurf(o, subsurf)
    return o


def add_cyl(loc, r1, r2, depth, rot=(0, 0, 0), verts=16):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    return bpy.context.active_object


def add_tube_curve(points_radii, name, material, res_u=10, bevel_res=5, fill_caps=True):
    """
    Creates a 100% continuous, seamless organic 3D tube (horns, arms, collar straps, chains)
    from a list of (x, y, z, radius) control points using Blender's NURBS curve + bevel,
    then converts it cleanly to a lightweight smooth-shaded mesh. Zero disconnected segments!
    """
    curve_data = bpy.data.curves.new(name=f"{name}_Curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.resolution_u = min(res_u, 7)
    curve_data.bevel_depth = 1.0
    curve_data.bevel_resolution = min(bevel_res, 3)
    curve_data.use_fill_caps = fill_caps

    spline = curve_data.splines.new("NURBS")
    spline.points.add(len(points_radii) - 1)
    for i, (x, y, z, r) in enumerate(points_radii):
        pt = spline.points[i]
        pt.co = (x, y, z, 1.0)
        pt.radius = r
    spline.use_endpoint_u = True
    spline.order_u = min(4, len(points_radii))

    curve_obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(curve_obj)
    bpy.ops.object.select_all(action="DESELECT")
    curve_obj.select_set(True)
    bpy.context.view_layer.objects.active = curve_obj
    bpy.ops.object.convert(target="MESH")
    mesh_obj = bpy.context.active_object
    mesh_obj.name = name
    mesh_obj.data.materials.clear()
    mesh_obj.data.materials.append(material)
    mesh_obj.data.validate(verbose=False)
    shade_smooth(mesh_obj)
    return mesh_obj


def export_asset(name):
    for obj in list(bpy.data.objects):
        if obj.type == "MESH" and obj.data:
            apply_all_modifiers(obj)
            obj.data.validate(verbose=False)

    # For non-character props, merge static meshes into one multi-material mesh (keeping animated/emissive parts separate!)
    if name not in ("scubby", "foxy", "bristle", "toar"):
        keep_separate = ("Cylinder",) if name == "revolver" else ("Ember", "PoisonLiquid")
        static_meshes = [
            o for o in bpy.data.objects
            if o.type == "MESH" and o.data and not any(
                (o.name == k if name == "revolver" else k in o.name) for k in keep_separate
            )
        ]
        if len(static_meshes) > 1:
            bpy.ops.object.select_all(action="DESELECT")
            for o in static_meshes:
                o.select_set(True)
            bpy.context.view_layer.objects.active = static_meshes[0]
            bpy.ops.object.join()
            merged = bpy.context.active_object
            merged.name = f"{name}_Mesh"
            merged.data.validate(verbose=False)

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
# TABLETOP PROPS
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
    glass_mat = make_pbr_mat("CrystalGlass", (0.92, 0.94, 0.96), roughness=0.05, metallic=0.10, alpha=0.22)
    whiskey_mat = make_pbr_mat("AmberWhiskey", (0.64, 0.22, 0.02), roughness=0.08, metallic=0.04, alpha=0.92)
    ice_mat = make_pbr_mat("IceCube", (0.86, 0.95, 1.0), roughness=0.08, metallic=0.04, alpha=0.38)

    # Open-top cut-crystal rocks tumbler wall (end_fill_type='NOTHING' — NO opaque frosted top cap!)
    bpy.ops.mesh.primitive_cone_add(
        vertices=20, radius1=0.037, radius2=0.044, depth=0.094,
        end_fill_type='NOTHING', location=(0, 0, 0.047)
    )
    glass_wall = bpy.context.active_object
    glass_wall.name = "GlassBody"
    glass_wall.data.materials.append(glass_mat)
    shade_smooth(glass_wall)

    # Heavy cut-crystal thick base disc + delicate polished lip rim
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.0375, depth=0.015, location=(0, 0, 0.0075))
    glass_base = bpy.context.active_object
    glass_base.name = "GlassBase"
    glass_base.data.materials.append(glass_mat)
    shade_smooth(glass_base)

    bpy.ops.mesh.primitive_torus_add(
        major_segments=20, minor_segments=6,
        major_radius=0.0435, minor_radius=0.0022, location=(0, 0, 0.094)
    )
    glass_rim = bpy.context.active_object
    glass_rim.name = "GlassRim"
    glass_rim.data.materials.append(glass_mat)
    shade_smooth(glass_rim)

    # Deep glowing Kentucky straight bourbon filling the lower half of the tumbler
    bpy.ops.mesh.primitive_cone_add(
        vertices=18, radius1=0.0355, radius2=0.0392, depth=0.044, location=(0, 0, 0.038)
    )
    liquid = bpy.context.active_object
    liquid.name = "WhiskeyLiquid"
    liquid.data.materials.append(whiskey_mat)
    shade_smooth(liquid)

    # Two crisp small tilted ice cubes bobbing at the bourbon surface
    for pos, rot, name in [
        ((0.008, -0.005, 0.056), (0.35, 0.55, 0.25), "IceCubeA"),
        ((-0.011, 0.008, 0.052), (-0.42, 0.28, 0.72), "IceCubeB"),
    ]:
        bpy.ops.mesh.primitive_cube_add(size=0.016, location=pos, rotation=rot)
        ice = bpy.context.active_object
        ice.name = name
        add_bevel(ice, 0.0022, 2)
        ice.data.materials.append(ice_mat)

    export_asset("whiskey_glass")


def build_whiskey_bottle():
    clear_scene()
    amber_glass = make_pbr_mat("BottleGlass", (0.34, 0.14, 0.03), roughness=0.1, metallic=0.08, alpha=0.92)
    label_mat = make_pbr_mat("BottleLabel", (0.84, 0.74, 0.54), roughness=0.75, metallic=0.02)
    cork_mat = make_pbr_mat("Cork", (0.52, 0.36, 0.20), roughness=0.9, metallic=0.0)
    gold_foil = make_pbr_mat("GoldFoil", (0.78, 0.58, 0.22), roughness=0.28, metallic=0.9)

    # Grounded square bourbon bottle base resting flush at Z=0.0
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.0825))
    body = bpy.context.active_object
    body.scale = (0.072, 0.072, 0.165)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(body, 0.011, 3)
    body.data.materials.append(amber_glass)

    bpy.ops.mesh.primitive_cone_add(vertices=18, radius1=0.044, radius2=0.017, depth=0.062, location=(0, 0, 0.194))
    shoulder = bpy.context.active_object
    shoulder.data.materials.append(amber_glass)
    shade_smooth(shoulder)

    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.016, depth=0.056, location=(0, 0, 0.250))
    neck = bpy.context.active_object
    neck.data.materials.append(amber_glass)
    shade_smooth(neck)

    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.0185, depth=0.024, location=(0, 0, 0.268))
    foil = bpy.context.active_object
    foil.data.materials.append(gold_foil)
    shade_smooth(foil)

    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.0155, depth=0.024, location=(0, 0, 0.290))
    cork = bpy.context.active_object
    cork.data.materials.append(cork_mat)
    shade_smooth(cork)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.037, 0.086))
    label = bpy.context.active_object
    label.scale = (0.052, 0.003, 0.072)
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

    bpy.ops.mesh.primitive_cone_add(vertices=28, radius1=0.46, radius2=0.14, depth=0.28, location=(0, 0, 0.14))
    shade = bpy.context.active_object
    shade.name = "LampShade"
    solid = shade.modifiers.new("Solidify", "SOLIDIFY")
    solid.thickness = 0.012
    shade.data.materials.append(enamel_dark)
    shade_smooth(shade)

    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.075, depth=0.14, location=(0, 0, 0.30))
    cap = bpy.context.active_object
    cap.data.materials.append(brass)
    shade_smooth(cap)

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
            vertices=8, radius=0.0055, depth=0.24,
            location=(math.cos(ang) * 0.14, math.sin(ang) * 0.14, -0.05),
            rotation=(math.sin(ang) * 0.28, -math.cos(ang) * 0.28, 0)
        )
        rib = bpy.context.active_object
        rib.data.materials.append(brass)
        shade_smooth(rib)

    bpy.ops.mesh.primitive_torus_add(major_radius=0.455, minor_radius=0.014, location=(0, 0, 0.005))
    rim = bpy.context.active_object
    rim.data.materials.append(enamel_inner)
    shade_smooth(rim)

    export_asset("cage_lamp")


def build_dice_cup():
    clear_scene()
    leather = make_pbr_mat("CupLeather", (0.20, 0.09, 0.06), roughness=0.58, metallic=0.06)
    felt_inner = make_pbr_mat("CupFeltInner", (0.09, 0.22, 0.14), roughness=0.95, metallic=0.0)
    brass = make_pbr_mat("CupBrassRim", (0.68, 0.50, 0.18), roughness=0.28, metallic=0.92)

    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.072, radius2=0.056, depth=0.145, location=(0, 0, 0.0725))
    cup = bpy.context.active_object
    cup.name = "DiceCupBody"
    solid = cup.modifiers.new("Solidify", "SOLIDIFY")
    solid.thickness = 0.006
    cup.data.materials.append(leather)
    shade_smooth(cup)

    bpy.ops.mesh.primitive_torus_add(major_radius=0.073, minor_radius=0.0045, location=(0, 0, 0.012))
    rim1 = bpy.context.active_object
    rim1.data.materials.append(brass)
    shade_smooth(rim1)

    bpy.ops.mesh.primitive_torus_add(major_radius=0.058, minor_radius=0.004, location=(0, 0, 0.135))
    rim2 = bpy.context.active_object
    rim2.data.materials.append(brass)
    shade_smooth(rim2)

    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.056, depth=0.008, location=(0, 0, 0.144))
    cap = bpy.context.active_object
    cap.data.materials.append(felt_inner)
    shade_smooth(cap)

    export_asset("dice_cup")


def build_poison_vial():
    clear_scene()
    glass = make_pbr_mat("PoisonGlass", (0.85, 0.96, 0.88), roughness=0.08, metallic=0.06, alpha=0.35)
    toxic = make_pbr_mat(
        "ToxicLiquid", (0.10, 0.92, 0.25), roughness=0.14, metallic=0.0, alpha=0.92,
        emission=(0.12, 1.0, 0.28), emission_strength=2.8
    )
    cork = make_pbr_mat("PoisonCork", (0.45, 0.30, 0.16), roughness=0.92, metallic=0.0)
    label = make_pbr_mat("PoisonLabel", (0.14, 0.12, 0.10), roughness=0.8, metallic=0.05)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=14, radius=0.036, location=(0, 0, 0.036))
    bulb = bpy.context.active_object
    bulb.name = "VialGlass"
    bulb.scale = (1.0, 1.0, 1.08)
    bpy.ops.object.transform_apply(scale=True)
    bulb.data.materials.append(glass)
    shade_smooth(bulb)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.030, location=(0, 0, 0.032))
    liq = bpy.context.active_object
    liq.name = "PoisonLiquid"
    liq.scale = (1.0, 1.0, 0.95)
    bpy.ops.object.transform_apply(scale=True)
    liq.data.materials.append(toxic)
    shade_smooth(liq)

    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.013, depth=0.042, location=(0, 0, 0.085))
    neck = bpy.context.active_object
    neck.data.materials.append(glass)
    shade_smooth(neck)

    bpy.ops.mesh.primitive_torus_add(major_radius=0.014, minor_radius=0.003, location=(0, 0, 0.105))
    lip = bpy.context.active_object
    lip.data.materials.append(glass)
    shade_smooth(lip)

    bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=0.010, radius2=0.013, depth=0.022, location=(0, 0, 0.114))
    stopper = bpy.context.active_object
    stopper.data.materials.append(cork)
    shade_smooth(stopper)

    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.0365, depth=0.018, location=(0, 0, 0.038))
    band = bpy.context.active_object
    band.data.materials.append(label)
    shade_smooth(band)

    export_asset("poison_vial")


# ─────────────────────────────────────────────────────────────
# VOXEL-SCULPTED ORGANIC CHARACTERS (FAITHFUL TO LIAR'S BAR!)
#
# Coordinate convention:
#   Blender (X, Y, Z) -> Three.js (X, Z, -Y)
#   Facing -Y in Blender faces +Z in Three.js!
#   TorsoMesh origin = (0, 0, 0) at waist (matches bodyPivot)
#   HeadMesh  origin = (0, 0, 0) at skull center (matches headGroup)
#   JawMesh   origin = (0, 0, 0) at jaw hinge (matches jawPivot)
#   LeftUpperArmMesh / RightUpperArmMesh / Forearms sculpted organically!
# ─────────────────────────────────────────────────────────────

def build_anatomical_torso(style, cloth_mat, fur_mat, trim_mat, metal_mat, accent_mat):
    """
    Creates ONE seamless voxel-sculpted anatomical torso (ribcage, pectorals, trapezius,
    clavicles, waist, belly/bust) with high-contrast, faithful Liar's Bar clothing details!
    """
    blocks = []

    if style == "foxy":
        # Slender hourglass feminine silhouette in tight black gothic dress
        blocks.append(add_ellipsoid((0, 0.01, 0.14), (0.145, 0.11, 0.16)))     # hips/pelvis
        blocks.append(add_ellipsoid((0, 0.01, 0.29), (0.116, 0.092, 0.14)))    # narrow waist
        blocks.append(add_ellipsoid((0, -0.01, 0.45), (0.155, 0.12, 0.145)))   # ribcage
        blocks.append(add_ellipsoid((-0.06, -0.09, 0.45), (0.066, 0.068, 0.064)))  # bust L
        blocks.append(add_ellipsoid((0.06, -0.09, 0.45), (0.066, 0.068, 0.064)))   # bust R
        blocks.append(add_ellipsoid((0, 0.02, 0.55), (0.168, 0.09, 0.072)))    # slender shoulders
        torso_main = voxel_sculpt_fuse(blocks, "TorsoBase", cloth_mat, voxel_size=0.012, smooth_iters=8, decimate_ratio=0.22)

        extras = [torso_main]
        # Fluffy cream-white fox chest fur & seamless cream neck (no red neck gap!)
        chest_fur = voxel_sculpt_fuse([
            add_ellipsoid((0, -0.065, 0.555), (0.098, 0.075, 0.078)),
            add_ellipsoid((0, -0.01, 0.655), (0.060, 0.060, 0.095)),
            add_ellipsoid((0, -0.09, 0.515), (0.055, 0.055, 0.048)),
        ], "ChestFur", trim_mat, voxel_size=0.011, smooth_iters=6, decimate_ratio=0.24)
        extras.append(chest_fur)

        # Gothic black velvet choker + silver studs + crimson gem clasp around neck
        bpy.ops.mesh.primitive_torus_add(
            major_segments=20, minor_segments=7,
            major_radius=0.064, minor_radius=0.011, location=(0, -0.008, 0.64)
        )
        choker = bpy.context.active_object
        choker.data.materials.append(cloth_mat)
        extras.append(choker)

        gem = add_ellipsoid((0, -0.074, 0.64), (0.013, 0.009, 0.017), segs=10)
        gem.data.materials.append(accent_mat)
        extras.append(gem)
        for sa in (-0.55, 0.55, -1.1, 1.1):
            st = add_ellipsoid((math.sin(sa) * 0.072, -math.cos(sa) * 0.072 - 0.006, 0.64), (0.005, 0.005, 0.005), segs=6)
            st.data.materials.append(metal_mat)
            extras.append(st)

        # Sweetheart neckline silver lace trim & corset center lacing on black gothic dress!
        lace_trim = add_tube_curve([
            (-0.125, -0.055, 0.56, 0.006),
            (-0.065, -0.145, 0.51, 0.007),
            (0.0, -0.152, 0.485, 0.007),
            (0.065, -0.145, 0.51, 0.007),
            (0.125, -0.055, 0.56, 0.006),
        ], "DressLaceTrim", accent_mat, res_u=10, bevel_res=4, fill_caps=False)
        extras.append(lace_trim)

        for lz in (0.24, 0.29, 0.34, 0.39):
            lace = add_box((0, -0.128, lz), (0.042, 0.008, 0.007), subsurf=0)
            lace.data.materials.append(accent_mat)
            extras.append(lace)

        # Elegant black gothic shoulder capelet / lace epaulets + plush fox fur boa collar + bushy fox tail peeking behind chair!
        for side in (-1, 1):
            ep = add_ellipsoid((side * 0.165, 0.005, 0.562), (0.068, 0.095, 0.032), rot=(0.1, side * 0.32, 0), segs=12)
            ep.data.materials.append(cloth_mat)
            extras.append(ep)
            ep_trim = add_ellipsoid((side * 0.182, -0.005, 0.556), (0.042, 0.075, 0.016), rot=(0.1, side * 0.38, 0), segs=10)
            ep_trim.data.materials.append(accent_mat)
            extras.append(ep_trim)

        # Iconic lush curved red fox tail with cream tip peeking out to Foxy's side!
        tail_red = add_tube_curve([
            (0.0, 0.12, 0.12, 0.045),
            (0.14, 0.22, 0.16, 0.078),
            (0.28, 0.18, 0.26, 0.088),
            (0.32, 0.06, 0.34, 0.062),
        ], "FoxTailRed", fur_mat, res_u=10, bevel_res=6)
        tail_tip = add_tube_curve([
            (0.31, 0.08, 0.32, 0.064),
            (0.32, -0.03, 0.39, 0.045),
            (0.29, -0.10, 0.43, 0.012),
        ], "FoxTailTip", trim_mat, res_u=8, bevel_res=5)
        extras.extend([tail_red, tail_tip])

        # Iconic silver cross necklace clearly in front of the chest (no clipping!)
        c_v = add_box((0, -0.152, 0.525), (0.014, 0.010, 0.078), subsurf=0)
        c_h = add_box((0, -0.152, 0.546), (0.050, 0.010, 0.014), subsurf=0)
        chain = add_tube_curve([
            (-0.055, -0.04, 0.635, 0.004),
            (-0.045, -0.125, 0.59, 0.004),
            (0.0, -0.148, 0.562, 0.004),
            (0.045, -0.125, 0.59, 0.004),
            (0.055, -0.04, 0.635, 0.004),
        ], "CrossChain", metal_mat, res_u=8, bevel_res=4, fill_caps=False)
        for p in (c_v, c_h):
            p.data.materials.append(metal_mat)
            extras.append(p)
        extras.append(chain)

        return join_objects(extras, "TorsoMesh", origin=(0, 0, 0))

    elif style == "bristle":
        # Heavy barrel-chested butcher pig in tight worn white tee + dark leather butcher apron!
        blocks.append(add_ellipsoid((0, -0.04, 0.22), (0.245, 0.21, 0.22)))    # heavy belly
        blocks.append(add_ellipsoid((0, -0.02, 0.43), (0.25, 0.19, 0.20)))     # broad barrel chest
        blocks.append(add_ellipsoid((0, 0.04, 0.56), (0.23, 0.145, 0.125)))    # hunched upper back
        blocks.append(add_ellipsoid((0, -0.01, 0.64), (0.125, 0.115, 0.09)))   # thick pig neck base
        torso_main = voxel_sculpt_fuse(blocks, "TorsoBase", cloth_mat, voxel_size=0.014, smooth_iters=8, decimate_ratio=0.20)

        extras = [torso_main]
        # Iconic dark crimson-brown butcher apron + sturdy shoulder straps over the white tee!
        apron_front = voxel_sculpt_fuse([
            add_ellipsoid((0, -0.175, 0.24), (0.195, 0.085, 0.22)),
            add_ellipsoid((0, -0.165, 0.43), (0.155, 0.075, 0.13)),
        ], "ButcherApron", accent_mat, voxel_size=0.013, smooth_iters=6, decimate_ratio=0.22)
        extras.append(apron_front)

        # Apron straps looping over shoulders & neck + metallic apron chest pocket buckles!
        for side in (-1, 1):
            strap = add_tube_curve([
                (side * 0.11, -0.215, 0.48, 0.016),
                (side * 0.115, -0.14, 0.59, 0.016),
                (side * 0.095, -0.01, 0.65, 0.016),
                (side * 0.11, 0.12, 0.58, 0.016),
            ], f"ApronStrap_{side}", trim_mat, res_u=8, bevel_res=4)
            extras.append(strap)

            bkl = add_box((side * 0.11, -0.228, 0.48), (0.026, 0.012, 0.026), subsurf=0)
            bkl.data.materials.append(metal_mat)
            extras.append(bkl)

        # Butcher apron pocket + 2 visible butcher knives/steel sharpener poking ABOVE table level + pocket watch chain!
        pocket = add_box((0, -0.242, 0.34), (0.145, 0.024, 0.12), subsurf=1)
        pocket.data.materials.append(trim_mat)
        extras.append(pocket)

        # Two wooden-handled butcher knives/sharpening steel visibly protruding from chest pocket!
        k1 = add_cyl((-0.032, -0.248, 0.445), 0.014, 0.012, 0.11, rot=(0.08, 0.22, 0), verts=10)
        k1.data.materials.append(trim_mat)
        k2 = add_cyl((0.028, -0.248, 0.452), 0.011, 0.008, 0.13, rot=(0.08, -0.18, 0), verts=10)
        k2.data.materials.append(metal_mat)
        extras.extend([k1, k2])

        # Pocket watch chain looping cleanly on apron front
        wchain = add_tube_curve([
            (-0.12, -0.235, 0.24, 0.005),
            (-0.04, -0.248, 0.195, 0.005),
            (0.05, -0.248, 0.205, 0.005),
            (0.12, -0.232, 0.25, 0.005),
        ], "WatchChain", metal_mat, res_u=8, bevel_res=4, fill_caps=False)
        extras.append(wchain)

        # Butcher cleaver handle & steel blade tucked into Bristle's waist belt!
        c_handle = add_cyl((0.185, -0.175, 0.165), 0.016, 0.014, 0.11, rot=(0.35, -0.25, 0), verts=10)
        c_handle.data.materials.append(trim_mat)
        c_blade = add_box((0.20, -0.19, 0.065), (0.010, 0.072, 0.135), rot=(0.25, -0.15, 0.2), subsurf=0)
        c_blade.data.materials.append(metal_mat)
        extras.extend([c_handle, c_blade])

        # Heavy dark belt cinching the butcher apron at waist
        bpy.ops.mesh.primitive_torus_add(
            major_segments=22, minor_segments=7,
            major_radius=0.238, minor_radius=0.022, location=(0, -0.035, 0.14)
        )
        belt = bpy.context.active_object
        belt.data.materials.append(trim_mat)
        extras.append(belt)

        return join_objects(extras, "TorsoMesh", origin=(0, 0, 0))

    elif style == "toar":
        # Massive hulking muscular water buffalo in fitted black bouncer shirt + cognac leather suspenders & collar!
        blocks.append(add_ellipsoid((0, 0.0, 0.17), (0.205, 0.155, 0.18)))     # strong waist
        blocks.append(add_ellipsoid((0, -0.02, 0.42), (0.26, 0.185, 0.205)))   # huge V-taper chest
        blocks.append(add_ellipsoid((-0.105, -0.13, 0.45), (0.12, 0.085, 0.095))) # pec L
        blocks.append(add_ellipsoid((0.105, -0.13, 0.45), (0.12, 0.085, 0.095)))  # pec R
        blocks.append(add_ellipsoid((0, 0.05, 0.58), (0.225, 0.15, 0.14)))     # massive buffalo traps/hump
        blocks.append(add_ellipsoid((0, -0.01, 0.67), (0.128, 0.122, 0.10)))   # thick bull neck
        torso_main = voxel_sculpt_fuse(blocks, "TorsoBase", cloth_mat, voxel_size=0.014, smooth_iters=8, decimate_ratio=0.20)

        extras = [torso_main]
        # Exposed muscular fur chest V-cut & neck so head seamlessly matches torso!
        neck_fur = voxel_sculpt_fuse([
            add_ellipsoid((0, -0.02, 0.69), (0.116, 0.110, 0.095)),
            add_ellipsoid((0, -0.105, 0.58), (0.062, 0.048, 0.056)),
        ], "BullNeckFur", fur_mat, voxel_size=0.012, smooth_iters=5, decimate_ratio=0.24)
        extras.append(neck_fur)

        # Open bouncer shirt collar lapels + vertical shirt placket brass buttons!
        for side in (-1, 1):
            lapel = add_box((side * 0.092, -0.165, 0.568), (0.060, 0.020, 0.125), rot=(0.24, side * -0.25, side * -0.42), subsurf=1)
            lapel.data.materials.append(accent_mat)
            extras.append(lapel)

        for bz in (0.22, 0.30, 0.38, 0.46):
            btn = add_ellipsoid((0, -0.212 if bz > 0.34 else -0.188, bz), (0.010, 0.008, 0.010), segs=8)
            btn.data.materials.append(metal_mat)
            extras.append(btn)

        # Loose crimson-brown bouncer necktie / kerchief knot tucked under open shirt collar!
        knot = add_ellipsoid((0, -0.168, 0.562), (0.026, 0.018, 0.024), segs=10)
        knot.data.materials.append(trim_mat)
        tie_tail = add_box((0, -0.195, 0.46), (0.044, 0.014, 0.18), rot=(-0.16, 0, 0), subsurf=1)
        tie_tail.data.materials.append(trim_mat)
        extras.extend([knot, tie_tail])

        # Brass pocket watch chain curving across lower bouncer shirt/vest + tailored leather vest lapels!
        bull_chain = add_tube_curve([
            (-0.13, -0.218, 0.27, 0.006),
            (-0.06, -0.228, 0.21, 0.006),
            (0.0, -0.225, 0.24, 0.006),
        ], "BullChain", metal_mat, res_u=8, bevel_res=4, fill_caps=False)
        extras.append(bull_chain)

        # Open bouncer leather vest side panels & shoulder piping for rich silhouette depth
        for side in (-1, 1):
            vp = add_ellipsoid((side * 0.175, -0.065, 0.36), (0.105, 0.145, 0.215), segs=12)
            vp.data.materials.append(accent_mat)
            extras.append(vp)

        for side in (-1, 1):
            # Cognac leather bouncer suspenders running cleanly OUTSIDE the pectorals down to the belt!
            susp = add_tube_curve([
                (side * 0.125, -0.215, 0.08, 0.018),
                (side * 0.145, -0.238, 0.34, 0.018),
                (side * 0.148, -0.238, 0.46, 0.018),
                (side * 0.145, -0.155, 0.61, 0.018),
                (side * 0.13, 0.08, 0.635, 0.018),
                (side * 0.11, 0.195, 0.10, 0.018),
            ], f"Suspender_{side}", trim_mat, res_u=12, bevel_res=4)
            extras.append(susp)

            # Brass suspender clip clasps on chest
            clasp = add_box((side * 0.146, -0.248, 0.36), (0.030, 0.014, 0.032), subsurf=0)
            clasp.data.materials.append(metal_mat)
            extras.append(clasp)

        # Heavy leather belt + gleaming brass buckle
        bpy.ops.mesh.primitive_torus_add(
            major_segments=22, minor_segments=7,
            major_radius=0.205, minor_radius=0.024, location=(0, -0.01, 0.08)
        )
        belt = bpy.context.active_object
        belt.data.materials.append(trim_mat)
        extras.append(belt)

        buckle = add_box((0, -0.22, 0.08), (0.074, 0.022, 0.052), subsurf=0)
        buckle.data.materials.append(metal_mat)
        extras.append(buckle)

        return join_objects(extras, "TorsoMesh", origin=(0, 0, 0))

    else:
        # Scubby: rugged watchdog in sleeveless black tank top + warm brown furry shoulders + chunky gold chain ON TOP of chest!
        blocks.append(add_ellipsoid((0, 0.0, 0.17), (0.175, 0.13, 0.17)))      # waist
        blocks.append(add_ellipsoid((0, -0.01, 0.40), (0.215, 0.15, 0.19)))    # athletic ribcage
        blocks.append(add_ellipsoid((-0.08, -0.095, 0.45), (0.09, 0.07, 0.08))) # pec L
        blocks.append(add_ellipsoid((0.08, -0.095, 0.45), (0.09, 0.07, 0.08)))  # pec R
        blocks.append(add_ellipsoid((0, 0.035, 0.55), (0.195, 0.115, 0.095)))  # traps
        torso_main = voxel_sculpt_fuse(blocks, "TorsoBase", cloth_mat, voxel_size=0.012, smooth_iters=8, decimate_ratio=0.22)

        # Exposed furry neck & upper delts/collarbones (sleeveless tank top look!)
        fur_shoulders = voxel_sculpt_fuse([
            add_ellipsoid((0, -0.015, 0.635), (0.095, 0.092, 0.098)),
            add_ellipsoid((0, -0.09, 0.57), (0.095, 0.07, 0.06)),
            add_ellipsoid((-0.185, 0.0, 0.545), (0.085, 0.082, 0.082)),
            add_ellipsoid((0.185, 0.0, 0.545), (0.085, 0.082, 0.082)),
        ], "FurShoulders", fur_mat, voxel_size=0.011, smooth_iters=6, decimate_ratio=0.24)

        # Tank top collar & shoulder hem trim (subtle dark gray piping for crisp silhouette contrast!)
        tank_hem = add_tube_curve([
            (-0.125, -0.04, 0.60, 0.012),
            (-0.085, -0.145, 0.54, 0.012),
            (0.0, -0.165, 0.515, 0.012),
            (0.085, -0.145, 0.54, 0.012),
            (0.125, -0.04, 0.60, 0.012),
        ], "TankHem", accent_mat, res_u=10, bevel_res=4, fill_caps=False)

        # Iconic Scubby chunky linked gold chain sitting COMPLETELY OUTSIDE the chest (true 3D links, zero clipping!)
        gold_chain = add_tube_curve([
            (-0.11, 0.04, 0.60, 0.010),
            (-0.125, -0.085, 0.57, 0.011),
            (-0.085, -0.185, 0.49, 0.012),
            (0.0, -0.205, 0.455, 0.013),
            (0.085, -0.185, 0.49, 0.012),
            (0.125, -0.085, 0.57, 0.011),
            (0.11, 0.04, 0.60, 0.010),
        ], "GoldChainCore", metal_mat, res_u=14, bevel_res=5, fill_caps=False)

        # Interlocking chunky gold links along front chest arc (low-poly 10x6 torus!)
        link_objs = []
        front_pts = [
            (-0.115, -0.12, 0.545), (-0.092, -0.165, 0.51), (-0.056, -0.194, 0.478),
            (-0.018, -0.205, 0.46), (0.018, -0.205, 0.46), (0.056, -0.194, 0.478),
            (0.092, -0.165, 0.51), (0.115, -0.12, 0.545)
        ]
        for li, (lx, ly, lz) in enumerate(front_pts):
            bpy.ops.mesh.primitive_torus_add(
                major_segments=10, minor_segments=6,
                major_radius=0.017, minor_radius=0.006,
                location=(lx, ly, lz),
                rotation=(0.7 if li % 2 == 0 else -0.5, lx * 4.0, 0.25)
            )
            lk = bpy.context.active_object
            lk.data.materials.append(metal_mat)
            link_objs.append(lk)

        # Leather shoulder holster strap crossing Scubby's chest + spiked black dog collar around neck!
        holster_strap = add_tube_curve([
            (-0.145, 0.05, 0.585, 0.016),
            (-0.135, -0.145, 0.54, 0.016),
            (-0.02, -0.202, 0.38, 0.016),
            (0.155, -0.165, 0.22, 0.016),
            (0.195, 0.01, 0.18, 0.016),
        ], "HolsterStrap", trim_mat, res_u=10, bevel_res=4)

        bpy.ops.mesh.primitive_torus_add(
            major_segments=20, minor_segments=7,
            major_radius=0.098, minor_radius=0.015,
            location=(0, -0.015, 0.635)
        )
        dog_collar = bpy.context.active_object
        dog_collar.data.materials.append(trim_mat)
        collar_studs = [dog_collar]
        for ci in range(6):
            ca = -1.1 + ci * 0.44
            st = add_cyl((math.sin(ca) * 0.114, -math.cos(ca) * 0.114 - 0.015, 0.635), 0.009, 0.002, 0.022, rot=(math.pi / 2, 0, ca), verts=6)
            st.data.materials.append(metal_mat)
            collar_studs.append(st)

        # Sleeveless open biker leather vest lapels + metallic zippers framing Scubby's tank top!
        vest_extras = []
        for side in (-1, 1):
            v_lap = add_box((side * 0.155, -0.125, 0.44), (0.068, 0.025, 0.22), rot=(0.12, side * -0.18, side * -0.25), subsurf=1)
            v_lap.data.materials.append(accent_mat)
            v_zip = add_cyl((side * 0.125, -0.152, 0.42), 0.005, 0.005, 0.20, rot=(0.12, 0, side * -0.15), verts=6)
            v_zip.data.materials.append(metal_mat)
            vest_extras.extend([v_lap, v_zip])

        # Gold dog-tag pendant + skull medallion hanging cleanly at bottom of chain!
        tag = add_box((0, -0.214, 0.412), (0.038, 0.010, 0.054), rot=(-0.15, 0, 0), subsurf=0)
        tag.data.materials.append(metal_mat)
        med = add_ellipsoid((0.022, -0.216, 0.422), (0.018, 0.008, 0.022), segs=10)
        med.data.materials.append(metal_mat)

        return join_objects([torso_main, fur_shoulders, tank_hem, holster_strap, *collar_studs, *vest_extras, gold_chain, *link_objs, tag, med], "TorsoMesh", origin=(0, 0, 0))


def build_sculpted_head_and_jaw(style, fur_mat, snout_mat, dark_mat, horn_mat, brass_mat, hair_mat):
    """
    Voxel-sculpts an anatomically faithful, menacing noir animal HeadMesh + JawMesh
    with real carved orbital sockets, heavy brow ridges, inner ear cavities, NURBS horns, and species markings!
    """
    if style == "scubby":
        # Rottweiler / Tough Watchdog: strong square canine head, carved orbital rims, brow furrows, muscular cheeks, upright guard-dog ears
        base_blocks = [
            add_ellipsoid((0, 0.02, 0.03), (0.138, 0.152, 0.144)),              # canine cranium
            add_ellipsoid((-0.052, -0.072, 0.092), (0.068, 0.062, 0.042), rot=(0, 0.18, 0.14)),  # furrowed angry brow L
            add_ellipsoid((0.052, -0.072, 0.092), (0.068, 0.062, 0.042), rot=(0, -0.18, -0.14)), # furrowed angry brow R
            add_ellipsoid((-0.098, -0.042, -0.026), (0.076, 0.082, 0.070)),     # muscular cheek L
            add_ellipsoid((0.098, -0.042, -0.026), (0.076, 0.082, 0.070)),      # muscular cheek R
            add_ellipsoid((-0.118, -0.015, -0.048), (0.045, 0.048, 0.036), rot=(0, 0.25, -0.25)), # cheek ruff L
            add_ellipsoid((0.118, -0.015, -0.048), (0.045, 0.048, 0.036), rot=(0, -0.25, 0.25)),  # cheek ruff R
            add_ellipsoid((0, -0.172, -0.010), (0.076, 0.122, 0.058)),          # sculpted square dog snout bridge
            add_ellipsoid((-0.048, -0.215, -0.038), (0.048, 0.068, 0.042)),     # fleshy upper jowl L
            add_ellipsoid((0.048, -0.215, -0.038), (0.048, 0.068, 0.042)),      # fleshy upper jowl R
            # Upright pointed Rottweiler ears fused organically into skull
            add_cyl((-0.105, 0.025, 0.195), 0.056, 0.012, 0.180, rot=(0.14, -0.22, 0.14)),
            add_cyl((0.105, 0.025, 0.195), 0.056, 0.012, 0.180, rot=(0.14, 0.22, -0.14)),
        ]
        cutters = [
            add_ellipsoid((side * 0.062, -0.135, 0.032), (0.042, 0.046, 0.033))
            for side in (-1, 1)
        ]
        head_main = voxel_sculpt_fuse(
            base_blocks, "HeadBase", fur_mat,
            voxel_size=0.0088, smooth_iters=6, decimate_ratio=0.25, cutters=cutters
        )

        extras = [head_main]
        # Rottweiler tan eyebrow dots + inner ear depth + gold ear hoop + upper fangs + carved nose!
        for side in (-1, 1):
            spot = add_ellipsoid((side * 0.056, -0.132, 0.082), (0.024, 0.014, 0.016), segs=10)
            spot.data.materials.append(snout_mat)
            extras.append(spot)

            inner_ear = add_cyl((side * 0.105, -0.005, 0.19), 0.032, 0.007, 0.135, rot=(0.14, side * 0.22, side * -0.14), verts=10)
            inner_ear.data.materials.append(dark_mat)
            extras.append(inner_ear)

            fang = add_cyl((side * 0.040, -0.235, -0.056), 0.008, 0.002, 0.026, rot=(math.pi, 0, 0), verts=8)
            fang.data.materials.append(horn_mat)
            extras.append(fang)

        # Gold hoop earrings pierced through BOTH ears (clearly visible from any table seat!) + brow scar!
        for eside in (-1, 1):
            bpy.ops.mesh.primitive_torus_add(
                major_segments=12, minor_segments=6,
                major_radius=0.020, minor_radius=0.0045,
                location=(eside * 0.142, 0.012, 0.215), rotation=(0.2, math.pi / 2, 0)
            )
            earring = bpy.context.active_object
            earring.data.materials.append(brass_mat)
            extras.append(earring)

        scar = add_box((0.068, -0.142, 0.072), (0.008, 0.010, 0.055), rot=(0.15, 0.1, -0.35), subsurf=0)
        scar.data.materials.append(snout_mat)
        extras.append(scar)

        # Tan muzzle flews smoothly integrated (NOT sticking out like floating fangs!)
        tan_muzzle = voxel_sculpt_fuse([
            add_ellipsoid((0, -0.195, -0.042), (0.072, 0.072, 0.032)),
        ], "TanMuzzle", snout_mat, voxel_size=0.009, smooth_iters=5, decimate_ratio=0.28)
        extras.append(tan_muzzle)

        # Sculpted canine black wet nose with recessed nostrils & philtrum split
        nose = voxel_sculpt_fuse([
            add_ellipsoid((0, -0.282, 0.004), (0.038, 0.025, 0.025), segs=14),
            add_ellipsoid((-0.015, -0.288, -0.004), (0.016, 0.014, 0.016), segs=10),
            add_ellipsoid((0.015, -0.288, -0.004), (0.016, 0.014, 0.016), segs=10),
        ], "DogNose", dark_mat, voxel_size=0.006, smooth_iters=4, decimate_ratio=0.35, cutters=[
            add_ellipsoid((-0.015, -0.302, 0.002), (0.009, 0.012, 0.008), segs=8),
            add_ellipsoid((0.015, -0.302, 0.002), (0.009, 0.012, 0.008), segs=8),
        ])
        extras.append(nose)
        # Upper muzzle whisker pad dots & dark lip line
        for side in (-1, 1):
            lip_line = add_tube_curve([
                (0, -0.275, -0.024, 0.005),
                (side * 0.042, -0.242, -0.046, 0.006),
                (side * 0.072, -0.175, -0.044, 0.005),
            ], f"DogLip_{side}", dark_mat, res_u=6, bevel_res=3)
            extras.append(lip_line)
        head_final = join_objects(extras, "HeadMesh", origin=(0, 0, 0))

        # Sculpted dog jaw (tan chin + lower fangs visible when mouth opens!)
        jaw_base = voxel_sculpt_fuse([
            add_ellipsoid((0, -0.105, -0.015), (0.060, 0.10, 0.030)),
            add_ellipsoid((0, -0.175, -0.018), (0.044, 0.044, 0.022)),
        ], "JawBase", snout_mat, voxel_size=0.009, smooth_iters=5, decimate_ratio=0.28)
        j_parts = [jaw_base]
        for jside in (-1, 1):
            lf = add_cyl((jside * 0.032, -0.175, 0.012), 0.006, 0.002, 0.022, verts=6)
            lf.data.materials.append(horn_mat)
            j_parts.append(lf)
        jaw_final = join_objects(j_parts, "JawMesh", origin=(0, 0, 0))
        return head_final, jaw_final

    elif style == "foxy":
        # Sleek Gothic Red Fox Vixen: sharp sculpted diamond cheekbones, refined arched brow, slender tapered muzzle, tall dark-tipped ears
        base_blocks = [
            add_ellipsoid((0, 0.02, 0.025), (0.122, 0.134, 0.126)),            # sleek fox cranium
            add_ellipsoid((-0.116, -0.018, -0.020), (0.090, 0.064, 0.046), rot=(0, 0, 0.38)),  # sharp cheek tuft L
            add_ellipsoid((0.116, -0.018, -0.020), (0.090, 0.064, 0.046), rot=(0, 0, -0.38)),  # sharp cheek tuft R
            add_ellipsoid((-0.072, -0.088, 0.005), (0.044, 0.052, 0.028), rot=(0, 0.15, 0.3)), # zygomatic cheekbone L
            add_ellipsoid((0.072, -0.088, 0.005), (0.044, 0.052, 0.028), rot=(0, -0.15, -0.3)),# zygomatic cheekbone R
            add_ellipsoid((0, -0.058, 0.074), (0.100, 0.064, 0.038)),          # refined fox brow arch
            add_cyl((0, -0.192, -0.018), 0.066, 0.020, 0.212, rot=(math.pi / 2 + 0.07, 0, 0)),
            # Tall pointed fox ears
            add_cyl((-0.096, 0.02, 0.218), 0.062, 0.007, 0.232, rot=(0.1, -0.25, 0.1)),
            add_cyl((0.096, 0.02, 0.218), 0.062, 0.007, 0.232, rot=(0.1, 0.25, -0.1)),
        ]
        cutters = [
            add_ellipsoid((side * 0.056, -0.122, 0.028), (0.038, 0.042, 0.031))
            for side in (-1, 1)
        ]
        head_main = voxel_sculpt_fuse(
            base_blocks, "HeadBase", fur_mat,
            voxel_size=0.0086, smooth_iters=6, decimate_ratio=0.25, cutters=cutters
        )

        extras = [head_main]
        for side in (-1, 1):
            ruff = add_ellipsoid((side * 0.108, -0.035, -0.045), (0.074, 0.050, 0.035), rot=(0, 0, side * -0.3), segs=12)
            ruff.data.materials.append(snout_mat)
            extras.append(ruff)

            tip = add_cyl((side * 0.118, 0.01, 0.285), 0.032, 0.007, 0.098, rot=(0.1, side * 0.25, side * -0.1), verts=10)
            tip.data.materials.append(dark_mat)
            extras.append(tip)

            inner_ear = add_cyl((side * 0.094, -0.01, 0.20), 0.035, 0.006, 0.16, rot=(0.1, side * 0.25, side * -0.1), verts=10)
            inner_ear.data.materials.append(snout_mat)
            extras.append(inner_ear)

        # Silver gothic double ear-ring piercings + delicate gold drop earring charm on Foxy's ears!
        for ez in (0.205, 0.235):
            bpy.ops.mesh.primitive_torus_add(
                major_segments=12, minor_segments=6,
                major_radius=0.016, minor_radius=0.0035,
                location=(-0.132, 0.012, ez), rotation=(0.15, math.pi / 2, 0)
            )
            ep = bpy.context.active_object
            ep.data.materials.append(brass_mat)
            extras.append(ep)
        drop_r = add_ellipsoid((0.132, 0.008, 0.185), (0.007, 0.007, 0.018), segs=8)
        drop_r.data.materials.append(brass_mat)
        extras.append(drop_r)

        # Sleek dark gothic hair bang + side locks + flowing back hair framing Foxy's face & shoulders!
        fringe = voxel_sculpt_fuse([
            add_ellipsoid((-0.045, -0.082, 0.115), (0.092, 0.062, 0.044), rot=(0.3, 0.25, -0.35)),
            add_ellipsoid((0.055, -0.06, 0.122), (0.082, 0.072, 0.040), rot=(0.2, -0.2, 0.25)),
            add_ellipsoid((-0.115, -0.03, 0.055), (0.034, 0.048, 0.095), rot=(0.15, 0.22, 0)),
            add_ellipsoid((0.115, -0.03, 0.055), (0.034, 0.048, 0.095), rot=(0.15, -0.22, 0)),
            add_ellipsoid((0, 0.115, -0.045), (0.125, 0.055, 0.145)),
        ], "GothFringe", hair_mat, voxel_size=0.010, smooth_iters=5, decimate_ratio=0.25)
        extras.append(fringe)

        # Delicate dark fox whiskers on both cheeks!
        for wside in (-1, 1):
            for wz, wr in ((-0.025, 0.12), (-0.038, -0.05)):
                wh = add_cyl((wside * 0.095, -0.205, wz), 0.0025, 0.001, 0.085, rot=(0, math.pi / 2 + wside * wr, wside * 0.25), verts=6)
                wh.data.materials.append(dark_mat)
                extras.append(wh)

        # Sculpted fox nose + delicate gothic black upper lip line + subtle cheek fur spikes
        nose = add_ellipsoid((0, -0.294, -0.008), (0.023, 0.021, 0.018), segs=14)
        nose.data.materials.append(dark_mat)
        extras.append(nose)
        for side in (-1, 1):
            fl = add_tube_curve([
                (0, -0.286, -0.026, 0.0038),
                (side * 0.032, -0.240, -0.034, 0.0042),
                (side * 0.056, -0.178, -0.032, 0.0035),
            ], f"FoxLip_{side}", dark_mat, res_u=6, bevel_res=3)
            extras.append(fl)

        head_final = join_objects(extras, "HeadMesh", origin=(0, 0, 0))

        jaw_final = voxel_sculpt_fuse([
            add_ellipsoid((0, -0.105, -0.014), (0.048, 0.112, 0.024)),
        ], "JawMesh", snout_mat, voxel_size=0.009, smooth_iters=5, decimate_ratio=0.28)
        return head_final, jaw_final

    elif style == "bristle":
        # Heavy Butcher Pig: broad fleshy jowls, deeply furrowed brow wrinkles, flared pig snout, LARGE drooping pig ears, heavy black beard!
        base_blocks = [
            add_ellipsoid((0, 0.02, 0.03), (0.154, 0.156, 0.150)),             # heavy pig skull
            add_ellipsoid((-0.116, -0.04, -0.052), (0.088, 0.094, 0.084)),     # fleshy jowl L
            add_ellipsoid((0.116, -0.04, -0.052), (0.088, 0.094, 0.084)),      # fleshy jowl R
            add_ellipsoid((-0.056, -0.076, 0.088), (0.074, 0.064, 0.044), rot=(0, 0.18, 0.15)), # angry furrowed brow L
            add_ellipsoid((0.056, -0.076, 0.088), (0.074, 0.064, 0.044), rot=(0, -0.18, -0.15)),# angry furrowed brow R
            add_ellipsoid((0, -0.118, 0.052), (0.062, 0.032, 0.018)),          # snout bridge crease
            add_cyl((0, -0.188, -0.015), 0.078, 0.070, 0.142, rot=(math.pi / 2, 0, 0)), # distinct sculpted pig snout
            # LARGE unmistakable drooping pig ears folding forward!
            add_ellipsoid((-0.175, -0.02, 0.125), (0.098, 0.070, 0.026), rot=(-0.55, -0.52, 0.25)),
            add_ellipsoid((0.175, -0.02, 0.125), (0.098, 0.070, 0.026), rot=(-0.55, 0.52, -0.25)),
            add_ellipsoid((-0.228, -0.075, 0.075), (0.068, 0.054, 0.020), rot=(-0.85, -0.75, 0.15)),
            add_ellipsoid((0.228, -0.075, 0.075), (0.068, 0.054, 0.020), rot=(-0.85, 0.75, -0.15)),
        ]
        cutters = [
            add_ellipsoid((side * 0.066, -0.138, 0.034), (0.038, 0.042, 0.029))
            for side in (-1, 1)
        ]
        head_main = voxel_sculpt_fuse(
            base_blocks, "HeadBase", fur_mat,
            voxel_size=0.0092, smooth_iters=6, decimate_ratio=0.25, cutters=cutters
        )

        extras = [head_main]
        # Distinct flat snout disc rim + deep dark nostrils!
        bpy.ops.mesh.primitive_torus_add(
            major_segments=18, minor_segments=7,
            major_radius=0.056, minor_radius=0.012,
            location=(0, -0.245, -0.015), rotation=(math.pi / 2, 0, 0)
        )
        snout_rim = bpy.context.active_object
        snout_rim.data.materials.append(snout_mat)
        extras.append(snout_rim)

        for side in (-1, 1):
            nost = add_ellipsoid((side * 0.026, -0.252, -0.015), (0.014, 0.012, 0.020), segs=10)
            nost.data.materials.append(dark_mat)
            extras.append(nost)

        # Heavy black butcher beard, walrus mustache, sideburns & spiky sculpted boar-bristle mohawk crest!
        beard_sides = voxel_sculpt_fuse([
            add_ellipsoid((-0.118, -0.065, -0.075), (0.064, 0.084, 0.068)),
            add_ellipsoid((0.118, -0.065, -0.075), (0.064, 0.084, 0.068)),
            add_ellipsoid((0, -0.115, -0.075), (0.118, 0.066, 0.036)),
            # Coarse bushy butcher mustache framing under snout
            add_ellipsoid((-0.056, -0.195, -0.058), (0.052, 0.036, 0.024), rot=(0.15, 0.2, -0.35)),
            add_ellipsoid((0.056, -0.195, -0.058), (0.052, 0.036, 0.024), rot=(0.15, -0.2, 0.35)),
            # Sculpted swept-back spiky boar-bristle crest tufts along the crown (replaces flat beret lump!)
            add_cyl((0, -0.055, 0.174), 0.034, 0.008, 0.072, rot=(-0.48, 0, 0), verts=8),
            add_cyl((0, -0.010, 0.184), 0.038, 0.009, 0.082, rot=(-0.56, 0, 0), verts=8),
            add_cyl((0, 0.042, 0.178), 0.036, 0.008, 0.078, rot=(-0.66, 0, 0), verts=8),
            add_cyl((-0.036, 0.005, 0.168), 0.026, 0.007, 0.060, rot=(-0.52, -0.28, 0), verts=8),
            add_cyl((0.036, 0.005, 0.168), 0.026, 0.007, 0.060, rot=(-0.52, 0.28, 0), verts=8),
        ], "BeardSides", hair_mat, voxel_size=0.0085, smooth_iters=4, decimate_ratio=0.30)
        extras.append(beard_sides)

        # Subtle skin-matched forehead frown creases blended cleanly into Bristle's brow
        for fz in (0.088, 0.106):
            wrinkle = add_tube_curve([
                (-0.044, -0.128, fz, 0.0042),
                (0.0, -0.135, fz - 0.004, 0.0048),
                (0.044, -0.128, fz, 0.0042),
            ], f"PigWrinkle_{fz}", fur_mat, res_u=6, bevel_res=3)
            extras.append(wrinkle)

        # Heavy iron ring pierced through Bristle's right drooping pig ear + sculpted forehead brow wrinkles!
        bpy.ops.mesh.primitive_torus_add(
            major_segments=12, minor_segments=6,
            major_radius=0.022, minor_radius=0.005,
            location=(0.245, -0.08, 0.052), rotation=(0.3, math.pi / 2, 0)
        )
        pig_ring = bpy.context.active_object
        pig_ring.data.materials.append(brass_mat)
        extras.append(pig_ring)

        head_final = join_objects(extras, "HeadMesh", origin=(0, 0, 0))

        jaw_beard = voxel_sculpt_fuse([
            add_ellipsoid((0, -0.09, -0.035), (0.102, 0.102, 0.056)),
            add_ellipsoid((0, -0.145, -0.055), (0.070, 0.062, 0.045)),
        ], "JawBeard", hair_mat, voxel_size=0.010, smooth_iters=5, decimate_ratio=0.25)

        tusks = [jaw_beard]
        for side in (-1, 1):
            tusk = add_cyl((side * 0.062, -0.14, 0.014), 0.012, 0.003, 0.050, rot=(-0.22, side * -0.22, 0), verts=10)
            tusk.data.materials.append(horn_mat)
            tusks.append(tusk)
        jaw_final = join_objects(tusks, "JawMesh", origin=(0, 0, 0))
        return head_final, jaw_final

    else:
        # Toar: Massive Dark Espresso Water Buffalo — wide sculpted bovine skull, overhanging horn boss, sharp cheekbones, huge ribbed NURBS horns!
        base_blocks = [
            add_ellipsoid((0, 0.03, 0.04), (0.158, 0.164, 0.154)),             # broad bull skull
            add_ellipsoid((0, -0.062, 0.108), (0.172, 0.098, 0.064)),          # massive overhanging horn boss & brow
            add_ellipsoid((-0.118, -0.052, -0.028), (0.084, 0.086, 0.080)),    # bull cheekbone L
            add_ellipsoid((0.118, -0.052, -0.028), (0.084, 0.086, 0.080)),     # bull cheekbone R
            add_ellipsoid((0, -0.165, 0.028), (0.068, 0.115, 0.048)),          # prominent bovine nasal ridge
            add_box((0, -0.188, -0.035), (0.188, 0.178, 0.122), subsurf=2),    # broad powerful bovine muzzle
            # Broad low-set bull ears beneath horns
            add_ellipsoid((-0.195, 0.015, 0.032), (0.084, 0.038, 0.032), rot=(0, 0.18, 0.12)),
            add_ellipsoid((0.195, 0.015, 0.032), (0.084, 0.038, 0.032), rot=(0, -0.18, -0.12)),
        ]
        cutters = [
            add_ellipsoid((side * 0.075, -0.135, 0.032), (0.042, 0.044, 0.031))
            for side in (-1, 1)
        ]
        head_main = voxel_sculpt_fuse(
            base_blocks, "HeadBase", fur_mat,
            voxel_size=0.0092, smooth_iters=6, decimate_ratio=0.25, cutters=cutters
        )

        extras = [head_main]
        # Wide dark nostrils + heavy gleaming brass septum ring
        for side in (-1, 1):
            nost = add_ellipsoid((side * 0.050, -0.268, -0.032), (0.020, 0.016, 0.018), segs=10)
            nost.data.materials.append(dark_mat)
            extras.append(nost)

        bpy.ops.mesh.primitive_torus_add(
            major_segments=20, minor_segments=7,
            major_radius=0.038, minor_radius=0.0085,
            location=(0, -0.275, -0.078), rotation=(math.pi / 2, 0, 0)
        )
        ring = bpy.context.active_object
        ring.data.materials.append(brass_mat)
        extras.append(ring)

        # Shaggy dark brow fur tuft between Toar's horns + nose bridge battle scar!
        tuft = voxel_sculpt_fuse([
            add_ellipsoid((0, -0.06, 0.155), (0.115, 0.068, 0.048)),
            add_ellipsoid((0, -0.09, 0.135), (0.085, 0.055, 0.035)),
            add_ellipsoid((0, 0.125, 0.065), (0.115, 0.055, 0.095)),
        ], "BullTuft", hair_mat, voxel_size=0.010, smooth_iters=5, decimate_ratio=0.28)
        extras.append(tuft)

        bscar = add_box((-0.035, -0.225, 0.018), (0.052, 0.008, 0.010), rot=(0.2, 0.1, 0.45), subsurf=0)
        bscar.data.materials.append(horn_mat)
        extras.append(bscar)

        # Massive 100% CONTINUOUS sweeping water buffalo horns via NURBS curve + dark base rings!
        for side in (-1, 1):
            horn = add_tube_curve([
                (side * 0.095, 0.02, 0.118, 0.056),
                (side * 0.215, 0.01, 0.132, 0.044),
                (side * 0.325, -0.045, 0.195, 0.030),
                (side * 0.345, -0.115, 0.295, 0.016),
                (side * 0.295, -0.145, 0.365, 0.004),
            ], f"BuffaloHorn_{side}", horn_mat, res_u=12, bevel_res=6, fill_caps=True)
            extras.append(horn)

            for r_off in (0.125, 0.16, 0.195, 0.23):
                bpy.ops.mesh.primitive_torus_add(
                    major_segments=14, minor_segments=6,
                    major_radius=0.054 - (r_off - 0.125) * 0.12, minor_radius=0.0075,
                    location=(side * r_off, 0.015, 0.124 + (r_off - 0.125) * 0.15), rotation=(0, math.pi / 2, 0)
                )
                hring = bpy.context.active_object
                hring.data.materials.append(hair_mat)
                extras.append(hring)

        # Heavy brass ear tag ring on Toar's right ear + draped brass nose-to-ear chain!
        bpy.ops.mesh.primitive_torus_add(
            major_segments=12, minor_segments=6,
            major_radius=0.022, minor_radius=0.005,
            location=(0.235, 0.015, 0.015), rotation=(math.pi / 2, 0, 0)
        )
        bull_ear_ring = bpy.context.active_object
        bull_ear_ring.data.materials.append(brass_mat)
        extras.append(bull_ear_ring)

        nose_ear_chain = add_tube_curve([
            (0.032, -0.275, -0.082, 0.0045),
            (0.135, -0.205, -0.095, 0.0045),
            (0.215, -0.085, -0.045, 0.0045),
            (0.232, 0.010, 0.008, 0.0045),
        ], "NoseEarChain", brass_mat, res_u=10, bevel_res=4, fill_caps=False)
        extras.append(nose_ear_chain)

        head_final = join_objects(extras, "HeadMesh", origin=(0, 0, 0))

        jaw_final = voxel_sculpt_fuse([
            add_ellipsoid((0, -0.11, -0.022), (0.086, 0.112, 0.036)),
            add_ellipsoid((0, -0.17, -0.026), (0.066, 0.052, 0.028)),
        ], "JawMesh", snout_mat, voxel_size=0.010, smooth_iters=5, decimate_ratio=0.25)
        return head_final, jaw_final


def build_sculpted_arms(style, sleeve_mat, arm_fur_mat, glove_mat, tattoo_mat):
    """
    Creates 100% CONTINUOUS anatomical LeftArmMesh & RightArmMesh using NURBS curves
    embedded 3cm into the shoulder socket -> elbow -> forearm -> sculpted hand + thumb!
    Guaranteed ZERO air gaps or floating segments on any species!
    """
    thick = 1.18 if style == "toar" else 1.14 if style == "bristle" else 0.78 if style == "foxy" else 1.02
    arms = []

    for side, name in ((-1, "LeftArmMesh"), (1, "RightArmMesh")):
        upper_mat = arm_fur_mat if style == "scubby" else sleeve_mat
        fore_mat = glove_mat if style == "foxy" else arm_fur_mat if style in ("scubby", "bristle", "toar") else sleeve_mat

        # Continuous sculpted upper arm with organic deltoid/bicep muscle swell -> elbow!
        upper_curve = add_tube_curve([
            (-side * 0.035, 0.005, 0.014, 0.072 * thick),
            (side * 0.008, -0.025, -0.032, 0.068 * thick),
            (side * 0.024, -0.095, -0.135, 0.062 * thick),
            (side * 0.026, -0.165, -0.232, 0.048 * thick),
        ], f"{name}_Upper", upper_mat, res_u=10, bevel_res=5, fill_caps=True)

        # Continuous anatomical forearm (meaty brachioradialis taper down to slender wrist!)
        fore_curve = add_tube_curve([
            (side * 0.026, -0.155, -0.228, 0.052 * thick),
            (side * 0.016, -0.235, -0.235, 0.047 * thick),
            (-side * 0.012, -0.345, -0.235, 0.036 * thick),
            (-side * 0.028, -0.432, -0.235, 0.034 * thick),
        ], f"{name}_Fore", fore_mat, res_u=10, bevel_res=5, fill_caps=True)

        # Rolled-up shirt sleeve cuff ring at elbow for Bristle & Toar (sharp clothing realism!)
        cuff_parts = []
        if style in ("bristle", "toar"):
            bpy.ops.mesh.primitive_torus_add(
                major_segments=14, minor_segments=6,
                major_radius=0.053 * thick, minor_radius=0.014 * thick,
                location=(side * 0.024, -0.160, -0.228), rotation=(math.pi / 2 + 0.25, 0, side * 0.12)
            )
            rcuff = bpy.context.active_object
            rcuff.data.materials.append(sleeve_mat)
            cuff_parts.append(rcuff)

        # Articulated sculpted hand: palm + 4 distinct curved fingers + opposable thumb + dark claws!
        hand_mat = arm_fur_mat if style == "foxy" else fore_mat
        palm = add_ellipsoid((-side * 0.024, -0.422, -0.234), (0.042 * thick, 0.046, 0.026 * thick), segs=12)
        palm.data.materials.append(fore_mat)
        hand_parts = [palm]

        # 4 distinct curled fingers reaching smoothly around cards / weapon
        for fi, fx_off in enumerate((-0.028, -0.010, 0.009, 0.026)):
            flen = 0.058 if fi in (1, 2) else 0.050
            f_curve = add_tube_curve([
                (-side * 0.024 + fx_off * thick, -0.448, -0.232, 0.0105 * thick),
                (-side * 0.024 + fx_off * thick, -0.448 - flen * 0.65, -0.236, 0.009 * thick),
                (-side * 0.024 + fx_off * thick, -0.448 - flen, -0.248, 0.007 * thick),
            ], f"{name}_Finger_{fi}", hand_mat, res_u=5, bevel_res=4)
            hand_parts.append(f_curve)

        # Opposable thumb
        thumb_curve = add_tube_curve([
            (-side * 0.052, -0.408, -0.226, 0.013 * thick),
            (-side * 0.072, -0.435, -0.218, 0.011 * thick),
            (-side * 0.080, -0.462, -0.216, 0.0085 * thick),
        ], f"{name}_Thumb", hand_mat, res_u=5, bevel_res=4)
        hand_parts.append(thumb_curve)

        parts = [upper_curve, fore_curve, *cuff_parts, *hand_parts]

        # Scubby's iconic dark tattoo bands + chunky watch on left wrist; Bristle's forearm bandage; Toar's studded cuff & gold pinky ring!
        if style == "scubby":
            for ty in (-0.23, -0.29):
                bpy.ops.mesh.primitive_torus_add(
                    major_segments=14, minor_segments=6,
                    major_radius=0.046 * thick, minor_radius=0.008,
                    location=(side * 0.014, ty, -0.235), rotation=(math.pi / 2, 0, side * 0.14)
                )
                band = bpy.context.active_object
                band.data.materials.append(tattoo_mat)
                parts.append(band)
            if side == -1:
                bpy.ops.mesh.primitive_torus_add(
                    major_segments=14, minor_segments=6,
                    major_radius=0.042 * thick, minor_radius=0.010,
                    location=(0.018, -0.355, -0.234), rotation=(math.pi / 2, 0, 0)
                )
                watch = bpy.context.active_object
                watch.data.materials.append(glove_mat)
                parts.append(watch)
        elif style == "bristle" and side == -1:
            for by in (-0.26, -0.295, -0.33):
                bpy.ops.mesh.primitive_torus_add(
                    major_segments=14, minor_segments=6,
                    major_radius=0.045 * thick, minor_radius=0.012,
                    location=(side * 0.008, by, -0.235), rotation=(math.pi / 2, 0, side * 0.12)
                )
                wrap = bpy.context.active_object
                wrap.data.materials.append(sleeve_mat)
                parts.append(wrap)
        elif style == "toar":
            bpy.ops.mesh.primitive_torus_add(
                major_segments=14, minor_segments=6,
                major_radius=0.040 * thick, minor_radius=0.011,
                location=(-side * 0.016, -0.355, -0.234), rotation=(math.pi / 2, 0, side * 0.14)
            )
            cuff = bpy.context.active_object
            cuff.data.materials.append(tattoo_mat)
            parts.append(cuff)
            for si in range(4):
                sa = (si / 4) * math.pi * 2
                st = add_ellipsoid(
                    (-side * 0.016 + math.cos(sa) * 0.049 * thick, -0.355, -0.234 + math.sin(sa) * 0.049 * thick),
                    (0.007, 0.007, 0.007), segs=6
                )
                st.data.materials.append(sleeve_mat)
                parts.append(st)

        # Add subtle rings on fingers & silver wrist bangles for Foxy!
        if style in ("scubby", "toar"):
            bpy.ops.mesh.primitive_torus_add(
                major_segments=10, minor_segments=5,
                major_radius=0.0115 * thick, minor_radius=0.0035,
                location=(-side * 0.024 + 0.009 * thick, -0.468, -0.236), rotation=(math.pi / 2, 0, 0)
            )
            ring_f = bpy.context.active_object
            ring_f.data.materials.append(sleeve_mat if style == "toar" else tattoo_mat)
            parts.append(ring_f)
        elif style == "foxy":
            for wy in (-0.34, -0.365):
                bpy.ops.mesh.primitive_torus_add(
                    major_segments=14, minor_segments=5,
                    major_radius=0.039 * thick, minor_radius=0.005,
                    location=(-side * 0.014, wy, -0.234), rotation=(math.pi / 2, 0, 0)
                )
                bangle = bpy.context.active_object
                bangle.data.materials.append(arm_fur_mat)
                parts.append(bangle)

        arm = join_objects(parts, name, origin=(0, 0, 0))
        arms.append(arm)

    return arms


def build_character(spec):
    clear_scene()
    cid = spec["id"]

    fur_mat = make_pbr_mat("FurMat", spec["fur"], roughness=0.84, metallic=0.02)
    snout_mat = make_pbr_mat("SnoutMat", spec["snout"], roughness=0.78, metallic=0.02)
    cloth_mat = make_pbr_mat("ClothMat", spec["cloth"], roughness=0.68, metallic=0.08)
    trim_mat = make_pbr_mat("TrimMat", spec["trim"], roughness=0.72, metallic=0.06)
    accent_mat = make_pbr_mat("AccentMat", spec["accent"], roughness=0.66, metallic=0.08)
    hair_mat = make_pbr_mat("HairMat", spec["hair"], roughness=0.82, metallic=0.02)
    dark_mat = make_pbr_mat("DarkDetailMat", (0.03, 0.03, 0.03), roughness=0.22, metallic=0.14)
    horn_mat = make_pbr_mat("HornMat", (0.72, 0.66, 0.54), roughness=0.42, metallic=0.05)
    metal_mat = make_pbr_mat("MetalAccMat", spec["metal"], roughness=0.20, metallic=0.95)
    glove_mat = make_pbr_mat("GloveMat", (0.06, 0.05, 0.07), roughness=0.50, metallic=0.12)

    build_anatomical_torso(cid, cloth_mat, fur_mat, trim_mat, metal_mat, accent_mat)
    build_sculpted_head_and_jaw(cid, fur_mat, snout_mat, dark_mat, horn_mat, metal_mat, hair_mat)
    build_sculpted_arms(cid, cloth_mat, fur_mat, glove_mat, dark_mat)

    export_asset(cid)


CHARACTER_SPECS = [
    {
        "id": "scubby",
        # Rottweiler watchdog: dark warm-charcoal/brown fur so it contrasts clearly against the jet-black tank top + gold chain!
        "fur": (0.20, 0.14, 0.11),
        "snout": (0.64, 0.42, 0.23),
        "cloth": (0.05, 0.05, 0.06),
        "trim": (0.24, 0.14, 0.08),
        "accent": (0.18, 0.17, 0.19),
        "hair": (0.07, 0.06, 0.06),
        "metal": (0.94, 0.72, 0.18),
    },
    {
        "id": "foxy",
        # Rich auburn-orange red fox, cream cheek ruffs & chest/neck, gothic black dress, silver cross!
        "fur": (0.70, 0.22, 0.07),
        "snout": (0.92, 0.85, 0.75),
        "cloth": (0.05, 0.04, 0.06),
        "trim": (0.92, 0.85, 0.75),
        "accent": (0.14, 0.08, 0.16),
        "hair": (0.04, 0.04, 0.05),
        "metal": (0.86, 0.89, 0.94),
    },
    {
        "id": "bristle",
        # Heavy rosy-pink butcher pig, tight worn white t-shirt, dark crimson-brown butcher apron, thick black beard!
        "fur": (0.79, 0.50, 0.44),
        "snout": (0.86, 0.56, 0.50),
        "cloth": (0.86, 0.83, 0.78),
        "trim": (0.10, 0.08, 0.07),
        "accent": (0.24, 0.11, 0.10),
        "hair": (0.05, 0.04, 0.04),
        "metal": (0.58, 0.58, 0.62),
    },
    {
        "id": "toar",
        # Massive dark espresso water buffalo, fitted jet-black bouncer shirt, cognac leather suspenders & belt, brass ring!
        "fur": (0.21, 0.13, 0.09),
        "snout": (0.12, 0.09, 0.08),
        "cloth": (0.06, 0.06, 0.07),
        "trim": (0.40, 0.19, 0.08),
        "accent": (0.14, 0.13, 0.15),
        "hair": (0.08, 0.06, 0.05),
        "metal": (0.90, 0.66, 0.18),
    },
]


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
    print("[Blender] All 11 sculpted models exported successfully!")
