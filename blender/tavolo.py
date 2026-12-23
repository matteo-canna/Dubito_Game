"""
Il tavolo da gioco. Il bordo e' un modulo dritto (x lungo il bordo, y altezza, z verso l'esterno a partire
dal panno): il gioco lo piega e lo ripete tutto intorno, cosi' i tavoli grandi hanno piu' moduli, non
moduli deformati. La fascetta d'ottone a x = L/2 copre la giunta con il modulo successivo.
"""
from cast import *
from scipy.interpolate import PchipInterpolator

L = .654          # lunghezza del modulo (client/src/table.js usa lo stesso valore)
P = L / 6         # passo della trapunta
CREMISI, MOGANO = V(.285, .062, .058), V(.31, .135, .070)


def _wood(base, seed, gloss=.26):
    def f(p, n):
        g = fbm(p * V(.16, 1, 1), 70, 4, seed)
        fine = noise(p * V(.05, 1, 1), 420, seed + 3)
        k = 1 + .42 * g + .10 * fine
        return np.clip(base[None] * k[:, None], 0, 1), np.clip(gloss + .12 * g, .12, 1).astype(np.float32), np.zeros(len(p), np.float32)
    return f


def lerp(a, b, t):
    return a + (b - a) * t


def _tufts(p):
    """Distanza dalle pieghe e dai bottoni della trapunta."""
    a, b = p[:, 0] / P, np.clip((p[:, 2] - .076) / .060, -1.3, 1.3)
    fold = lambda t: np.abs((t + .5) % 1 - .5) * P * .9
    crease = np.minimum(fold(a + b * .5), fold(a - b * .5))
    knob = np.sqrt((np.abs((a + .5) % 1 - .5) * P) ** 2 + (b * .060) ** 2)
    edge = np.sqrt((np.abs(a % 1 - .5) * P) ** 2 + ((np.abs(b) - 1) * .060) ** 2)
    return crease, np.minimum(knob, edge)


def table_rail():
    out = []

    def leather(p):
        q = np.stack([(p[:, 2] - .076) / .070, (p[:, 1] - .760) / .036], 1)
        k = np.sqrt((np.abs(q) ** 2.5).sum(1)) ** .8
        d = (k - 1) * .034
        c, k2 = _tufts(p)
        d = d + .0044 * np.exp(-(c / .0060) ** 2) + .0085 * np.exp(-(k2 / .011) ** 2) - .0016 * ss(.0, .035, c)
        return smax(d, np.abs(p[:, 0]) - L / 2, .001)

    def lpaint(p, n):
        c, k = _tufts(p)
        worn = np.clip(ss(.012, .034, c) * ss(.6, .95, n[:, 1]) * (.55 + .6 * fbm(p, 22, 3, 4)), 0, 1)
        grain = noise(p, 520, 2) * .5 + noise(p, 260, 8) * .5
        col = mix(np.tile(CREMISI, (len(p), 1)), V(.43, .175, .125), worn * .5) * (1 + .10 * grain)[:, None]
        col = mix(col, V(.10, .02, .02), np.exp(-(c / .0035) ** 2) * .75)
        return np.clip(col, 0, 1), np.clip(.50 + .10 * grain - .08 * worn, .2, 1).astype(np.float32), np.zeros(len(p), np.float32)
    out.append(Piece('Prop', 'leather', leather, (-.335, .715, -.004), (.335, .812, .156), .0024, lpaint, 900, disp=lambda p, n: noise(p, 420, 2) * .0003))

    def fan(p):
        """Ventaglio intagliato al centro della fascia."""
        x, y = p[:, 0], p[:, 1] - .612
        r, a = np.sqrt(x * x + y * y), np.arctan2(y, x)
        ray = np.abs((a / np.pi * 9) % 1 - .5) * 2
        lift = .0075 * ss(.0, .45, ray) * ss(.112, .108, r) * ss(.026, .032, r) + .009 * ss(.028, .024, r)
        rim = .0065 * np.exp(-((r - .115) / .0045) ** 2)
        return np.where(y > -.002, np.maximum(lift, rim), 0), r

    def wood(p):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        # cornice: due gole e un labbro tondo
        lip = box(p, (0, .748, .172), (1, .017, .036), .012)
        cove = np.maximum(box(p, (0, .722, .160), (1, .018, .030), .004), -(np.sqrt((z - .196) ** 2 + (y - .716) ** 2) - .015))
        lift, r = fan(p)
        side = np.clip(np.abs(x) - .150, 0, 1)
        flute = -.0045 * np.exp(-((((side + .011) % .022) - .011) / .0052) ** 2) * ss(.150, .156, np.abs(x)) * ss(.608, .622, y) * ss(.702, .690, y)
        face = box(p, (0, .655, .130), (1, .062, .022), .003) - lift - flute
        base = np.minimum(box(p, (0, .600, .136), (1, .010, .030), .006), box(p, (0, .588, .130), (1, .006, .022), .004))
        x2 = np.abs(np.abs(x) - L / 2)
        pil = np.maximum(x2 - .036, box(p, (0, .650, .142), (1, .062, .026), .004))
        pil = np.minimum(pil, np.maximum(x2 - .024, box(p, (0, .650, .148), (1, .054, .026), .004)))
        pil = np.minimum(pil, np.maximum(x2 - .012, box(p, (0, .650, .153), (1, .046, .026), .004)))
        return np.maximum(U(.002, lip, cove, face, base, pil), np.abs(x) - L / 2)

    def wpaint(p, n):
        col, ro, me = _wood(MOGANO, 5)(p, n)
        top = ss(.80, .93, n[:, 1]) * (p[:, 1] > .755)
        v = (p[:, 2] - .160) / .030
        q = P / 3
        t = np.abs((p[:, 0] / q) % 1 - .5) * 2
        band = top * ((v > 0) & (v < 1))
        g = fbm(p * V(.2, 1, 1), 160, 3, 1)[:, None]
        tri = np.where((v < t)[:, None], V(.80, .60, .34) * (1 + .22 * g), V(.055, .038, .034) * (1 + .3 * g))
        col = mix(col, tri, band)
        line = top * np.maximum(np.exp(-((v + .02) / .045) ** 2), np.exp(-((v - 1.02) / .045) ** 2))
        col, ro, me = mix(col, GOLD, line), lerp(ro, .24, line), np.maximum(me, line)
        ro = lerp(ro, .20, band * .7)
        lift, r = fan(p)
        gilt = ss(.0045, .0062, lift) * (p[:, 2] > .15) * (p[:, 1] < .74) * np.where(np.abs(r - .115) < .006, 1, 0)
        return np.clip(mix(col, GOLD, gilt), 0, 1), lerp(ro, .3, gilt).astype(np.float32), np.maximum(me, gilt).astype(np.float32)
    out.append(Piece('Prop', 'wood', wood, (-.335, .578, .100), (.335, .772, .214), .0026, wpaint, 850))

    def brass(p):
        x = p[:, 0]
        bead = np.minimum(np.sqrt((p[:, 2] - .003) ** 2 + (p[:, 1] - .763) ** 2) - .0052, np.sqrt((p[:, 2] - .1465) ** 2 + (p[:, 1] - .763) ** 2) - .0042)
        bead = np.maximum(bead, np.abs(x) - L / 2)
        s = L / 26
        u = np.abs((x / s) % 1 - .5) * s
        stud = np.maximum(np.sqrt(u ** 2 + (p[:, 1] - .764) ** 2 + (p[:, 2] - .1465) ** 2) - .0068, np.abs(x) - L / 2 + s * .4)
        a = np.abs((x / P + .5) % 1 - .5) * P
        knob = np.sqrt(a ** 2 + ((p[:, 1] - .7875) * 1.5) ** 2 + (p[:, 2] - .076) ** 2) - .0078
        knob = np.maximum(knob, np.abs(x) - L / 2 + .03)
        return np.minimum.reduce([bead, stud, knob])
    out.append(Piece('Prop', 'brass', brass, (-.335, .745, -.006), (.335, .802, .158), .0021, flat(GOLD, .24, 1), 760))

    def strap(p):
        q = p - V(L / 2, 0, 0)
        k = np.stack([(q[:, 2] - .076) / .0745, (q[:, 1] - .760) / .0405], 1)
        shell = np.abs(((np.abs(k) ** 2.5).sum(1) ** .4 - 1) * .038) - .0032
        w = np.abs(q[:, 0])
        shell = shell - .0022 * np.exp(-((w - .012) / .0028) ** 2)
        d = np.maximum(np.maximum(shell, w - .0165), .752 - q[:, 1])
        dome = np.sqrt(q[:, 0] ** 2 + ((q[:, 1] - .7995) * 1.4) ** 2 + (q[:, 2] - .076) ** 2) - .0085
        return U(.002, d, dome)
    out.append(Piece('Prop', 'strap', strap, (L / 2 - .022, .745, -.008), (L / 2 + .022, .815, .160), .0020, flat(GOLD * .94, .26, 1), 260))
    return dict(id='table_rail', pieces=out, res=1024, tris=1., cuts=[L * (i / 9 - .5) for i in range(1, 9)])


def table_base():
    """Colonna ottagonale a gradoni con quattro piedi a voluta."""
    out = []

    def column(p):
        a = np.arctan2(p[:, 0], p[:, 2])
        r = np.sqrt(p[:, 0] ** 2 + p[:, 2] ** 2)
        s = np.pi / 8
        oct_ = r * np.cos((a + s) % (2 * s) - s)
        prof = PchipInterpolator([0, .10, .13, .18, .22, .40, .46, .50, .54, .58, .62], [.20, .20, .235, .235, .15, .125, .14, .20, .20, .30, .30])(np.clip(p[:, 1], 0, .62)).astype(np.float32)
        fl = .008 * np.exp(-(((a / (2 * np.pi) * 24) % 1 - .5) / .16) ** 2) * ss(.22, .25, p[:, 1]) * ss(.44, .41, p[:, 1])
        return np.maximum((oct_ - prof + fl) * .8, np.maximum(p[:, 1] - .62, .08 - p[:, 1]))

    def arms(p):
        q = p.copy()
        q = np.stack([(p[:, 0] + p[:, 2]) * .7071, p[:, 1], (p[:, 2] - p[:, 0]) * .7071], 1)
        q[:, 0], q[:, 2] = np.maximum(np.abs(q[:, 0]), np.abs(q[:, 2])), np.minimum(np.abs(q[:, 0]), np.abs(q[:, 2]))
        d = tube(q, [(.10, .24, 0, .050), (.26, .255, 0, .044), (.42, .17, 0, .040), (.54, .065, 0, .040), (.62, .045, 0, .042)])
        return np.minimum(d, torus(q, (.205, .325, 0), .036, .016, rot(np.pi / 2, 0, 0)))
    body = lambda p: smin(column(p), arms(p), .02)
    out.append(Piece('Prop', 'body', body, (-.52, -.01, -.52), (.52, .63, .52), .0075, _wood(MOGANO * .8, 9, .32), 2600))

    def shoes(p):
        q = np.stack([(p[:, 0] + p[:, 2]) * .7071, p[:, 1], (p[:, 2] - p[:, 0]) * .7071], 1)
        q[:, 0], q[:, 2] = np.maximum(np.abs(q[:, 0]), np.abs(q[:, 2])), np.minimum(np.abs(q[:, 0]), np.abs(q[:, 2]))
        toe = np.minimum(ell(q, (.615, .042, 0), (.066, .046, .054)), ell(q, (.648, .024, .026), (.030, .024, .018)))
        return smax(toe, -q[:, 1], .003)
    out.append(Piece('Prop', 'shoes', shoes, (-.54, -.006, -.54), (.54, .11, .54), .0070, flat(GOLD, .28, 1), 800))
    rings = lambda p: np.minimum(torus(p, (0, .225, 0), .158, .009), torus(p, (0, .455, 0), .150, .009))
    out.append(Piece('Prop', 'rings', rings, (-.19, .20, -.19), (.19, .48, .19), .0050, flat(GOLD, .24, 1), 500))
    return dict(id='table_base', pieces=out, res=512, tris=1.)


def revolver():
    """Sei colpi a tamburo, acciaio brunito con incisioni dorate. Canna verso +z, calcio verso -y."""
    out = []
    BY = .0325        # asse della canna
    CY, CZ = .012, .015
    STEEL = V(.150, .158, .182)

    def engraved(p, n):
        """Volute dorate sui fianchi del castello e filetti sulla canna."""
        side = ss(.75, .95, np.abs(n[:, 0]))
        y, z = p[:, 1], p[:, 2]
        g = np.zeros(len(p), np.float32)
        for cy, cz, r in ((-.017, -.004, .0085), (-.017, .017, .0070), (-.004, -.037, .0080), (-.017, .036, .0062)):
            q = np.sqrt((y - cy) ** 2 + (z - cz) ** 2)
            a = np.arctan2(y - cy, z - cz)
            g = np.maximum(g, np.exp(-(((q / r * 2.4 - a / (2 * np.pi)) % 1 - .5) / .16) ** 2) * (q < r))
        barrel = (z > .064) & (z < .268)
        g = np.maximum(g * (z < .056), barrel * np.exp(-((np.abs(y - BY) - .0040) / .0009) ** 2))
        return g * side

    def steel(p, n):
        wear = ss(.10, .55, fbm(p, 60, 4, 3)) * .5
        col = np.tile(STEEL, (len(p), 1)) * (1 + .25 * fbm(p, 90, 3, 1) + wear * .5)[:, None]
        g = engraved(p, n)
        return np.clip(mix(col, GOLD * .95, g), 0, 1), np.clip(.27 + .12 * fbm(p, 130, 3, 6) - .05 * g, .12, 1).astype(np.float32), np.full(len(p), .95, np.float32)

    def octo(p, r, y):
        a = np.arctan2(p[:, 0], p[:, 1] - y)
        s = np.pi / 8
        return np.sqrt(p[:, 0] ** 2 + (p[:, 1] - y) ** 2) * np.cos((a + s) % (2 * s) - s) - r

    def barrel(p):
        z = p[:, 2]
        d = np.maximum(smax(octo(p, .0148, BY), np.maximum(z - .280, .052 - z), .0015), 0 * z - 9)
        d = np.maximum(d, -np.maximum(np.sqrt(p[:, 0] ** 2 + (p[:, 1] - BY) ** 2) - .0068, .2 - z))
        d = np.minimum(d, np.maximum(np.maximum(octo(p, .0166, BY), .268 - z), z - .276))
        d = np.maximum(d, -np.maximum(np.sqrt(p[:, 0] ** 2 + (p[:, 1] - BY) ** 2) - .0068, .2 - z))
        d = np.minimum(d, cone(p, (0, BY - .0205, .050), (0, BY - .0205, .195), .0068, .0060))
        d = np.minimum(d, box(p, (0, BY - .012, .120), (.0045, .010, .068), .002))
        d = np.minimum(d, box(p, (0, BY + .018, .255), (.0018, .0075, .010), .0015, rot(.30, 0, 0)))
        return d

    def frame(p):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        top = box(p, (0, .0475, .010), (.0092, .0055, .050), .0028)
        low = box(p, (0, -.0225, .012), (.0125, .0075, .049), .004)
        front = box(p, (0, .012, .0565), (.0130, .036, .0070), .004)
        back = smax(np.sqrt((y - .010) ** 2 + x ** 2) - .0325, np.abs(z + .0300) - .0085, .004)
        tail = box(p, (0, -.004, -.047), (.0118, .030, .016), .006, rot(-.35, 0, 0))
        d = U(.006, top, low, front, back, tail)
        d = np.maximum(d, -np.maximum(np.maximum(np.sqrt(x ** 2 + (y - CY) ** 2) - .0325, z - .0500), -.0215 - z))
        guard = np.maximum(np.abs(np.sqrt(((y + .044) / 1.0) ** 2 + ((z - .004) / 1.12) ** 2) - .0215) - .0024, np.abs(x) - .0052)
        d = smin(d, np.maximum(guard, y + .020), .004)
        trig = tube(p, [(0, -.026, .004, .0034), (0, -.040, .001, .0030), (0, -.054, .006, .0024)])
        ham = tube(p, [(0, .008, -.044, .0055), (0, .034, -.050, .0055), (0, .049, -.056, .0045), (0, .053, -.072, .0040)])
        ham = np.minimum(ham, box(p, (0, .036, -.046), (.0046, .012, .0080), .002))
        screw = np.minimum.reduce([ell(sym(p), (.0125, a, b), (.0022, .0036, .0036)) for a, b in ((-.022, .046), (-.020, -.022), (.004, -.049))])
        return np.minimum.reduce([d, trig, ham, screw, ell(p, (0, .054, -.028), (.0022, .0035, .0050))])
    out.append(Piece('Prop', 'barrel', barrel, (-.022, .0, .045), (.022, .066, .285), .0019, steel, 800))
    out.append(Piece('Prop', 'frame', frame, (-.038, -.076, -.090), (.038, .064, .070), .0019, steel, 1500))

    GR = [(0, -.004, -.052, .0165), (0, -.032, -.062, .0168), (0, -.062, -.074, .0172), (0, -.092, -.084, .0200), (0, -.114, -.088, .0215)]

    def grip(p):
        d = tube(p * V(1.25, 1, 1), GR)
        d = smax(d, -.120 - (p[:, 1] + .22 * (p[:, 2] + .085)), .006)
        d = smax(d, p[:, 1] - .010, .003)
        q = p[:, 1] * 1.0 + p[:, 2] * .35
        chk = np.maximum(np.abs(((q + p[:, 2]) * 260) % 1 - .5), np.abs(((q - p[:, 2]) * 260) % 1 - .5))
        zone = ss(.004, .008, np.abs(p[:, 0])) * ss(-.100, -.092, p[:, 1]) * ss(-.028, -.036, p[:, 1])
        return d + .0010 * ss(.40, .5, chk) * zone

    def walnut(p, n):
        c, r, m = _wood(V(.36, .155, .070), 12, .34)(p[:, [1, 0, 2]], n)
        y, z = p[:, 1] + .062, p[:, 2] + .074
        medal = ss(.0082, .0076, np.sqrt(y * y + z * z)) * ss(.5, .8, np.abs(n[:, 0]))
        star = np.sqrt(y * y + z * z) - .0050 * (1 + .45 * np.cos(np.arctan2(y, z) * 5))
        col = mix(c, mix(np.tile(GOLD, (len(p), 1)), V(.12, .05, .03), ss(.0008, -.0002, star)), medal)
        return col, lerp(r, .25, medal).astype(np.float32), medal.astype(np.float32)
    out.append(Piece('Prop', 'grip', grip, (-.024, -.146, -.116), (.024, .020, -.030), .0019, walnut, 650))
    strap = lambda p: smax(np.maximum(tube(p * V(1.25, 1, 1), GR) - .0012, np.abs(p[:, 0]) - .0042), p[:, 1] - .004, .002) + ss(-.118, -.124, p[:, 1]) * .004
    out.append(Piece('Prop', 'strap', strap, (-.010, -.146, -.118), (.010, .012, -.028), .0019, flat(GOLD * .92, .26, 1), 350))

    def drum(p):
        r, a = np.sqrt(p[:, 0] ** 2 + p[:, 1] ** 2), np.arctan2(p[:, 0], p[:, 1])
        d = smax(r - .0300, np.abs(p[:, 2]) - .0325, .003)
        k = (a / (np.pi / 3)) % 1 * (np.pi / 3) - np.pi / 6      # scanalature fra una camera e l'altra
        fx, fy = r * np.sin(k), r * np.cos(k)
        d = smax(d, -np.maximum(np.sqrt(fx ** 2 + (fy - .0335) ** 2) - .0072, -.010 - p[:, 2]), .0012)
        k = ((a + np.pi / 6) / (np.pi / 3)) % 1 * (np.pi / 3) - np.pi / 6
        cx, cy = r * np.sin(k), r * np.cos(k)
        hole = np.maximum(np.sqrt(cx ** 2 + (cy - .0190) ** 2) - .0064, .020 - np.abs(p[:, 2] + .004) - .004)
        d = np.maximum(d, -hole)
        notch = np.sqrt(cx ** 2 + (cy - .0305) ** 2 + ((p[:, 2] + .024) / 1.6) ** 2) - .0028
        shell = np.maximum(np.sqrt(cx ** 2 + (cy - .0190) ** 2) - .0061, np.abs(p[:, 2] + .002) - .0265)
        nose = np.sqrt(cx ** 2 + (cy - .0190) ** 2 + ((p[:, 2] - .0215) / 1.5) ** 2) - .0056
        rim = np.maximum(np.sqrt(cx ** 2 + (cy - .0190) ** 2) - .0074, np.abs(p[:, 2] + .0330) - .0012)
        return np.minimum.reduce([np.maximum(d, -notch), shell, nose, rim, np.maximum(r - .0060, np.abs(p[:, 2]) - .0365)])

    def dpaint(p, n):
        r, a = np.sqrt(p[:, 0] ** 2 + p[:, 1] ** 2), np.arctan2(p[:, 0], p[:, 1])
        k = ((a + np.pi / 6) / (np.pi / 3)) % 1 * (np.pi / 3) - np.pi / 6
        q = np.sqrt((r * np.sin(k)) ** 2 + (r * np.cos(k) - .0190) ** 2)
        c, ro, m = steel(p + V(0, 0, 9), n)
        brass = ((q < .0063) | ((q < .0078) & (p[:, 2] < -.0316))).astype(np.float32)
        ring = np.exp(-((p[:, 2] + .0225) / .0010) ** 2) * (r > .029)
        return mix(mix(c, V(.86, .60, .26), brass), GOLD, ring), lerp(ro, .22, np.maximum(brass, ring)).astype(np.float32), m
    out.append(Piece('Cylinder', 'drum', drum, (-.034, -.034, -.040), (.034, .034, .040), .0016, dpaint, 1100))
    return dict(id='revolver', pieces=out, res=1024, tris=1.)


def dice_cup():
    """Bussolotto di cuoio cucito, capovolto: la bocca sta sul panno."""
    out = []
    prof = lambda y: .0560 - .0095 * np.clip(y / .145, 0, 1)

    def shell(p):
        r = np.sqrt(p[:, 0] ** 2 + p[:, 2] ** 2)
        y = p[:, 1]
        d = smax(r - prof(y), np.maximum(y - .145, .003 - y), .006)
        d = np.maximum(d, -np.maximum(r - prof(y) + .0045, y - .138))
        a = np.arctan2(p[:, 0], p[:, 2])
        # raggiera impressa e fascia centrale
        k = np.abs((a / (2 * np.pi) * 12) % 1 - .5) * 2
        v = (y - .044) / .058
        press = .0011 * ss(.10, .0, np.abs(k - (1 - np.clip(v, 0, 1)) * .92)) * ((v > 0) & (v < 1))
        seam = np.exp(-((a * r) / .0018) ** 2) * .0014
        return d + (press + seam) * (r > .03) + .0010 * np.exp(-((r - .034) / .0015) ** 2) * (y > .13)

    def leather(p, n):
        r, a = np.sqrt(p[:, 0] ** 2 + p[:, 2] ** 2), np.arctan2(p[:, 0], p[:, 2])
        g = fbm(p, 70, 4, 7)
        grain = noise(p, 560, 5)
        c = np.tile(V(.355, .165, .085), (len(p), 1)) * (1 + .35 * g + .08 * grain)[:, None]
        v = (p[:, 1] - .044) / .058
        k = np.abs((a / (2 * np.pi) * 12) % 1 - .5) * 2
        gilt = ss(.11, .03, np.abs(k - (1 - np.clip(v, 0, 1)) * .92)) * ((v > 0) & (v < 1)) * (r > prof(p[:, 1]) - .003)
        rings = np.maximum(np.exp(-((p[:, 1] - .040) / .0011) ** 2), np.exp(-((p[:, 1] - .107) / .0011) ** 2)) * (r > .03)
        st = (np.abs(np.abs(a * r) - .0042) < .0007) * ((p[:, 1] * 150) % 1 < .6)
        c = mix(c, V(.10, .035, .02), np.exp(-((a * r) / .0014) ** 2) * .8)
        c = mix(c, V(.80, .66, .42), np.maximum(st, 0).astype(np.float32))
        gilt = np.maximum(gilt, rings)
        inside = (r < prof(p[:, 1]) - .003) & (p[:, 1] < .139)
        c = np.where(inside[:, None], V(.09, .20, .14), mix(c, GOLD, gilt * .85))
        return np.clip(c, 0, 1), np.clip(lerp(.46 + .1 * g, .3, gilt), .1, 1).astype(np.float32), (gilt * .85).astype(np.float32)
    out.append(Piece('Prop', 'leather', shell, (-.064, -.004, -.064), (.064, .152, .064), .0022, leather, 1500))
    bands = lambda p: np.minimum.reduce([torus(p, (0, .006, 0), .0572, .0050), torus(p, (0, .016, 0), .0560, .0020), torus(p, (0, .1385, 0), .0470, .0030)] + [ell(p, (np.sin(t) * .0555, .026, np.cos(t) * .0555), (.0034, .0034, .0034)) for t in np.arange(12) * np.pi / 6])
    out.append(Piece('Prop', 'bands', bands, (-.066, -.002, -.066), (.066, .146, .066), .0020, flat(GOLD, .24, 1), 1300))
    return dict(id='dice_cup', pieces=out, res=512, tris=1.)


TAVOLO = {f.__name__: f for f in (table_rail, table_base, revolver, dice_cup)}
