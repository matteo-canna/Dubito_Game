"""Comparse e arredi del palco: stesso metodo del cast, ma piu' leggeri (atlante 512, meno triangoli)."""
from scipy.interpolate import PchipInterpolator
from cast import *

IVORY = (.86, .82, .74)


def shirt_vest(T, shirt, vest, tie=None, stripe=None, vest_top=.60, open_=.42, base=.20):
    """Camicia, panciotto e cravatta su un busto qualunque."""
    body = lambda p: torso_field(p, **T)
    sy, out = T.get('sy', .54), []

    def sh(p):
        d = np.maximum(body(p) - .010, p[:, 1] - (sy + .088))
        q = sym(p)
        wing = box(q, (.044, sy + .064, .100), (.034, .020, .005), .004, rot(-.62, .50, -.50))
        return np.minimum(d, wing)
    out.append(Piece('TorsoMesh', 'shirt', sh, (-.34, -.14, -.24), (.34, .68, .25), .0050, fabric(shirt, .84, 7, (13, 6, 13)), 1700, cloth_disp(.005, (13, 6, 13), 7)))

    def ve(p):
        d = np.abs(body(p) - .0185) - .0055
        q = sym(p)
        v = q[:, 0] - (.012 + open_ * np.maximum(p[:, 1] - base, 0))
        arm = -ell(q, (T.get('shoulder', .17) + .055, .50, 0), (.085, .17, .24))
        return np.maximum(np.maximum(np.maximum(d, np.where(p[:, 2] > 0, -v, -1)), arm), np.maximum(p[:, 1] - vest_top, -.07 - p[:, 1])) - .001
    out.append(Piece('TorsoMesh', 'vest', ve, (-.33, -.12, -.24), (.33, .63, .26), .0045, fabric(vest, .7, 1, stripe=stripe), 1700, cloth_disp(.003, (13, 5, 13), 1)))
    if tie:
        bow = lambda p: U(.006, ell(sym(p), (.032, sy + .045, .112), (.032, .021, .012), rot(0, .25, 0)), ell(p, (0, sy + .045, .116), (.011, .013, .012)))
        out.append(Piece('TorsoMesh', 'bow', bow, (-.09, sy - .01, .06), (.09, sy + .10, .16), .0025, flat(tie, .5), 260))
    return body, out


def dressed(spec, wrist):
    """Braccia con manica lunga: la pelle sotto la stoffa non serve e bucherebbe la manica."""
    out = arms(spec)
    for pc in out:
        if pc.name in ('armL', 'armR'):
            pc.fn = lambda p, fn=pc.fn: np.maximum(fn(p), wrist - p[:, 2])
    return out


def gufo():
    """Il barman: gufo reale, papillon, panciotto bordeaux, reggimaniche."""
    BR, CR = V(.40, .27, .17), V(.80, .68, .50)
    e, r = (.050, .030, .078), .0330
    out = []

    def hd(p):
        q = sym(p)
        d = smin(ell(p, (0, .032, -.018), (.128, .120, .116)), ell(p, (0, -.055, .0), (.108, .080, .100)), .05)
        disc = ell(q, (.050, .024, .066), (.066, .072, .036), rot(0, .35, 0))
        d = smin(d, disc, .02)
        d = smax(d, -ell(q, (.050, .028, .112), (.044, .046, .026), rot(0, .35, 0)), .014)
        d = smin(d, cone(q, (.012, .052, .098), (.070, .100, .074), .014, .010), .014)
        d = smin(d, cone(p, (0, -.05, -.02), (0, -.19, -.01), .082, .078), .05)
        return lids(d, q, e, r, .16, .60, .70, 1.16, 1.04)

    def col(p, n):
        q = sym(p)
        rad = length((q - V(.050, .028, .09)) * V(1, 1, .3))
        c = np.tile(BR, (len(p), 1))
        c = mix(c, BR * .42, ss(.2, .7, fbm(p, 42, 3, 5)))
        c = mix(c, CR, ss(.066, .056, rad) * ss(.02, .05, p[:, 2]))
        c = mix(c, CR * .55, ss(.35, .8, np.sin(rad * 520)) * ss(.062, .05, rad) * .5)
        c = mix(c, V(.07, .05, .04), np.maximum(ss(.006, .0, np.abs(rad - .066)) * ss(.02, .05, p[:, 2]) * .9, eye_mask(p, e, r, 1.0, 1.28)))
        return mix(c, V(.90, .84, .74), ss(-.105, -.13, p[:, 1]) * ss(.0, .04, p[:, 2]))
    out.append(Piece('HeadMesh', 'head', hd, (-.18, -.25, -.16), (.18, .18, .15), .0036, furry(col, .86, 1, head_flow, 170, .026, .4), 3600, fur_disp(head_flow, .0022, 170, .03, 1, lambda p: 1 - eye_mask(p, e, r, 1, 1.5), .004)))
    tuft = lambda p: leaf(sym(p), (.062, .108, .010), (.128, .218, -.018), .030, .010, (0, .2, 1), .004, 0, .3, .05)
    out.append(Piece('HeadMesh', 'tufts', tuft, (-.17, .06, -.06), (.17, .25, .06), .0030, furry(lambda p, n: np.tile(BR * .55, (len(p), 1)), .86, 2, lambda p, n: -down_flow(p, n), 200), 420))
    beak = lambda p: tube(p, [(0, .014, .098, .017), (0, -.012, .128, .015), (0, -.042, .132, .008), (0, -.060, .124, .0015)], 5)
    out.append(Piece('HeadMesh', 'beak', beak, (-.03, -.08, .07), (.03, .04, .16), .0022, flat((.12, .10, .09), .28), 260))
    # occhiali da vista tondi in ottone
    gl = lambda p: np.minimum(torus(sym(p), (.050, .028, .120), .0400, .0030, rot(np.pi / 2, 0, 0) @ rot(0, 0, .25)), tube(sym(p), [(.0, .040, .131, .0024), (.012, .036, .129, .0024)], 3))
    out.append(Piece('HeadMesh', 'glasses', gl, (-.11, -.03, .09), (.11, .09, .15), .0018, flat(GOLD, .2, 1), 500))
    T = dict(w=1.08, belly=1.14, chest=1.1, neck=.080, shoulder=.195, sy=.545)
    _, cl = shirt_vest(T, IVORY, (.32, .055, .065), (.06, .05, .05))
    out += cl
    garter = lambda s, part, pts: [bracelet(part, (s * .012, -.085, .014), .0790, .0070, (.09, .07, .07), .4, 0, ax=.18, name='garter', flat_=1.7)]
    out += dressed(dict(k=1.02, hand=1.12, paint=furry(lambda p, n: np.tile(BR * .8, (len(p), 1)), .84, 8, arm_flow, 200), disp=fur_disp(arm_flow, .0014, 200, .02, 8), claw=(.05, .045, .04), clawL=.012,
                     sleeve=dict(col=IVORY, upto=6, thick=.010, cloth=False), extras=garter), .215)
    return dict(id='gufo', pieces=out, jaw=V(0, 0, 0), shoulder=(.195, .545), neckY=.645, headY=.165, scale=1, eye=(e, r), iris=(.95, .55, .08), res=512, tris=.55)


def coccodrillo():
    """Cliente del privé: coccodrillo in gessato con borsalino."""
    GR, BE = V(.20, .29, .15), V(.72, .66, .42)
    e, r = (.052, .068, .040), .0205
    out = []
    scal = lambda p, n: (np.abs(noise(p, 95, 3)) ** .6) * .0042 + noise(p, 260, 2) * .0006

    def hd(p):
        q = sym(p)
        d = smin(ell(p, (0, .018, -.030), (.104, .080, .100)), ell(q, (.060, -.030, .0), (.050, .050, .075)), .05)
        d = smin(d, cone(p, (0, -.004, .05), (0, -.022, .270), .062, .040), .05)
        d = smin(d, ell(q, (.021, -.004, .286), (.022, .018, .022)), .018)
        d = smin(d, ell(q, (.052, .070, .030), (.032, .028, .034)), .022)
        d = smin(d, cone(p, (0, -.03, -.05), (0, -.19, -.02), .078, .086), .05)
        d = smax(d, -box(p, (0, -.054, .21), (.09, .0045, .17), .003), .006)
        return lids(d, q, e, r, .05, .55, .55, 1.22, 1.04)

    def col(p, n):
        c = np.tile(GR, (len(p), 1)) * (1 + .5 * fbm(p, 24, 3, 2) - .30 * ss(.25, .55, np.abs(noise(p, 95, 3))))[:, None]
        c = mix(c, BE, ss(-.038, -.060, p[:, 1]) * ss(-.03, .02, p[:, 2]))
        return mix(np.clip(c, 0, 1), V(.05, .06, .04), eye_mask(p, e, r, 1, 1.3))
    pt = lambda p, n: (np.clip(col(p, n), 0, 1), np.full(len(p), .46, np.float32), np.zeros(len(p), np.float32))
    out.append(Piece('HeadMesh', 'head', hd, (-.15, -.25, -.16), (.15, .13, .33), .0036, pt, 3600, scal))
    zs = np.linspace(.09, .285, 9)
    tt = [(s * (.060 - .10 * (z - .05)), -.046, z, .9 + .3 * (i % 2)) for i, z in enumerate(zs) for s in (-1, 1)]
    out.append(teeth(tt, .0068, .020))
    hat = lambda p: U(.010, np.maximum(ell((p - V(0, .128, -.035)) @ rot(-.10, .12, .05), (0, .012, 0), (.088, .072, .104)), -((p - V(0, .110, -.035))[:, 1])),
                      np.maximum(np.abs(((p - V(0, .110, -.035)) @ rot(-.10, .12, .05))[:, 1] - .9 * (((p - V(0, .110, -.035)) @ rot(-.10, .12, .05))[:, 0]) ** 2) - .0050, length((p - V(0, .110, -.035)) * V(1, 0, .88)) - .150))
    band = lambda p, c: mix(c, V(.40, .05, .06), ss(.150, .146, p[:, 1]) * ss(.112, .118, p[:, 1]) * ss(.112, .104, length((p - V(0, 0, -.035)) * V(1, 0, .88))))
    out.append(Piece('HeadMesh', 'hat', hat, (-.18, .06, -.23), (.18, .24, .15), .0034, fabric((.20, .18, .17), .9, 3, stripe=band), 1300))
    T = dict(w=1.18, belly=1.22, chest=1.16, neck=.086, shoulder=.210, sy=.545)
    pin = lambda p, c: c * (1 + .9 * (np.abs(((p[:, 0] * 46) % 1) - .5) < .06))[:, None]
    _, cl = shirt_vest(T, (.80, .77, .70), (.12, .12, .15), (.45, .06, .07), pin)
    out += cl
    out += legs((.10, .10, .125), w=1.08)
    out += dressed(dict(k=1.14, hand=1.10, paint=lambda p, n: (np.clip(np.tile(GR, (len(p), 1)) * (1 + .4 * fbm(p, 24, 3, 2))[:, None], 0, 1), np.full(len(p), .46, np.float32), np.zeros(len(p), np.float32)), disp=scal, claw=(.75, .70, .55), clawL=.013,
                     sleeve=dict(col=(.12, .12, .15), upto=7, thick=.011, cloth=False)), .290)
    return dict(id='coccodrillo', pieces=out, jaw=V(0, 0, 0), shoulder=(.21, .545), neckY=.645, headY=.165, scale=1.05, eye=(e, r), iris=(.85, .75, .15), res=512, tris=.5)


def ariete():
    """Il pianista: ariete con le corna a spirale e giacca color crema."""
    WO, FA = V(.78, .72, .62), V(.30, .22, .18)
    e, r = (.062, .024, .060), .0215
    out = []

    def curls(p, n):
        return (1 - np.abs(noise(p, 48, 4))) ** 2 * .012 + noise(p, 120, 2) * .002
    face = lambda p: ss(.02, .055, p[:, 2]) * ss(.070, .050, p[:, 1]) * ss(.095, .078, np.abs(p[:, 0]))

    def hd(p):
        q = sym(p)
        d = smin(ell(p, (0, .040, -.025), (.108, .108, .110)), cone(p, (0, .010, .04), (0, -.050, .150), .066, .042), .05)
        d = smin(d, ell(q, (.018, -.052, .168), (.022, .020, .020)), .018)
        d = smin(d, cone(p, (0, -.03, -.03), (0, -.19, -.01), .088, .092), .05)
        return lids(d, q, e, r, .02, .55, .55, 1.22, 1.03)

    def col(p, n):
        c = mix(np.tile(WO, (len(p), 1)) * (.72 + .36 * (1 - np.abs(noise(p, 48, 4))) ** 2)[:, None], FA, face(p))
        return mix(np.clip(c, 0, 1), V(.05, .04, .04), eye_mask(p, e, r, 1, 1.3))
    pt = lambda p, n: (col(p, n), np.full(len(p), .88, np.float32), np.zeros(len(p), np.float32))
    out.append(Piece('HeadMesh', 'head', hd, (-.16, -.26, -.17), (.16, .18, .21), .0038, pt, 3400, lambda p, n: curls(p, n) * (1 - face(p))))
    hp = [(.060 + .030 * np.sin(t * .5) + .018 * t, .098 + .078 * np.sin(t) * (1 - .05 * t), -.02 - .070 * (1 - np.cos(t)) * (1 - .05 * t) + .018 * t, .034 * (1 - .13 * t)) for t in np.linspace(0, 6.2, 16)]
    horn = lambda p: tube(sym(p), hp, 3) - .0016 * np.sin(p[:, 1] * 330 + p[:, 2] * 260)
    out.append(Piece('HeadMesh', 'horns', horn, (-.29, -.02, -.24), (.29, .24, .16), .0036, flat((.52, .42, .30), .5, 0, .2), 1800))
    ears = lambda p: leaf(sym(p), (.098, .030, -.02), (.205, -.010, -.005), .028, .008, (.1, .4, 1), .008, -.01, .4, .06)
    out.append(Piece('HeadMesh', 'ears', ears, (-.23, -.05, -.06), (.23, .08, .04), .0030, flat(FA, .85), 400))
    T = dict(w=1.10, belly=1.04, chest=1.12, neck=.092, shoulder=.200, sy=.545)
    _, cl = shirt_vest(T, (.88, .85, .80), (.62, .55, .42), (.07, .06, .06))
    out += cl
    out += legs((.13, .11, .10), w=1.04)
    out += dressed(dict(k=1.04, hand=1.08, paint=flat(FA, .8), disp=lambda p, n: noise(p, 200, 1) * .0008,
                     sleeve=dict(col=(.62, .55, .42), upto=7, thick=.010, cloth=False)), .290)
    return dict(id='ariete', pieces=out, jaw=V(0, 0, 0), shoulder=(.20, .545), neckY=.645, headY=.165, scale=1.02, eye=(e, r), iris=(.80, .60, .25), res=512, tris=.5)


# ── arredi del palco ─────────────────────────────────────────────────────────
def wood(col, seed=0., gloss=.34):
    def f(p, n):
        g = fbm(p * V(1, .12, 1), 46, 4, seed)
        k = 1 + .34 * g + .10 * np.sin((p[:, 0] + g * .06) * 210)
        return np.clip(V(*col)[None] * k[:, None], 0, 1), np.clip(gloss + .1 * g, .1, 1).astype(np.float32), np.zeros(len(p), np.float32)
    return f


def pianoforte():
    """Pianoforte verticale art deco. Fronte verso +z, origine a terra."""
    out = []

    def case(p):
        q = sym(p)
        d = box(p, (0, .66, -.10), (.70, .58, .17), .014)
        d = np.minimum(d, box(p, (0, 1.255, -.09), (.735, .022, .195), .010))
        d = np.minimum(d, box(p, (0, .64, .13), (.70, .050, .15), .012))
        d = np.minimum(d, box(q, (.685, .34, .19), (.030, .32, .045), .014))
        d = np.minimum(d, box(q, (.690, .74, .13), (.026, .075, .145), .012))
        d = np.minimum(d, box(p, (0, .05, .02), (.72, .05, .27), .012))
        for i in range(3):   # raggi a gradoni sul pannello
            d = np.minimum(d, box(p, (0, .97 + i * .045, .074 - i * .006), (.52 - i * .13, .020, .012), .004))
        return smax(d, -box(p, (0, .33, .085), (.56, .20, .020), .006), .004)
    out.append(Piece('Prop', 'case', case, (-.78, -.02, -.34), (.78, 1.32, .34), .0085, wood((.17, .075, .045), 2, .24), 2400))
    keys = lambda p: np.maximum(box(p, (0, .700, .185), (.655, .012, .078), .003), .0016 - np.abs(((p[:, 0] * 39.7) % 1) - .5) / 39.7)
    out.append(Piece('Prop', 'white', keys, (-.68, .67, .09), (.68, .73, .28), .0040, flat((.90, .86, .76), .22), 900))

    def blk(p):
        x = p[:, 0] * 39.7
        k = np.floor(x + .5).astype(int)
        on = np.isin(k % 7, (0, 1, 3, 4, 5))
        cx = k / 39.7
        d = np.maximum(np.maximum(np.abs(p[:, 0] - cx) - .0062, np.abs(p[:, 1] - .716) - .010), np.abs(p[:, 2] - .160) - .050)
        return np.where(on & (np.abs(k) < 26), d, .01)
    out.append(Piece('Prop', 'black', blk, (-.68, .69, .09), (.68, .74, .23), .0036, flat((.03, .028, .03), .2), 1100))
    trim = lambda p: np.minimum.reduce([box(p, (0, 1.228, .108), (.70, .004, .004), .002), box(p, (0, .690, .284), (.69, .004, .004), .002), torus(sym(p), (.44, .97, .078), .060, .005, rot(np.pi / 2, 0, 0)), box(p, (0, .58, .286), (.64, .004, .003), .002)] + [box(p, (x, .055, .30), (.018, .008, .05), .004) for x in (-.06, 0, .06)])
    out.append(Piece('Prop', 'trim', trim, (-.74, .02, .05), (.74, 1.26, .37), .0045, flat(GOLD, .22, 1), 900))
    music = lambda p: np.minimum(box((p - V(-.10, 1.07, .125)) @ rot(-.28, .03, .02), (0, 0, 0), (.105, .140, .002), .001), box((p - V(.115, 1.07, .125)) @ rot(-.28, -.03, -.02), (0, 0, 0), (.105, .140, .002), .001))
    lines = lambda p, n: (mix(np.tile(V(.86, .80, .66), (len(p), 1)), V(.2, .15, .12), (np.abs(((p[:, 1] * 95) % 1) - .5) < .12) * (np.abs(np.abs(p[:, 0]) - .108) < .085) * .7), np.full(len(p), .9, np.float32), np.zeros(len(p), np.float32))
    out.append(Piece('Prop', 'music', music, (-.24, .90, .05), (.24, 1.24, .20), .0040, lines, 120))
    return dict(id='pianoforte', pieces=out, res=512, tris=1.)


def contrabbasso():
    """Contrabbasso appoggiato al supporto. Fronte verso +z."""
    out = []

    def prof(y):
        ys = [.10, .13, .19, .28, .38, .47, .55, .62, .70, .79, .87, .93, .98]
        ws = [.03, .13, .235, .285, .268, .205, .172, .172, .200, .222, .190, .100, .03]
        return PchipInterpolator(ys, ws)(np.clip(y, .10, .98)).astype(np.float32)

    def body(p):
        w = prof(p[:, 1])
        side = (np.abs(p[:, 0]) - w) * .78
        d = np.maximum(np.maximum(side, np.abs(p[:, 2]) - (.095 + .022 * np.clip(1 - (p[:, 0] / np.maximum(w, .02)) ** 2, 0, 1))), np.maximum(p[:, 1] - .98, .10 - p[:, 1]))
        fh = np.minimum.reduce([box(sym(p), (.092, .50, .11), (.008, .075, .05), .003, rot(0, 0, .14))])
        return np.maximum(d, -fh) - .006

    def neck(p):
        d = np.minimum(cone(p, (0, .92, .070), (0, 1.60, .030), .030, .021), box(p, (0, 1.68, .012), (.026, .085, .024), .01))
        d = np.minimum(d, torus(p, (0, 1.775, -.004), .024, .013, rot(0, 0, np.pi / 2)))
        return np.minimum(d, cone(p, (0, .0, 0), (0, .12, 0), .007, .012))
    paint = lambda p, n: wood((.50, .20, .075), 3, .22)(p, n)
    out.append(Piece('Prop', 'body', body, (-.32, .06, -.15), (.32, 1.01, .15), .0065, paint, 2600))
    out.append(Piece('Prop', 'neck', neck, (-.06, -.01, -.06), (.06, 1.83, .12), .0055, wood((.36, .15, .07), 5, .3), 700))
    board = lambda p: np.minimum(box((p - V(0, 1.18, .092)) @ rot(-.045, 0, 0), (0, 0, 0), (.024, .42, .008), .004), np.minimum(box(p, (0, .44, .150), (.062, .052, .007), .004), box(p, (0, .26, .140), (.034, .085, .010), .006)))
    out.append(Piece('Prop', 'ebony', board, (-.08, .15, .03), (.08, 1.62, .19), .0055, flat((.05, .04, .04), .3), 500))
    st = lambda p: np.minimum.reduce([cone(p, (x, .30, .155), (x * .8, 1.62, .058), .0024, .0024) for x in (-.021, -.007, .007, .021)])
    out.append(Piece('Prop', 'strings', st, (-.04, .28, .03), (.04, 1.65, .18), .0038, flat((.75, .66, .45), .3, 1), 300))
    return dict(id='contrabbasso', pieces=out, res=512, tris=1.)


def microfono():
    """Microfono a nastro anni '20 su asta."""
    out = []
    stand = lambda p: np.minimum.reduce([cone(p, (0, .02, 0), (0, 1.36, 0), .0105, .0085), np.maximum(length(p * V(1, 0, 1)) - .155 + np.maximum(p[:, 1], 0) * 2.2, np.maximum(p[:, 1] - .05, -p[:, 1])), torus(p, (0, .80, 0), .010, .009), torus(p, (0, 1.375, 0), .013, .007)])
    out.append(Piece('Prop', 'stand', stand, (-.18, -.01, -.18), (.18, 1.40, .18), .0055, flat(GOLD, .24, 1), 700))
    head = lambda p: np.maximum(box(p, (0, 1.485, 0), (.047, .092, .032), .026), -.0 + (np.abs(((p[:, 1] * 62) % 1) - .5) < .14) * .0040)
    out.append(Piece('Prop', 'grill', head, (-.07, 1.37, -.06), (.07, 1.60, .06), .0030, flat((.62, .60, .56), .3, 1), 1200))
    ring = lambda p: np.minimum(np.maximum(np.abs(box(p, (0, 1.485, 0), (.052, .097, .012), .02)) - .004, np.abs(p[:, 2]) - .012), box(p, (0, 1.485, .034), (.040, .012, .004), .002))
    out.append(Piece('Prop', 'ring', ring, (-.08, 1.36, -.05), (.08, 1.61, .06), .0028, flat(GOLD, .2, 1), 500))
    return dict(id='microfono', pieces=out, res=512, tris=1.)


EXTRAS = {f.__name__: f for f in (gufo, coccodrillo, ariete, pianoforte, contrabbasso, microfono)}
