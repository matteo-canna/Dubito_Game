"""
Costruisce i personaggi del gioco: scultura -> modello leggero -> bake di colore, occlusione,
normali e ruvidita' -> client/public/models/<id>.glb + blender/sources/<id>.blend
Uso:  python build_cast.py scubby gufo pianoforte ...   (senza nomi: tutti)      (serve: pip install bpy scikit-image scipy)
"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy, bmesh
from scipy.ndimage import distance_transform_edt
from cast import *
import nuovi
from extras import EXTRAS
from tavolo import TAVOLO
from preview import sculpt_piece, occlusion, to_obj

RES = 1024
HAND_KEEP = .05
SCALE = dict(HeadMesh=1.75, JawMesh=1.5, TorsoMesh=1.0, LeftArmMesh=1.1, RightArmMesh=1.1, LegsMesh=.45, Prop=1.0)
TRIS = .82


def only(*objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[-1]


def attr_mat(name, layer):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = layer
    e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(a.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0])
    return m


def pixels(img):
    a = np.empty(RES * RES * 4, np.float32); img.pixels.foreach_get(a)
    return a.reshape(RES, RES, 4)


def finish(img, name, fill, size=None):
    """Allarga i bordi delle isole UV cosi' le mipmap non sporcano le cuciture."""
    size = size or RES
    a = pixels(img)
    empty = a[..., 3] < .5
    d, (iy, ix) = distance_transform_edt(empty, return_indices=True)
    a = a[iy, ix]
    a[d > 24] = (*fill, 1)
    a[..., 3] = 1
    if size != RES:
        k = RES // size
        a = a.reshape(size, k, size, k, 4).mean((1, 3))
    out = bpy.data.images.new(name, size, size, alpha=False)
    out.colorspace_settings.name = 'sRGB' if name.endswith('color') else 'Non-Color'
    out.pixels.foreach_set(a.astype(np.float32).ravel())
    out.pack()
    return out


def slice_x(o, xs):
    """Tagli trasversali: il pezzo verra' piegato in curva e ha bisogno di spigoli a passo regolare."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    for x in xs:
        bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], dist=1e-5, plane_co=(x, 0, 0), plane_no=(1, 0, 0))
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(o.data); bm.free()
    o.data.shade_smooth()


def build(cid):
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 1; sc.cycles.use_denoising = False
    global RES
    ch = {**CAST, **EXTRAS, **TAVOLO}[cid]()
    RES = ch.get('res', 1024)
    keep = ch.get('tris', TRIS)
    groups = {}
    for pc in ch['pieces']:
        groups.setdefault(pc.part, []).append(pc)
    pairs = []
    for part, pcs in groups.items():
        fields = [(q.fn, q.lo, q.hi) for q in pcs]
        for pc in pcs:
            v, f, n, c, r, m = sculpt_piece(pc)
            c = c * (.38 + .62 * occlusion(fields, v, n))[:, None]
            zero = np.zeros_like(r)
            hi = to_obj('hi_' + pc.name, v, f, {'Col': c, 'RM': np.stack([zero, r, m], 1)})
            lo = to_obj('lo_' + pc.name, v, f)
            only(lo)
            md = lo.modifiers.new('d', 'DECIMATE'); md.ratio = min(1, pc.tris * keep / len(f))
            if pc.name in ('armL', 'armR'):   # la mano si vede da vicino: tiene piu' triangoli del braccio
                g = lo.vertex_groups.new(name='semplifica')
                w = np.round(1 - .9 * np.clip((v[:, 2] - .325) / .04, 0, 1), 1)
                for k in np.unique(w):
                    g.add(np.nonzero(w == k)[0].tolist(), float(k), 'REPLACE')
                md.vertex_group = 'semplifica'; md.vertex_group_factor = HAND_KEEP
            bpy.ops.object.modifier_apply(modifier='d')
            if ch.get('cuts'):
                slice_x(lo, ch['cuts'])
            pairs.append((part, pc, hi, lo))

    # UV in un unico atlante, con piu' densita' sulla testa
    slots = [bpy.data.materials.new(f'slot{i}') for i in range(len(pairs))]
    for i, (part, pc, hi, lo) in enumerate(pairs):
        lo.data.materials.append(slots[i])
        lo.scale = (SCALE.get(part, 1.),) * 3
        only(lo); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        lo.data.uv_layers.new(name='UVMap')
        lo['part'] = part
    los = [p[3] for p in pairs]
    only(*los)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.22, island_margin=.0022, area_weight=.3, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=.0022, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    for part, pc, hi, lo in pairs:
        lo.scale = (1 / SCALE.get(part, 1.),) * 3
        only(lo); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    imgs = {k: bpy.data.images.new(k, RES, RES, alpha=True, float_buffer=True) for k in ('Col', 'RM', 'Nrm')}
    for im in imgs.values():
        im.colorspace_settings.name = 'Non-Color'
        im.pixels.foreach_set(np.zeros(RES * RES * 4, np.float32))
    src = {k: attr_mat('src' + k, k) for k in ('Col', 'RM')}
    bk = bpy.data.materials.new('bake'); bk.use_nodes = True
    node = bk.node_tree.nodes.new('ShaderNodeTexImage'); bk.node_tree.nodes.active = node
    for _, _, hi, lo in pairs:
        hi.hide_render = lo.hide_render = True
    for part, pc, hi, lo in pairs:
        hi.hide_render = lo.hide_render = False
        lo.data.materials.clear(); lo.data.materials.append(bk)
        hi.data.materials.clear(); hi.data.materials.append(src['Col'])
        size = float(np.max(np.array(pc.hi) - np.array(pc.lo)))
        kw = dict(use_selected_to_active=True, cage_extrusion=min(.0065, size * .04), max_ray_distance=min(.014, size * .09), margin=0, use_clear=False)
        only(hi, lo)
        node.image = imgs['Col']; bpy.ops.object.bake(type='EMIT', **kw)
        node.image = imgs['Nrm']; bpy.ops.object.bake(type='NORMAL', **kw)
        hi.data.materials[0] = src['RM']
        node.image = imgs['RM']; bpy.ops.object.bake(type='EMIT', **kw)
        hi.hide_render = lo.hide_render = True

    tex = dict(color=finish(imgs['Col'], f'{cid}_color', (.2, .2, .2)), orm=finish(imgs['RM'], f'{cid}_orm', (0, .8, 0), RES // 2), normal=finish(imgs['Nrm'], f'{cid}_normal', (.5, .5, 1)))

    def final(name, tint):
        m = bpy.data.materials.new(name); m.use_nodes = True
        nt = m.node_tree; bs = nt.nodes['Principled BSDF']
        a = nt.nodes.new('ShaderNodeTexImage'); a.image = tex['color']
        if tint is not None:
            mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
            nt.links.new(a.outputs[0], mx.inputs[6]); mx.inputs[7].default_value = (*tint, 1)
            nt.links.new(mx.outputs[2], bs.inputs['Base Color'])
        else:
            nt.links.new(a.outputs[0], bs.inputs['Base Color'])
        o = nt.nodes.new('ShaderNodeTexImage'); o.image = tex['orm']; s = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(o.outputs[0], s.inputs[0]); nt.links.new(s.outputs[1], bs.inputs['Roughness']); nt.links.new(s.outputs[2], bs.inputs['Metallic'])
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = tex['normal']; nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(n.outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], bs.inputs['Normal'])
        return m
    tint = tuple(float(x) for x in np.where(np.array(CLOTH_TINT.get(cid, (.5, .5, .5))) * 1.8 <= .04045, 0, ((np.array(CLOTH_TINT.get(cid, (.5, .5, .5))) * 1.8 + .055) / 1.055) ** 2.4))
    skin, cloth = final('CharBody', None), final('CharCloth', tint)
    total = 0
    for part in groups:
        mine = [(pc, lo) for p, pc, hi, lo in pairs if p == part]
        for pc, lo in mine:
            lo.data.materials.clear(); lo.data.materials.append(cloth if pc.cloth else skin)
        only(*[lo for _, lo in mine])
        if len(mine) > 1:
            bpy.ops.object.join()
        o = bpy.context.active_object; o.name = part; o.data.name = part
        o.hide_render = False
        total += len(o.data.polygons)
    for _, _, hi, _ in pairs:
        bpy.data.objects.remove(hi, do_unlink=True)
    for im in imgs.values():
        bpy.data.images.remove(im)
    for m in list(bpy.data.materials):
        if m.users == 0:
            bpy.data.materials.remove(m)
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'sources', cid + '.blend'), compress=True)
    glb = os.path.join(HERE, '..', 'client', 'public', 'models', cid + '.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_yup=True, export_image_format='JPEG', export_jpeg_quality=88, export_animations=False)
    print(f'[{cid}] {total} triangoli, {os.path.getsize(glb) // 1024} KB, {time.time() - t0:.0f}s', flush=True)


if __name__ == '__main__':
    for cid in sys.argv[1:] or [*CAST, *EXTRAS, *TAVOLO]:
        build(cid)
