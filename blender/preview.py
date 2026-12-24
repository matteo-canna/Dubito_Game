"""Anteprima veloce (mesh ad alta risoluzione, colori per vertice) in Cycles. Uso: preview.py out.png id[,id] [head]"""
import sys, time, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, math
from cast import *
import nuovi


def sculpt_piece(pc):
    v, f = mesh(pc.fn, pc.lo, pc.hi, pc.vox)
    n = normals(v, f)
    if pc.disp is not None:
        v = v + n * np.asarray(pc.disp(v, n), np.float32)[:, None]
        n = normals(v, f)
    c, r, m = pc.paint(v, n)
    return v, f, n, np.clip(c, 0, 1).astype(np.float32), r, m


def occlusion(fields, v, n):
    occ = np.zeros(len(v), np.float32)
    for h, w in ((.010, .34), (.026, .30), (.055, .24), (.10, .12)):
        p = v + n * h
        d = np.full(len(v), 9., np.float32)
        for fn, lo, hi in fields:
            m = np.all((p > np.array(lo) - .02) & (p < np.array(hi) + .02), 1)
            if m.any():
                d[m] = np.minimum(d[m], fn(p[m]))
        occ += w * np.clip((h - d) / h, 0, 1.2)
    return np.clip(1 - occ * .95, .12, 1)


def to_obj(name, v, f, col=None):
    me = bpy.data.meshes.new(name)
    b = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
    me.vertices.add(len(b)); me.vertices.foreach_set('co', b.ravel())
    me.loops.add(len(f) * 3); me.loops.foreach_set('vertex_index', f.ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, len(f) * 3, 3, dtype=np.int32))
    me.update(calc_edges=True)
    me.shade_smooth()
    if col is not None:
        for k, arr in col.items():
            a = me.attributes.new(k, 'FLOAT_COLOR', 'POINT')
            a.data.foreach_set('color', np.concatenate([arr, np.ones((len(arr), 1), np.float32)], 1).ravel().astype(np.float32))
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def lin(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def offset(part, ch):
    hx = V(0, ch['neckY'] + ch['headY'], .02)
    return {'HeadMesh': hx, 'JawMesh': hx + ch['jaw'], 'LeftArmMesh': V(-ch['shoulder'][0], ch['shoulder'][1], 0), 'RightArmMesh': V(ch['shoulder'][0], ch['shoulder'][1], 0)}.get(part, V(0, 0, 0))


if __name__ == '__main__':
    out, ids = sys.argv[1], sys.argv[2].split(',')
    head = 'head' in sys.argv
    side = 'side' in sys.argv
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for i, cid in enumerate(ids):
        t = time.time()
        ch = CAST[cid]()
        ox = V((i - (len(ids) - 1) / 2) * (.64 if head else .92), 0, 0)
        tris = 0
        groups = {}
        for pc in ch['pieces']:
            groups.setdefault(pc.part, []).append(pc)
        for part, pcs in groups.items():
            if head and part not in ('HeadMesh', 'JawMesh', 'TorsoMesh'):
                continue
            fields = [(q.fn, q.lo, q.hi) for q in pcs]
            for pc in pcs:
                v, f, n, c, r, m = sculpt_piece(pc)
                c = c * (.35 + .65 * occlusion(fields, v, n))[:, None]
                if pc.cloth:
                    c = np.clip(c * V(*CLOTH_TINT[cid]) * 1.8, 0, 1)
                o = to_obj(pc.name, v + offset(part, ch) + ox, f, {'Col': lin(c), 'RM': np.stack([r, m, m], 1)})
                tris += pc.tris
                mat = bpy.data.materials.new(pc.name); mat.use_nodes = True
                nt = mat.node_tree; bs = nt.nodes['Principled BSDF']
                a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; nt.links.new(a.outputs[0], bs.inputs['Base Color'])
                b = nt.nodes.new('ShaderNodeVertexColor'); b.layer_name = 'RM'; s = nt.nodes.new('ShaderNodeSeparateColor')
                nt.links.new(b.outputs[0], s.inputs[0]); nt.links.new(s.outputs[0], bs.inputs['Roughness']); nt.links.new(s.outputs[1], bs.inputs['Metallic'])
                o.data.materials.append(mat)
        (ex, ey, ez), er = ch['eye']
        for s in (-1, 1):
            c = V(s * ex, ey, ez) + offset('HeadMesh', ch) + ox
            for rad, dz, colr in ((er, 0, (.80, .74, .64)), (er * .62, er * .475, ch['iris']), (er * .30, er * .775, (.01, .01, .01))):
                bpy.ops.mesh.primitive_uv_sphere_add(radius=rad, location=(c[0], -(c[2] + dz), c[1]), segments=32, ring_count=20)
                o = bpy.context.active_object; bpy.ops.object.shade_smooth()
                mm = bpy.data.materials.new('e'); mm.use_nodes = True
                mm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*lin(np.array(colr)), 1)
                mm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .08
                o.data.materials.append(mm)
        print(cid, 'tris', tris, 'sec', round(time.time() - t, 1), flush=True)
    sc = bpy.context.scene
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.10, .075, .06, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.2

    def light(loc, e, size, c):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = size; l.color = c
        o = bpy.data.objects.new('l', l); o.location = loc; bpy.context.collection.objects.link(o)
        d = __import__('mathutils').Vector((0, 0, .7)) - o.location; o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    light((.9, -2.2, 2.5), 75, 1.2, (1, .82, .60)); light((-2.4, -.8, 1.2), 28, 1, (1, .55, .35)); light((1.8, 1.7, 1.9), 60, .8, (.75, .85, 1))
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(co); sc.camera = co
    from mathutils import Vector
    n = len(ids)
    if head:
        dist = 2.4; ty = .85; cam.lens = 36 * dist / (n * .64)
    else:
        dist = 3.6; ty = .50; cam.lens = 36 * dist / (n * .92)
    ang = .55 if side else .0
    co.location = (math.sin(ang) * dist, -math.cos(ang) * dist, ty + .22)
    co.rotation_euler = (Vector((0, -.05, ty)) - co.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = True
    sc.render.resolution_x = 640 * n if n < 3 else 460 * n; sc.render.resolution_y = 680 if head else 620
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = .55
    sc.render.filepath = out
    bpy.ops.render.render(write_still=True)
