"""
Headless Blender 4.5 LTS environment asset generator for Dubito! (Underground Speakeasy Pub).
Exports 8 detailed, lightweight (<90 KB each) 3D pub furniture & decor .glb models for 60 FPS:
  1. pub_chair.glb         - Curved bistro speakeasy wood chair with padded burgundy seat & turned legs
  2. bar_stool.glb         - Turned wood & brass-ring bar stool with tufted crimson leather cushion
  3. oak_barrel.glb        - Bulging staved oak whiskey barrel with iron hoops, rivets & brass tap
  4. wurlitzer_jukebox.glb - Art Deco Wurlitzer 1015 jukebox with neon arches, vinyl stack & brass grille
  5. wall_sconce.glb       - Curved brass gooseneck wall sconce with warm glowing amber glass shade
  6. beer_tap_tower.glb    - Polished brass 3-tap draft beer tower with mahogany handles & drip tray
  7. cash_register.glb     - Antique ornate brass cash register for the speakeasy back-bar counter
  8. side_table.glb        - Turned-leg bistro side table with curved tripod feet, bottle & wax candelabrum

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python blender/generate_environment.py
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
    for curve in list(bpy.data.curves):
        bpy.data.curves.remove(curve)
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


def apply_mods(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception:
            pass


def add_bevel(obj, width=0.006, segments=2):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    shade_smooth(obj)


def add_tube_curve(points_radii, name, material, res_u=10, bevel_res=5, fill_caps=True):
    curve_data = bpy.data.curves.new(name=f"{name}_Curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.resolution_u = res_u
    curve_data.bevel_depth = 1.0
    curve_data.bevel_resolution = bevel_res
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


def add_lathe_mesh(profile_rz, name, material, segs=22, cap=True):
    """Creates a clean revolved mesh from a list of (radius, z) points (turned wood, barrels, vases!)."""
    verts = []
    faces = []
    rings = len(profile_rz)
    for r, z in profile_rz:
        for i in range(segs):
            ang = (i / segs) * math.pi * 2
            verts.append((math.cos(ang) * r, math.sin(ang) * r, z))

    for ri in range(rings - 1):
        base0 = ri * segs
        base1 = (ri + 1) * segs
        for i in range(segs):
            ni = (i + 1) % segs
            faces.append((base0 + i, base0 + ni, base1 + ni, base1 + i))

    # Cap bottom & top if open (skip for hollow rings like table rails!)
    if cap and profile_rz[0][0] > 0.001:
        c_bot = len(verts)
        verts.append((0.0, 0.0, profile_rz[0][1]))
        for i in range(segs):
            ni = (i + 1) % segs
            faces.append((c_bot, ni, i))
    if cap and profile_rz[-1][0] > 0.001:
        c_top = len(verts)
        verts.append((0.0, 0.0, profile_rz[-1][1]))
        base_last = (rings - 1) * segs
        for i in range(segs):
            ni = (i + 1) % segs
            faces.append((c_top, base_last + i, base_last + ni))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    mesh.validate(verbose=False)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    shade_smooth(obj)
    return obj


def export_asset(name):
    for obj in list(bpy.data.objects):
        if obj.type == "MESH" and obj.data:
            apply_mods(obj)
            obj.data.validate(verbose=False)

    # Merge static meshes into a single multi-material mesh (keeps CandleFlame & FeltSurface separate for runtime hooks).
    # This collapses 15-40 separate draw calls per prop down to 1 draw call per material (~75-85% fewer WebGL draw calls!)
    # while keeping 100% identical geometry, normals, and PBR materials.
    keep_separate = ("CandleFlame", "FeltSurface")
    static_meshes = [
        o for o in bpy.data.objects
        if o.type == "MESH" and o.data and not any(k in o.name for k in keep_separate)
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
    print(f"[Blender Env] Exported {glb_path}")


# 1. SPEAKEASY CURVED WOOD & TUFTED LEATHER CHAIR (faces -Y in Blender -> +Z in Three.js!)
def build_pub_chair():
    clear_scene()
    wood = make_pbr_mat("ChairWalnut", (0.19, 0.10, 0.055), roughness=0.48, metallic=0.06)
    dark_wood = make_pbr_mat("ChairDarkWood", (0.12, 0.06, 0.035), roughness=0.55, metallic=0.05)
    leather = make_pbr_mat("ChairBurgundyLeather", (0.28, 0.06, 0.07), roughness=0.46, metallic=0.08)
    brass = make_pbr_mat("ChairBrassStud", (0.82, 0.62, 0.22), roughness=0.25, metallic=0.92)

    # Rounded wooden seat frame + plush curved burgundy leather cushion
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.04, 0.465))
    frame = bpy.context.active_object
    frame.scale = (0.54, 0.50, 0.055)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(frame, 0.016, 2)
    frame.data.materials.append(wood)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.03, 0.505))
    cushion = bpy.context.active_object
    cushion.scale = (0.48, 0.44, 0.045)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(cushion, 0.018, 2)
    cushion.data.materials.append(leather)

    # 4 Turned chair legs (front slightly curved out, rear continuing smoothly into curved backrest!)
    for sx in (-1, 1):
        # Front turned leg
        leg_f = add_tube_curve([
            (sx * 0.225, -0.175, 0.45, 0.024),
            (sx * 0.23, -0.185, 0.26, 0.021),
            (sx * 0.235, -0.195, 0.14, 0.025),
            (sx * 0.24, -0.20, 0.0, 0.017),
        ], f"FrontLeg_{sx}", wood, res_u=8, bevel_res=5)

        # Rear leg sweeping cleanly upward into backrest stile
        leg_b = add_tube_curve([
            (sx * 0.24, 0.28, 0.0, 0.018),
            (sx * 0.23, 0.26, 0.46, 0.024),
            (sx * 0.235, 0.285, 0.78, 0.022),
            (sx * 0.22, 0.305, 1.07, 0.020),
        ], f"RearStile_{sx}", wood, res_u=10, bevel_res=5)

        # Side stretcher rung
        add_tube_curve([
            (sx * 0.228, -0.18, 0.19, 0.012),
            (sx * 0.232, 0.265, 0.19, 0.012),
        ], f"SideStretcher_{sx}", dark_wood, res_u=4, bevel_res=4)

    # Front & rear cross stretchers
    for y_pos in (-0.18, 0.265):
        add_tube_curve([
            (-0.23, y_pos, 0.16, 0.012),
            (0.23, y_pos, 0.16, 0.012),
        ], f"CrossStretcher_{y_pos}", dark_wood, res_u=4, bevel_res=4)

    # Graceful arched top crest rail (Bistro / Speakeasy style!)
    add_tube_curve([
        (-0.235, 0.30, 1.04, 0.022),
        (-0.15, 0.315, 1.12, 0.026),
        (0.0, 0.325, 1.145, 0.028),
        (0.15, 0.315, 1.12, 0.026),
        (0.235, 0.30, 1.04, 0.022),
    ], "TopCrestRail", wood, res_u=12, bevel_res=5)

    # Lower backrest lumbar rail
    add_tube_curve([
        (-0.23, 0.275, 0.64, 0.016),
        (0.0, 0.295, 0.65, 0.018),
        (0.23, 0.275, 0.64, 0.016),
    ], "LowerBackRail", wood, res_u=8, bevel_res=4)

    # 5 Curved vertical backrest spindles
    for x_sp in (-0.15, -0.075, 0.0, 0.075, 0.15):
        z_top = 1.13 - abs(x_sp) * 0.22
        add_tube_curve([
            (x_sp, 0.265, 0.48, 0.010),
            (x_sp, 0.292, 0.80, 0.012),
            (x_sp, 0.315, z_top, 0.010),
        ], f"Spindle_{x_sp}", dark_wood, res_u=6, bevel_res=4)

    # Subtle decorative brass corner tacks on front seat lip
    for x_t in (-0.18, -0.09, 0.0, 0.09, 0.18):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=0.007, location=(x_t, -0.215, 0.47))
        bpy.context.active_object.data.materials.append(brass)

    export_asset("pub_chair")


# 2. SPEAKEASY BAR STOOL (Tufted leather cushion + 4 flared turned legs + brass footring)
def build_bar_stool():
    clear_scene()
    wood = make_pbr_mat("StoolWalnut", (0.18, 0.09, 0.05), roughness=0.50, metallic=0.06)
    leather = make_pbr_mat("StoolLeather", (0.36, 0.07, 0.08), roughness=0.42, metallic=0.08)
    brass = make_pbr_mat("StoolBrass", (0.86, 0.66, 0.22), roughness=0.22, metallic=0.94)

    # Wooden under-seat rim
    add_lathe_mesh([
        (0.16, 0.65),
        (0.185, 0.66),
        (0.19, 0.695),
        (0.17, 0.70),
    ], "SeatRim", wood, segs=22)

    # Padded burgundy leather cushion with gentle dome
    add_lathe_mesh([
        (0.175, 0.695),
        (0.192, 0.715),
        (0.188, 0.755),
        (0.155, 0.775),
        (0.08, 0.785),
        (0.002, 0.788),
    ], "LeatherCushion", leather, segs=22)

    # Center brass tuft button
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=0.014, location=(0, 0, 0.786))
    btn = bpy.context.active_object
    btn.scale = (1, 1, 0.45)
    btn.data.materials.append(brass)

    # 4 Splayed turned legs
    for i in range(4):
        ang = (i * math.pi) / 2 + math.pi / 4
        ca, sa = math.cos(ang), math.sin(ang)
        add_tube_curve([
            (ca * 0.135, sa * 0.135, 0.66, 0.020),
            (ca * 0.165, sa * 0.165, 0.42, 0.018),
            (ca * 0.195, sa * 0.195, 0.20, 0.020),
            (ca * 0.215, sa * 0.215, 0.0, 0.015),
        ], f"StoolLeg_{i}", wood, res_u=8, bevel_res=5)

    # Brass footrest ring + inner wooden cross-brace ring
    bpy.ops.mesh.primitive_torus_add(major_segments=24, minor_segments=7, major_radius=0.195, minor_radius=0.012, location=(0, 0, 0.24))
    bpy.context.active_object.data.materials.append(brass)

    bpy.ops.mesh.primitive_torus_add(major_segments=20, minor_segments=6, major_radius=0.155, minor_radius=0.011, location=(0, 0, 0.48))
    bpy.context.active_object.data.materials.append(wood)

    export_asset("bar_stool")


# 3. BULGING OAK WHISKEY BARREL (Curved lathe body + 4 riveted iron hoops + brass spigot!)
def build_oak_barrel():
    clear_scene()
    oak = make_pbr_mat("AgedOak", (0.28, 0.15, 0.08), roughness=0.76, metallic=0.04)
    dark_oak = make_pbr_mat("BarrelHead", (0.20, 0.10, 0.055), roughness=0.82, metallic=0.04)
    iron = make_pbr_mat("WroughtIron", (0.09, 0.09, 0.10), roughness=0.45, metallic=0.86)
    brass = make_pbr_mat("SpigotBrass", (0.82, 0.60, 0.18), roughness=0.25, metallic=0.94)

    # True bulging whiskey barrel profile
    add_lathe_mesh([
        (0.27, 0.0),
        (0.305, 0.12),
        (0.345, 0.30),
        (0.360, 0.45),
        (0.345, 0.60),
        (0.305, 0.78),
        (0.27, 0.90),
    ], "BarrelBody", oak, segs=24)

    # Recessed top lid rim
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.25, depth=0.02, location=(0, 0, 0.88))
    bpy.context.active_object.data.materials.append(dark_oak)

    # 4 Forged iron hoops hugging exact bulging radii
    for hz, hr in ((0.10, 0.302), (0.29, 0.346), (0.61, 0.346), (0.80, 0.302)):
        bpy.ops.mesh.primitive_torus_add(
            major_segments=24, minor_segments=6,
            major_radius=hr, minor_radius=0.016,
            location=(0, 0, hz)
        )
        hoop = bpy.context.active_object
        hoop.scale = (1.0, 1.0, 1.5)
        hoop.data.materials.append(iron)

    # Brass whiskey tap spigot on the front (-Y)
    add_tube_curve([
        (0.0, -0.31, 0.18, 0.018),
        (0.0, -0.41, 0.18, 0.015),
        (0.0, -0.43, 0.14, 0.012),
    ], "BrassSpigot", brass, res_u=8, bevel_res=5)

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.008, depth=0.065, location=(0, -0.39, 0.215), rotation=(0, math.pi / 2, 0))
    bpy.context.active_object.data.materials.append(brass)

    export_asset("oak_barrel")


# 4. ART DECO WURLITZER 1015 JUKEBOX (Glowing neon arch, vinyl stack window, brass speaker grille!)
def build_wurlitzer_jukebox():
    clear_scene()
    mahogany = make_pbr_mat("JukeMahogany", (0.24, 0.09, 0.045), roughness=0.38, metallic=0.14)
    chrome = make_pbr_mat("JukeChrome", (0.82, 0.84, 0.88), roughness=0.18, metallic=0.96)
    brass = make_pbr_mat("JukeBrass", (0.84, 0.62, 0.22), roughness=0.24, metallic=0.92)
    amber_neon = make_pbr_mat("JukeAmberNeon", (1.0, 0.62, 0.16), roughness=0.2, emission=(1.0, 0.58, 0.14), emission_strength=3.2)
    red_neon = make_pbr_mat("JukeRedNeon", (0.95, 0.16, 0.14), roughness=0.2, emission=(1.0, 0.18, 0.14), emission_strength=2.8)
    teal_neon = make_pbr_mat("JukeTealNeon", (0.14, 0.82, 0.92), roughness=0.2, emission=(0.15, 0.85, 0.95), emission_strength=2.4)
    vinyl = make_pbr_mat("JukeVinyl", (0.04, 0.04, 0.05), roughness=0.22, metallic=0.2)
    glass = make_pbr_mat("JukeGlass", (0.88, 0.92, 0.96), roughness=0.08, metallic=0.1, alpha=0.30)

    # Lower wooden cabinet + curved Art Deco plinth
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.55))
    base = bpy.context.active_object
    base.scale = (0.98, 0.62, 1.10)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(base, 0.035, 2)
    base.data.materials.append(mahogany)

    # Iconic arched top housing
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.49, depth=0.60, location=(0, 0, 1.10), rotation=(math.pi / 2, 0, 0))
    arch = bpy.context.active_object
    arch.data.materials.append(mahogany)
    shade_smooth(arch)

    # Double glowing neon bubble tubes framing the entire arch (outer amber, inner crimson!)
    for rad, mat, y_off in ((0.475, amber_neon, -0.305), (0.415, red_neon, -0.312)):
        pts = []
        for i in range(13):
            ang = math.pi * (i / 12)
            pts.append((math.cos(ang) * rad, y_off, 1.10 + math.sin(ang) * rad, 0.024))
        add_tube_curve(pts, f"NeonArch_{rad}", mat, res_u=12, bevel_res=5)

    # Vertical glowing side pilasters
    for sx in (-1, 1):
        add_tube_curve([
            (sx * 0.45, -0.31, 0.14, 0.028),
            (sx * 0.45, -0.31, 1.10, 0.028),
        ], f"SideTube_{sx}", amber_neon, res_u=6, bevel_res=5)
        add_tube_curve([
            (sx * 0.39, -0.31, 0.14, 0.016),
            (sx * 0.39, -0.31, 1.10, 0.016),
        ], f"ChromeTrim_{sx}", chrome, res_u=6, bevel_res=4)

    # Illuminated record display window with stacked black 78rpm vinyl records!
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.33, depth=0.06, location=(0, -0.28, 1.15), rotation=(math.pi / 2, 0, 0))
    win = bpy.context.active_object
    win.data.materials.append(glass)
    shade_smooth(win)

    for vi in range(4):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.14, depth=0.015, location=(0, -0.22, 1.06 + vi * 0.032))
        disc = bpy.context.active_object
        disc.data.materials.append(vinyl)
        shade_smooth(disc)

    # Teal song-selector illuminated strip
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.315, 0.88))
    sel = bpy.context.active_object
    sel.scale = (0.68, 0.04, 0.14)
    bpy.ops.object.transform_apply(scale=True)
    sel.data.materials.append(teal_neon)

    # Curved brass speaker grille ribs at the bottom
    for gx in (-0.24, -0.14, -0.05, 0.05, 0.14, 0.24):
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.014, depth=0.58, location=(gx, -0.315, 0.44))
        rib = bpy.context.active_object
        rib.data.materials.append(brass)
        shade_smooth(rib)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.315, 0.10))
    kick = bpy.context.active_object
    kick.scale = (0.92, 0.06, 0.10)
    bpy.ops.object.transform_apply(scale=True)
    kick.data.materials.append(chrome)

    export_asset("wurlitzer_jukebox")


# 5. ART DECO BRASS WALL SCONCE WITH WARM GLOWING GLASS SHADE (mounts flush to wall at Y=0, protrudes toward -Y -> +Z in Three.js)
def build_wall_sconce():
    clear_scene()
    brass = make_pbr_mat("SconceBrass", (0.76, 0.56, 0.20), roughness=0.26, metallic=0.94)
    amber_glass = make_pbr_mat(
        "SconceAmberGlass", (1.0, 0.72, 0.34), roughness=0.18, metallic=0.05,
        emission=(1.0, 0.64, 0.24), emission_strength=2.6
    )

    # Ornate brass wall backplate
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.085, depth=0.028, location=(0, -0.014, 0), rotation=(math.pi / 2, 0, 0))
    plate = bpy.context.active_object
    plate.scale = (0.82, 1.0, 1.35)
    bpy.ops.object.transform_apply(scale=True)
    plate.data.materials.append(brass)
    shade_smooth(plate)

    # Graceful S-curved brass gooseneck arm
    add_tube_curve([
        (0.0, -0.02, -0.01, 0.014),
        (0.0, -0.11, -0.04, 0.012),
        (0.0, -0.18, 0.02, 0.011),
        (0.0, -0.19, 0.08, 0.013),
    ], "SconceArm", brass, res_u=10, bevel_res=5)

    # Fluted amber glass tulip shade
    shade = add_lathe_mesh([
        (0.032, 0.075),
        (0.062, 0.115),
        (0.095, 0.175),
        (0.112, 0.225),
    ], "GlassShade", amber_glass, segs=18)
    shade.location = (0, -0.19, 0)

    # Brass collar ring holding the shade
    bpy.ops.mesh.primitive_torus_add(major_segments=16, minor_segments=6, major_radius=0.038, minor_radius=0.010, location=(0, -0.19, 0.08))
    bpy.context.active_object.data.materials.append(brass)

    export_asset("wall_sconce")


# 6. POLISHED BRASS 3-TAP DRAFT BEER TOWER WITH MAHOGANY HANDLES
def build_beer_tap_tower():
    clear_scene()
    brass = make_pbr_mat("TapBrass", (0.86, 0.66, 0.22), roughness=0.20, metallic=0.96)
    mahogany = make_pbr_mat("TapHandleWood", (0.24, 0.08, 0.04), roughness=0.38, metallic=0.10)
    steel = make_pbr_mat("DripTraySteel", (0.36, 0.37, 0.40), roughness=0.32, metallic=0.90)

    # Turned bell column
    add_lathe_mesh([
        (0.095, 0.0),
        (0.085, 0.035),
        (0.052, 0.08),
        (0.046, 0.26),
        (0.056, 0.34),
        (0.038, 0.37),
    ], "TapColumn", brass, segs=20)

    # Horizontal T-manifold bar
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.036, depth=0.40, location=(0, 0, 0.335), rotation=(0, math.pi / 2, 0))
    bar = bpy.context.active_object
    bar.data.materials.append(brass)
    shade_smooth(bar)

    # 3 Curved faucets + turned mahogany pull handles
    for tx in (-0.13, 0.0, 0.13):
        add_tube_curve([
            (tx, -0.025, 0.335, 0.015),
            (tx, -0.095, 0.335, 0.012),
            (tx, -0.11, 0.285, 0.009),
        ], f"Faucet_{tx}", brass, res_u=8, bevel_res=4)

        handle = add_lathe_mesh([
            (0.009, 0.0),
            (0.014, 0.05),
            (0.018, 0.12),
            (0.013, 0.16),
            (0.005, 0.175),
        ], f"Handle_{tx}", mahogany, segs=12)
        handle.location = (tx, -0.068, 0.355)
        handle.rotation_euler = (0.18, 0, 0)

    # Brushed steel drip tray in front of tower
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.13, 0.014))
    tray = bpy.context.active_object
    tray.scale = (0.44, 0.15, 0.028)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(tray, 0.005, 2)
    tray.data.materials.append(steel)

    export_asset("beer_tap_tower")


# 7. ANTIQUE ORNATE BRASS CASH REGISTER (for back-bar counter!)
def build_cash_register():
    clear_scene()
    brass = make_pbr_mat("RegBrass", (0.80, 0.60, 0.20), roughness=0.26, metallic=0.94)
    dark_brass = make_pbr_mat("RegDarkBrass", (0.44, 0.31, 0.11), roughness=0.38, metallic=0.88)
    ivory = make_pbr_mat("RegKeys", (0.92, 0.87, 0.76), roughness=0.45, metallic=0.02)
    wood = make_pbr_mat("RegDrawer", (0.22, 0.10, 0.05), roughness=0.52, metallic=0.05)

    # Heavy wooden cash drawer base
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.06))
    drawer = bpy.context.active_object
    drawer.scale = (0.42, 0.36, 0.12)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(drawer, 0.008, 2)
    drawer.data.materials.append(wood)

    # Sloped brass register body
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.03, 0.22))
    body = bpy.context.active_object
    body.scale = (0.38, 0.28, 0.22)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(body, 0.018, 2)
    body.data.materials.append(brass)

    # Top price-flag glass marquee box
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.04, 0.38))
    top_box = bpy.context.active_object
    top_box.scale = (0.32, 0.14, 0.12)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(top_box, 0.010, 2)
    top_box.data.materials.append(dark_brass)

    # 3 rows of vintage ivory push-keys
    for r in range(3):
        for c in range(5):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=8, radius=0.014, depth=0.025,
                location=(-0.11 + c * 0.055, -0.115 - r * 0.028, 0.24 - r * 0.032),
                rotation=(0.55, 0, 0)
            )
            bpy.context.active_object.data.materials.append(ivory)

    # Side crank handle
    add_tube_curve([
        (0.19, 0.03, 0.22, 0.012),
        (0.26, 0.03, 0.22, 0.010),
        (0.26, -0.05, 0.28, 0.011),
    ], "Crank", dark_brass, res_u=6, bevel_res=4)

    export_asset("cash_register")


# 8. SPEAKEASY BISTRO SIDE TABLE WITH TURNED COLUMN, TRIPOD FEET, CANDELABRUM & BOTTLE!
def build_side_table():
    clear_scene()
    wood = make_pbr_mat("SideTableWood", (0.20, 0.10, 0.055), roughness=0.46, metallic=0.08)
    iron = make_pbr_mat("SideTableIron", (0.10, 0.10, 0.11), roughness=0.42, metallic=0.86)
    brass = make_pbr_mat("CandleBrass", (0.82, 0.62, 0.22), roughness=0.25, metallic=0.94)
    wax = make_pbr_mat("CandleWax", (0.92, 0.86, 0.72), roughness=0.65, metallic=0.02)
    flame = make_pbr_mat("CandleFlameMat", (1.0, 0.72, 0.20), roughness=0.1, emission=(1.0, 0.65, 0.15), emission_strength=4.5)
    bottle_glass = make_pbr_mat("SideBottleGlass", (0.10, 0.34, 0.14), roughness=0.12, metallic=0.1, alpha=0.9)

    # Molded beveled circular tabletop
    add_lathe_mesh([
        (0.60, 0.715),
        (0.64, 0.722),
        (0.66, 0.745),
        (0.65, 0.768),
        (0.61, 0.772),
        (0.002, 0.772),
    ], "TableTop", wood, segs=28)

    # Turned iron/wood pedestal stem
    add_lathe_mesh([
        (0.10, 0.12),
        (0.055, 0.24),
        (0.085, 0.40),
        (0.052, 0.56),
        (0.11, 0.715),
    ], "TablePedestal", iron, segs=18)

    # 3 Graceful curved wrought-iron tripod feet
    for i in range(3):
        ang = (i * math.pi * 2) / 3
        ca, sa = math.cos(ang), math.sin(ang)
        add_tube_curve([
            (ca * 0.06, sa * 0.06, 0.18, 0.024),
            (ca * 0.22, sa * 0.22, 0.12, 0.020),
            (ca * 0.36, sa * 0.36, 0.025, 0.018),
            (ca * 0.41, sa * 0.41, 0.015, 0.015),
        ], f"TripodFoot_{i}", iron, res_u=8, bevel_res=5)

    # Brass candlestick holder + melted wax candle + glowing flame
    add_lathe_mesh([
        (0.068, 0.772),
        (0.058, 0.788),
        (0.018, 0.825),
        (0.024, 0.87),
        (0.044, 0.89),
    ], "CandleHolder", brass, segs=16)

    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.016, depth=0.14, location=(0, 0, 0.955))
    c = bpy.context.active_object
    c.data.materials.append(wax)
    shade_smooth(c)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=0.016, location=(0, 0, 1.045))
    fl = bpy.context.active_object
    fl.name = "CandleFlame"
    fl.scale = (0.65, 0.65, 1.65)
    fl.data.materials.append(flame)

    # Green wine/whiskey bottle resting casually on the side table
    b = add_lathe_mesh([
        (0.042, 0.772),
        (0.042, 0.92),
        (0.016, 0.99),
        (0.016, 1.055),
        (0.019, 1.065),
    ], "SideBottle", bottle_glass, segs=14)
    b.location = (0.24, -0.14, 0)

    export_asset("side_table")


# 9. VINTAGE BRASS HORN GRAMOPHONE (Iconic 1920s speakeasy centerpiece prop!)
def build_vintage_gramophone():
    clear_scene()
    mahogany = make_pbr_mat("GramoMahogany", (0.24, 0.10, 0.05), roughness=0.40, metallic=0.10)
    brass = make_pbr_mat("GramoBrass", (0.88, 0.68, 0.24), roughness=0.20, metallic=0.96)
    vinyl = make_pbr_mat("GramoVinyl", (0.04, 0.04, 0.05), roughness=0.22, metallic=0.25)
    label = make_pbr_mat("GramoLabel", (0.72, 0.14, 0.12), roughness=0.55, metallic=0.05)

    # Molded wooden cabinet box
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.10))
    box = bpy.context.active_object
    box.scale = (0.36, 0.36, 0.18)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(box, 0.015, 2)
    box.data.materials.append(mahogany)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.015))
    plinth = bpy.context.active_object
    plinth.scale = (0.41, 0.41, 0.03)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(plinth, 0.008, 2)
    plinth.data.materials.append(mahogany)

    # Brass turntable platter + spinning black vinyl record + crimson center label
    bpy.ops.mesh.primitive_cylinder_add(vertices=22, radius=0.145, depth=0.016, location=(0, 0, 0.20))
    bpy.context.active_object.data.materials.append(brass)
    bpy.ops.mesh.primitive_cylinder_add(vertices=22, radius=0.135, depth=0.008, location=(0, 0, 0.212))
    bpy.context.active_object.data.materials.append(vinyl)
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.042, depth=0.010, location=(0, 0, 0.214))
    bpy.context.active_object.data.materials.append(label)

    # Curved brass tonearm + sweeping flared gramophone horn!
    add_tube_curve([
        (0.0, 0.16, 0.19, 0.018),
        (0.0, 0.21, 0.26, 0.016),
        (0.0, 0.20, 0.38, 0.022),
        (0.0, 0.08, 0.48, 0.048),
        (0.0, -0.10, 0.56, 0.115),
        (0.0, -0.22, 0.60, 0.215),
    ], "GramoHorn", brass, res_u=14, bevel_res=8, fill_caps=False)

    # Tonearm stylus resting on vinyl
    add_tube_curve([
        (0.11, 0.12, 0.22, 0.008),
        (0.09, 0.04, 0.23, 0.007),
        (0.05, -0.02, 0.22, 0.009),
    ], "ToneArm", brass, res_u=6, bevel_res=4)

    # Side hand-crank
    add_tube_curve([
        (0.18, 0.0, 0.10, 0.008),
        (0.24, 0.0, 0.10, 0.007),
        (0.24, -0.05, 0.15, 0.009),
    ], "GramoCrank", brass, res_u=6, bevel_res=4)

    export_asset("vintage_gramophone")


# 10. ANTIQUE PENDULUM WALL CLOCK (Mounts flush at Y=0, faces -Y -> +Z in Three.js!)
def build_wall_clock():
    clear_scene()
    walnut = make_pbr_mat("ClockWalnut", (0.18, 0.09, 0.045), roughness=0.45, metallic=0.08)
    brass = make_pbr_mat("ClockBrass", (0.84, 0.64, 0.22), roughness=0.22, metallic=0.94)
    face_mat = make_pbr_mat("ClockDial", (0.91, 0.85, 0.72), roughness=0.55, metallic=0.02)
    hand_mat = make_pbr_mat("ClockHands", (0.06, 0.05, 0.05), roughness=0.3, metallic=0.6)

    # Main carved wooden clock case
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.07, 0.0))
    case = bpy.context.active_object
    case.scale = (0.38, 0.14, 0.82)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(case, 0.015, 2)
    case.data.materials.append(walnut)

    # Ornate top pediment crown
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.20, depth=0.14, location=(0, -0.07, 0.40), rotation=(math.pi / 2, 0, 0))
    crown = bpy.context.active_object
    crown.data.materials.append(walnut)
    shade_smooth(crown)

    # Brass bezel & cream clock face
    bpy.ops.mesh.primitive_torus_add(major_segments=22, minor_segments=7, major_radius=0.16, minor_radius=0.016, location=(0, -0.145, 0.22), rotation=(math.pi / 2, 0, 0))
    bpy.context.active_object.data.materials.append(brass)

    bpy.ops.mesh.primitive_cylinder_add(vertices=22, radius=0.152, depth=0.015, location=(0, -0.142, 0.22), rotation=(math.pi / 2, 0, 0))
    bpy.context.active_object.data.materials.append(face_mat)

    # Clock hands set to 11:55 (almost midnight!)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(-0.03, -0.155, 0.27), rotation=(0, 0.45, 0))
    h1 = bpy.context.active_object
    h1.scale = (0.014, 0.008, 0.11)
    h1.data.materials.append(hand_mat)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.015, -0.155, 0.255), rotation=(0, -0.25, 0))
    h2 = bpy.context.active_object
    h2.scale = (0.016, 0.008, 0.075)
    h2.data.materials.append(hand_mat)

    # Visible brass pendulum rod & gleaming bob in lower glass recess
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.008, depth=0.34, location=(0, -0.145, -0.06))
    bpy.context.active_object.data.materials.append(brass)
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.068, depth=0.022, location=(0, -0.145, -0.24), rotation=(math.pi / 2, 0, 0))
    bpy.context.active_object.data.materials.append(brass)

    export_asset("wall_clock")


# 11. TURNED WOODEN COAT RACK WITH HANGING NOIR FEDORA HAT!
def build_coat_rack():
    clear_scene()
    wood = make_pbr_mat("RackWood", (0.20, 0.10, 0.05), roughness=0.48, metallic=0.06)
    brass = make_pbr_mat("RackBrass", (0.80, 0.60, 0.20), roughness=0.25, metallic=0.92)
    hat_felt = make_pbr_mat("FedoraFelt", (0.09, 0.08, 0.09), roughness=0.88, metallic=0.02)
    hat_band = make_pbr_mat("FedoraBand", (0.45, 0.10, 0.08), roughness=0.65, metallic=0.04)

    # Turned central pole
    add_lathe_mesh([
        (0.055, 0.08),
        (0.036, 0.35),
        (0.045, 0.78),
        (0.032, 1.35),
        (0.044, 1.72),
        (0.028, 1.82),
        (0.004, 1.86),
    ], "RackPole", wood, segs=16)

    # 4 Splayed curved feet
    for i in range(4):
        ang = (i * math.pi) / 2
        ca, sa = math.cos(ang), math.sin(ang)
        add_tube_curve([
            (ca * 0.04, sa * 0.04, 0.24, 0.024),
            (ca * 0.18, sa * 0.18, 0.14, 0.020),
            (ca * 0.31, sa * 0.31, 0.02, 0.018),
        ], f"RackFoot_{i}", wood, res_u=8, bevel_res=4)

        # 4 Curved brass coat hooks at top
        add_tube_curve([
            (ca * 0.03, sa * 0.03, 1.66, 0.011),
            (ca * 0.13, sa * 0.13, 1.70, 0.009),
            (ca * 0.17, sa * 0.17, 1.78, 0.010),
        ], f"Hook_{i}", brass, res_u=7, bevel_res=4)

    # Noir Fedora hat perched jauntily on one of the hooks!
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.19, depth=0.016, location=(0.16, 0.02, 1.80), rotation=(0.35, 0.42, 0.2))
    brim = bpy.context.active_object
    brim.data.materials.append(hat_felt)
    shade_smooth(brim)

    bpy.ops.mesh.primitive_cone_add(vertices=18, radius1=0.115, radius2=0.092, depth=0.12, location=(0.18, 0.0, 1.85), rotation=(0.35, 0.42, 0.2))
    crown = bpy.context.active_object
    crown.data.materials.append(hat_felt)
    shade_smooth(crown)

    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.114, depth=0.024, location=(0.168, 0.01, 1.82), rotation=(0.35, 0.42, 0.2))
    band = bpy.context.active_object
    band.data.materials.append(hat_band)
    shade_smooth(band)

    export_asset("coat_rack")


# 12. LUXURY 1924 DEEP-TUFTED OXBLOOD LEATHER CHESTERFIELD SOFA (for speakeasy lounge alcoves!)
def build_speakeasy_booth():
    clear_scene()
    leather = make_pbr_mat("BoothLeather", (0.34, 0.055, 0.062), roughness=0.40, metallic=0.08)
    leather_dark = make_pbr_mat("BoothLeatherDark", (0.16, 0.025, 0.030), roughness=0.58, metallic=0.05)
    wood = make_pbr_mat("BoothWalnut", (0.16, 0.075, 0.040), roughness=0.44, metallic=0.07)
    brass = make_pbr_mat("BoothButton", (0.82, 0.60, 0.22), roughness=0.24, metallic=0.92)
    pillow_emerald = make_pbr_mat("PillowEmeraldVelvet", (0.06, 0.24, 0.16), roughness=0.86, metallic=0.02)
    pillow_gold = make_pbr_mat("PillowGoldVelvet", (0.58, 0.36, 0.10), roughness=0.84, metallic=0.04)

    # 1. Four Turned Mahogany Bun Feet (lifting the Chesterfield off the hardwood floor cleanly!)
    bun_profile = [
        (0.028, 0.000),
        (0.036, 0.014),
        (0.052, 0.042),
        (0.048, 0.072),
        (0.034, 0.095),
        (0.042, 0.118),
    ]
    for lx in (-0.82, 0.82):
        for ly in (-0.30, 0.28):
            foot = add_lathe_mesh(bun_profile, f"SofaFoot_{lx}_{ly}", wood, segs=14, cap=True)
            foot.location = (lx, ly, 0.0)

    # 2. Carved Mahogany Base Frame & Molded Front Apron with Brass Corner Brackets
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.0, 0.175))
    base = bpy.context.active_object
    base.name = "SofaBaseFrame"
    base.scale = (1.76, 0.74, 0.13)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(base, 0.014, 2)
    base.data.materials.append(wood)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.365, 0.145))
    apron = bpy.context.active_object
    apron.name = "SofaFrontTrim"
    apron.scale = (1.80, 0.045, 0.065)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(apron, 0.010, 2)
    apron.data.materials.append(wood)

    # Brass stud row along the front mahogany base rail
    for nx in (-0.72, -0.54, -0.36, -0.18, 0.0, 0.18, 0.36, 0.54, 0.72):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=6, ring_count=5, radius=0.0085, location=(nx, -0.388, 0.185))
        bpy.context.active_object.data.materials.append(brass)

    # 3. Three Individual Plush Sculpted Oxblood Leather Seat Cushions + Front Welt Piping!
    for cx in (-0.51, 0.0, 0.51):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, -0.055, 0.335))
        cush = bpy.context.active_object
        cush.name = f"SeatCushion_{cx}"
        cush.scale = (0.50, 0.62, 0.19)
        bpy.ops.object.transform_apply(scale=True)
        add_bevel(cush, 0.052, 3)
        cush.data.materials.append(leather)

        # Raised stitched leather welt seam along front top lip of each cushion
        add_tube_curve([
            (cx - 0.22, -0.355, 0.415, 0.009),
            (cx, -0.362, 0.422, 0.009),
            (cx + 0.22, -0.355, 0.415, 0.009),
        ], f"SeatWelt_{cx}", leather_dark, res_u=6, bevel_res=3)

    # 4. Deep-Tufted Chesterfield Backrest: Dark Recessed Shell + 15 Sculpted Diamond Leather Bolsters + Brass Tuft Buttons!
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.285, 0.74))
    back_shell = bpy.context.active_object
    back_shell.name = "BackShell"
    back_shell.scale = (1.76, 0.17, 0.74)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(back_shell, 0.040, 2)
    back_shell.data.materials.append(leather_dark)

    # Staggered diamond-tufted puffy leather bolsters across the backrest!
    tuft_rows = [
        (0.55, (-0.64, -0.32, 0.0, 0.32, 0.64), 0.172),
        (0.75, (-0.48, -0.16, 0.16, 0.48), 0.172),
        (0.95, (-0.64, -0.32, 0.0, 0.32, 0.64), 0.165),
    ]
    for rz, xs, rad_x in tuft_rows:
        for bx in xs:
            bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=1.0, location=(bx, 0.195, rz))
            bol = bpy.context.active_object
            bol.name = f"TuftBolster_{rz}_{bx}"
            bol.scale = (rad_x, 0.088, 0.128)
            bpy.ops.object.transform_apply(scale=True)
            bol.data.materials.append(leather)
            shade_smooth(bol)

    # Padded top leather bolster roll curving gently along top of backrest
    add_tube_curve([
        (-0.84, 0.23, 1.07, 0.082),
        (-0.42, 0.22, 1.11, 0.092),
        (0.0, 0.215, 1.13, 0.096),
        (0.42, 0.22, 1.11, 0.092),
        (0.84, 0.23, 1.07, 0.082),
    ], "BackTopRoll", leather, res_u=10, bevel_res=5)

    # Recessed antique brass Chesterfield tuft buttons tucked into the diamond dimples!
    button_rows = [
        (0.65, (-0.48, -0.16, 0.16, 0.48)),
        (0.85, (-0.64, -0.32, 0.0, 0.32, 0.64)),
    ]
    for bz, xs in button_rows:
        for bx in xs:
            bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=0.015, location=(bx, 0.165, bz))
            btn = bpy.context.active_object
            btn.data.materials.append(brass)
            shade_smooth(btn)

    # 5. Arched Carved Mahogany Crest Rail + Center Art Deco Brass Medallion Plaque
    add_tube_curve([
        (-0.90, 0.27, 1.11, 0.034),
        (-0.45, 0.26, 1.175, 0.038),
        (0.0, 0.255, 1.205, 0.044),
        (0.45, 0.26, 1.175, 0.038),
        (0.90, 0.27, 1.11, 0.034),
    ], "CrestRail", wood, res_u=12, bevel_res=5)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=1.0, location=(0, 0.215, 1.205))
    crest_emblem = bpy.context.active_object
    crest_emblem.scale = (0.072, 0.018, 0.038)
    bpy.ops.object.transform_apply(scale=True)
    crest_emblem.data.materials.append(brass)
    shade_smooth(crest_emblem)

    # 6. Iconic Rolled Chesterfield Scroll Armrests + Studded Mahogany Scroll Facings!
    for side in (-1, 1):
        ax = side * 0.88
        # Lower padded arm base
        bpy.ops.mesh.primitive_cube_add(size=1, location=(ax, -0.02, 0.44))
        arm_body = bpy.context.active_object
        arm_body.name = f"ArmBody_{side}"
        arm_body.scale = (0.20, 0.72, 0.44)
        bpy.ops.object.transform_apply(scale=True)
        add_bevel(arm_body, 0.045, 3)
        arm_body.data.materials.append(leather)

        # Plush cylindrical outward-rolled Chesterfield scroll arm top
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=16, radius=0.125, depth=0.75,
            location=(ax + side * 0.045, -0.02, 0.67), rotation=(math.pi / 2, 0, 0)
        )
        scroll = bpy.context.active_object
        scroll.name = f"ArmScroll_{side}"
        scroll.data.materials.append(leather)
        shade_smooth(scroll)

        # Curved dark mahogany scroll front facing cap + arc of gleaming brass nailheads!
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=14, radius=0.105, depth=0.028,
            location=(ax + side * 0.045, -0.39, 0.67), rotation=(math.pi / 2, 0, 0)
        )
        cap = bpy.context.active_object
        cap.data.materials.append(wood)
        shade_smooth(cap)

        for ni in range(7):
            ang = -math.pi * 0.15 + (ni / 6.0) * math.pi * 1.30
            nx = (ax + side * 0.045) + math.cos(ang) * 0.088
            nz = 0.67 + math.sin(ang) * 0.088
            bpy.ops.mesh.primitive_uv_sphere_add(segments=6, ring_count=5, radius=0.008, location=(nx, -0.405, nz))
            bpy.context.active_object.data.materials.append(brass)

    # 7. Two Plush Velvet Accent Throw Pillows tucked casually into the sofa corners!
    for px, rot_z, pmat, pname in [
        (-0.62, 0.42, pillow_emerald, "ThrowPillowLeft"),
        (0.60, -0.38, pillow_gold, "ThrowPillowRight"),
    ]:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(px, -0.01, 0.56), rotation=(0.24, 0.08 if px < 0 else -0.08, rot_z))
        pil = bpy.context.active_object
        pil.name = pname
        pil.scale = (0.31, 0.115, 0.30)
        bpy.ops.object.transform_apply(scale=True)
        add_bevel(pil, 0.048, 3)
        pil.data.materials.append(pmat)

    export_asset("speakeasy_booth")


# 13. WALL DECOR SHELF WITH RARE BOTTLES, VINTAGE BOOKS & OIL LANTERN (mounts at Y=0, protrudes to -Y -> +Z!)
def build_wall_shelf_decor():
    clear_scene()
    wood = make_pbr_mat("ShelfWood", (0.22, 0.11, 0.055), roughness=0.52, metallic=0.06)
    iron = make_pbr_mat("ShelfIron", (0.10, 0.10, 0.11), roughness=0.44, metallic=0.86)
    book1 = make_pbr_mat("BookRed", (0.42, 0.08, 0.08), roughness=0.78)
    book2 = make_pbr_mat("BookGreen", (0.10, 0.26, 0.15), roughness=0.78)
    book3 = make_pbr_mat("BookNavy", (0.10, 0.14, 0.28), roughness=0.78)
    bottle_amber = make_pbr_mat("ShelfBottleAmber", (0.62, 0.24, 0.05), roughness=0.14, metallic=0.1, alpha=0.92)
    bottle_green = make_pbr_mat("ShelfBottleGreen", (0.10, 0.36, 0.16), roughness=0.14, metallic=0.1, alpha=0.92)
    brass = make_pbr_mat("LanternBrass", (0.82, 0.60, 0.20), roughness=0.25, metallic=0.92)
    glow = make_pbr_mat("LanternGlow", (1.0, 0.68, 0.22), roughness=0.2, emission=(1.0, 0.62, 0.20), emission_strength=2.8)

    # Thick walnut shelf plank + 2 wrought-iron brackets
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.14, 0))
    plank = bpy.context.active_object
    plank.scale = (1.35, 0.28, 0.045)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(plank, 0.006, 2)
    plank.data.materials.append(wood)

    for bx in (-0.48, 0.48):
        add_tube_curve([
            (bx, -0.02, -0.22, 0.014),
            (bx, -0.10, -0.12, 0.012),
            (bx, -0.22, -0.02, 0.014),
        ], f"Bracket_{bx}", iron, res_u=6, bevel_res=4)

    # Row of tilted vintage hardcover books on left side
    for i, (bx, bmat, rot_y) in enumerate(((-0.52, book1, 0), (-0.46, book2, 0), (-0.40, book3, 0), (-0.32, book1, 0.22))):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(bx, -0.14, 0.14), rotation=(0, rot_y, 0))
        bk = bpy.context.active_object
        bk.scale = (0.048, 0.17, 0.23 - (i % 2) * 0.025)
        bpy.ops.object.transform_apply(scale=True)
        bk.data.materials.append(bmat)

    # Glowing vintage brass oil lantern in center-right
    add_lathe_mesh([
        (0.068, 0.022),
        (0.072, 0.065),
        (0.052, 0.095),
    ], "LanternBase", brass, segs=14).location = (0.08, -0.14, 0)
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.046, depth=0.14, location=(0.08, -0.14, 0.165))
    bpy.context.active_object.data.materials.append(glow)
    add_lathe_mesh([
        (0.056, 0.235),
        (0.064, 0.255),
        (0.024, 0.295),
    ], "LanternCap", brass, segs=14).location = (0.08, -0.14, 0)

    # 3 Rare liquor bottles on right side
    for rx, rmat, sc in ((0.32, bottle_amber, 1.0), (0.44, bottle_green, 0.88), (0.55, bottle_amber, 1.08)):
        b = add_lathe_mesh([
            (0.040, 0.022),
            (0.042, 0.18 * sc),
            (0.015, 0.24 * sc),
            (0.015, 0.31 * sc),
        ], f"RareBottle_{rx}", rmat, segs=12)
        b.location = (rx, -0.14, 0)

    export_asset("wall_shelf_decor")


# 14. OPEN MAHOGANY POKER CHIP CHEST WITH STACKED CHIPS (for bar counter / side table!)
def build_poker_chest():
    clear_scene()
    wood = make_pbr_mat("ChestMahogany", (0.26, 0.10, 0.05), roughness=0.42, metallic=0.10)
    felt = make_pbr_mat("ChestFelt", (0.08, 0.26, 0.15), roughness=0.92)
    brass = make_pbr_mat("ChestBrass", (0.84, 0.64, 0.22), roughness=0.24, metallic=0.94)
    chip_r = make_pbr_mat("ChipRed", (0.68, 0.10, 0.10), roughness=0.35, metallic=0.2)
    chip_g = make_pbr_mat("ChipGold", (0.86, 0.62, 0.16), roughness=0.30, metallic=0.4)
    chip_b = make_pbr_mat("ChipBlue", (0.12, 0.24, 0.48), roughness=0.35, metallic=0.2)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.035))
    box = bpy.context.active_object
    box.scale = (0.34, 0.22, 0.07)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(box, 0.005, 2)
    box.data.materials.append(wood)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.068))
    liner = bpy.context.active_object
    liner.scale = (0.30, 0.18, 0.01)
    liner.data.materials.append(felt)

    # Open hinged lid angled back
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.14, 0.15), rotation=(-1.18, 0, 0))
    lid = bpy.context.active_object
    lid.scale = (0.34, 0.22, 0.026)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(lid, 0.004, 2)
    lid.data.materials.append(wood)

    # Brass front latch
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.112, 0.045))
    latch = bpy.context.active_object
    latch.scale = (0.045, 0.012, 0.028)
    latch.data.materials.append(brass)

    # 3 Neat rows of colorful poker chips inside
    for cx, cmat in ((-0.095, chip_r), (0.0, chip_g), (0.095, chip_b)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.024, depth=0.14, location=(cx, 0, 0.082), rotation=(math.pi / 2, 0, 0))
        bpy.context.active_object.data.materials.append(cmat)

    export_asset("poker_chest")


# 15. SCULPTED NOIR BARTENDER (Shadowed speakeasy cap, warm realistic tones, burgundy vest & crystal glass!)
def build_bartender_noir():
    clear_scene()
    vest = make_pbr_mat("BartVest", (0.19, 0.045, 0.055), roughness=0.76, metallic=0.05)
    shirt = make_pbr_mat("BartShirt", (0.64, 0.59, 0.50), roughness=0.84)
    apron = make_pbr_mat("BartApron", (0.06, 0.055, 0.055), roughness=0.86)
    skin = make_pbr_mat("BartSkin", (0.36, 0.25, 0.19), roughness=0.82)
    hair = make_pbr_mat("BartHair", (0.06, 0.05, 0.045), roughness=0.86)
    hat_mat = make_pbr_mat("BartCap", (0.08, 0.065, 0.058), roughness=0.84)
    brass = make_pbr_mat("BartBrass", (0.80, 0.58, 0.20), roughness=0.26, metallic=0.92)
    cloth = make_pbr_mat("BartCloth", (0.76, 0.72, 0.64), roughness=0.92)
    glass = make_pbr_mat("BartGlass", (0.85, 0.88, 0.86), roughness=0.08, metallic=0.12, alpha=0.52)

    # Torso in tailored burgundy vest + lower black bar apron
    add_lathe_mesh([
        (0.18, 0.72),
        (0.20, 0.92),
        (0.22, 1.18),
        (0.23, 1.38),
        (0.14, 1.48),
    ], "BartTorso", vest, segs=18)

    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.21, depth=0.45, location=(0, 0, 0.78))
    ap = bpy.context.active_object
    ap.data.materials.append(apron)
    shade_smooth(ap)

    # Crisp white shirt chest triangle + buttons + black bowtie
    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.11, radius2=0.02, depth=0.22, location=(0, -0.175, 1.35), rotation=(math.pi, 0, 0))
    bpy.context.active_object.data.materials.append(shirt)
    for bz in (1.06, 1.15, 1.24):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=6, ring_count=6, radius=0.010, location=(0, -0.222, bz))
        bpy.context.active_object.data.materials.append(brass)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.155, 1.455))
    bt = bpy.context.active_object
    bt.scale = (0.095, 0.025, 0.036)
    bt.data.materials.append(apron)

    # Sculpted head, neck, combed hair, handlebar mustache & eyebrows
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.072, depth=0.14, location=(0, 0, 1.50))
    bpy.context.active_object.data.materials.append(skin)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.142, location=(0, 0, 1.64))
    hd = bpy.context.active_object
    hd.scale = (0.88, 0.96, 1.08)
    bpy.ops.object.transform_apply(scale=True)
    hd.data.materials.append(skin)
    shade_smooth(hd)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.145, location=(0, 0.015, 1.68))
    hc = bpy.context.active_object
    hc.scale = (0.90, 0.98, 0.72)
    hc.data.materials.append(hair)
    shade_smooth(hc)

    # Classic 1924 speakeasy newsboy flat-cap pulled low over brow for authentic noir silhouette!
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.158, location=(0, 0.0, 1.725))
    cap = bpy.context.active_object
    cap.scale = (0.98, 1.12, 0.42)
    bpy.ops.object.transform_apply(scale=True)
    cap.data.materials.append(hat_mat)
    shade_smooth(cap)
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.125, depth=0.016, location=(0, -0.105, 1.685), rotation=(0.18, 0, 0))
    visor = bpy.context.active_object
    visor.scale = (0.95, 0.82, 1.0)
    visor.data.materials.append(hat_mat)
    shade_smooth(visor)

    # Handlebar mustache via NURBS curve!
    add_tube_curve([
        (-0.088, -0.115, 1.585, 0.008),
        (-0.045, -0.135, 1.592, 0.016),
        (0.0, -0.142, 1.596, 0.015),
        (0.045, -0.135, 1.592, 0.016),
        (0.088, -0.115, 1.585, 0.008),
    ], "BartMustache", hair, res_u=10, bevel_res=4)

    # Continuous rolled-sleeve arms holding bar towel & polishing crystal glass
    for side in (-1, 1):
        add_tube_curve([
            (side * 0.20, 0.0, 1.38, 0.062),
            (side * 0.27, -0.05, 1.24, 0.052),
            (side * 0.25, -0.18, 1.15, 0.044),
        ], f"BartSleeve_{side}", shirt, res_u=8, bevel_res=5)
        add_tube_curve([
            (side * 0.25, -0.18, 1.15, 0.042),
            (side * 0.16, -0.32, 1.16, 0.036),
            (side * 0.07, -0.39, 1.18, 0.036),
        ], f"BartFore_{side}", skin, res_u=8, bevel_res=5)

    # Bar towel + crystal whiskey glass being polished
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.06, -0.41, 1.19), rotation=(0.2, 0.3, 0.1))
    tw = bpy.context.active_object
    tw.scale = (0.12, 0.09, 0.09)
    add_bevel(tw, 0.018, 2)
    tw.data.materials.append(cloth)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.042, depth=0.10, location=(-0.06, -0.40, 1.21))
    gl = bpy.context.active_object
    gl.data.materials.append(glass)
    shade_smooth(gl)

    export_asset("bartender_noir")


# 16. SCULPTED NOIR BACKGROUND PATRON (Trench coat, upturned collar, tilted fedora & whiskey glass!)
def build_patron_noir():
    clear_scene()
    coat = make_pbr_mat("PatronCoat", (0.12, 0.10, 0.11), roughness=0.82, metallic=0.05)
    lapel = make_pbr_mat("PatronLapel", (0.07, 0.06, 0.07), roughness=0.72, metallic=0.08)
    skin = make_pbr_mat("PatronSkin", (0.42, 0.31, 0.25), roughness=0.84)
    hat = make_pbr_mat("PatronHat", (0.08, 0.07, 0.08), roughness=0.86)
    band = make_pbr_mat("PatronBand", (0.50, 0.14, 0.10), roughness=0.65)
    drink = make_pbr_mat("PatronDrink", (0.82, 0.45, 0.10), roughness=0.18, metallic=0.1, alpha=0.88)

    # Seated trench-coated torso + broad shoulders + high noir collar
    add_lathe_mesh([
        (0.19, 0.48),
        (0.18, 0.72),
        (0.21, 0.96),
        (0.22, 1.06),
        (0.11, 1.14),
    ], "PatronTorso", coat, segs=16)

    for side in (-1, 1):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(side * 0.09, -0.15, 1.02), rotation=(0.15, side * -0.25, side * -0.35))
        lp = bpy.context.active_object
        lp.scale = (0.075, 0.025, 0.24)
        lp.data.materials.append(lapel)

    # Shadowed head + tilted noir Fedora hat!
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.132, location=(0, -0.02, 1.24))
    hd = bpy.context.active_object
    hd.scale = (0.90, 0.98, 1.06)
    hd.data.materials.append(skin)
    shade_smooth(hd)

    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.235, depth=0.018, location=(0, -0.03, 1.335), rotation=(-0.16, 0.08, 0))
    brim = bpy.context.active_object
    brim.data.materials.append(hat)
    shade_smooth(brim)

    bpy.ops.mesh.primitive_cone_add(vertices=18, radius1=0.13, radius2=0.105, depth=0.125, location=(0, -0.02, 1.395), rotation=(-0.16, 0.08, 0))
    cr = bpy.context.active_object
    cr.data.materials.append(hat)
    shade_smooth(cr)

    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.128, depth=0.024, location=(0, -0.025, 1.355), rotation=(-0.16, 0.08, 0))
    bd = bpy.context.active_object
    bd.data.materials.append(band)
    shade_smooth(bd)

    # Left arm resting, right arm holding amber whiskey glass
    add_tube_curve([
        (-0.20, 0.0, 1.02, 0.056),
        (-0.24, -0.12, 0.84, 0.048),
        (-0.18, -0.28, 0.78, 0.042),
    ], "PatronArmL", coat, res_u=8, bevel_res=5)

    add_tube_curve([
        (0.20, 0.0, 1.02, 0.056),
        (0.25, -0.12, 0.86, 0.048),
        (0.20, -0.30, 0.86, 0.042),
    ], "PatronArmR", coat, res_u=8, bevel_res=5)

    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.038, depth=0.09, location=(0.19, -0.34, 0.89))
    gl = bpy.context.active_object
    gl.data.materials.append(drink)
    shade_smooth(gl)

    export_asset("patron_noir")


# 17. VINTAGE SPEAKEASY POOL TABLE (Mahogany frame, green baize, leather pockets, colorful billiard balls & cues!)
def build_pool_table():
    clear_scene()
    wood = make_pbr_mat("PoolMahogany", (0.22, 0.10, 0.05), roughness=0.40, metallic=0.10)
    felt = make_pbr_mat("PoolBaize", (0.06, 0.28, 0.16), roughness=0.92)
    leather = make_pbr_mat("PoolPocket", (0.06, 0.04, 0.04), roughness=0.62)
    brass = make_pbr_mat("PoolBrass", (0.82, 0.62, 0.20), roughness=0.24, metallic=0.94)
    cue_wood = make_pbr_mat("CueWood", (0.64, 0.44, 0.24), roughness=0.38)

    # Playing surface bed + thick mahogany rails
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.78))
    bed = bpy.context.active_object
    bed.scale = (1.36, 2.36, 0.08)
    bed.data.materials.append(felt)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.72))
    apron = bpy.context.active_object
    apron.scale = (1.52, 2.52, 0.18)
    add_bevel(apron, 0.015, 2)
    apron.data.materials.append(wood)

    # Raised wooden rails around perimeter
    for rx, ry, sx, sy in (
        (-0.71, 0, 0.11, 2.52), (0.71, 0, 0.11, 2.52),
        (0, -1.21, 1.52, 0.11), (0, 1.21, 1.52, 0.11)
    ):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(rx, ry, 0.835))
        r = bpy.context.active_object
        r.scale = (sx, sy, 0.065)
        add_bevel(r, 0.012, 2)
        r.data.materials.append(wood)

    # 6 Corner & side leather pockets with brass corner caps
    for px, py in ((-0.68, -1.18), (0.68, -1.18), (-0.68, 1.18), (0.68, 1.18), (-0.69, 0), (0.69, 0)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.065, depth=0.09, location=(px, py, 0.835))
        bpy.context.active_object.data.materials.append(leather)
        bpy.ops.mesh.primitive_torus_add(major_segments=12, minor_segments=6, major_radius=0.072, minor_radius=0.010, location=(px, py, 0.872))
        bpy.context.active_object.data.materials.append(brass)

    # 4 Turned heavy mahogany legs
    for lx in (-0.60, 0.60):
        for ly in (-1.05, 1.05):
            leg = add_lathe_mesh([
                (0.065, 0.0),
                (0.088, 0.14),
                (0.055, 0.34),
                (0.095, 0.56),
                (0.080, 0.68),
            ], f"PoolLeg_{lx}_{ly}", wood, segs=14)
            leg.location = (lx, ly, 0)

    # Rack of colorful billiard balls + cue ball + 2 resting pool cues!
    ball_cols = [
        (0.95, 0.92, 0.85), (0.90, 0.72, 0.08), (0.12, 0.24, 0.75),
        (0.78, 0.12, 0.10), (0.45, 0.12, 0.58), (0.05, 0.05, 0.05),
        (0.10, 0.52, 0.22), (0.85, 0.38, 0.08)
    ]
    ball_pos = [
        (0.0, -0.58), (0.0, 0.25), (-0.06, 0.36), (0.06, 0.36),
        (-0.12, 0.47), (0.0, 0.47), (0.12, 0.47), (-0.28, -0.12)
    ]
    for bi, ((bx, by), col) in enumerate(zip(ball_pos, ball_cols)):
        bm = make_pbr_mat(f"Ball_{bi}", col, roughness=0.14, metallic=0.08)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.032, location=(bx, by, 0.852))
        bpy.context.active_object.data.materials.append(bm)
        shade_smooth(bpy.context.active_object)

    # Resting billiard cue across the mahogany rail
    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.015, radius2=0.007, depth=1.45, location=(0.45, -0.25, 0.885), rotation=(math.pi / 2, 0, 0.22))
    cue = bpy.context.active_object
    cue.data.materials.append(cue_wood)
    shade_smooth(cue)

    export_asset("pool_table")


# 18. FLOOR-STANDING WOOD & IRON WINE/WHISKEY RACK FILLED WITH HORIZONTAL BOTTLES
def build_wine_rack():
    clear_scene()
    wood = make_pbr_mat("WineWood", (0.20, 0.10, 0.05), roughness=0.52, metallic=0.06)
    iron = make_pbr_mat("WineIron", (0.10, 0.10, 0.11), roughness=0.45, metallic=0.86)
    glass_g = make_pbr_mat("WineGlassG", (0.08, 0.30, 0.12), roughness=0.14, metallic=0.12)
    glass_r = make_pbr_mat("WineGlassR", (0.38, 0.06, 0.06), roughness=0.14, metallic=0.12)
    cork = make_pbr_mat("WineCork", (0.68, 0.50, 0.26), roughness=0.82)

    # Tall cabinet frame
    for sx in (-0.48, 0.48):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(sx, 0, 0.90))
        post = bpy.context.active_object
        post.scale = (0.06, 0.36, 1.80)
        post.data.materials.append(wood)

    for sz in (0.06, 0.50, 0.94, 1.38, 1.78):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, sz))
        sh = bpy.context.active_object
        sh.scale = (1.02, 0.38, 0.045)
        sh.data.materials.append(wood)

    # Horizontal wine bottles racked across 4 tiers (16 bottles!)
    for tier_i, tz in enumerate((0.20, 0.64, 1.08, 1.52)):
        for col in range(4):
            bx = -0.33 + col * 0.22
            bmat = glass_g if (col + tier_i) % 2 == 0 else glass_r
            bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.044, depth=0.28, location=(bx, 0.02, tz), rotation=(math.pi / 2, 0, 0))
            bpy.context.active_object.data.materials.append(bmat)
            shade_smooth(bpy.context.active_object)
            bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.017, depth=0.09, location=(bx, -0.15, tz), rotation=(math.pi / 2, 0, 0))
            bpy.context.active_object.data.materials.append(cork)

    # Top wrought-iron arched scroll crest anchored cleanly onto the top shelf
    add_tube_curve([
        (-0.44, 0, 1.80, 0.014),
        (-0.26, 0, 1.94, 0.015),
        (0.0, 0, 1.99, 0.017),
        (0.26, 0, 1.94, 0.015),
        (0.44, 0, 1.80, 0.014),
    ], "WineCrestArch", iron, res_u=12, bevel_res=5)
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.012, depth=0.18, location=(0, 0, 1.89))
    bpy.context.active_object.data.materials.append(iron)

    export_asset("wine_rack")


# 19. ANTIQUE 1930s ONE-ARMED BANDIT SLOT MACHINE (Brass, crimson enamel, glowing 3-reel window & side lever!)
def build_vintage_slot_machine():
    clear_scene()
    crimson = make_pbr_mat("SlotCrimson", (0.42, 0.05, 0.06), roughness=0.32, metallic=0.35)
    brass = make_pbr_mat("SlotBrass", (0.86, 0.66, 0.22), roughness=0.22, metallic=0.95)
    chrome = make_pbr_mat("SlotChrome", (0.82, 0.84, 0.88), roughness=0.18, metallic=0.96)
    reel_glow = make_pbr_mat("SlotReelGlow", (0.96, 0.90, 0.72), roughness=0.2, emission=(1.0, 0.86, 0.52), emission_strength=1.9)
    wood_stand = make_pbr_mat("SlotStand", (0.18, 0.09, 0.045), roughness=0.52)

    # Wooden pub stand pedestal
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.42))
    st = bpy.context.active_object
    st.scale = (0.52, 0.46, 0.84)
    add_bevel(st, 0.015, 2)
    st.data.materials.append(wood_stand)

    # Heavy cast-iron & crimson slot cabinet
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 1.24))
    cab = bpy.context.active_object
    cab.scale = (0.48, 0.42, 0.78)
    add_bevel(cab, 0.025, 2)
    cab.data.materials.append(crimson)

    # Brass top dome marquee + coin payout tray
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.23, depth=0.38, location=(0, 0, 1.63), rotation=(math.pi / 2, 0, 0))
    bpy.context.active_object.data.materials.append(brass)
    shade_smooth(bpy.context.active_object)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.22, 0.94))
    tray = bpy.context.active_object
    tray.scale = (0.34, 0.10, 0.09)
    tray.data.materials.append(chrome)

    # 3 Illuminated spinning reel drums behind front frame
    for rx in (-0.11, 0.0, 0.11):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.075, depth=0.085, location=(rx, -0.175, 1.32), rotation=(0, math.pi / 2, 0))
        bpy.context.active_object.data.materials.append(reel_glow)
        shade_smooth(bpy.context.active_object)

    # Iconic chrome side pull-arm with red ball knob!
    add_tube_curve([
        (0.24, 0.0, 1.18, 0.016),
        (0.34, 0.0, 1.18, 0.014),
        (0.35, -0.04, 1.48, 0.012),
    ], "SlotArm", chrome, res_u=8, bevel_res=5)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.038, location=(0.35, -0.04, 1.51))
    bpy.context.active_object.data.materials.append(crimson)
    shade_smooth(bpy.context.active_object)

    export_asset("vintage_slot_machine")


# 20. SPEAKEASY BRASS FLOOR LAMP WITH WARM GLOWING FRINGED SHADE
def build_floor_lamp_noir():
    clear_scene()
    brass = make_pbr_mat("FloorLampBrass", (0.78, 0.58, 0.20), roughness=0.26, metallic=0.94)
    shade_mat = make_pbr_mat(
        "FloorLampShade", (0.95, 0.62, 0.24), roughness=0.65,
        emission=(1.0, 0.58, 0.18), emission_strength=2.2
    )
    fringe = make_pbr_mat("LampFringe", (0.42, 0.08, 0.08), roughness=0.88)

    # Turned brass base & tall slender fluted pole
    add_lathe_mesh([
        (0.21, 0.0),
        (0.19, 0.045),
        (0.11, 0.09),
        (0.038, 0.16),
        (0.022, 0.85),
        (0.036, 0.92),
        (0.020, 1.58),
    ], "LampStand", brass, segs=18)

    # Glowing pleated dome lampshade + burgundy fringe rim!
    add_lathe_mesh([
        (0.26, 1.42),
        (0.24, 1.52),
        (0.17, 1.66),
        (0.08, 1.72),
    ], "LampShadeBody", shade_mat, segs=20)

    bpy.ops.mesh.primitive_torus_add(major_segments=20, minor_segments=6, major_radius=0.26, minor_radius=0.018, location=(0, 0, 1.415))
    bpy.context.active_object.data.materials.append(fringe)

    export_asset("floor_lamp_noir")


# 21. BESPOKE BLENDER SPEAKEASY POKER TABLE (Carved Mahogany Rim, Low-Profile Padded Rail, Brass Inlays & 4 Curved Claw-Foot Legs!)
def build_poker_table():
    clear_scene()
    mahogany = make_pbr_mat("TableMahogany", (0.17, 0.075, 0.036), roughness=0.32, metallic=0.14)
    dark_wood = make_pbr_mat("TableDarkWalnut", (0.10, 0.048, 0.025), roughness=0.44, metallic=0.10)
    leather = make_pbr_mat("TablePaddedLeather", (0.12, 0.062, 0.052), roughness=0.44, metallic=0.06)
    brass = make_pbr_mat("TableBrass", (0.84, 0.64, 0.22), roughness=0.22, metallic=0.95)
    felt = make_pbr_mat("FeltSurfaceMat", (0.08, 0.24, 0.15), roughness=0.92, metallic=0.02)

    # Playing felt bed named "FeltSurface" so Three.js binds the PBR Dubito! felt texture directly onto it!
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=1.14, depth=0.036, location=(0, 0, 0.742))
    felt_obj = bpy.context.active_object
    felt_obj.name = "FeltSurface"
    felt_obj.data.materials.append(felt)
    shade_smooth(felt_obj)

    # Brushed brass inner inlay ring framing the felt
    bpy.ops.mesh.primitive_torus_add(major_segments=48, minor_segments=8, major_radius=1.144, minor_radius=0.0085, location=(0, 0, 0.761))
    bpy.context.active_object.data.materials.append(brass)

    # Low-profile ergonomic padded leather rail (hollow ring — cap=False so Dubito! felt shines cleanly!)
    add_lathe_mesh([
        (1.148, 0.758),
        (1.158, 0.780),
        (1.196, 0.788),
        (1.232, 0.782),
        (1.246, 0.762),
        (1.242, 0.742),
    ], "PaddedRail", leather, segs=48, cap=False)

    # Carved mahogany outer lip + ornate fluted skirt apron (hollow ring — cap=False!)
    add_lathe_mesh([
        (1.244, 0.764),
        (1.268, 0.774),
        (1.318, 0.774),
        (1.344, 0.758),
        (1.348, 0.720),
        (1.326, 0.702),
        (1.312, 0.668),
        (1.245, 0.662),
        (1.140, 0.676),
    ], "MahoganyRim", mahogany, segs=48, cap=False)

    # Outer brass molding ring + 4 recessed brass player plaques + 4 recessed corner cupholders!
    bpy.ops.mesh.primitive_torus_add(major_segments=48, minor_segments=8, major_radius=1.346, minor_radius=0.0085, location=(0, 0, 0.736))
    bpy.context.active_object.data.materials.append(brass)

    for s in range(4):
        ang = (s * math.pi) / 2
        bpy.ops.mesh.primitive_cube_add(size=1, location=(math.sin(ang) * 1.292, math.cos(ang) * 1.292, 0.775), rotation=(0, 0, -ang))
        pl = bpy.context.active_object
        pl.scale = (0.17, 0.038, 0.007)
        bpy.ops.object.transform_apply(scale=True)
        pl.data.materials.append(brass)

    # Heavy turned fluted mahogany pedestal + 4 graceful NURBS claw-foot arched legs!
    add_lathe_mesh([
        (0.24, 0.672),
        (0.16, 0.56),
        (0.225, 0.42),
        (0.165, 0.24),
        (0.25, 0.14),
        (0.22, 0.05),
    ], "PedestalColumn", dark_wood, segs=24)

    for i in range(4):
        ang = (i * math.pi) / 2 + math.pi / 4
        ca, sa = math.cos(ang), math.sin(ang)
        add_tube_curve([
            (ca * 0.17, sa * 0.17, 0.24, 0.068),
            (ca * 0.36, sa * 0.36, 0.17, 0.056),
            (ca * 0.54, sa * 0.54, 0.065, 0.048),
            (ca * 0.62, sa * 0.62, 0.025, 0.044),
        ], f"ClawLeg_{i}", mahogany, res_u=10, bevel_res=6)
        # Brass claw-foot shoe at tip of each leg
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.046, location=(ca * 0.635, sa * 0.635, 0.032))
        shoe = bpy.context.active_object
        shoe.scale = (1.1, 1.1, 0.72)
        shoe.data.materials.append(brass)

    export_asset("poker_table")


# 22. SPEAKEASY BACK BAR COUNTER + MOLDED PILASTERS + BRASS FOOTRAIL + OVERHEAD STEMWARE RACK!
def build_speakeasy_bar_counter():
    clear_scene()
    mahogany = make_pbr_mat("BarMahogany", (0.23, 0.11, 0.055), roughness=0.44, metallic=0.10)
    dark_top = make_pbr_mat("BarPolishedTop", (0.14, 0.065, 0.035), roughness=0.20, metallic=0.18)
    brass = make_pbr_mat("BarBrass", (0.84, 0.64, 0.22), roughness=0.22, metallic=0.94)
    iron = make_pbr_mat("BarIron", (0.10, 0.10, 0.11), roughness=0.45, metallic=0.86)
    glass = make_pbr_mat("BarStemGlass", (0.90, 0.88, 0.84), roughness=0.10, metallic=0.10, alpha=0.48)

    # Main bar counter carcass + molded top overhang (front faces -Y -> +Z in Three.js!)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.54))
    body = bpy.context.active_object
    body.scale = (6.40, 0.84, 1.08)
    bpy.ops.object.transform_apply(scale=True)
    body.data.materials.append(mahogany)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.05, 1.11))
    top = bpy.context.active_object
    top.scale = (6.72, 1.08, 0.075)
    bpy.ops.object.transform_apply(scale=True)
    add_bevel(top, 0.014, 2)
    top.data.materials.append(dark_top)

    # Carved front pilasters & recessed wainscoting panels across front (-Y)
    for px in (-3.0, -1.8, -0.6, 0.6, 1.8, 3.0):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(px, -0.43, 0.54))
        pil = bpy.context.active_object
        pil.scale = (0.14, 0.06, 1.02)
        add_bevel(pil, 0.012, 2)
        pil.data.materials.append(dark_top)

    for bx in (-2.4, -1.2, 0.0, 1.2, 2.4):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(bx, -0.43, 0.56))
        pan = bpy.context.active_object
        pan.scale = (0.92, 0.035, 0.72)
        add_bevel(pan, 0.01, 2)
        pan.data.materials.append(mahogany)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(bx, -0.45, 0.56))
        inlay = bpy.context.active_object
        inlay.scale = (0.76, 0.012, 0.56)
        inlay.data.materials.append(brass)

    # Gleaming brass tubular footrail + 5 curved floor brackets
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.025, depth=6.25, location=(0, -0.60, 0.18), rotation=(0, math.pi / 2, 0))
    bpy.context.active_object.data.materials.append(brass)
    shade_smooth(bpy.context.active_object)
    for fx in (-2.8, -1.4, 0.0, 1.4, 2.8):
        add_tube_curve([
            (fx, -0.42, 0.18, 0.015),
            (fx, -0.60, 0.18, 0.015),
            (fx, -0.60, 0.01, 0.018),
        ], f"FootBracket_{fx}", brass, res_u=6, bevel_res=4)

    # Overhead hanging wood & wrought-iron stemware rack with 10 wine glasses!
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 3.35))
    rack = bpy.context.active_object
    rack.scale = (4.4, 0.74, 0.07)
    add_bevel(rack, 0.01, 2)
    rack.data.materials.append(dark_top)
    for rx in (-1.95, 1.95):
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.018, depth=1.88, location=(rx, 0, 4.28))
        bpy.context.active_object.data.materials.append(iron)
    for gi in range(10):
        gx = -1.68 + gi * 0.37
        g = add_lathe_mesh([
            (0.032, 3.31),
            (0.006, 3.30),
            (0.006, 3.23),
            (0.044, 3.16),
            (0.040, 3.09),
        ], f"HangingGlass_{gi}", glass, segs=12)
        g.location = (gx, -0.10, 0)

    export_asset("speakeasy_bar_counter")


# 23. VINTAGE BRASS & WALNUT CEILING FAN (Origin at mount top Z=0, drops down along -Z!)
def build_ceiling_fan_noir():
    clear_scene()
    brass = make_pbr_mat("FanBrass", (0.82, 0.62, 0.22), roughness=0.24, metallic=0.94)
    wood = make_pbr_mat("FanWalnut", (0.20, 0.10, 0.05), roughness=0.44, metallic=0.08)
    bulb_mat = make_pbr_mat("FanBulb", (1.0, 0.78, 0.42), roughness=0.2, emission=(1.0, 0.72, 0.34), emission_strength=2.2)

    # Downrod + ornate turned brass motor housing + warm frosted glass center globe
    add_lathe_mesh([
        (0.09, 0.0),
        (0.025, -0.06),
        (0.022, -0.26),
        (0.15, -0.32),
        (0.18, -0.39),
        (0.14, -0.45),
        (0.08, -0.48),
    ], "FanMotor", brass, segs=20)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.095, location=(0, 0, -0.54))
    bpy.context.active_object.data.materials.append(bulb_mat)
    shade_smooth(bpy.context.active_object)

    # 4 Tapered walnut fan blades with brass blade-iron brackets
    for i in range(4):
        ang = (i * math.pi) / 2
        ca, sa = math.cos(ang), math.sin(ang)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(ca * 0.24, sa * 0.24, -0.39), rotation=(0.14, 0, ang))
        br = bpy.context.active_object
        br.scale = (0.16, 0.08, 0.015)
        br.data.materials.append(brass)

        bpy.ops.mesh.primitive_cube_add(size=1, location=(ca * 0.68, sa * 0.68, -0.39), rotation=(0.14, 0, ang))
        bl = bpy.context.active_object
        bl.scale = (0.82, 0.19, 0.018)
        bpy.ops.object.transform_apply(scale=True)
        add_bevel(bl, 0.008, 2)
        bl.data.materials.append(wood)

    export_asset("ceiling_fan_noir")


# 24. HEAVY REINFORCED SPEAKEASY ENTRANCE DOOR (Plank wood, forged iron hinges, brass peephole & ring knocker!)
def build_speakeasy_door():
    clear_scene()
    wood = make_pbr_mat("DoorOak", (0.18, 0.09, 0.048), roughness=0.62, metallic=0.06)
    frame_wood = make_pbr_mat("DoorFrame", (0.12, 0.06, 0.032), roughness=0.68)
    iron = make_pbr_mat("DoorIron", (0.09, 0.09, 0.10), roughness=0.45, metallic=0.88)
    brass = make_pbr_mat("DoorBrass", (0.84, 0.62, 0.20), roughness=0.24, metallic=0.94)

    # Heavy molded doorframe (mounts flush at Y=0, protrudes toward -Y -> +Z in Three.js!)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.06, 1.28))
    fr = bpy.context.active_object
    fr.scale = (1.46, 0.14, 2.56)
    add_bevel(fr, 0.015, 2)
    fr.data.materials.append(frame_wood)

    # Thick oak door slab with 5 vertical plank grooves
    for pi in range(5):
        px = -0.48 + pi * 0.24
        bpy.ops.mesh.primitive_cube_add(size=1, location=(px, -0.10, 1.22))
        pl = bpy.context.active_object
        pl.scale = (0.228, 0.09, 2.40)
        add_bevel(pl, 0.006, 2)
        pl.data.materials.append(wood)

    # 2 Forged iron spear-tip strap hinges + iron studs
    for hz in (0.58, 1.88):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(-0.34, -0.155, hz))
        hg = bpy.context.active_object
        hg.scale = (0.52, 0.025, 0.085)
        add_bevel(hg, 0.005, 2)
        hg.data.materials.append(iron)

    # Iconic speakeasy sliding brass peephole grille at eye level!
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.158, 1.72))
    pf = bpy.context.active_object
    pf.scale = (0.28, 0.032, 0.15)
    add_bevel(pf, 0.006, 2)
    pf.data.materials.append(brass)
    for gx in (-0.08, -0.027, 0.027, 0.08):
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.007, depth=0.12, location=(gx, -0.17, 1.72))
        bpy.context.active_object.data.materials.append(iron)

    # Heavy brass door knocker ring + doorknob
    bpy.ops.mesh.primitive_torus_add(major_segments=16, minor_segments=6, major_radius=0.055, minor_radius=0.011, location=(0, -0.175, 1.48), rotation=(math.pi / 2, 0, 0))
    bpy.context.active_object.data.materials.append(brass)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.042, location=(0.46, -0.19, 1.06))
    bpy.context.active_object.data.materials.append(brass)

    export_asset("speakeasy_door")


# 25. CLASSIC 3-SHADE GREEN ENAMEL BILLIARD PENDANT LAMP (for above pool_table.glb!)
def build_billiard_lamp():
    clear_scene()
    brass = make_pbr_mat("BilLampBrass", (0.84, 0.64, 0.22), roughness=0.22, metallic=0.95)
    green = make_pbr_mat("BilLampGreen", (0.04, 0.32, 0.14), roughness=0.26, metallic=0.35)
    bulb = make_pbr_mat("BilLampBulb", (1.0, 0.82, 0.45), roughness=0.1, emission=(1.0, 0.78, 0.40), emission_strength=3.2)

    # Horizontal brass crossbar + 2 vertical hanging rods
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.022, depth=1.68, location=(0, 0, 0), rotation=(0, math.pi / 2, 0))
    bpy.context.active_object.data.materials.append(brass)
    shade_smooth(bpy.context.active_object)

    for rx in (-0.56, 0.56):
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.012, depth=2.60, location=(rx, 0, 1.30))
        bpy.context.active_object.data.materials.append(brass)

    # 3 Curved emerald-green enamel billiard shades + warm glowing bulbs
    for sx in (-0.62, 0.0, 0.62):
        sh = add_lathe_mesh([
            (0.045, 0.02),
            (0.095, -0.03),
            (0.21, -0.11),
            (0.265, -0.20),
        ], f"GreenShade_{sx}", green, segs=20)
        sh.location = (sx, 0, 0)
        bpy.ops.mesh.primitive_torus_add(major_segments=20, minor_segments=6, major_radius=0.265, minor_radius=0.010, location=(sx, 0, -0.20))
        bpy.context.active_object.data.materials.append(brass)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.055, location=(sx, 0, -0.13))
        bpy.context.active_object.data.materials.append(bulb)

    export_asset("billiard_lamp")


# 26. ART DECO WHISKEY DISPLAY CABINET WITH CRYSTAL DECANTERS & STACKED GLASSES
def build_whiskey_cabinet():
    clear_scene()
    walnut = make_pbr_mat("CabWalnut", (0.20, 0.095, 0.05), roughness=0.45, metallic=0.08)
    brass = make_pbr_mat("CabBrass", (0.84, 0.64, 0.22), roughness=0.24, metallic=0.94)
    amber = make_pbr_mat("CabAmber", (0.72, 0.30, 0.05), roughness=0.10, metallic=0.10, alpha=0.90)
    crystal = make_pbr_mat("CabCrystal", (0.92, 0.90, 0.86), roughness=0.08, metallic=0.12, alpha=0.45)

    # Lower sideboard chest + upper open display hutch
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.42))
    low = bpy.context.active_object
    low.scale = (1.16, 0.48, 0.84)
    add_bevel(low, 0.015, 2)
    low.data.materials.append(walnut)

    # Brass drawer pulls
    for dx in (-0.28, 0.28):
        bpy.ops.mesh.primitive_torus_add(major_segments=12, minor_segments=5, major_radius=0.032, minor_radius=0.008, location=(dx, -0.25, 0.62), rotation=(math.pi / 2, 0, 0))
        bpy.context.active_object.data.materials.append(brass)

    # Upper hutch pillars + arched pediment + 2 shelves
    for sx in (-0.54, 0.54):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(sx, 0.02, 1.44))
        p = bpy.context.active_object
        p.scale = (0.07, 0.40, 1.24)
        p.data.materials.append(walnut)
    for sz in (1.28, 1.72, 2.08):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.02, sz))
        sh = bpy.context.active_object
        sh.scale = (1.18, 0.42, 0.05)
        add_bevel(sh, 0.008, 2)
        sh.data.materials.append(walnut)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.20, 1.44))
    bk = bpy.context.active_object
    bk.scale = (1.12, 0.03, 1.24)
    bk.data.materials.append(walnut)

    # Crystal decanters & whiskey tumblers on shelves
    for dx in (-0.34, 0.0, 0.34):
        dec = add_lathe_mesh([
            (0.068, 0.84),
            (0.076, 0.98),
            (0.026, 1.07),
            (0.028, 1.13),
            (0.044, 1.16),
        ], f"Decanter_{dx}", amber, segs=12)
        dec.location = (dx, -0.04, 0)
    for gx in (-0.36, -0.18, 0.0, 0.18, 0.36):
        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.038, depth=0.095, location=(gx, -0.05, 1.35))
        bpy.context.active_object.data.materials.append(crystal)
        shade_smooth(bpy.context.active_object)

    export_asset("whiskey_cabinet")


# 27. BRONZE STAG TROPHY PLAQUE MOUNTED ON CARVED WOOD SHIELD (Classic underground tavern wall centerpiece!)
def build_trophy_stag_head():
    clear_scene()
    wood = make_pbr_mat("ShieldWood", (0.20, 0.095, 0.05), roughness=0.46, metallic=0.08)
    bronze = make_pbr_mat("TrophyBronze", (0.46, 0.34, 0.16), roughness=0.34, metallic=0.88)
    antler_mat = make_pbr_mat("AntlerBone", (0.76, 0.70, 0.56), roughness=0.45, metallic=0.06)

    # Carved wall shield plaque (mounts flush at Y=0, protrudes toward -Y -> +Z in Three.js!)
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.28, depth=0.055, location=(0, -0.028, 0), rotation=(math.pi / 2, 0, 0))
    sh = bpy.context.active_object
    sh.scale = (0.85, 1.0, 1.25)
    bpy.ops.object.transform_apply(scale=True)
    sh.data.materials.append(wood)
    shade_smooth(sh)

    # Bronze stag neck & noble sculpted head reaching forward
    add_tube_curve([
        (0.0, -0.04, -0.10, 0.115),
        (0.0, -0.16, 0.02, 0.092),
        (0.0, -0.24, 0.14, 0.082),
        (0.0, -0.40, 0.08, 0.042),
    ], "StagHead", bronze, res_u=10, bevel_res=6)

    # Sweeping multi-tine branching antlers via NURBS curves!
    for side in (-1, 1):
        add_tube_curve([
            (side * 0.055, -0.21, 0.20, 0.020),
            (side * 0.18, -0.19, 0.32, 0.016),
            (side * 0.34, -0.24, 0.44, 0.012),
            (side * 0.42, -0.32, 0.56, 0.005),
        ], f"AntlerMain_{side}", antler_mat, res_u=10, bevel_res=5)
        add_tube_curve([
            (side * 0.16, -0.19, 0.31, 0.014),
            (side * 0.21, -0.32, 0.42, 0.005),
        ], f"AntlerTineA_{side}", antler_mat, res_u=6, bevel_res=4)
        add_tube_curve([
            (side * 0.29, -0.22, 0.40, 0.012),
            (side * 0.27, -0.34, 0.54, 0.004),
        ], f"AntlerTineB_{side}", antler_mat, res_u=6, bevel_res=4)

    export_asset("trophy_stag_head")


if __name__ == "__main__":
    import sys
    if "--only-booth" in sys.argv:
        build_speakeasy_booth()
        print("[Blender Env] Exported speakeasy_booth.glb successfully!")
        sys.exit(0)
    build_pub_chair()
    build_bar_stool()
    build_oak_barrel()
    build_wurlitzer_jukebox()
    build_wall_sconce()
    build_beer_tap_tower()
    build_cash_register()
    build_side_table()
    build_vintage_gramophone()
    build_wall_clock()
    build_coat_rack()
    build_speakeasy_booth()
    build_wall_shelf_decor()
    build_poker_chest()
    build_bartender_noir()
    build_patron_noir()
    build_pool_table()
    build_wine_rack()
    build_vintage_slot_machine()
    build_floor_lamp_noir()
    build_poker_table()
    build_speakeasy_bar_counter()
    build_ceiling_fan_noir()
    build_speakeasy_door()
    build_billiard_lamp()
    build_whiskey_cabinet()
    build_trophy_stag_head()
    print("[Blender Env] All 27 speakeasy environment & NPC models exported successfully!")
