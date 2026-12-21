"""
Headless Blender 4.5 LTS asset generator for Liar's Bar Demo.
Generates editable .blend files in blender/sources/ and optimized .glb files in client/public/models/.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python blender/generate_assets.py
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


def make_pbr_mat(name, base_color, roughness=0.5, metallic=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "OPAQUE"
    return mat


def shade_smooth(obj):
    if obj.type != "MESH":
        return
    for poly in obj.data.polygons:
        poly.use_smooth = True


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


def build_revolver():
    clear_scene()
    gun_metal = make_pbr_mat("GunMetal", (0.14, 0.16, 0.19), roughness=0.28, metallic=0.92)
    dark_steel = make_pbr_mat("DarkSteel", (0.07, 0.08, 0.10), roughness=0.38, metallic=0.88)
    wood_grip = make_pbr_mat("WalnutGrip", (0.24, 0.11, 0.05), roughness=0.55, metallic=0.04)
    brass = make_pbr_mat("BrassSight", (0.72, 0.52, 0.18), roughness=0.25, metallic=0.95)

    # Note: In Blender Z is up, -Y or +Y is forward; GLTF export maps Blender (X, Y, Z) -> Three.js (X, Z, -Y)
    # Build revolver pointing along -Y in Blender so it points +Z in Three.js!

    # Receiver Frame
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.0, 0.0))
    frame = bpy.context.active_object
    frame.name = "Frame"
    frame.scale = (0.022, 0.068, 0.036)
    bpy.ops.object.transform_apply(scale=True)
    bev = frame.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.004
    bev.segments = 2
    frame.data.materials.append(gun_metal)
    shade_smooth(frame)

    # Top Strap + Barrel
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.014, depth=0.21, location=(0, -0.155, 0.018), rotation=(math.pi / 2, 0, 0))
    barrel = bpy.context.active_object
    barrel.name = "Barrel"
    barrel.data.materials.append(gun_metal)
    shade_smooth(barrel)

    # Under-barrel ejector rod
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.006, depth=0.14, location=(0, -0.125, -0.002), rotation=(math.pi / 2, 0, 0))
    rod = bpy.context.active_object
    rod.name = "EjectorRod"
    rod.data.materials.append(dark_steel)
    shade_smooth(rod)

    # Front Brass Sight
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.245, 0.036))
    sight = bpy.context.active_object
    sight.name = "FrontSight"
    sight.scale = (0.004, 0.014, 0.01)
    bpy.ops.object.transform_apply(scale=True)
    sight.data.materials.append(brass)

    # Fluted 6-chamber Cylinder
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.031, depth=0.064, location=(0, -0.015, 0.012), rotation=(math.pi / 2, 0, 0))
    cyl = bpy.context.active_object
    cyl.name = "Cylinder"
    cyl.data.materials.append(dark_steel)
    shade_smooth(cyl)

    # Trigger Guard
    bpy.ops.mesh.primitive_torus_add(major_radius=0.024, minor_radius=0.0045, location=(0, 0.015, -0.035), rotation=(0, math.pi / 2, 0))
    guard = bpy.context.active_object
    guard.name = "TriggerGuard"
    guard.data.materials.append(dark_steel)
    shade_smooth(guard)

    # Hammer
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.062, 0.026), rotation=(-0.45, 0, 0))
    hammer = bpy.context.active_object
    hammer.name = "Hammer"
    hammer.scale = (0.009, 0.018, 0.024)
    bpy.ops.object.transform_apply(scale=True)
    hammer.data.materials.append(dark_steel)

    # Ergonomic Walnut Grip
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.072, -0.072), rotation=(-0.38, 0, 0))
    grip = bpy.context.active_object
    grip.name = "Grip"
    grip.scale = (0.021, 0.032, 0.068)
    bpy.ops.object.transform_apply(scale=True)
    gbev = grip.modifiers.new("Bevel", "BEVEL")
    gbev.width = 0.006
    gbev.segments = 3
    grip.data.materials.append(wood_grip)
    shade_smooth(grip)

    export_asset("revolver")


def build_whiskey_glass():
    clear_scene()
    glass_mat = make_pbr_mat("CrystalGlass", (0.92, 0.90, 0.86), roughness=0.08, metallic=0.05, alpha=0.42)
    whiskey_mat = make_pbr_mat("AmberWhiskey", (0.68, 0.30, 0.05), roughness=0.12, metallic=0.0, alpha=0.88)
    ice_mat = make_pbr_mat("IceCube", (0.85, 0.93, 0.98), roughness=0.18, metallic=0.0, alpha=0.72)

    # Outer tumbler glass
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.043, depth=0.095, location=(0, 0, 0.0475))
    glass = bpy.context.active_object
    glass.name = "GlassBody"
    solid = glass.modifiers.new("Solidify", "SOLIDIFY")
    solid.thickness = 0.004
    glass.data.materials.append(glass_mat)
    shade_smooth(glass)

    # Amber whiskey liquid inside
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.037, depth=0.042, location=(0, 0, 0.032))
    liquid = bpy.context.active_object
    liquid.name = "WhiskeyLiquid"
    liquid.data.materials.append(whiskey_mat)
    shade_smooth(liquid)

    # Ice cube floating tilted
    bpy.ops.mesh.primitive_cube_add(size=0.026, location=(0.006, -0.004, 0.046), rotation=(0.3, 0.5, 0.2))
    ice = bpy.context.active_object
    ice.name = "IceCube"
    bev = ice.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.003
    bev.segments = 2
    ice.data.materials.append(ice_mat)
    shade_smooth(ice)

    export_asset("whiskey_glass")


def build_ashtray():
    clear_scene()
    brass = make_pbr_mat("AgedBrass", (0.52, 0.39, 0.19), roughness=0.34, metallic=0.88)
    ash_mat = make_pbr_mat("Ash", (0.22, 0.21, 0.20), roughness=0.95, metallic=0.0)
    paper = make_pbr_mat("CigPaper", (0.92, 0.89, 0.82), roughness=0.85, metallic=0.0)
    filter_mat = make_pbr_mat("CigFilter", (0.72, 0.42, 0.16), roughness=0.8, metallic=0.0)
    ember = make_pbr_mat("Ember", (0.95, 0.18, 0.04), roughness=0.5, metallic=0.0)

    # Brass rim dish
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.088, depth=0.026, location=(0, 0, 0.013))
    dish = bpy.context.active_object
    dish.name = "AshtrayDish"
    dish.data.materials.append(brass)
    shade_smooth(dish)

    # Inner dark ash bed
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.068, depth=0.008, location=(0, 0, 0.024))
    ash = bpy.context.active_object
    ash.name = "AshBed"
    ash.data.materials.append(ash_mat)

    # Resting cigarette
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

    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.0046, location=(0.005, 0.009, 0.029))
    tip = bpy.context.active_object
    tip.name = "CigaretteEmber"
    tip.data.materials.append(ember)

    export_asset("ashtray")


if __name__ == "__main__":
    build_revolver()
    build_whiskey_glass()
    build_ashtray()
    print("[Blender] All 3D props generated successfully!")
