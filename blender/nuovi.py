"""I due arrivati con la 2.4: Nilo, coccodrillo in completo panna, e Presto, coniglio illusionista."""
from cast import *


def coat(T, shirt_col, open_y, open_k, shirt_rough=.8, neck=.070):
    """Camicia e giacca piena (non un guscio sottile): lo scollo a V scopre la camicia."""
    body = lambda p: torso_field(p, **T)
    sy = T['sy']

    def shirt(p):
        q = sym(p)
        wing = box(q, (.040, sy + .066, .088), (.030, .019, .005), .004, rot(-.62, .50, -.50))
        return np.minimum(np.maximum(body(p) - .010, p[:, 1] - (sy + .086)), wing)
    v = lambda p: sym(p)[:, 0] - open_k * np.maximum(p[:, 1] - open_y, 0)

    def jacket(p):
        d = np.maximum(body(p) - .022, p[:, 1] - (sy + .070))
        d = smax(d, -cone(p, (0, sy + .17, -.01), (0, sy + .05, .03), neck + .018, neck), .008)
        slot = np.where(p[:, 2] > 0, v(p), 9)
        seam = np.maximum(np.maximum(np.abs(p[:, 0] - .004) - .0022, p[:, 1] - open_y), -p[:, 2])       # la chiusura
        return np.maximum(smax(d, -slot, .005), -np.maximum(seam, -(body(p) - .017)))

    def lapel(p):
        w = .012 + .058 * ss(open_y - .01, sy + .02, p[:, 1])
        x = v(p)
        notch = box(sym(p), (.128, sy - .012, .10), (.030, .006, .12), .001, rot(0, 0, .5))
        d = np.maximum(np.maximum(np.abs(body(p) - .0255) - .0050, np.maximum(-x - .002, x - w)), np.maximum(-p[:, 2] + .015, np.maximum(p[:, 1] - (sy + .060), open_y - p[:, 1])))
        return smax(d, -notch, .003)
    return body, Piece('TorsoMesh', 'shirt', shirt, (-.20, .16, -.16), (.20, .68, .24), .0040, fabric(shirt_col, shirt_rough, 7, (13, 6, 13)), 900, cloth_disp(.0035, (13, 6, 13), 7)), jacket, lapel


def nilo():
    """Coccodrillo gangster: completo panna, camicia nera, borsalino, un dente d'oro."""
    e, r = (.054, .066, .050), .0245
    GRN, BEL, DRK = V(.21, .34, .16), V(.80, .74, .50), V(.07, .11, .06)
    out = []
    # squame: cellule in rilievo sul dorso, piu' fini sul muso
    cells = lambda p: 1 - np.abs(noise(p, 84, 3)) * 1.7

    def scales(p, n):
        back = ss(-.03, .02, p[:, 1])
        return (np.clip(cells(p), 0, 1) ** .7 * .0042 * back + noise(p, 230, 2) * .0006) * (1 - eye_mask(p, e, r, 1.0, 1.5))

    def hd(p):
        q = sym(p)
        d = smin(ell(p, (0, .020, -.030), (.106, .080, .102)), ell(q, (.066, -.024, .0), (.052, .052, .076)), .05)
        d = smin(d, cone(p, (0, .002, .05), (0, -.012, .262), .060, .042), .05)
        d = smin(d, ell(q, (.024, .006, .282), (.022, .019, .024)), .018)                       # narici
        d = smin(d, cone(q, (.052, -.028, .060), (.034, -.026, .262), .022, .019), .02)        # labbro ondulato
        d = smin(d, ell(q, (.052, .074, .034), (.035, .031, .038)), .022)
        d = smin(d, cone(p, (0, -.03, -.05), (0, -.19, -.02), .080, .088), .05)
        for z, s in ((.075, 1.), (.105, .85), (.135, .7)):                                       # creste sul muso
            d = smin(d, ell(q, (.016, .050 - z * .16, z), (.008 * s, .010 * s, .012 * s)), .008)
        d = np.maximum(d, -(ell(q, (.022, .017, .298), (.0095, .0075, .012))))
        d = lids(d, q, e, r, -.12, .56, .55, 1.24, 1.04)
        return smax(d, -np.maximum(p[:, 1] + .041 - .004 * np.sin(p[:, 2] * 85), .045 - p[:, 2]), .006)

    def col(p, n):
        c = np.tile(GRN, (len(p), 1)) * (1 + .45 * fbm(p, 20, 3, 2) - .42 * ss(.55, .2, cells(p)))[:, None]
        c = mix(c, DRK, ss(.25, .45, fbm(p, 11, 3, 8)) * ss(.0, .05, p[:, 1]) * .6)
        c = mix(c, BEL, ss(-.026, -.046, p[:, 1] + fbm(p, 30, 2, 4) * .010) * ss(-.09, -.03, p[:, 2]))
        c = mix(c, BEL * V(1, .9, .8), ss(-.012, -.034, p[:, 1] + fbm(p, 40, 2, 4) * .008) * ss(.05, .09, p[:, 2]))
        c = mix(c, V(.28, .08, .08), ss(-.036, -.041, p[:, 1]) * ss(.055, .065, p[:, 2]))
        return mix(np.clip(c, 0, 1), V(.035, .045, .03), eye_mask(p, e, r, 1, 1.32))
    hide = lambda f: (lambda p, n: (np.clip(f(p, n), 0, 1), np.clip(.50 - .10 * cells(p), .3, .8).astype(np.float32), np.zeros(len(p), np.float32)))
    out.append(Piece('HeadMesh', 'head', hd, (-.16, -.27, -.17), (.16, .14, .33), .0029, hide(col), 4800, scales))
    zs = np.linspace(.085, .272, 9)
    up = [(s * (.0515 - .085 * (z - .085)), -.037, z, .8 + .45 * (i % 2)) for i, z in enumerate(zs) for s in (-1, 1) if not (i == 5 and s == 1)]
    out.append(teeth(up + [(s * .012, -.036, .298, .8) for s in (-1, 1)], .0066, .020))
    gz = float(zs[5])
    out.append(Piece('HeadMesh', 'gold', lambda p: cone(p, (.0515 - .085 * (gz - .085), -.036, gz), (.0515 - .085 * (gz - .085), -.062, gz + .001), .0082, .0026), (.01, -.08, gz - .03), (.07, -.01, gz + .03), .0015, flat(GOLD, .14, 1), 160))
    # placche ossee dietro la testa
    out.append(Piece('HeadMesh', 'scutes', lambda p: np.minimum.reduce([ell(sym(p), (x, y, z), (.013, .017, .016)) for x, y, z in ((.024, .040, -.125), (.026, .000, -.135), (.028, -.045, -.130), (.026, -.090, -.120))]),
                     (-.06, -.12, -.17), (.06, .08, -.09), .0030, hide(lambda p, n: np.tile(DRK * 1.5, (len(p), 1))), 380))

    # borsalino panna con nastro nero, calato di sbieco
    HC, HR = V(.004, .112, -.040), rot(-.13, .10, .07)

    def hat(p):
        q = (p - HC) @ HR
        crown = np.maximum(ell(q, (0, .012, 0), (.092, .092, .108)), -q[:, 1])
        crown = smax(crown, -ell(q, (0, .118, .002), (.022, .036, .085)), .014)                 # la piega
        crown = smax(crown, -ell(sym(q), (.074, .096, .082), (.034, .040, .040)), .014)
        rad = length(q * V(1, 0, .86))
        brim = np.maximum(np.abs(q[:, 1] - 1.05 * q[:, 0] ** 2 + .35 * np.maximum(q[:, 2] - .05, 0)) - .0045, rad - .158)
        return smin(crown, brim, .010)
    out.append(Piece('HeadMesh', 'hat', hat, (-.18, .06, -.24), (.19, .25, .15), .0027, fabric((.56, .54, .50), .9, 3), 1500, None, cloth=True))
    band = lambda p: np.maximum(np.abs(ell((p - HC) @ HR, (0, .012, 0), (.0935, .0935, .1095))) - .0030, np.abs(((p - HC) @ HR)[:, 1] - .024) - .0125)
    out.append(Piece('HeadMesh', 'band', band, (-.12, .09, -.17), (.12, .18, .09), .0021, flat((.05, .045, .05), .5), 420))

    J = V(0, -.050, .036)

    def jaw(p):
        q = sym(p + J)
        d = cone(p + J, (0, -.066, .040), (0, -.062, .262), .034, .024)
        d = smin(d, cone(q, (.050, -.056, .020), (.024, -.056, .262), .024, .017), .02)
        d = smin(d, ell(q, (.066, -.050, .0), (.030, .030, .045)), .03)
        return smax(d, (p + J)[:, 1] + .047 - .004 * np.sin((p + J)[:, 2] * 85), .006)
    jc = lambda p, n: mix(mix(np.tile(BEL, (len(p), 1)) * (1 + .25 * fbm(p, 34, 2, 5))[:, None], GRN, ss(.045, .062, np.abs(p[:, 0]))), V(.42, .14, .14), ss(.35, .8, n[:, 1]) * ss(.052, .044, np.abs(p[:, 0]) + p[:, 2] * .09) * ss(-.002, .003, (p + J)[:, 1] + .052))
    out.append(Piece('JawMesh', 'jaw', jaw, (-.12, -.09, -.09), (.12, .04, .28), .0026, hide(jc), 1200, lambda p, n: noise(p, 130, 3) * .0012))
    out.append(Piece('JawMesh', 'tongue', lambda p: ell(p + J, (0, -.047, .130), (.022, .008, .085)), (-.04, -.03, .0), (.04, .03, .20), .0024, flat((.62, .26, .26), .35), 160))
    zl = np.linspace(.105, .262, 7)
    out.append(teeth([(s * (.0465 - .085 * (z - .085)), .002, z - J[2], .72 + .35 * (i % 2)) for i, z in enumerate(zl) for s in (-1, 1)], .0060, .019, 'jteeth', 'JawMesh', True))

    T = dict(w=1.16, belly=1.12, chest=1.16, neck=.086, shoulder=.205, sy=.545)
    pin = lambda p, c: c * (1 - .38 * (np.abs(((p[:, 0] * 44) % 1) - .5) < .055))[:, None]
    body, shirt, jacket, lapel = coat(T, (.055, .05, .06), .30, .36)
    sk = hide(lambda p, n: mix(np.tile(GRN, (len(p), 1)) * (1 + .4 * fbm(p, 20, 3, 2))[:, None], BEL, ss(.0, .05, p[:, 2])))
    out.append(Piece('TorsoMesh', 'body', body, (-.22, .56, -.16), (.22, .76, .16), .0044, sk, 500, scales))
    out.append(shirt)
    out.append(Piece('TorsoMesh', 'jacket', jacket, (-.34, -.13, -.22), (.34, .66, .26), .0034, fabric((.56, .54, .50), .82, 1, (12, 5, 12), pin), 2600, cloth_disp(.0045, (12, 5, 12), 1), cloth=True))
    out.append(Piece('TorsoMesh', 'lapels', lapel, (-.20, .27, .0), (.20, .62, .25), .0026, fabric((.60, .58, .54), .6, 2), 900, None, cloth=True))

    def tie(p):
        t = np.clip((.590 - p[:, 1]) / .29, 0, 1)
        z = np.maximum(np.abs(body(p) - .0165) - .0052, -p[:, 2])
        blade = np.maximum(z, np.maximum(np.abs(p[:, 0]) - (.011 + .017 * t), np.maximum(p[:, 1] - .585, .305 - p[:, 1])))
        return smin(blade, ell(p, (0, .592, .092), (.016, .015, .012)), .006)
    tcol = lambda p, c: mix(c, V(.86, .60, .20), (np.abs((((p[:, 0] + p[:, 1]) * 22) % 1) - .5) < .14).astype(np.float32))
    out.append(Piece('TorsoMesh', 'tie', tie, (-.05, .28, .04), (.05, .62, .22), .0021, fabric((.42, .05, .06), .42, 3, stripe=tcol), 520))
    zf = lambda x, y: float(_front(body, x, y)) + .024
    btn = [(s * .048, y) for y in (.245, .165, .085) for s in (-1, 1)]
    out.append(Piece('TorsoMesh', 'buttons', lambda p, B=[(x, y, zf(x, y)) for x, y in btn]: np.minimum.reduce([ell(p, c, (.0098, .0098, .0055)) for c in B]), (-.08, .05, .05), (.08, .28, .25), .0021, flat(GOLD, .22, 1), 420))
    fx, fy = .118, .475
    fz = zf(fx, fy) + .010

    def flower(p):
        q = (p - V(fx, fy, fz)) @ rot(0, -.35, 0)
        a = np.arctan2(q[:, 1], q[:, 0]); R0 = np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2)
        return ell(q, (0, 0, 0), (.021, .021, .012)) + .0022 * np.sin(a * 7 + R0 * 420)
    out.append(Piece('TorsoMesh', 'carnation', flower, (fx - .035, fy - .035, fz - .03), (fx + .035, fy + .035, fz + .03), .0016, flat((.70, .05, .07), .8, 0, .3), 380))
    hz = zf(-.105, .40)
    out.append(Piece('TorsoMesh', 'square', lambda p: np.minimum(leaf(p, (-.118, .395, hz + .001), (-.128, .446, hz + .010), .018, .004, (0, 0, 1)), leaf(p, (-.100, .395, hz + .002), (-.096, .440, hz + .012), .017, .004, (0, 0, 1))),
                     (-.15, .37, hz - .04), (-.07, .45, hz + .03), .0018, flat((.42, .05, .06), .6), 220))

    tl = [(.02, .02, -.10, .070), (.14, .02, -.17, .066), (.25, .08, -.18, .055), (.33, .20, -.15, .042), (.37, .33, -.11, .029), (.37, .43, -.09, .016), (.355, .49, -.08, .004)]

    def tail(p):
        d = tube(p, tl, 4)
        S = spline(tl, 5)
        for i in range(4, len(S) - 3, 2):                                                       # cresta
            x, y, z, w = S[i]
            t = S[i + 1][:3] - S[i - 1][:3]; t /= np.linalg.norm(t)
            nrm = V(t[1], -t[0], 0) * (1 if t[1] > .3 else .4) + V(.0, -.2, -.8) * (0 if t[1] > .3 else 1)
            nrm /= np.linalg.norm(nrm)
            d = smin(d, cone(p, tuple(V(x, y, z) + nrm * w * .8), tuple(V(x, y, z) + nrm * (w + .020)), .010, .002), .008)
        return d
    tc = hide(lambda p, n: mix(np.tile(GRN, (len(p), 1)) * (1 + .4 * fbm(p, 20, 3, 2) - .35 * ss(.55, .2, cells(p)))[:, None], DRK, ss(.5, .8, np.sin(length(p - V(0, 0, -.1)) * 62)) * .6))
    out.append(Piece('TorsoMesh', 'tail', tail, (-.08, -.08, -.28), (.44, .54, .0), .0042, tc, 900, lambda p, n: np.clip(cells(p), 0, 1) ** .7 * .0035))
    out += legs((.52, .49, .43), (.07, .05, .04), 1.08)
    out[-2].cloth, out[-2].paint = True, fabric((.56, .54, .50), .85, 5, (14, 14, 6))              # pantaloni del colore della giacca

    def ex(s, part, pts):
        o = [bracelet(part, (s * .012, -.226, .322), .0395, .0062, (.055, .05, .06), .8, 0, name='cuff', flat_=1.8, tris=240)]
        for i, x in enumerate((.010, -.012) if s == 1 else (.010,)):
            o.append(bracelet(part, (s * x, -.233, .447), .0132, .0036, GOLD, .16, 1, name=f'ring{i}', tris=130))
        return o
    ac = hide(lambda p, n: mix(np.tile(GRN, (len(p), 1)) * (1 + .4 * fbm(p, 24, 3, 2) - .3 * ss(.55, .2, cells(p)))[:, None], BEL, ss(-.2, -.7, n[:, 1]) * .8))
    out += arms(dict(k=1.10, hand=1.10, paint=ac, disp=lambda p, n: np.clip(cells(p), 0, 1) * .0018, claw=(.12, .10, .08), clawL=.013, extras=ex,
                     sleeve=dict(col=(.56, .54, .50), upto=6, thick=.012, rough=.82)))
    return dict(id='nilo', pieces=out, jaw=J, shoulder=(.215, .545), neckY=.645, headY=.165, scale=1.03, eye=(e, r), iris=(.93, .72, .12))


def _front(body, x, y):
    """Quota z della superficie del busto davanti al punto (x, y)."""
    z = np.linspace(.0, .25, 400, dtype=np.float32)
    d = body(np.stack([np.full_like(z, x), np.full_like(z, y), z], 1))
    return z[np.argmax(d > 0)]


def presto():
    """Coniglio illusionista: cilindro fra le orecchie, frac, guanti bianchi, l'asso nel nastro."""
    e, r = (.057, .020, .080), .0285
    FUR, PNK, SHD = V(.86, .83, .78), V(.86, .54, .52), V(.60, .55, .52)
    out = []

    def hd(p):
        q = sym(p)
        d = ell(p, (0, .030, -.018), (.106, .100, .108))
        d = smin(d, ell(q, (.060, -.030, .034), (.060, .052, .062)), .05)
        d = smin(d, ell(q, (.021, -.040, .104), (.029, .025, .030)), .018)                      # musetto gonfio
        d = smin(d, cone(p, (0, .020, .080), (0, -.010, .118), .030, .018), .028)
        for a, b, ra in [((.080, -.036, -.004), (.146, -.064, -.020), .036), ((.066, -.058, .004), (.116, -.118, -.006), .036), ((.040, -.070, .012), (.062, -.146, .010), .034)]:
            d = smin(d, cone(q, a, b, ra, .0035), .018)
        d = smin(d, cone(p, (0, -.05, -.03), (0, -.17, -.01), .056, .054), .05)
        d = smax(d, -cone(p, (0, -.034, .142), (0, -.062, .130), .0028, .0040), .006)             # labbro leporino
        return lids(d, q, e, r, .10, .62, .54, 1.24, 1.03)

    def col(p, n):
        q = sym(p)
        wob = fbm(p, 30, 3, 3) * .012
        c = np.tile(FUR, (len(p), 1)) * (1 + .12 * fbm(p, 16, 3, 5))[:, None]
        c = mix(c, SHD, ss(.05, .11, p[:, 1] + wob) * .55)
        c = mix(c, SHD * .9, ss(.012, -.010, ell(q, (.060, .020, .070), (.046, .040, .040)) + wob) * .10)
        c = mix(c, PNK, ss(.008, -.008, ell(q, (.024, -.044, .118), (.020, .014, .022)) + wob * .6) * .35)
        c = mix(c, V(.16, .07, .10), eye_mask(p, e, r, 1.0, 1.16) * .85)
        return mix(c, V(.30, .10, .11), ss(.0040, .0015, np.abs(p[:, 1] + .062 - q[:, 0] * .16)) * ss(.034, .028, q[:, 0]) * ss(.092, .102, p[:, 2]) * .8)
    soft = lambda p: (1 - eye_mask(p, e, r, 1.0, 1.5)) * (1 - .7 * ss(.09, .12, p[:, 2]))
    out.append(Piece('HeadMesh', 'head', hd, (-.18, -.24, -.15), (.18, .15, .16), .0026, furry(col, .88, 1, head_flow, 250, .022, .22), 4800, fur_disp(head_flow, .0016, 250, .022, 1, soft, .0030)))

    # orecchie: due isole separate, lunghe, con l'interno rosa
    up = lambda p, n: -down_flow(p, n)

    def ear(s):
        def f(p):
            q = p * V(s, 1, 1)
            o = leaf(q, (.050, .080, -.050), (.112, .330, -.070), .040, .0125, (-.12, .06, 1), .016, -.024, .42, .10)
            return smin(o, ell(q, (.050, .084, -.050), (.026, .026, .024)), .018)

        def c(p, n):
            q = p * V(s, 1, 1)
            ax = np.abs(q[:, 0] - .050 - (p[:, 1] - .080) * .248)
            inner = ss(.25, .7, n[:, 2]) * ss(.030, .018, ax) * ss(.10, .13, p[:, 1]) * ss(.318, .285, p[:, 1])
            return mix(mix(np.tile(FUR, (len(p), 1)), SHD, ss(.22, .33, p[:, 1]) * .7), PNK, inner * .9)
        x = sorted((s * .0, s * .17))
        return Piece('HeadMesh', 'ear' + 'LR'[s > 0], f, (x[0] - .005, .04, -.12), (x[1] + .005, .36, .0), .0025, furry(c, .86, 2, up, 250, .02, .22), 460, fur_disp(up, .0013, 250, .02, 2))
    out += [ear(-1), ear(1)]
    out.append(Piece('HeadMesh', 'nose', lambda p: U(.006, ell(sym(p), (.007, -.019, .138), (.0095, .0072, .0085)), ell(p, (0, -.027, .137), (.006, .0085, .007))), (-.03, -.045, .115), (.03, -.002, .155), .0013, flat((.80, .36, .38), .30), 240))
    out.append(Piece('HeadMesh', 'incisors', lambda p: box(sym(p), (.0062, -.074, .120), (.0054, .0145, .0032), .0022, rot(.10, 0, 0)), (-.02, -.10, .10), (.02, -.05, .14), .0011, flat((.95, .92, .82), .22), 220))
    # baffi da prestigiatore, impomatati
    mst = lambda p: tube(sym(p), [(.004, -.040, .1385, .0050), (.024, -.047, .1370, .0062), (.050, -.046, .1200, .0044), (.070, -.030, .0980, .0028), (.074, -.012, .0940, .0018), (.064, -.004, .0980, .0009)], 5)
    out.append(Piece('HeadMesh', 'moustache', mst, (-.10, -.07, .07), (.10, .02, .16), .0015, flat((.055, .035, .045), .38), 620))

    # cilindro
    HC, HR = V(0, .122, .012), rot(-.10, 0, -.13)

    def hat(p):
        q = (p - HC) @ HR
        R0 = np.sqrt(q[:, 0] ** 2 + q[:, 2] ** 2)
        flare = .0545 + .055 * np.maximum(q[:, 1] - .055, 0) ** 1.0 * .35
        crown = np.maximum(np.maximum(R0 - flare, q[:, 1] - .125), -q[:, 1] - .012) - .0015
        brim = np.maximum(np.abs(q[:, 1] - 1.9 * q[:, 0] ** 2) - .0040, R0 - .087) - .0010
        return smin(crown, brim, .005)
    out.append(Piece('HeadMesh', 'hat', hat, (-.12, .098, -.10), (.12, .28, .13), .0023, fabric((.52, .50, .55), .30, 4, (10, 10, 10)), 1100, None, cloth=True))

    def band(p):
        q = (p - HC) @ HR
        return np.maximum(np.abs(np.sqrt(q[:, 0] ** 2 + q[:, 2] ** 2) - .0572) - .0028, np.abs(q[:, 1] - .024) - .0125)
    out.append(Piece('HeadMesh', 'band', band, (-.09, .10, -.08), (.09, .19, .10), .0019, flat((.52, .045, .075), .42), 360))
    CC, CR = HC + HR @ V(.034, .052, .0545), HR @ rot(-.06, .56, -.20)
    card = lambda p: box(p, tuple(CC), (.0165, .0250, .0016), .0012, CR)

    def ccol(p, n):
        q = (p - CC) @ CR
        c = np.tile(V(.95, .92, .84), (len(p), 1))
        h = np.minimum(np.minimum(length((q - V(-.0033, .0065, 0)) * V(1, 1, 0)) - .0045, length((q - V(.0033, .0065, 0)) * V(1, 1, 0)) - .0045), np.maximum(np.abs(q[:, 0]) * .75 + np.abs(q[:, 1] - .003) * .62 - .0052, q[:, 1] - .0065))
        return mix(c, V(.74, .05, .08), ss(.0006, -.0002, h)), np.full(len(p), .5, np.float32), np.zeros(len(p), np.float32)
    out.append(Piece('HeadMesh', 'ace', card, tuple(CC - .035), tuple(CC + .035), .0011, ccol, 160))

    J = V(0, -.050, .055)
    jw = lambda p: U(.012, ell(p + J, (0, -.075, .088), (.021, .011, .022)), ell(p + J, (0, -.072, .058), (.028, .013, .04)))
    out.append(Piece('JawMesh', 'jaw', jw, (-.05, -.055, -.06), (.05, .015, .08), .0019, furry(lambda p, n: np.tile(FUR * .97, (len(p), 1)), .86, 3, head_flow, 250, .02, .2), 320, fur_disp(head_flow, .0008, 260, .012, 3)))

    T = dict(w=.90, chest=.94, neck=.055, shoulder=.158, sy=.535, waist=.92)
    body, shirt, jacket, lapel = coat(T, (.90, .88, .83), .185, .245, .62, .054)
    out.append(Piece('TorsoMesh', 'body', body, (-.20, .50, -.14), (.20, .76, .16), .0042, furry(lambda p, n: np.tile(FUR, (len(p), 1)), .88, 6, down_flow, 220, .02, .2), 700, fur_disp(down_flow, .0018, 220, .026, 6, None, .003)))
    out.append(shirt)
    out.append(Piece('TorsoMesh', 'tailcoat', jacket, (-.28, -.13, -.20), (.28, .65, .22), .0031, fabric((.52, .50, .55), .62, 1, (14, 5, 14)), 2300, cloth_disp(.0035, (14, 5, 14), 1), cloth=True))
    out.append(Piece('TorsoMesh', 'lapels', lapel, (-.17, .17, .0), (.17, .61, .21), .0023, flat((.50, .035, .07), .26, 0, .05), 900))

    def vest(p):
        d = np.abs(body(p) - .0145) - .0050
        x = sym(p)[:, 0]
        return np.maximum(np.maximum(d, x - .118), np.maximum(np.maximum(p[:, 1] - (.330 + x * 1.25), -p[:, 2]), .12 - p[:, 1]))
    deco = lambda p, c: mix(c, V(.80, .60, .26), (np.abs(((np.abs(p[:, 0]) * 30 + p[:, 1] * 30) % 1) - .5) < .07).astype(np.float32) * .8)
    out.append(Piece('TorsoMesh', 'vest', vest, (-.14, .10, .0), (.14, .48, .20), .0025, fabric((.30, .16, .34), .45, 2, stripe=deco), 800))
    out.append(Piece('TorsoMesh', 'bow', lambda p: U(.006, ell(sym(p), (.030, .600, .098), (.028, .019, .010), rot(0, .22, .10)), ell(p, (0, .600, .103), (.010, .011, .010))), (-.08, .57, .06), (.08, .63, .13), .0019, fabric((.93, .91, .86), .5, 2), 380))
    zf = lambda x, y, o: float(_front(body, x, y)) + o
    W = V(.052, .235, zf(.052, .235, .024))
    chain = [(0, .30, zf(0, .30, .021), .0020), (.020, .262, zf(.020, .262, .024), .0020), (.040, .252, zf(.040, .252, .025), .0020), tuple(W + V(0, .018, 0)) + (.0020,)]
    out.append(Piece('TorsoMesh', 'watch', lambda p: np.minimum(tube(p, chain, 5), np.maximum(length((p - W) * V(1, 1, 0)) - .0165, np.abs(p[:, 2] - W[2]) - .0050) - .001), (-.02, .20, .08), (.09, .32, .22), .0016,
                     lambda p, n: (mix(np.tile(GOLD, (len(p), 1)), V(.94, .92, .85), ss(.0125, .0115, length((p - W) * V(1, 1, 0))) * ss(.3, .8, n[:, 2])), np.full(len(p), .22, np.float32), 1 - ss(.0125, .0115, length((p - W) * V(1, 1, 0))).astype(np.float32)), 420))

    # collo alto del mantello, foderato di rosso
    def cape(p):
        a = np.arctan2(p[:, 0], -p[:, 2] - .002)
        y = p[:, 1]
        R0 = np.sqrt(p[:, 0] ** 2 + (p[:, 2] + .002) ** 2)
        want = .098 + .24 * np.maximum(y - .600, 0) + .10 * np.maximum(.600 - y, 0)
        top = .690 - .035 * ss(.9, 1.9, np.abs(a)) + .012 * ss(.5, 0, np.abs(a))
        return np.maximum(np.maximum(np.abs(R0 - want) - .0045, np.maximum(y - top, .570 - y)), np.abs(a) - 1.95) - .001
    cc = lambda p, n: (mix(np.tile(V(.10, .07, .16), (len(p), 1)), V(.55, .04, .08), ss(-.2, .2, -(n[:, 0] * p[:, 0] + n[:, 2] * p[:, 2]) / np.maximum(np.sqrt(p[:, 0] ** 2 + p[:, 2] ** 2), .01))), np.full(len(p), .45, np.float32), np.zeros(len(p), np.float32))
    out.append(Piece('TorsoMesh', 'capecollar', cape, (-.16, .55, -.16), (.16, .72, .08), .0024, cc, 900))
    out += legs((.09, .08, .11), (.05, .045, .05), .90)

    def ex(s, part, pts):
        return [bracelet(part, (s * .012, -.226, .318), .0315, .0058, (.92, .90, .85), .7, 0, name='cuff', flat_=1.9, tris=240),
                Piece(part, 'link', lambda p: ell(p, (s * .046, -.226, .318), (.0045, .0065, .0065)), (s * .046 - .015, -.24, .30), (s * .046 + .015, -.21, .335), .0014, flat(GOLD, .2, 1), 80)]
    glove = lambda p, n: (np.clip(np.tile(V(.93, .91, .87), (len(p), 1)) * (1 - .25 * ss(.0014, .0, np.minimum(np.abs(np.abs(p[:, 0]) - .024), 1)) * ss(.5, .9, n[:, 1]) * ss(.36, .37, p[:, 2]) * ss(.42, .41, p[:, 2]))[:, None], 0, 1), np.full(len(p), .72, np.float32), np.zeros(len(p), np.float32))
    out += arms(dict(k=.84, hand=1.14, paint=glove, disp=lambda p, n: noise(p, 160, 2) * .0005, extras=ex,
                     sleeve=dict(col=(.52, .50, .55), upto=6, rough=.62, thick=.009)))
    return dict(id='presto', pieces=out, jaw=J, shoulder=(.170, .535), neckY=.645, headY=.158, scale=.98, eye=(e, r), iris=(.62, .38, .86))


NUOVI = {'nilo': nilo, 'presto': presto}
CAST.update(NUOVI)
CLOTH_TINT.update({'nilo': (.86, .80, .66), 'presto': (.20, .12, .34)})
