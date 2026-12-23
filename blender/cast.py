"""Il cast di Dubito: ogni personaggio e' un elenco di pezzi scolpiti (vedi sculpt.py)."""
from sculpt import *


class Piece:
    def __init__(self, part, name, fn, lo, hi, vox, paint, tris, disp=None, cloth=False):
        self.part, self.name, self.fn, self.lo, self.hi, self.vox = part, name, fn, lo, hi, vox
        self.paint, self.tris, self.disp, self.cloth = paint, tris, disp, cloth


BONE = V(.88, .82, .68)
GOLD = V(.90, .66, .27)
SILVER = V(.80, .81, .85)
INK = V(.045, .04, .042)


def flat(col, rough=.6, metal=0., var=.06):
    def f(p, n):
        k = 1 + var * fbm(p, 60, 3, 2)
        return np.clip(V(*col)[None] * k[:, None], 0, 1), np.full(len(p), rough, np.float32), np.full(len(p), metal, np.float32)
    return f


def furry(col_fn, rough=.82, seed=0., flow=None, freq=240., reach=.02, contrast=.34):
    """Pelo: colore + ciocche chiare/scure coerenti con il rilievo."""
    def f(p, n):
        c = col_fn(p, n)
        s = strands(p, n, flow(p, n), freq, reach, seed)
        big = fbm(p, 30, 3, seed + 9)
        k = 1 + contrast * s * .5 + .10 * big
        return np.clip(c * k[:, None], 0, 1), np.clip(rough - .06 * s, .3, 1).astype(np.float32), np.zeros(len(p), np.float32)
    return f


def fur_disp(flow, amp=.0022, freq=240., reach=.02, seed=0., mask=None, clump=.0022):
    def f(p, n):
        fl = flow(p, n)
        d = strands(p, n, fl, freq, reach, seed) * amp + strands(p, n, fl, freq * .3, reach * 2.2, seed + 3) * clump
        return d if mask is None else d * mask(p)
    return f


def folds(p, axis=(18, 5, 18), seed=0.):
    r = 1 - np.abs(fbm(p, axis, 3, seed)) * 2.4
    return np.clip(r, 0, 1) ** 2


def cloth_disp(amp=.004, axis=(16, 5, 16), seed=0., mask=None):
    def f(p, n):
        d = folds(p, axis, seed) * amp + noise(p, 420, 1) * .00025
        return d if mask is None else d * mask(p)
    return f


def fabric(col, rough=.86, seed=0., axis=(16, 5, 16), stripe=None, var=.10):
    def f(p, n):
        k = 1 + var * (folds(p, axis, seed) - .35) + .05 * fbm(p, 50, 3, 4) + .05 * noise(p, 500, 8)
        c = V(*col)[None] * k[:, None]
        if stripe:
            c = stripe(p, c)
        return np.clip(c, 0, 1), np.full(len(p), rough, np.float32), np.zeros(len(p), np.float32)
    return f


def head_flow(p, n):
    """Il pelo parte dal naso e corre indietro e verso il basso."""
    f = p - V(0, .02, .30)
    f = f + V(0, -.05, -.05)
    return f / np.maximum(length(f), 1e-6)[:, None]


def down_flow(p, n):
    return np.tile(V(0, -1, .1), (len(p), 1))


def arm_flow(p, n):
    return np.tile(V(0, -.35, 1), (len(p), 1))


# ── occhi: palpebre scolpite attorno al bulbo (il bulbo e' animato nel gioco) ─
def lids(d, p, e, r, slant=.12, open_up=.62, open_dn=.60, puff=1.30, wide=1.02):
    """p deve essere gia' simmetrico; e = centro occhio."""
    q = p - V(*e)
    ca, sa = np.cos(slant), np.sin(slant)
    x = q[:, 0] * ca + q[:, 1] * sa
    y = -q[:, 0] * sa + q[:, 1] * ca
    z = q[:, 2]
    ball = length(q)
    d = smin(d, ball - r * puff, r * .55)
    # apertura a mandorla: intersezione di due cilindri lungo z
    R = r * 1.55
    up = np.sqrt(x * x + (y + R - r * open_up) ** 2) - R
    dn = np.sqrt(x * x + (y - R + r * open_dn) ** 2) - R
    slot = np.maximum(np.maximum(up, dn), np.abs(x) - r * wide)
    slot = np.maximum(slot, -z)
    d = smax(d, -slot, r * .13)
    return np.maximum(d, -(ball - r * 1.03))


def eye_mask(p, e, r, a, b):
    q = sym(p)
    return 1 - ss(r * a, r * b, length(q - V(*e)))


# ── braccia e mani ───────────────────────────────────────────────────────────
def arm_pts(s, k):
    return [(-s * .02, .0, -.005, .070 * k), (s * .012, -.075, .012, .066 * k), (s * .030, -.150, .050, .056 * k), (s * .032, -.212, .105, .049 * k),
            (s * .022, -.226, .185, .047 * k), (s * .002, -.226, .262, .040 * k), (-s * .016, -.226, .335, .0325 * k), (-s * .022, -.226, .372, .032 * k)]


def hand_field(p, s, k, claws=False):
    cx = -s * .024
    q = (p - V(cx, -.228, .385))
    palm = ell(p, (cx, -.226, .402), (.040 * k, .020 * k, .044))
    d = smin(palm, cone(p, (-s * .022, -.226, .345), (cx, -.226, .385), .0315 * k, .026 * k), .02)
    d = smin(d, ell(p, (cx - s * .026 * k, -.232, .392), (.017 * k, .017 * k, .028)), .015)
    tips = []
    for i, ox in enumerate((-.0285, -.0095, .0095, .0275)):
        ln = (.86, 1.0, .97, .78)[i]
        x = cx - s * ox * -1 * k
        spread = ox * .28
        a = (x, -.224, .434)
        b = (x - s * -spread * .6, -.223, .434 + .030 * ln)
        c = (x - s * -spread, -.236, .434 + .053 * ln)
        e = (x - s * -spread, -.254, .434 + .062 * ln)
        r = (.0112, .0118, .0114, .0098)[i] * k
        f = np.minimum(np.minimum(cone(p, a, b, r * 1.04, r), cone(p, b, c, r * 1.02, r * .92)), cone(p, c, e, r * .92, r * .78))
        f = np.minimum(f, ell(p, b, (r * 1.08, r * 1.1, r * 1.05)))
        d = smin(d, f, .0065)
        tips.append((e, c, r))
    ta, tb, tc = (cx - s * .034 * k, -.230, .388), (cx - s * .056 * k, -.226, .418), (cx - s * .058 * k, -.230, .446)
    d = smin(d, U(.006, cone(p, ta, tb, .0145 * k, .0128 * k), cone(p, tb, tc, .0128 * k, .0100 * k)), .012)
    tips.append((tc, tb, .012 * k))
    return d, tips


def claw_field(p, tips, L=.013, w=.62):
    d = np.full(len(p), 9., np.float32)
    for e, c, r in tips:
        e, c = V(*e), V(*c)
        ax = (e - c) / np.linalg.norm(e - c)
        a = e + ax * r * .25 + V(0, r * .25, 0)
        b = a + ax * L + V(0, -L * .25, L * .15)
        d = np.minimum(d, cone(p, a, b, r * w, r * .12))
    return d


def arms(spec):
    """spec: k, skin paint/disp, sleeve (pezzo di stoffa o None), extras(side) -> [Piece]"""
    out = []
    k = spec['k']
    for s, part in ((-1, 'LeftArmMesh'), (1, 'RightArmMesh')):
        pts = arm_pts(s, k)
        lo, hi = (-.17, -.31, -.14), (.17, .13, .53)

        def skin(p, s=s, pts=pts):
            h, _ = hand_field(p, s, k * spec.get('hand', 1.12))
            a = tube(p, pts, 4)
            a = smin(a, ell(p, (s * .018, -.218, .215), (.050 * k, .044 * k, .070)), .03)
            return smin(a, h, .014)
        out.append(Piece(part, 'arm' + part[0], skin, lo, hi, .0030, spec['paint'], 3000, spec['disp']))
        if spec.get('claw') is not None:
            tips = hand_field(np.zeros((1, 3), np.float32), s, k * spec.get('hand', 1.12))[1]
            out.append(Piece(part, 'claw' + part[0], lambda p, t=tips: claw_field(p, t, spec.get('clawL', .012)), (-.13, -.30, .39), (.13, -.18, .55), .0016, flat(spec['claw'], .28), 260))
        if spec.get('sleeve'):
            sl = spec['sleeve']
            n = sl.get('upto', 5)

            def slv(p, s=s, pts=pts, n=n, sl=sl):
                t = sl.get('thick', .009)
                d = tube(p, [(x, y, z, r + t + (.004 if i == n - 1 else 0)) for i, (x, y, z, r) in enumerate(pts[:n])], 4)
                d = smin(d, ell(p, (0, .0, 0), (.078 * k + t, .074 * k + t, .080 * k + t)), .03)
                x, y, z, r = pts[n - 1]
                x2, y2, z2, r2 = pts[n - 2]
                ax = V(x - x2, y - y2, z - z2)
                ax /= np.linalg.norm(ax)
                h = (p - V(x, y, z)) @ ax
                rad = length(p - V(x, y, z) - h[:, None] * ax)
                cuff = np.maximum(np.abs(h + .012) - .018, np.abs(rad - (r + t + .003)) - .007) - .003
                d = smin(np.maximum(d, h), cuff, .006)
                return d
            out.append(Piece(part, 'sleeve' + part[0], slv, lo, hi, .0034, fabric(sl['col'], sl.get('rough', .86), 3 + s, (24, 24, 12)), 1200, cloth_disp(.0055, (24, 24, 12), 3 + s), cloth=sl.get('cloth', True)))
        out += spec.get('extras', lambda s, part, pts: [])(s, part, pts)
    return out


def bracelet(part, c, R0, r, col, rough=.25, metal=1., ax=1.5708, name='brac', flat_=1., tris=200):
    M = rot(ax, 0, 0)
    return Piece(part, name, lambda p: torus(p, c, R0, r, M, flat_), tuple(np.array(c) - R0 * 1.6), tuple(np.array(c) + R0 * 1.6), .0018, flat(col, rough, metal), tris)


# ── busto ────────────────────────────────────────────────────────────────────
def torso_field(p, w=1., belly=1., chest=1., neck=.066, bust=0., shoulder=.17, sy=.54, waist=1.):
    q = sym(p)
    d = ell(p, (0, .0, -.01), (.152 * w, .115, .115 * w))
    d = smin(d, ell(p, (0, .17, .004 + .03 * (belly - 1)), (.140 * w * waist, .160, .112 * belly * waist)), .07)
    d = smin(d, ell(p, (0, .385, -.004), (.172 * w * chest, .150, .118 * chest)), .07)
    d = smin(d, ell(q, (.075 * w, .425, .070 * chest), (.082 * w, .062, .050 * chest)), .045)
    if bust:
        d = smin(d, ell(q, (.062, .415, .092), (.060 * bust, .062 * bust, .056 * bust)), .022)
    d = smin(d, cone(q, (.05, sy + .012, -.012), (shoulder, sy, -.008), .068, .064 * chest), .05)
    d = smin(d, cone(p, (0, .55, -.018), (0, .73, .006), neck * 1.22, neck), .055)
    return d


def legs(col, shoe=(.09, .055, .04), w=1.):
    def tr(p):
        q = sym(p)
        d = cone(q, (.075 * w, -.02, -.02), (.115 * w, -.035, .34), .088 * w, .064 * w)
        d = smin(d, cone(q, (.115 * w, -.035, .34), (.115 * w, -.40, .37), .062 * w, .044 * w), .02)
        return smin(d, ell(p, (0, -.01, -.03), (.16 * w, .09, .12)), .04)

    def sh(p):
        q = sym(p)
        d = U(.03, ell(q, (.115 * w, -.445, .385), (.044, .042, .058)), ell(q, (.12 * w, -.462, .455), (.043, .030, .075)))
        return np.maximum(d, -(p[:, 1] + .492))
    return [Piece('LegsMesh', 'trousers', tr, (-.27, -.47, -.18), (.27, .11, .45), .0055, fabric(col, .88, 5, (14, 14, 6)), 900, cloth_disp(.006, (14, 14, 6), 5)),
            Piece('LegsMesh', 'shoes', sh, (-.20, -.51, .31), (.20, -.38, .55), .0045, flat(shoe, .32), 400)]


def neck_cut(p, y0, slope, r):
    """Scollo: distanza da un cono morbido attorno al collo."""
    return p[:, 1] - (y0 + slope * np.sqrt(p[:, 0] ** 2 + np.minimum(p[:, 2] - .02, 0) ** 2 * .4) - np.maximum(p[:, 2], 0) * r)


def teeth(pts, r, h, name='teeth', part='HeadMesh', up=False):
    def f(p):
        d = np.full(len(p), 9., np.float32)
        for x, y, z, s in pts:
            d = np.minimum(d, cone(p, (x, y, z), (x, y + (h if up else -h) * s, z + .001), r * s, r * .3 * s))
        return d
    P = np.array([q[:3] for q in pts])
    return Piece(part, name, f, tuple(P.min(0) - .03), tuple(P.max(0) + .03), .0016, flat(BONE, .25), 300)


# ════════════════════════════════════════════════════════════════════════════
def scubby():
    """Rottweiler: canotta nera, bretelle, catena d'oro, coppola."""
    e, r = (.061, .034, .106), .0270
    BLK, TAN = V(.165, .125, .108), V(.62, .36, .16)
    out = []

    def hd(p, eyes=True):
        q = sym(p)
        d = ell(p, (0, .048, -.018), (.122, .112, .130))
        d = smin(d, ell(q, (.078, -.030, .030), (.062, .066, .074)), .05)
        d = smin(d, cone(p, (0, .030, .085), (0, -.006, .200), .058, .047), .045)          # canna nasale
        d = smin(d, cone(q, (.030, -.040, .100), (.034, -.052, .205), .040, .036), .022)   # labbra
        d = smin(d, ell(q, (.050, -.082, .130), (.022, .026, .044)), .022)                 # labbro pendente
        d = smin(d, ell(q, (.058, .078, .082), (.042, .020, .034), rot(0, .3, .22)), .026)  # arcate
        d = smin(d, cone(p, (0, -.07, -.03), (0, -.17, -.01), .085, .080), .06)
        d = smax(d, -cone(p, (0, .085, .12), (0, .040, .135), .006, .004), .022)           # stop fra gli occhi
        if eyes:
            d = lids(d, q, e, r, -.10, .60, .62)
        mouth = ell(p, (0, -.092, .130), (.034, .026, .10))
        return smax(d, -mouth, .010)

    def col(p, n):
        q = sym(p)
        c = np.tile(BLK, (len(p), 1))
        wob = fbm(p, 26, 3, 3) * .016
        muz = ss(.012, -.012, ell(q, (.034, -.062, .165), (.047, .043, .085)) + wob)
        ck = ss(.012, -.012, ell(q, (.088, -.060, .055), (.045, .042, .05)) + wob)
        br = ss(.006, -.005, ell(q, (.050, .081, .118), (.017, .013, .03)) + wob * .5)
        thr = ss(-.10, -.15, p[:, 1]) * ss(.02, .06, p[:, 2])
        c = mix(c, TAN, np.clip(np.maximum.reduce([muz, ck * .9, br, thr]), 0, 1))
        c = mix(c, INK, .85 * eye_mask(p, e, r, 1.0, 1.45))
        c = mix(c, V(.10, .035, .035), ss(.012, .0, ell(p, (0, -.092, .130), (.036, .028, .10))) * ss(-.03, -.06, p[:, 1]))
        pores = ss(.5, .8, noise(p, 300, 2)) * muz * ss(.12, .16, p[:, 2])
        return mix(c, INK, pores * .7)
    soft = lambda p: (1 - eye_mask(p, e, r, 1.0, 1.5)) * (1 - .75 * ss(.14, .20, p[:, 2]))
    out.append(Piece('HeadMesh', 'head', hd, (-.17, -.26, -.17), (.17, .19, .27), .0027, furry(col, .74, 1, head_flow), 4600, fur_disp(head_flow, .0013, 260, .016, 1, soft, .0016)))

    def ears(p):
        q = sym(p)
        return smin(leaf(q, (.100, .118, -.020), (.158, -.020, .030), .050, .0085, (.75, .25, .6), .012, .012, .40, .30),
                    ell(q, (.098, .112, -.022), (.030, .020, .036)), .02)
    out.append(Piece('HeadMesh', 'ears', ears, (-.22, -.06, -.09), (.22, .17, .09), .0026, furry(lambda p, n: np.tile(BLK * .9, (len(p), 1)), .78, 2, down_flow), 900, fur_disp(down_flow, .0012, 260, .02, 2, None, .0016)))

    def nose(p):
        q = sym(p)
        d = U(.012, ell(p, (0, .006, .242), (.034, .022, .022)), ell(q, (.018, -.004, .240), (.018, .016, .018)))
        return smax(d, -ell(q, (.0165, .000, .262), (.0085, .0065, .014), rot(0, .3, .4)), .004)
    out.append(Piece('HeadMesh', 'nose', nose, (-.06, -.04, .20), (.06, .05, .28), .0017, flat((.035, .032, .035), .22), 420, lambda p, n: noise(p, 420, 3) * .0005))
    out.append(teeth([(s * .030, -.076, .205, 1.) for s in (-1, 1)] + [(s * x, -.074, .222 - x * .3, .42) for s in (-1, 1) for x in (.006, .015)], .0065, .024))

    # coppola anni '20
    def cap(p):
        R = rot(-.16, 0, 0)
        q = (p - V(0, .118, -.012)) @ R
        d = ell(q, (0, .012, -.004), (.146, .058, .150))
        d = smin(d, ell(q, (0, .020, .085), (.108, .034, .070)), .04)
        d = np.maximum(d, -(q[:, 1] + .012))
        d = np.maximum(d, -ell(q, (0, -.02, -.01), (.128, .062, .132)))
        # visiera
        v = ell(q, (0, -.012, .108), (.094, .012, .078))
        return smin(d, v, .008)

    def seams(p, c):
        x = np.arctan2(p[:, 0], p[:, 2] + .012)
        s = ss(.025, .0, np.abs(((x / (np.pi / 4)) % 1) - .5) * .5) * ss(.12, .16, p[:, 1])
        chk = (np.abs(((p[:, 0] * 34) % 1) - .5) < .09) | (np.abs(((p[:, 2] * 34) % 1) - .5) < .09)
        c = c * (1 - .22 * chk)[:, None]
        return c * (1 - .45 * s)[:, None]
    out.append(Piece('HeadMesh', 'cap', cap, (-.17, .06, -.19), (.17, .23, .20), .0028, fabric((.70, .66, .60), .92, 4, (20, 8, 20), seams), 1200, cloth_disp(.003, (20, 8, 20), 4), cloth=True))
    btn = Piece('HeadMesh', 'capbtn', lambda p: ell(p, (0, .188, -.022), (.010, .006, .010)), (-.02, .17, -.04), (.02, .20, 0), .0018, flat((.10, .08, .07), .8), 60)
    out.append(btn)

    J = V(0, -.068, .065)

    def jaw(p):
        q = sym(p + J)
        d = U(.03, cone(q, (.046, -.066, .055), (.024, -.092, .165), .026, .021), ell(q, (0, -.096, .185), (.034, .020, .030)), ell(q, (0, -.098, .10), (.044, .018, .07)))
        return smax(d, -ell(q, (0, -.074, .135), (.028, .018, .075)), .006)
    jp = lambda p, n: mix(mix(np.tile(TAN * .95, (len(p), 1)), BLK, ss(.10, .04, (p + J)[:, 2])), V(.30, .10, .10), ss(.010, -.002, ell(sym(p + J), (0, -.074, .135), (.028, .018, .075))))
    out.append(Piece('JawMesh', 'jaw', jaw, (-.10, -.08, -.06), (.10, .05, .18), .0024, furry(jp, .76, 3, head_flow), 900, fur_disp(head_flow, .001, 260, .014, 3)))
    out.append(Piece('JawMesh', 'tongue', lambda p: ell(p + J, (0, -.082, .135), (.022, .009, .062)), (-.04, -.05, -.02), (.04, .02, .16), .0024, flat((.62, .24, .24), .35), 160))
    out.append(teeth([(s * .024, -.012, .122, .9) for s in (-1, 1)] + [(s * x, -.012, .134, .4) for s in (-1, 1) for x in (.006, .015)], .006, .02, 'jteeth', 'JawMesh', True))

    # corpo
    T = dict(w=1.08, chest=1.10, neck=.082, shoulder=.185)
    body = lambda p: torso_field(p, **T)

    def bcol(p, n):
        c = np.tile(BLK, (len(p), 1))
        wob = fbm(p, 20, 3, 5) * .02
        ch = ss(.02, -.02, ell(sym(p), (.055, .47, .12), (.055, .055, .07)) + wob)
        return mix(c, TAN, np.maximum(ch, ss(.05, .09, p[:, 2]) * ss(.60, .66, p[:, 1])))
    out.append(Piece('TorsoMesh', 'body', body, (-.30, .26, -.20), (.30, .76, .20), .0046, furry(bcol, .80, 6, down_flow, 200), 1700, fur_disp(down_flow, .0018, 200, .024, 6)))

    def tank(p):
        q = sym(p)
        d = body(p) - .0075
        cut = np.minimum(cone(q, (0, .60, .0), (.0, .56, .30), .088, .088), 9)
        arm = ell(q, (.235, .50, .0), (.092, .15, .20))
        cut2 = p[:, 1] - .60
        d = smax(d, -cut, .008)
        d = smax(d, -arm, .008)
        return np.maximum(d, cut2)
    out.append(Piece('TorsoMesh', 'tank', tank, (-.27, -.13, -.20), (.27, .64, .22), .0036, fabric((.60, .58, .56), .90, 7, (14, 6, 14)), 1900, cloth_disp(.0055, (14, 6, 14), 7), cloth=True))

    def braces(p):
        q = sym(p)
        d = np.abs(body(p) - .013) - .0035
        x = q[:, 0] - (.100 + .03 * ss(.1, .55, p[:, 1]))
        return np.maximum(np.maximum(d, np.abs(x) - .0145), p[:, 1] - .585) - .001
    out.append(Piece('TorsoMesh', 'braces', braces, (-.2, -.02, -.20), (.2, .62, .22), .0025, fabric((.34, .16, .07), .5, 1), 900))
    clip = lambda p: np.minimum(box(sym(p), (.108, .14, .152), (.013, .017, .006), .003), box(sym(p), (.112, .34, .165), (.017, .010, .005), .003))

    def chain(p):
        d = np.full(len(p), 9., np.float32)
        N = 44
        for i in range(N):
            a = np.pi * (i / (N - 1))
            x, y = np.cos(a) * .098, .575 - np.sin(a) * .115
            z0 = .055 + np.sin(a) * .100
            M = rot(0, 0, a) @ rot(np.pi / 2 * (i % 2), 0, 0)
            d = np.minimum(d, torus((p - V(x, y, z0)) @ M * V(.72, 1, 1), (0, 0, 0), .0075, .0024))
        return d
    out.append(Piece('TorsoMesh', 'chain', chain, (-.13, .43, .03), (.13, .60, .20), .0021, flat(GOLD, .24, 1.), 1500))
    out += legs((.20, .17, .15), w=1.05)

    def ex(s, part, pts):
        o = []
        if s == -1:
            o.append(bracelet(part, (.012, -.226, .322), .0375, .0065, (.12, .07, .045), .5, 0, name='strap', flat_=1.7))
            M = rot(0, 0, 0)
            o.append(Piece(part, 'watch', lambda p: np.maximum(length((p - V(.012, -.186, .322))[:, [0, 2]]) - .018, np.abs(p[:, 1] + .186) - .0055), (-.02, -.20, .29), (.04, -.17, .35), .0015, flat(GOLD, .2, 1), 200))
        o.append(bracelet(part, (s * .012, -.233, .447), .0128, .0032, GOLD, .2, 1, name='ring', tris=120))
        return o
    ac = lambda p, n: mix(np.tile(BLK, (len(p), 1)), TAN, ss(.27, .37, p[:, 2] + fbm(p, 24, 3, 2) * .05))
    out += arms(dict(k=1.08, paint=furry(ac, .78, 8, arm_flow, 230), disp=fur_disp(arm_flow, .0014, 230, .02, 8, lambda p: 1 - .6 * ss(.40, .45, p[:, 2])), claw=(.06, .05, .05), extras=ex))
    return dict(id='scubby', pieces=out, jaw=J, shoulder=(.205, .54), neckY=.635, headY=.165, scale=1.0, eye=(e, r), iris=(.85, .52, .16))


def foxy():
    """Volpe gotica: abito nero con collo di pizzo, croce d'argento, veletta."""
    e, r = (.053, .026, .086), .0262
    RED, CRM, DRK = V(.66, .22, .055), V(.93, .85, .73), V(.10, .055, .05)
    out = []

    def hd(p, eyes=True):
        q = sym(p)
        d = ell(p, (0, .040, -.018), (.100, .092, .108))
        d = smin(d, ell(q, (.062, -.016, .012), (.050, .052, .060)), .045)
        d = smin(d, cone(p, (0, .010, .070), (0, -.026, .215), .044, .0165), .040)
        d = smin(d, cone(q, (.016, -.030, .080), (.008, -.040, .195), .030, .014), .020)
        d = smin(d, ell(q, (.050, .064, .070), (.036, .012, .028), rot(0, .35, .34)), .024)
        # ciuffi delle guance: ciocche appuntite
        for i, (a, b, ra) in enumerate([((.075, -.010, -.005), (.158, -.040, -.030), .036), ((.072, -.032, .002), (.150, -.084, -.020), .036),
                                        ((.060, -.052, .008), (.118, -.128, -.004), .034), ((.040, -.064, .012), (.070, -.150, .012), .032), ((.0, -.066, .015), (.0, -.165, .024), .034)]):
            d = smin(d, cone(q, a, b, ra, .0035), .016)
        d = smin(d, cone(p, (0, -.06, -.03), (0, -.17, -.01), .055, .052), .05)
        if eyes:
            d = lids(d, q, e, r, .30, .60, .50, 1.27, 1.05)
        return smax(d, -ell(p, (0, -.062, .110), (.017, .016, .085)), .007)

    def col(p, n):
        q = sym(p)
        wob = fbm(p, 30, 3, 3) * .014
        c = mix(np.tile(RED, (len(p), 1)), RED * .62, ss(.05, .12, p[:, 1]) * .5 * ss(.05, -.02, q[:, 0]))
        low = ss(-.004, -.030, p[:, 1] + wob - q[:, 0] * .10 - ss(.05, .20, p[:, 2]) * -.004)
        ck = ss(.012, -.012, ell(q, (.100, -.058, -.005), (.075, .058, .07)) + wob)
        c = mix(c, CRM, np.maximum(low, ck))
        br = ss(.006, -.004, ell(q, (.034, .058, .100), (.013, .010, .03)) + wob * .4)
        c = mix(c, CRM, br * .85)
        # trucco gotico: ombretto + coda dell'eyeliner
        q2 = q - V(*e)
        wing = ss(.008, -.002, cone(q, (.062, .034, .095), (.098, .054, .055), .008, .002))
        c = mix(c, V(.05, .02, .05), np.clip(np.maximum(eye_mask(p, e, r, 1.02, 1.62) * .95, wing), 0, 1))
        tear = ss(.004, -.002, cone(q, (.030, .010, .112), (.018, -.012, .165), .004, .001))
        c = mix(c, DRK, tear * .8)
        mouth = ss(.004, -.002, ell(p, (0, -.062, .110), (.018, .017, .086)))
        return mix(c, V(.12, .03, .035), mouth)
    soft = lambda p: (1 - eye_mask(p, e, r, 1.0, 1.7)) * (1 - .8 * ss(.12, .19, p[:, 2]))
    out.append(Piece('HeadMesh', 'head', hd, (-.18, -.24, -.15), (.18, .16, .25), .0026, furry(col, .82, 1, head_flow, 250, .022, .40), 5000, fur_disp(head_flow, .0017, 250, .022, 1, soft, .0030)))

    def ears(p):
        q = sym(p)
        o = leaf(q, (.060, .098, -.020), (.112, .255, -.030), .052, .013, (-.10, .12, 1), .010, -.020, .22, .04)
        return smin(o, ell(q, (.060, .098, -.022), (.040, .030, .032)), .02)

    def ecol(p, n):
        c = mix(np.tile(RED, (len(p), 1)), DRK, ss(.16, .225, p[:, 1] + fbm(p, 30, 2) * .02))
        q = sym(p)
        inner = ss(.35, .75, n[:, 2]) * ss(.022, .010, np.abs(q[:, 0] - .060 - (p[:, 1] - .098) * .33)) * ss(.10, .13, p[:, 1]) * ss(.24, .20, p[:, 1])
        return mix(c, V(.80, .62, .52), inner * .85)
    out.append(Piece('HeadMesh', 'ears', ears, (-.17, .06, -.08), (.17, .27, .05), .0024, furry(ecol, .84, 2, lambda p, n: -down_flow(p, n), 250), 1000, fur_disp(lambda p, n: -down_flow(p, n), .0014, 250, .02, 2)))

    def nose(p):
        q = sym(p)
        d = U(.008, ell(p, (0, -.018, .230), (.0165, .0125, .013)), ell(q, (.008, -.024, .228), (.009, .009, .010)))
        return smax(d, -ell(q, (.0075, -.020, .242), (.0040, .0035, .008)), .002)
    out.append(Piece('HeadMesh', 'nose', nose, (-.03, -.04, .20), (.03, .0, .25), .0013, flat((.03, .028, .032), .18), 320))
    out.append(teeth([(s * .0125, -.050, .178, .7) for s in (-1, 1)], .0055, .024))

    # ciglia
    def lash(p):
        q = sym(p)
        d = np.full(len(p), 9., np.float32)
        for i in range(6):
            t = i / 5
            a = np.pi * (.22 + .50 * (1 - t))
            bx, by = np.cos(a) * r * 1.02, np.sin(a) * r * .66 + np.cos(a) * r * .30
            b = V(e[0] + bx, e[1] + by, e[2] + np.sqrt(max(r * r * 1.35 - bx * bx - by * by, 1e-5)))
            tip = b + V(.010 + .010 * t, .009 + .006 * t, .006 - .010 * t)
            d = np.minimum(d, cone(q, tuple(b), tuple(tip), .0016, .0004))
        return d
    out.append(Piece('HeadMesh', 'lash', lash, (-.12, .02, .05), (.12, .08, .14), .0009, flat((.02, .015, .02), .6), 420))

    # cappellino con piuma e rosa, portato di traverso
    HC, HR = V(.046, .128, -.010), rot(-.10, 0, -.42)

    def hat(p):
        q = (p - HC) @ HR
        brim = np.maximum(ell(q, (0, 0, 0), (.066, .008, .062)), -9)
        crown = np.maximum(ell(q, (0, .010, 0), (.043, .044, .041)), -q[:, 1])
        return smin(brim, crown, .006)
    out.append(Piece('HeadMesh', 'hat', hat, (-.05, .06, -.10), (.14, .22, .08), .0022, fabric((.62, .60, .64), .9, 4), 700, None, cloth=True))

    def band(p):
        q = (p - HC) @ HR
        return np.maximum(np.abs(ell(q, (0, .010, 0), (.045, .046, .043))) - .0022, np.abs(q[:, 1] - .012) - .007)
    out.append(Piece('HeadMesh', 'band', band, (-.05, .06, -.10), (.14, .22, .08), .0017, flat((.42, .05, .09), .5), 300))

    def feather(p):
        q = (p - HC) @ HR
        return leaf(q, (.035, .014, .010), (.050, .150, -.060), .017, .0022, (.6, .1, .8), .03, .004, .45, .1)
    out.append(Piece('HeadMesh', 'feather', feather, (.02, .08, -.14), (.22, .32, .06), .0019, flat((.05, .045, .06), .55), 260))

    J = V(0, -.058, .062)

    def jaw(p):
        q = sym(p + J)
        d = U(.02, cone(q, (.030, -.046, .040), (.008, -.058, .170), .018, .0105), ell(q, (0, -.058, .08), (.026, .012, .05)))
        return smax(d, -ell(q, (0, -.044, .115), (.013, .012, .070)), .004)
    jc = lambda p, n: mix(np.tile(CRM * .97, (len(p), 1)), V(.30, .08, .09), ss(.006, -.002, ell(p + J, (0, -.044, .115), (.013, .012, .070))))
    out.append(Piece('JawMesh', 'jaw', jaw, (-.07, -.05, -.06), (.07, .04, .15), .0020, furry(jc, .82, 3, head_flow), 700, fur_disp(head_flow, .0008, 260, .014, 3)))
    out.append(Piece('JawMesh', 'tongue', lambda p: ell(p + J, (0, -.049, .120), (.010, .005, .052)), (-.02, -.01, -.01), (.02, .03, .12), .002, flat((.66, .26, .28), .35), 120))
    out.append(teeth([(s * .0095, .006, .100, .62) for s in (-1, 1)], .0050, .020, 'jteeth', 'JawMesh', True))

    T = dict(w=.82, chest=.86, neck=.053, bust=.72, shoulder=.135, sy=.535, waist=.86)
    body = lambda p: torso_field(p, **T)

    def chest(p):
        d = body(p)
        q = sym(p)
        for a, b, ra in [((.0, .56, .070), (.0, .455, .135), .040), ((.035, .57, .060), (.050, .480, .128), .034), ((.065, .58, .035), (.105, .515, .085), .030)]:
            d = smin(d, cone(q, a, b, ra, .004), .014)
        return d
    bc = lambda p, n: mix(np.tile(RED, (len(p), 1)), CRM, ss(-.02, .03, p[:, 2] + fbm(p, 20, 3) * .03))
    out.append(Piece('TorsoMesh', 'body', chest, (-.24, .34, -.16), (.24, .76, .18), .0040, furry(bc, .84, 6, down_flow, 210, .026, .40), 1900, fur_disp(down_flow, .0020, 210, .028, 6, None, .0034)))

    def dress(p):
        q = sym(p)
        d = body(p) - .0075
        # scollo a cuore
        cut = U(.02, ell(q, (.034, .525, .12), (.052, .040, .10)), cone(p, (0, .67, -.02), (0, .585, .02), .12, .105))
        d = smax(d, -cut, .008)
        return np.maximum(d, p[:, 1] - .585)
    out.append(Piece('TorsoMesh', 'dress', dress, (-.23, -.13, -.17), (.23, .62, .20), .0032, fabric((.52, .50, .55), .62, 7, (20, 4, 20)), 2000, cloth_disp(.0042, (20, 4, 20), 7, lambda p: .35 + .65 * ss(.36, .2, p[:, 1])), cloth=True))

    def corset(p):
        d = np.abs(body(p) - .0125) - .003
        d = np.maximum(d, np.maximum(p[:, 1] - (.355 + .035 * ss(.0, .06, np.abs(p[:, 0]))), .085 - p[:, 1]))
        rib = np.abs(((np.arctan2(p[:, 0], p[:, 2]) * 5.5) % 1) - .5) - .06
        return d - .0016 * ss(.05, .0, rib)
    out.append(Piece('TorsoMesh', 'corset', corset, (-.2, .05, -.17), (.2, .42, .2), .0024, fabric((.20, .035, .06), .42, 1), 1300))

    def lace(p):
        d = np.full(len(p), 9., np.float32)
        q = sym(p)
        for i in range(7):
            y = .115 + i * .036
            z = .128 + .022 * np.sin(max(0, (y - .15)) * 7) - .012 * (i == 0)
            for s in (-1, 1):
                d = np.minimum(d, cone(p, (-s * .020, y, z), (s * .020, y + .030, z + .003), .0028, .0028))
            d = np.minimum(d, ell(q, (.022, y, z), (.0048, .0048, .004)))
        return d
    out.append(Piece('TorsoMesh', 'lacing', lace, (-.05, .09, .08), (.05, .40, .18), .0017, flat(SILVER, .3, .9), 900))

    def ruff(p):
        q = p - V(0, .640, -.004)
        a = np.arctan2(q[:, 0], q[:, 2])
        R0 = np.sqrt(q[:, 0] ** 2 + q[:, 2] ** 2)
        y = q[:, 1] - np.sin(a * 13) * .009 * ss(.05, .09, R0) + (R0 - .05) * .28
        return np.maximum(np.maximum(np.abs(y) - .0032, R0 - .100 - .004 * np.sin(a * 39)), .050 - R0)
    out.append(Piece('TorsoMesh', 'ruff', ruff, (-.12, .59, -.12), (.12, .68, .12), .0022, fabric((.09, .08, .10), .8, 2), 1500))
    cross = lambda p: np.minimum(np.minimum(box(p, (0, .512, .152), (.0058, .036, .0042), .002), box(p, (0, .524, .152), (.021, .0056, .0042), .002)),
                                 np.minimum(ell(p, (0, .524, .156), (.006, .006, .004)), tube(sym(p), [(.001, .552, .148, .0018), (.022, .592, .128, .0018), (.050, .635, .070, .0018), (.058, .655, .01, .0018)], 4)))
    out.append(Piece('TorsoMesh', 'cross', cross, (-.08, .46, -.01), (.08, .67, .17), .0016, flat(SILVER, .18, 1), 700))

    # coda
    tl = [(.02, .02, -.10, .035), (.12, .02, -.17, .055), (.24, .10, -.17, .074), (.31, .24, -.13, .078), (.32, .37, -.10, .058), (.29, .46, -.09, .030), (.265, .50, -.085, .004)]
    tc = lambda p, n: mix(np.tile(RED, (len(p), 1)), CRM, ss(.34, .40, p[:, 1] + fbm(p, 24, 3) * .05))
    out.append(Piece('TorsoMesh', 'tail', lambda p: tube(p, tl, 4), (-.05, -.08, -.28), (.42, .54, .02), .0044, furry(tc, .86, 9, lambda p, n: np.tile(V(.4, 1, .1), (len(p), 1)), 160, .04, .45), 1000,
                     fur_disp(lambda p, n: np.tile(V(.4, 1, .1), (len(p), 1)), .0045, 160, .04, 9, None, .0075)))
    out += legs((.10, .09, .11), (.05, .04, .05), .84)

    def ex(s, part, pts):
        o = [bracelet(part, (-s * .012, -.226, z), .0275 + .001 * i, .0022, SILVER, .2, 1, name=f'bang{i}', tris=160) for i, z in enumerate((.318, .328))]
        return o + [bracelet(part, (s * .0165, -.2325, .452), .0092, .0024, SILVER, .2, 1, name='ring', tris=100)]
    glove = lambda p: ss(.23, .238, p[:, 2]) * ss(.462, .456, p[:, 2])
    ac = lambda p, n: mix(mix(np.tile(RED, (len(p), 1)), DRK, ss(.40, .46, p[:, 2])), V(.055, .045, .06), glove(p))
    out += arms(dict(k=.76, hand=1.12, paint=furry(ac, .8, 8, arm_flow, 240), disp=fur_disp(arm_flow, .0013, 240, .02, 8, lambda p: (1 - glove(p)) * (1 - .6 * ss(.40, .45, p[:, 2]))), claw=(.36, .02, .05), clawL=.017,
                     sleeve=dict(col=(.52, .50, .55), upto=4, rough=.62, thick=.007), extras=ex))
    return dict(id='foxy', pieces=out, jaw=J, shoulder=(.155, .535), neckY=.645, headY=.155, scale=.97, eye=(e, r), iris=(.25, .74, .92))


def bristle():
    """Maiale macellaio: camicia bianca, grembiule di cuoio, barba nera, bombetta."""
    e, r = (.055, .036, .110), .0235
    PNK, HOT, BRD = V(.93, .66, .58), V(.88, .50, .45), V(.095, .070, .06)
    out = []

    def hd(p, eyes=True):
        q = sym(p)
        d = ell(p, (0, .040, -.012), (.126, .118, .128))
        d = smin(d, ell(q, (.080, -.042, .040), (.062, .066, .070)), .045)
        d = smin(d, cone(p, (0, .004, .080), (0, -.012, .180), .068, .050), .035)
        d = smin(d, ell(q, (.055, .074, .092), (.044, .017, .026), rot(0, .35, .16)), .022)
        d = smin(d, U(.03, cone(p, (0, -.07, -.03), (0, -.18, -.01), .100, .098), ell(p, (0, -.115, .045), (.085, .038, .070))), .05)
        for y, z in ((.022, .150), (.036, .130)):
            d = smax(d, -np.maximum(np.abs(torus(p, (0, y - .055, z), .055, .0022, rot(1.35, 0, 0))), -9) - -.0022, .006)
        if eyes:
            d = lids(d, q, e, r, -.06, .52, .55, 1.38)
        return smax(d, -ell(p, (0, -.082, .125), (.040, .018, .07)), .009)

    def col(p, n):
        q = sym(p)
        blotch = fbm(p, 14, 4, 6)
        c = mix(np.tile(PNK, (len(p), 1)), HOT, np.clip(.18 + blotch * .9, 0, .65))
        c = mix(c, HOT * .92, ss(.03, -.02, ell(q, (.085, -.020, .085), (.035, .030, .04))) * .55)
        c = mix(c, V(.45, .20, .19), eye_mask(p, e, r, 1.0, 1.6) * .75)
        stub = ss(.02, -.02, ell(q, (.07, -.075, .06), (.085, .055, .09)) + fbm(p, 30, 2) * .02)
        c = mix(c, V(.36, .22, .20), stub * .5)
        return mix(c, V(.20, .05, .05), ss(.004, -.002, ell(p, (0, -.082, .125), (.041, .019, .071))))

    def skin(p, n):
        c = col(p, n)
        k = 1 + .10 * fbm(p, 120, 3, 1)
        return np.clip(c * k[:, None], 0, 1), np.clip(.58 + .12 * fbm(p, 40, 2), .4, .85).astype(np.float32), np.zeros(len(p), np.float32)

    def pore(p, n):
        w = 1 - np.abs(fbm(p, (26, 60, 26), 3, 4)) * 3
        return noise(p, 330, 2) * .0006 + np.clip(w, 0, 1) ** 3 * .0014
    out.append(Piece('HeadMesh', 'head', hd, (-.18, -.29, -.17), (.18, .19, .25), .0028, skin, 4600, pore))

    def snout(p):
        q = sym(p)
        R = rot(1.45, 0, 0)
        u = (p - V(0, -.012, .200)) @ R
        d = np.maximum(np.sqrt((u[:, 0] / 1.14) ** 2 + (u[:, 2] / .92) ** 2) - .044, np.abs(u[:, 1]) - .010) - .008
        d = smin(d, cone(p, (0, -.010, .14), (0, -.012, .19), .050, .046), .012)
        return smax(d, -ell(q, (.0195, -.010, .222), (.0105, .0145, .020), rot(0, 0, -.18)), .006)

    def sncol(p, n):
        q = sym(p)
        c = mix(np.tile(HOT * 1.04, (len(p), 1)), PNK * 1.05, np.clip(.5 + fbm(p, 40, 3), 0, 1))
        c = mix(c, V(.16, .05, .05), ss(.004, -.004, ell(q, (.0195, -.010, .222), (.0110, .0150, .021), rot(0, 0, -.18))))
        return c, np.full(len(p), .30, np.float32), np.zeros(len(p), np.float32)
    out.append(Piece('HeadMesh', 'snout', snout, (-.07, -.07, .13), (.07, .05, .235), .0019, sncol, 900, lambda p, n: noise(p, 300, 5) * .0007 + folds(p, (40, 14, 40), 3) * .0008))

    def ears(p):
        q = sym(p)
        o = leaf(q, (.088, .108, -.020), (.176, .050, .075), .056, .010, (.30, .75, .55), -.020, -.016, .35, .10)
        return smin(o, ell(q, (.090, .100, -.022), (.034, .024, .030)), .022)

    def ecol(p, n):
        c = mix(np.tile(PNK, (len(p), 1)), HOT * .82, np.clip(ss(.2, -.4, n[:, 1]) * .8 + fbm(p, 22, 3) * .5, 0, 1))
        return c, np.full(len(p), .52, np.float32), np.zeros(len(p), np.float32)
    out.append(Piece('HeadMesh', 'ears', ears, (-.24, -.01, -.08), (.24, .17, .12), .0026, ecol, 1000, pore))
    # orecchio con targhetta d'ottone
    out.append(Piece('HeadMesh', 'eartag', lambda p: torus(p, (.168, .058, .052), .013, .0032, rot(.4, .2, 1.2)), (.13, .02, .02), (.21, .10, .09), .0015, flat(GOLD, .25, 1), 160))

    # baffi a manubrio
    def stache(p):
        q = sym(p)
        return U(.012, tube(q, [(.006, -.066, .196, .013), (.036, -.074, .186, .0165), (.068, -.084, .150, .013), (.094, -.074, .118, .007), (.104, -.052, .106, .0025)], 5), ell(q, (.018, -.070, .190), (.024, .012, .014)))
    sf = lambda p, n: np.stack([np.sign(p[:, 0]), -.25 + 0 * p[:, 0], -.6 + 0 * p[:, 0]], 1).astype(np.float32)
    hair = furry(lambda p, n: np.tile(BRD, (len(p), 1)), .58, 4, sf, 300, .03, .9)
    out.append(Piece('HeadMesh', 'stache', stache, (-.13, -.12, .08), (.13, -.02, .23), .0020, hair, 900, fur_disp(sf, .0020, 300, .03, 4, None, .0022)))
    out.append(teeth([(s * .046, -.090, .150, 1.15) for s in (-1, 1)], .0085, .030, 'tusk', 'JawMesh', True)) if False else None

    # bombetta
    HR = rot(-.10, 0, .08)

    def bowler(p):
        q = (p - V(0, .134, -.016)) @ HR
        cr = np.maximum(ell(q, (0, .004, 0), (.098, .098, .102)), -q[:, 1])
        R0 = np.sqrt(q[:, 0] ** 2 + (q[:, 2] / 1.06) ** 2)
        br = np.sqrt(np.maximum(np.abs(q[:, 1] - .006 - 2.6 * np.maximum(R0 - .115, 0) ** 1.35 * (np.abs(q[:, 0]) / np.maximum(R0, 1e-3))) - .0025, 0) ** 2 + np.maximum(R0 - .146, 0) ** 2) - .0035
        d = smin(cr, br, .010)
        return np.maximum(d, -np.maximum(ell(q, (0, -.02, 0), (.088, .09, .092)), q[:, 1] - .02))
    out.append(Piece('HeadMesh', 'bowler', bowler, (-.18, .08, -.20), (.18, .27, .17), .0028, fabric((.52, .49, .47), .80, 4, var=.03), 1300, None, cloth=True))

    def hband(p):
        q = (p - V(0, .134, -.016)) @ HR
        d = np.maximum(np.abs(ell(q, (0, .004, 0), (.100, .100, .104))) - .003, np.abs(q[:, 1] - .022) - .013)
        bow = U(.004, ell(q, (.103, .022, .022), (.007, .015, .017)), ell(q, (.103, .022, -.012), (.007, .015, .017)))
        return np.minimum(d, bow)
    out.append(Piece('HeadMesh', 'hband', hband, (-.13, .11, -.14), (.13, .20, .12), .0022, flat((.05, .04, .04), .45), 500))

    J = V(0, -.062, .068)

    def jaw(p):
        q = sym(p + J)
        d = U(.03, cone(q, (.058, -.070, .050), (.028, -.096, .150), .030, .026), ell(q, (0, -.102, .150), (.042, .024, .032)))
        return smax(d, -ell(q, (0, -.076, .12), (.034, .016, .06)), .006)
    jc = lambda p, n: (mix(np.tile(PNK, (len(p), 1)), V(.40, .14, .14), ss(.006, -.002, ell(p + J, (0, -.076, .12), (.034, .016, .06)))), np.full(len(p), .5, np.float32), np.zeros(len(p), np.float32))
    out.append(Piece('JawMesh', 'jaw', jaw, (-.11, -.09, -.06), (.11, .04, .14), .0026, jc, 600))

    def beard(p):
        q = sym(p + J)
        d = np.full(len(p), 9., np.float32)
        locks = [((.0, -.098, .160), (.0, -.220, .165), .040), ((.030, -.096, .148), (.036, -.206, .152), .038), ((.058, -.086, .112), (.068, -.184, .118), .036),
                 ((.080, -.068, .070), (.094, -.156, .076), .034), ((.094, -.036, .028), (.108, -.110, .034), .028), ((.0, -.120, .110), (.0, -.205, .105), .05)]
        for a, b, ra in locks:
            d = smin(d, cone(q, a, b, ra, .004), .018)
        return smax(d, -ell(q, (0, -.078, .160), (.036, .014, .05)), .008)
    df = lambda p, n: np.stack([p[:, 0] * -1.5, -1 + 0 * p[:, 0], .2 + 0 * p[:, 0]], 1).astype(np.float32)
    out.append(Piece('JawMesh', 'beard', beard, (-.16, -.19, -.08), (.16, .06, .16), .0024, furry(lambda p, n: np.tile(BRD, (len(p), 1)), .60, 5, df, 170, .045, .9), 1700, fur_disp(df, .0026, 170, .045, 5, None, .0045)))
    out.append(teeth([(s * .040, -.012, .088, 1.15) for s in (-1, 1)], .0080, .030, 'tusk', 'JawMesh', True))

    T = dict(w=1.20, belly=1.55, chest=1.16, neck=.092, shoulder=.195, sy=.53, waist=1.12)
    body = lambda p: torso_field(p, **T)
    out.append(Piece('TorsoMesh', 'body', body, (-.32, .46, -.20), (.32, .76, .22), .0048, skin, 700, pore))

    def shirt(p):
        d = body(p) - .009
        d = smax(d, -cone(p, (0, .66, .02), (0, .585, .16), .088, .060), .008)
        col_ = np.maximum(np.maximum(np.abs(torus(p, (0, .604, .010), .099, .012, rot(.22, 0, 0), 2.2)) - .004, -9), -(np.maximum(.020 - np.abs(p[:, 0]), -(p[:, 2] - .05))))
        placket = np.maximum(np.maximum(np.abs(body(p) - .0125) - .0025, np.abs(p[:, 0]) - .016), -p[:, 2])
        d = np.maximum(d, np.maximum(p[:, 1] - .612, np.where(p[:, 2] < 0, .035, -.2) - p[:, 1]))
        return np.minimum(smin(d, col_, .008), np.maximum(placket, p[:, 1] - .56))
    out.append(Piece('TorsoMesh', 'shirt', shirt, (-.32, -.14, -.22), (.32, .66, .26), .0036, fabric((.80, .76, .69), .9, 7, (13, 6, 13)), 2000, cloth_disp(.0065, (13, 6, 13), 7)))

    def apron(p):
        d = np.abs(body(p) - .0175) - .0045
        x = np.abs(p[:, 0])
        half = np.where(p[:, 1] > .32, .105 + (.32 - p[:, 1]) * .05, .105 + .10 * ss(.32, .20, p[:, 1]))
        d = np.maximum(d, np.maximum(x - half, np.maximum(p[:, 1] - .47, -p[:, 2] - .02)))
        q = sym(p)
        st = np.maximum(np.abs(body(p) - .0165) - .004, np.maximum(np.abs(q[:, 0] - (.090 + .10 * ss(.46, .58, p[:, 1]) * -.12)) - .013, np.maximum(p[:, 1] - .60, np.where(p[:, 2] < 0, .17, .44) - p[:, 1])))
        # dietro: le bretelle scendono fino al laccio in vita
        tie = np.maximum(np.maximum(np.abs(body(p) - .0165) - .004, np.abs(p[:, 1] - .18) - .014), p[:, 2])
        st = np.minimum(st, tie)
        pocket = np.maximum(np.abs(body(p) - .0245) - .004, np.maximum(np.maximum(x - .072, np.abs(p[:, 1] - .16) - .045), -p[:, 2]))
        return np.minimum(np.minimum(d, st), pocket) - .0012

    def leath(p, n):
        k = fbm(p, 16, 4, 3)
        c = mix(np.tile(V(.36, .17, .085), (len(p), 1)), V(.19, .085, .05), np.clip(.5 + k * 1.3, 0, 1))
        stain = ss(.18, .42, fbm(p, 11, 4, 9) + .10 * ss(.3, .1, p[:, 1]))
        c = mix(c, V(.24, .035, .03), stain * .75)
        return c, np.clip(.46 + k * .25, .25, .8).astype(np.float32), np.zeros(len(p), np.float32)
    out.append(Piece('TorsoMesh', 'apron', apron, (-.29, -.13, -.25), (.29, .63, .28), .0030, leath, 2300, lambda p, n: noise(p, 260, 3) * .0008 + folds(p, (12, 7, 12), 2) * .003))

    # coltello infilato nella tasca
    out.append(Piece('TorsoMesh', 'cleaver', lambda p: np.minimum(box(p, (.036, .222, .262), (.0085, .046, .0065), .005, rot(-.12, 0, -.12)), box(p, (.030, .180, .258), (.022, .022, .003), .001, rot(-.12, 0, -.12))),
                     (-.01, .14, .23), (.07, .28, .29), .0022, flat((.16, .09, .055), .5), 260))
    btn = lambda p: np.minimum.reduce([ell(p, (0, y, .150 + dz), (.0075, .0075, .004)) for y, dz in ((.505, .006), (.545, -.010))])
    out.append(Piece('TorsoMesh', 'buttons', btn, (-.02, .48, .12), (.02, .57, .18), .0016, flat((.86, .82, .74), .3), 120))
    out += legs((.17, .15, .14), w=1.14)

    def ex(s, part, pts):
        if s == -1:
            return [bracelet(part, (-s * .006, -.226, z), .0405 - .0012 * i, .0072, (.80, .74, .64), .95, 0, name=f'wrap{i}', flat_=1.3, tris=200) for i, z in enumerate((.288, .300, .312, .324))]
        return []
    out += arms(dict(k=1.20, hand=1.16, paint=skin, disp=pore, claw=(.30, .17, .13), clawL=.004,
                     sleeve=dict(col=(.80, .76, .69), upto=5, cloth=False, thick=.011), extras=ex))
    return dict(id='bristle', pieces=[x for x in out if x], jaw=J, shoulder=(.222, .53), neckY=.64, headY=.165, scale=1.02, eye=(e, r), iris=(.62, .50, .22))


def toar():
    """Bufalo buttafuori: camicia nera, gilet, cravatta, corna enormi, anello d'ottone."""
    e, r = (.078, .040, .086), .0250
    HID, MUZ = V(.31, .205, .150), V(.15, .115, .105)
    out = []

    def hd(p, eyes=True):
        q = sym(p)
        d = ell(p, (0, .052, -.020), (.128, .108, .120))
        d = smin(d, cone(p, (0, .050, .050), (0, -.040, .180), .078, .058), .05)
        d = smin(d, ell(q, (.034, -.056, .190), (.046, .042, .044)), .03)
        d = smin(d, ell(q, (.070, -.030, .040), (.052, .064, .070)), .045)
        d = smin(d, ell(q, (.072, .082, .066), (.044, .018, .034), rot(0, .55, .18)), .024)
        d = smin(d, cone(q, (.05, .112, -.02), (.118, .118, -.03), .044, .038), .03)
        d = smin(d, cone(p, (0, -.06, -.03), (0, -.19, -.01), .115, .112), .06)
        if eyes:
            d = lids(d, q, e, r, -.14, .50, .56, 1.34)
        return smax(d, -ell(p, (0, -.104, .145), (.040, .014, .075)), .009)

    def col(p, n):
        c = np.tile(HID, (len(p), 1)) * (1 + .35 * fbm(p, 9, 3, 4))[:, None]
        mz = ss(.125, .175, p[:, 2] + fbm(p, 24, 3) * .03 - p[:, 1] * .12)
        c = mix(c, MUZ, mz)
        c = mix(c, V(.40, .29, .22), ss(.010, -.010, ell(sym(p), (.046, -.086, .165), (.045, .018, .05)) + fbm(p, 30, 2) * .012) * .5)
        c = mix(c, INK, eye_mask(p, e, r, 1., 1.5) * .8)
        return mix(c, V(.14, .04, .04), ss(.004, -.002, ell(p, (0, -.104, .145), (.041, .015, .076))))
    soft = lambda p: (1 - eye_mask(p, e, r, 1.0, 1.6)) * (1 - .85 * ss(.13, .18, p[:, 2]))
    wr = lambda p, n: fur_disp(head_flow, .0015, 230, .02, 1, soft, .0024)(p, n) + folds(p, (30, 50, 30), 6) * .0022 * ss(.10, .16, p[:, 2])
    out.append(Piece('HeadMesh', 'head', hd, (-.19, -.31, -.16), (.19, .18, .26), .0029, furry(col, .78, 1, head_flow, 230, .02, .42), 4600, wr))

    def nose(p):
        q = sym(p)
        d = U(.02, ell(p, (0, -.028, .226), (.050, .034, .022)), ell(q, (.034, -.030, .216), (.026, .028, .026)))
        return smax(d, -ell(q, (.031, -.028, .244), (.0125, .0105, .020), rot(0, .35, .5)), .006)
    out.append(Piece('HeadMesh', 'nose', nose, (-.08, -.08, .17), (.08, .03, .27), .0021, flat((.050, .042, .045), .20), 700, lambda p, n: noise(p, 260, 3) * .0010))
    out.append(Piece('HeadMesh', 'nring', lambda p: torus(p, (0, -.070, .246), .024, .0046, rot(1.45, 0, 0)), (-.04, -.11, .22), (.04, -.03, .275), .0017, flat(GOLD, .2, 1), 360))

    HP = [(.085, .116, -.028, .042), (.150, .122, -.040, .040), (.225, .112, -.044, .034), (.292, .128, -.030, .027), (.330, .180, -.008, .0195), (.330, .238, .012, .0115), (.306, .280, .026, .0025)]
    S_ = spline(HP, 5)

    def hparam(p):
        q = sym(p)
        d = np.stack([length(q - V(*s[:3])) for s in S_[::2]], 1)
        return d.argmin(1) / (len(S_[::2]) - 1)

    def hcol(p, n):
        t = np.clip(length(sym(p) - V(.085, .116, -.028)) / .36, 0, 1)
        c = mix(np.tile(V(.30, .23, .17), (len(p), 1)), V(.76, .68, .53), ss(.10, .55, t))
        c = mix(c, V(.10, .08, .07), ss(.80, .98, t))
        k = 1 + .22 * strands(p, n, np.tile(V(1, .2, 0), (len(p), 1)), 200, .03, 3)
        return np.clip(c * k[:, None], 0, 1), np.full(len(p), .40, np.float32), np.zeros(len(p), np.float32)

    def hdisp(p, n):
        t = length(sym(p) - V(.085, .116, -.028))
        return (np.sin(t * 190 + noise(p, 20) * 1.5) * .0022 + np.sin(t * 74) * .0012) * ss(.26, .12, t) + strands(p, n, np.tile(V(1, .2, 0), (len(p), 1)), 220, .03, 3) * .0006
    out.append(Piece('HeadMesh', 'horns', lambda p: tube(sym(p), HP, 5), (-.37, .06, -.09), (.37, .30, .05), .0030, hcol, 1500, hdisp))
    cap_ = lambda p: np.maximum(tube(sym(p), [(a, b, c, d + .0035) for a, b, c, d in HP], 5), np.abs(length(sym(p) - V(.085, .116, -.028)) - .205) - .010)
    out.append(Piece('HeadMesh', 'hornband', cap_, (-.33, .06, -.09), (.33, .20, .03), .0024, flat(GOLD, .28, 1), 320))

    def ears(p):
        q = sym(p)
        return leaf(q, (.105, .070, -.030), (.222, .022, -.022), .036, .009, (.1, .35, 1), .010, -.012, .40, .06)
    out.append(Piece('HeadMesh', 'ears', ears, (-.25, -.03, -.08), (.25, .12, .03), .0026, furry(lambda p, n: mix(np.tile(HID * .85, (len(p), 1)), V(.42, .27, .22), ss(.4, .9, n[:, 2]) * .6), .8, 2, lambda p, n: np.stack([np.sign(p[:, 0]), -.4 + 0 * p[:, 0], 0 * p[:, 0]], 1).astype(np.float32)), 700,
                     fur_disp(lambda p, n: np.stack([np.sign(p[:, 0]), -.4 + 0 * p[:, 0], 0 * p[:, 0]], 1).astype(np.float32), .0014, 230, .02, 2)))

    # ciuffo
    def tuft(p):
        d = np.full(len(p), 9., np.float32)
        g = np.random.default_rng(5)
        for i in range(22):
            x = g.uniform(-.062, .062)
            z = g.uniform(-.045, .035)
            top = .148 - x * x * 6 - abs(z) * .1
            fall = g.uniform(.055, .095) * (1 - abs(x) * 6)
            d = smin(d, tube(p, [(x, top, z, .017), (x * 1.15, top + .012, z + .030, .0165), (x * 1.3 + .006, top - .014, z + .062, .012), (x * 1.35 + g.uniform(-.008, .014), top - .014 - fall * .7, z * .4 + .098, .0022)], 3), .008)
        return d
    tf = lambda p, n: np.tile(V(0, -.3, 1), (len(p), 1))
    out.append(Piece('HeadMesh', 'tuft', tuft, (-.12, .06, -.07), (.12, .21, .15), .0025, furry(lambda p, n: np.tile(V(.11, .072, .055), (len(p), 1)), .62, 7, tf, 180, .04, .9), 1500, fur_disp(tf, .0024, 230, .035, 7, None, .003)))

    J = V(0, -.072, .070)

    def jaw(p):
        q = sym(p + J)
        d = U(.03, cone(q, (.054, -.078, .040), (.028, -.114, .165), .030, .025), ell(q, (0, -.120, .185), (.044, .022, .032)))
        return smax(d, -ell(q, (0, -.098, .14), (.033, .014, .07)), .006)
    jc = lambda p, n: mix(mix(np.tile(MUZ * 1.1, (len(p), 1)), HID, ss(.12, .06, (p + J)[:, 2])), V(.32, .11, .11), ss(.006, -.002, ell(p + J, (0, -.098, .14), (.033, .014, .07))))
    out.append(Piece('JawMesh', 'jaw', jaw, (-.11, -.10, -.08), (.11, .04, .17), .0026, furry(jc, .74, 3, head_flow, 230), 800, fur_disp(head_flow, .001, 230, .016, 3)))
    out.append(teeth([(x, -.020, .112 - abs(x) * .25, .85) for x in (-.021, -.0127, -.0042, .0042, .0127, .021)], .0056, .012, 'jteeth', 'JawMesh', True))

    def goatee(p):
        q = sym(p + J)
        d = np.full(len(p), 9., np.float32)
        for a, b, ra in [((0, -.128, .180), (0, -.215, .180), .021), ((.018, -.126, .170), (.014, -.195, .176), .018), ((.032, -.118, .150), (.034, -.170, .154), .014)]:
            d = smin(d, cone(q, a, b, ra, .003), .010)
        return d
    df = lambda p, n: np.tile(V(0, -1, .1), (len(p), 1))
    out.append(Piece('JawMesh', 'goatee', goatee, (-.07, -.16, .03), (.07, -.02, .15), .0022, furry(lambda p, n: np.tile(V(.075, .050, .042), (len(p), 1)), .62, 5, df, 250, .03, .9), 700, fur_disp(df, .002, 250, .03, 5, None, .0035)))

    T = dict(w=1.22, belly=1.16, chest=1.30, neck=.108, shoulder=.222, sy=.55, waist=1.04)
    body = lambda p: torso_field(p, **T)
    out.append(Piece('TorsoMesh', 'body', body, (-.34, .52, -.22), (.34, .76, .24), .0050, furry(lambda p, n: np.tile(HID, (len(p), 1)), .8, 6, down_flow, 200), 700, fur_disp(down_flow, .0018, 200, .024, 6)))

    def shirt(p):
        d = body(p) - .010
        d = np.maximum(d, p[:, 1] - .640)
        d = smax(d, -cone(p, (0, .70, .02), (0, .625, .16), .102, .050), .008)
        q = sym(p)
        wing = box(q, (.052, .612, .126), (.040, .024, .0045), .004, rot(-.62, .50, -.50))
        band = np.maximum(np.abs(torus(p, (0, .640, .004), .117, .012, rot(.16, 0, 0), 2.0)) - .004, -(np.maximum(.012 - np.abs(p[:, 0]), .02 - p[:, 2])))
        return np.minimum(smin(d, band, .008), wing)
    out.append(Piece('TorsoMesh', 'shirt', shirt, (-.35, -.14, -.24), (.35, .69, .25), .0036, fabric((.60, .57, .54), .84, 7, (13, 6, 13)), 2000, cloth_disp(.0055, (13, 6, 13), 7), cloth=True))

    def vest(p):
        d = np.abs(body(p) - .0185) - .0055
        q = sym(p)
        v = q[:, 0] - (.012 + .42 * np.maximum(p[:, 1] - .235, 0))
        front = np.where(p[:, 2] > 0, -v, -1)
        arm = -ell(q, (.285, .50, 0), (.092, .17, .24))
        return np.maximum(np.maximum(np.maximum(d, front), arm), np.maximum(p[:, 1] - .60, -.07 - p[:, 1])) - .001

    def pin(p, c):
        s = np.abs(((p[:, 0] * 42) % 1) - .5) < .05
        return c * (1 + .55 * s)[:, None]
    out.append(Piece('TorsoMesh', 'vest', vest, (-.33, -.12, -.24), (.33, .63, .26), .0032, fabric((.30, .14, .07), .7, 1, stripe=pin), 2300, cloth_disp(.003, (13, 5, 13), 1)))

    def tie(p):
        dz = body(p) - .0215
        a = np.maximum(np.abs(dz) - .006, np.maximum(np.abs(p[:, 0]) - (.017 + .10 * np.maximum(.56 - p[:, 1], 0) * .55), np.maximum(p[:, 1] - .575, .24 - p[:, 1])))
        return smin(np.maximum(a, -p[:, 2]), ell(p, (0, .585, .148), (.021, .020, .016)), .006)
    out.append(Piece('TorsoMesh', 'tie', tie, (-.07, .20, .08), (.07, .62, .26), .0030, fabric((.46, .055, .05), .55, 2, stripe=lambda p, c: c * (1 + .5 * (((p[:, 0] + p[:, 1]) * 30 % 1) < .18))[:, None]), 700))
    vb = lambda p: np.minimum.reduce([ell(p, (.004, y, .178 - .5 * (y - .1) ** 2), (.008, .008, .0055)) for y in (.035, .095, .155, .215)])
    out.append(Piece('TorsoMesh', 'vbtn', vb, (-.02, .01, .13), (.03, .24, .20), .0018, flat(GOLD, .25, 1), 200))
    wc = lambda p: tube(p, [(.010, .155, .186, .0022), (.045, .118, .186, .0022), (.085, .115, .176, .0022), (.118, .142, .160, .0022)], 5)
    out.append(Piece('TorsoMesh', 'wchain', wc, (-.01, .09, .13), (.14, .18, .21), .0017, flat(GOLD, .22, 1), 300))
    out += legs((.13, .11, .10), w=1.16)

    def ex(s, part, pts):
        o = [bracelet(part, (-s * .020 * .0 + s * .012 * -1, -.226, .318), .0470, .0085, (.13, .07, .045), .5, 0, name='cuff', flat_=1.8, tris=260)]
        M = rot(np.pi / 2, 0, 0)
        st = lambda p, s=s: np.minimum.reduce([ell(p, (-s * .012 + np.cos(a) * .054, -.226 + np.sin(a) * .054, .318), (.006, .006, .006)) for a in np.arange(8) * np.pi / 4])
        o.append(Piece(part, 'studs', st, (-.09, -.30, .30), (.09, -.16, .335), .0018, flat(GOLD, .25, 1), 260))
        o.append(bracelet(part, (s * .014, -.2335, .449), .0148, .0038, GOLD, .2, 1, name='ring', tris=120))
        return o
    ac = lambda p, n: np.tile(HID, (len(p), 1)) * (1 - .25 * ss(.38, .46, p[:, 2]))[:, None]
    out += arms(dict(k=1.26, hand=1.16, paint=furry(ac, .8, 8, arm_flow, 210), disp=fur_disp(arm_flow, .0016, 210, .02, 8, lambda p: 1 - .6 * ss(.40, .45, p[:, 2])), claw=(.09, .07, .06), clawL=.005,
                     sleeve=dict(col=(.60, .57, .54), upto=5, thick=.010), extras=ex))
    return dict(id='toar', pieces=out, jaw=J, shoulder=(.248, .55), neckY=.675, headY=.175, scale=1.06, eye=(e, r), iris=(.80, .26, .12))


def corvo():
    """Corvo croupier: visiera verde, gilet, papillon, monocolo."""
    e, r = (.058, .030, .072), .0245
    PLU, BLU, BEAK = V(.115, .115, .150), V(.16, .22, .34), V(.30, .275, .26)
    out = []

    def hd(p):
        q = sym(p)
        d = ell(p, (0, .036, -.018), (.100, .100, .112))
        d = smin(d, ell(q, (.055, -.010, .020), (.050, .056, .064)), .045)
        d = smin(d, ell(q, (.050, .068, .058), (.036, .013, .030), rot(0, .35, .22)), .022)
        d = smin(d, cone(p, (0, .008, .055), (0, .002, .105), .052, .036), .03)
        # penne arruffate dietro la testa e sotto la gola
        for i in range(5):
            y = .085 - i * .040
            d = smin(d, cone(q, (.030 + .010 * i, y, -.070), (.055 + .022 * i, y - .030, -.150 + .016 * i), .034, .003), .014)
        for i in range(5):
            y = -.050 - i * .022
            d = smin(d, cone(q, (.020 + .012 * (i % 3), y, .040 - .006 * i), (.026 + .026 * (i % 3), y - .058, .080 - .008 * i), .030, .003), .012)
        d = smin(d, cone(p, (0, -.05, -.03), (0, -.18, -.01), .062, .068), .05)
        return lids(d, q, e, r, .08, .56, .58, 1.36)

    def col(p, n):
        s_ = np.clip(.5 + fbm(p, 14, 3, 2) + n[:, 1] * .35, 0, 1)
        c = mix(np.tile(PLU, (len(p), 1)), BLU, s_ * .75)
        ring = eye_mask(p, e, r, 1.02, 1.5)
        return mix(c, V(.34, .31, .32), ring * .8)
    soft = lambda p: 1 - eye_mask(p, e, r, 1.0, 1.6)
    out.append(Piece('HeadMesh', 'head', hd, (-.19, -.28, -.20), (.19, .17, .16), .0027, furry(col, .50, 1, head_flow, 150, .030, .55), 4600, fur_disp(head_flow, .0024, 150, .030, 1, soft, .0042)))

    def beak(p):
        d = tube(p, [(0, .010, .070, .046), (0, .010, .140, .040), (0, -.002, .215, .030), (0, -.028, .278, .0175), (0, -.066, .312, .003)], 5)
        d = smin(d, cone(p, (0, .036, .080), (0, .024, .150), .014, .010), .02)
        d = smax(d, -(-(p[:, 1] + .010 + .55 * np.maximum(p[:, 2] - .14, 0) ** 1.35 * 1.6)), .006)
        q = sym(p)
        return smax(d, -ell(q, (.033, .020, .150), (.008, .0050, .018)), .004)
    bk = lambda p, n: (np.clip(mix(np.tile(BEAK, (len(p), 1)), V(.42, .36, .30), ss(.18, .27, p[:, 2]) * .7) * (1 + .3 * fbm(p, (40, 40, 9), 3))[:, None], 0, 1), np.full(len(p), .30, np.float32), np.zeros(len(p), np.float32))
    out.append(Piece('HeadMesh', 'beak', beak, (-.06, -.09, .02), (.06, .08, .33), .0021, bk, 900, lambda p, n: folds(p, (60, 60, 12), 2) * .0008))
    # setole alla base del becco
    out.append(Piece('HeadMesh', 'bristles', lambda p: np.minimum.reduce([cone(sym(p), (.010 + i * .006, .040 - i * .008, .095 - i * .002), (.030 + i * .006, .044 - i * .010, .160 - i * .006), .0055, .0007) for i in range(5)]), (-.06, -.02, .07), (.06, .06, .17), .0015, flat((.09, .09, .11), .5), 420))

    # visiera da croupier
    VR = rot(-.12, 0, 0)

    def visor(p):
        q = (p - V(0, .100, -.016)) @ VR
        rad = np.sqrt(q[:, 0] ** 2 + (q[:, 2] / 1.10) ** 2)
        band = np.maximum(np.abs(rad - .104) - .004, np.abs(q[:, 1]) - .017)
        a = ss(-.2, .5, q[:, 2] / np.maximum(rad, 1e-4))
        brim = np.maximum(np.maximum(np.abs(q[:, 1] + .012 + (rad - .108) * .42) - .0035, rad - (.104 + .066 * a)), .104 - rad)
        return np.minimum(band, brim) - .0015

    def vcol(p, n):
        q = (p - V(0, .100, -.016)) @ VR
        rad = np.sqrt(q[:, 0] ** 2 + (q[:, 2] / 1.10) ** 2)
        c = mix(np.tile(V(.13, .075, .05), (len(p), 1)), V(.06, .40, .22), ss(.112, .116, rad))
        return c, np.where(rad > .114, .22, .6).astype(np.float32), np.zeros(len(p), np.float32)
    out.append(Piece('HeadMesh', 'visor', visor, (-.20, .02, -.15), (.20, .15, .21), .0026, vcol, 900))
    out.append(Piece('HeadMesh', 'monocle', lambda p: np.minimum(torus(p, (e[0], e[1], e[2] + .024), .0305, .0024, rot(1.5708, 0, 0) @ rot(0, 0, -.18)), tube(p, [(.088, .020, .086, .0012), (.105, -.050, .070, .0012), (.095, -.130, .075, .0012), (.070, -.170, .085, .0012)], 5)), (.02, -.19, .04), (.13, .07, .12), .0013, flat(GOLD, .2, 1), 520))

    J = V(0, -.010, .070)

    def jaw(p):
        d = tube(p + J, [(0, -.016, .070, .040), (0, -.024, .135, .031), (0, -.040, .205, .021), (0, -.058, .262, .004)], 5)
        q = p + J
        return smax(d, q[:, 1] + .013 + .55 * np.maximum(q[:, 2] - .14, 0) ** 1.35 * 1.6, .004)
    out.append(Piece('JawMesh', 'jaw', jaw, (-.06, -.08, -.05), (.06, .03, .21), .0021, bk, 420))
    out.append(Piece('JawMesh', 'tongue', lambda p: ell(p + J, (0, -.020, .130), (.010, .004, .050)), (-.02, -.03, -.01), (.02, .01, .13), .002, flat((.42, .16, .18), .4), 100))

    T = dict(w=.94, chest=.98, neck=.062, shoulder=.155, sy=.535, waist=.92)
    body = lambda p: torso_field(p, **T)
    out.append(Piece('TorsoMesh', 'body', body, (-.27, .50, -.18), (.27, .76, .18), .0044, furry(lambda p, n: np.tile(mix(PLU, BLU, .3), (len(p), 1)), .5, 6, down_flow, 150, .03, .5), 700, fur_disp(down_flow, .0024, 150, .03, 6, None, .004)))

    def shirt(p):
        d = np.maximum(body(p) - .009, p[:, 1] - .618)
        q = sym(p)
        band = np.maximum(np.abs(torus(p, (0, .624, .002), .076, .011, rot(.10, 0, 0), 2.3)) - .0035, -(np.maximum(.010 - np.abs(p[:, 0]), .02 - p[:, 2])))
        wing = box(q, (.026, .606, .090), (.017, .015, .003), .002, rot(-.5, .35, -.6))
        return np.minimum(smin(d, np.maximum(band, .592 - p[:, 1]), .004), wing)
    out.append(Piece('TorsoMesh', 'shirt', shirt, (-.29, -.14, -.20), (.29, .67, .21), .0036, fabric((.86, .83, .77), .88, 7, (15, 6, 15)), 1900, cloth_disp(.005, (15, 6, 15), 7)))

    def vest(p):
        d = np.abs(body(p) - .0170) - .0050
        q = sym(p)
        front = np.where(p[:, 2] > 0, -(q[:, 0] - (.008 + .36 * np.maximum(p[:, 1] - .26, 0))), -1)
        return np.maximum(np.maximum(np.maximum(d, front), -ell(q, (.225, .50, 0), (.080, .16, .22))), np.maximum(p[:, 1] - .59, -.08 - p[:, 1])) - .001
    deco = lambda p, c: c * (1 + .35 * (np.abs(((np.abs(p[:, 0] * 26 % 1 - .5) + p[:, 1] * 26) % 1) - .5) < .10))[:, None]
    out.append(Piece('TorsoMesh', 'vest', vest, (-.27, -.12, -.20), (.27, .62, .22), .0031, fabric((.60, .57, .60), .55, 1, stripe=deco), 2000, cloth_disp(.0025, (13, 5, 13), 1), cloth=True))
    out.append(Piece('TorsoMesh', 'bow', lambda p: U(.006, ell(sym(p), (.028, .600, .100), (.024, .016, .009), rot(0, .2, .15)), ell(p, (0, .600, .104), (.009, .010, .009))), (-.07, .57, .07), (.07, .63, .13), .0019, fabric((.50, .05, .07), .5, 2), 360))
    out.append(Piece('TorsoMesh', 'vbtn', lambda p: np.minimum.reduce([ell(p, (.004, y, .150 - .5 * (y - .16) ** 2), (.0075, .0075, .005)) for y in (.05, .11, .17, .23)]), (-.02, .02, .10), (.03, .26, .17), .0018, flat(GOLD, .25, 1), 180))
    out.append(Piece('TorsoMesh', 'pocketwatch', lambda p: np.minimum(tube(p, [(.010, .175, .156, .002), (.045, .140, .156, .002), (.080, .160, .144, .002)], 5), box(p, (-.070, .375, .150), (.017, .020, .004), .002, rot(-.05, -.35, .1))), (-.10, .12, .12), (.10, .41, .18), .0017, lambda p, n: (mix(np.tile(GOLD, (len(p), 1)), V(.55, .06, .08), (p[:, 0] < 0).astype(np.float32)), np.full(len(p), .3, np.float32), (p[:, 0] > 0).astype(np.float32)), 320))
    out += legs((.15, .14, .16), w=.95)

    def ex(s, part, pts):
        M = rot(.9, 0, 0)
        return [Piece(part, 'garter', lambda p: torus(p, (s * .030, -.150, .050), .0600, .0070, rot(-.60, 0, 0), 1.5), (-.10, -.24, -.05), (.13, -.06, .15), .0022, flat((.45, .05, .07), .5), 300),
                bracelet(part, (s * .012, -.233, .447), .0118, .0030, GOLD, .2, 1, name='ring', tris=100)]
    ac = lambda p, n: mix(np.tile(mix(PLU, BLU, .3), (len(p), 1)), V(.17, .16, .17), ss(.36, .42, p[:, 2]))
    out += arms(dict(k=.86, hand=1.10, paint=furry(ac, .55, 8, arm_flow, 160, .03, .5), disp=fur_disp(arm_flow, .0020, 160, .03, 8, lambda p: 1 - .8 * ss(.36, .42, p[:, 2]), .003), claw=(.05, .045, .05), clawL=.017,
                     sleeve=dict(col=(.86, .83, .77), upto=6, cloth=False, thick=.010), extras=ex))
    return dict(id='corvo', pieces=out, jaw=J, shoulder=(.176, .535), neckY=.64, headY=.160, scale=1.0, eye=(e, r), iris=(.86, .70, .20))


def velvet():
    """Gatta flapper: fascia art deco con piuma, perle, abito smeraldo a collo alto."""
    e, r = (.055, .018, .086), .0285
    GRY, LGT = V(.42, .45, .52), V(.86, .86, .88)
    out = []

    def hd(p):
        q = sym(p)
        d = ell(p, (0, .030, -.018), (.112, .102, .108))
        d = smin(d, ell(q, (.066, -.030, .020), (.056, .052, .064)), .045)
        d = smin(d, ell(q, (.019, -.044, .100), (.026, .021, .028)), .020)
        d = smin(d, cone(p, (0, .016, .080), (0, -.014, .114), .026, .017), .025)
        d = smin(d, ell(p, (0, -.072, .076), (.026, .018, .030)), .02)
        for a, b, ra in [((.085, -.028, -.005), (.160, -.052, -.022), .036), ((.074, -.050, .002), (.138, -.102, -.012), .036), ((.050, -.066, .010), (.088, -.138, .002), .036)]:
            d = smin(d, cone(q, a, b, ra, .0035), .018)
        d = smin(d, cone(p, (0, -.05, -.03), (0, -.17, -.01), .054, .052), .05)
        return lids(d, q, e, r, .30, .58, .52, 1.24, 1.03)

    def col(p, n):
        q = sym(p)
        wob = fbm(p, 30, 3, 3) * .012
        c = np.tile(GRY, (len(p), 1))
        st = ss(.35, .75, np.sin(q[:, 0] * 105 + p[:, 1] * 18 + wob * 60)) * ss(.045, .075, p[:, 1]) + ss(.35, .75, np.sin(p[:, 1] * 120 + q[:, 0] * 60 + wob * 90)) * ss(.075, .095, q[:, 0])
        c = mix(c, GRY * .48, np.clip(st, 0, 1) * .75)
        mz = np.maximum.reduce([ss(.008, -.010, ell(q, (.022, -.052, .100), (.032, .030, .04)) + wob), ss(-.075, -.11, p[:, 1]) * ss(-.02, .02, p[:, 2]), ss(.006, -.006, ell(q, (.055, -.018, .100), (.026, .012, .03)) + wob) * .7])
        c = mix(c, LGT, mz)
        wing = ss(.008, -.002, cone(q, (.068, .030, .094), (.106, .050, .058), .007, .002))
        c = mix(c, V(.05, .035, .05), np.clip(np.maximum(eye_mask(p, e, r, 1.0, 1.35) * .95, wing), 0, 1))
        return mix(c, V(.25, .08, .10), ss(.0035, .0015, np.abs(p[:, 1] + .058 + q[:, 0] * -.25 + q[:, 0] ** 2 * 6)) * ss(.034, .028, q[:, 0]) * ss(.095, .105, p[:, 2]) * .9)
    soft = lambda p: (1 - eye_mask(p, e, r, 1.0, 1.5)) * (1 - .7 * ss(.08, .11, p[:, 2]))
    out.append(Piece('HeadMesh', 'head', hd, (-.18, -.24, -.15), (.18, .15, .15), .0026, furry(col, .84, 1, head_flow, 250, .022, .38), 4800, fur_disp(head_flow, .0016, 250, .022, 1, soft, .0028)))

    def ears(p):
        q = sym(p)
        return smin(leaf(q, (.066, .086, -.020), (.108, .188, -.030), .050, .012, (-.10, .15, 1), .008, -.018, .15, .05), ell(q, (.066, .086, -.022), (.040, .028, .030)), .02)

    def ecol(p, n):
        q = sym(p)
        inner = ss(.35, .75, n[:, 2]) * ss(.024, .010, np.abs(q[:, 0] - .066 - (p[:, 1] - .086) * .41)) * ss(.09, .115, p[:, 1]) * ss(.180, .150, p[:, 1])
        return mix(np.tile(GRY * .8, (len(p), 1)), V(.86, .62, .60), inner * .9)
    up = lambda p, n: -down_flow(p, n)
    out.append(Piece('HeadMesh', 'ears', ears, (-.17, .04, -.08), (.17, .21, .05), .0023, furry(ecol, .84, 2, up, 250), 900, fur_disp(up, .0013, 250, .02, 2)))
    out.append(Piece('HeadMesh', 'nose', lambda p: U(.006, ell(p, (0, -.022, .128), (.0125, .0075, .008)), ell(p, (0, -.029, .126), (.006, .008, .007))), (-.02, -.045, .11), (.02, -.005, .145), .0012, flat((.80, .42, .44), .28), 220))
    wh = []
    for i in range(4):
        wh.append([(.034, -.040 - i * .006, .112 - i * .003, .0010), (.080, -.036 - i * .012, .112 - i * .006, .0008), (.135, -.052 - i * .020, .082 - i * .010, .0003)])
    out.append(Piece('HeadMesh', 'whisk', lambda p: np.minimum.reduce([tube(sym(p), w, 4) for w in wh]), (-.15, -.14, .03), (.15, -.02, .13), .0011, flat((.93, .92, .90), .4), 620))

    def lash(p):
        q = sym(p); d = np.full(len(p), 9., np.float32)
        for i in range(6):
            t = i / 5; a = np.pi * (.20 + .48 * (1 - t))
            bx, by = np.cos(a) * r * 1.02, np.sin(a) * r * .66 + np.cos(a) * r * .30
            b = V(e[0] + bx, e[1] + by, e[2] + np.sqrt(max(r * r * 1.3 - bx * bx - by * by, 1e-5)))
            d = np.minimum(d, cone(q, tuple(b), tuple(b + V(.009 + .010 * t, .009 + .005 * t, .006 - .010 * t)), .0016, .0004))
        return d
    out.append(Piece('HeadMesh', 'lash', lash, (-.12, .01, .05), (.12, .08, .14), .0009, flat((.02, .015, .02), .6), 400))

    # fascia con gemma e piuma
    HR = rot(-.20, 0, 0)

    def bandf(p):
        q = (p - V(0, .062, -.018)) @ HR
        k = ell(q, (0, -.032, 0), (.1165, .1065, .1130))
        return np.maximum(np.abs(k) - .0032, np.abs(q[:, 1]) - .0125)
    bs = lambda p, c: mix(c, GOLD, (np.abs(((np.arctan2(p[:, 0], p[:, 2]) * 7) % 1) - .5) < .14).astype(np.float32) * .85)
    out.append(Piece('HeadMesh', 'hband', bandf, (-.14, .0, -.16), (.14, .13, .13), .0019, fabric((.09, .08, .10), .45, 2, stripe=bs), 700))
    out.append(Piece('HeadMesh', 'gem', lambda p: ell(p, (.052, .090, .068), (.014, .017, .008), rot(-.5, .6, 0)), (.03, .06, .04), (.08, .12, .09), .0014, flat((.03, .55, .34), .08), 140))
    out.append(Piece('HeadMesh', 'gemrim', lambda p: torus(p, (.052, .090, .066), .0165, .0028, rot(1.07, .0, 0) @ rot(0, 0, -.6)), (.03, .06, .04), (.08, .12, .09), .0014, flat(GOLD, .2, 1), 200))

    def feather(p):
        d = leaf(p, (.060, .095, .050), (.120, .275, -.040), .026, .0024, (.75, .1, .6), .030, .006, .45, .12)
        return d + .0004 * np.sin((p[:, 1] + p[:, 0]) * 420)
    fc = lambda p, n: mix(np.tile(V(.88, .86, .82), (len(p), 1)), V(.05, .36, .26), ss(.20, .245, p[:, 1]))
    out.append(Piece('HeadMesh', 'feather', feather, (.02, .08, -.08), (.20, .30, .09), .0018, furry(fc, .7, 3, lambda p, n: np.tile(V(1, .5, 0), (len(p), 1)), 260, .02, .5), 420))

    J = V(0, -.050, .055)
    jw = lambda p: U(.012, ell(p + J, (0, -.066, .092), (.020, .010, .022)), ell(p + J, (0, -.066, .060), (.026, .012, .04)))
    out.append(Piece('JawMesh', 'jaw', jw, (-.05, -.05, -.06), (.05, .02, .08), .0019, furry(lambda p, n: np.tile(LGT * .97, (len(p), 1)), .84, 3, head_flow), 320, fur_disp(head_flow, .0007, 260, .012, 3)))

    T = dict(w=.82, chest=.84, neck=.053, bust=.66, shoulder=.135, sy=.535, waist=.92)
    body = lambda p: torso_field(p, **T)
    out.append(Piece('TorsoMesh', 'body', body, (-.24, .46, -.16), (.24, .76, .16), .0042, furry(lambda p, n: mix(np.tile(GRY, (len(p), 1)), LGT, ss(.0, .04, p[:, 2])), .84, 6, down_flow, 220), 800, fur_disp(down_flow, .0018, 220, .026, 6, None, .0028)))

    def dress(p):
        d = np.maximum(body(p) - .0080, p[:, 1] - .600)
        d = smax(d, -cone(p, (0, .68, -.01), (0, .60, .10), .076, .050), .006)
        # balze di frange: volumi pieni (una parete sottile si straccia quando la mesh si alleggerisce)
        ph = np.arctan2(p[:, 0], p[:, 2]) * 26
        for y0 in (.265, .175, .085, -.005):
            low = y0 - .086 + .007 * np.abs(np.sin(ph * .5))
            out_ = .0095 + .0085 * np.clip((y0 - p[:, 1]) / .086, 0, 1) + .0011 * np.sin(ph * 2)
            d = np.minimum(d, smax(body(p) - out_, np.maximum(p[:, 1] - y0, low - p[:, 1]), .004))
        return d

    def dst(p, c):
        a = np.arctan2(p[:, 0], p[:, 2])
        fan = np.abs(((np.sqrt((((a * 3.2) % 1) - .5) ** 2 + (((p[:, 1] * 11) % 1) - .15) ** 2) * 5) % 1) - .5)
        return c * (1 + .75 * (fan < .10) * ss(.27, .29, p[:, 1]))[:, None]
    out.append(Piece('TorsoMesh', 'dress', dress, (-.23, -.13, -.17), (.23, .64, .19), .0029, fabric((.55, .55, .55), .48, 7, (20, 4, 20), dst), 3000, cloth_disp(.0022, (20, 4, 20), 7), cloth=True))

    def pearls(p):
        d = np.full(len(p), 9., np.float32); q = sym(p)
        for L, n_ in ((.115, 15), (.215, 24)):
            for i in range(n_):
                a = np.pi / 2 * i / (n_ - 1)
                x, y = .072 * np.cos(a) ** .8, .598 - L * np.sin(a)
                z = .054 + .072 * np.sin(a) + .030 * (L > .2) * np.sin(a) ** .5
                d = np.minimum(d, length(q - V(x, y, z)) - .0066)
        return d
    out.append(Piece('TorsoMesh', 'pearls', pearls, (-.10, .35, .03), (.10, .62, .16), .0023, flat((.93, .89, .82), .18), 2000))
    tl = [(-.02, .02, -.10, .026), (-.13, .02, -.17, .028), (-.24, .10, -.18, .029), (-.29, .24, -.14, .029), (-.25, .37, -.12, .027), (-.28, .48, -.12, .024), (-.34, .52, -.11, .010)]
    tc = lambda p, n: np.tile(GRY, (len(p), 1)) * (1 - .55 * ss(.3, .6, np.sin(length(p - V(0, 0, -.1)) * 95)))[:, None]
    fl = lambda p, n: np.tile(V(-.4, 1, .1), (len(p), 1))
    out.append(Piece('TorsoMesh', 'tail', lambda p: tube(p, tl, 4), (-.39, -.05, -.24), (.03, .56, -.05), .0040, furry(tc, .86, 9, fl, 200, .03, .4), 700, fur_disp(fl, .0028, 200, .03, 9, None, .0035)))
    out += legs((.11, .10, .12), (.06, .25, .18), .84)

    def ex(s, part, pts):
        return [bracelet(part, (s * .021, -.226, .195), .0425, .0055, GOLD, .22, 1, name='armlet', flat_=1.6, tris=220), bracelet(part, (s * .0165, -.2325, .452), .0092, .0026, GOLD, .2, 1, name='ring', tris=100)]
    glove = lambda p: ss(.150, .160, p[:, 2])
    ac = lambda p, n: mix(np.tile(GRY, (len(p), 1)), V(.80, .77, .72), glove(p))
    out += arms(dict(k=.76, hand=1.10, paint=furry(ac, .8, 8, arm_flow, 240, .02, .22), disp=fur_disp(arm_flow, .0012, 240, .02, 8, lambda p: 1 - glove(p)), extras=ex,
                     sleeve=dict(col=(.55, .55, .55), upto=3, rough=.5, thick=.007)))
    return dict(id='velvet', pieces=out, jaw=J, shoulder=(.155, .535), neckY=.645, headY=.155, scale=.97, eye=(e, r), iris=(.45, .85, .35))


CAST = {'scubby': scubby, 'foxy': foxy, 'bristle': bristle, 'toar': toar, 'corvo': corvo, 'velvet': velvet}
# colore della stoffa principale per lo stile "Classico" (gli altri stili lo cambiano nel gioco)
CLOTH_TINT = {'scubby': (.15, .14, .155), 'foxy': (.10, .085, .115), 'bristle': (.15, .125, .115), 'toar': (.105, .10, .105), 'corvo': (.10, .15, .22), 'velvet': (.03, .30, .21)}
