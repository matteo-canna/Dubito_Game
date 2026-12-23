"""
Oggetti di scena di Dubito! (revolver, bicchiere, bottiglia, posacenere, lampada, bicchiere dei dadi, fiala).
I personaggi e gli animali del locale si generano con build_cast.py.

Uso:
  blender --background --factory-startup --python blender/generate_assets.py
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


"""
Oggetti di scena di Dubito! (revolver, bicchiere, bottiglia, posacenere, lampada, bicchiere dei dadi, fiala).
I personaggi e gli animali del locale si generano con build_cast.py.

Uso:
  blender --background --factory-startup --python blender/generate_assets.py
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


if __name__ == "__main__":
    build_whiskey_glass()
    build_whiskey_bottle()
    build_ashtray()
    build_cage_lamp()
    print("[Blender] All 11 sculpted models exported successfully!")
