"""
Strumenti di scultura procedurale per i personaggi di Dubito.

Le forme sono campi di distanza (SDF) fusi in modo morbido, convertiti in mesh ad alta
risoluzione, dipinti per vertice (colore, occlusione, ruvidita') e infine "cotti" in Blender
su modelli leggeri. Spazio di lavoro = spazio del gioco: x destra, y alto, z avanti (metri).
"""
import numpy as np
from scipy.ndimage import map_coordinates, zoom
from skimage.measure import marching_cubes

_rng = np.random.default_rng(1924)
_LAT = _rng.random((48, 48, 48)).astype(np.float32) * 2 - 1


def V(*a):
    return np.array(a, np.float32)


def noise(p, freq=1.0, seed=0.0):
    """Rumore continuo in [-1, 1]; freq puo' essere un vettore per renderlo anisotropo."""
    q = (p * np.asarray(freq, np.float32) + seed * 7.31).T
    return map_coordinates(_LAT, q, order=1, mode='grid-wrap') if len(p) > 4_000_000 else \
        map_coordinates(_LAT, q, order=3, mode='grid-wrap', prefilter=False) * 1.6


def fbm(p, freq, octaves=4, seed=0.0):
    out, a, f = 0, 0.5, np.asarray(freq, np.float32)
    for o in range(octaves):
        out = out + a * noise(p, f, seed + o * 3.7)
        a *= 0.5
        f = f * 2.03
    return out


# ── primitive ────────────────────────────────────────────────────────────────
def rot(ax=0, ay=0, az=0):
    cx, sx, cy, sy, cz, sz = np.cos(ax), np.sin(ax), np.cos(ay), np.sin(ay), np.cos(az), np.sin(az)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return (Z @ Y @ X).astype(np.float32)


def length(q):
    return np.sqrt(np.einsum('ij,ij->i', q, q))


def ell(p, c, r, R=None):
    q = p - V(*c)
    if R is not None:
        q = q @ R
    r = V(*r)
    k0 = length(q / r)
    k1 = length(q / (r * r))
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def cone(p, a, b, ra, rb):
    """Capsula a raggio variabile."""
    a, b = V(*a), V(*b)
    ab = b - a
    h = np.clip(((p - a) @ ab) / float(ab @ ab), 0, 1)
    return length(p - a - h[:, None] * ab) - (ra + (rb - ra) * h)


def box(p, c, half, r=0.004, R=None):
    q = p - V(*c)
    if R is not None:
        q = q @ R
    q = np.abs(q) - (V(*half) - r)
    return length(np.maximum(q, 0)) + np.minimum(q.max(1), 0) - r


def torus(p, c, R0, r, R=None, flat=1.0):
    q = p - V(*c)
    if R is not None:
        q = q @ R
    d = np.sqrt(q[:, 0] ** 2 + q[:, 2] ** 2) - R0
    return np.sqrt(d ** 2 + (q[:, 1] / flat) ** 2) - r


def spline(pts, n=6):
    pts = np.array(pts, np.float32)
    P = np.vstack([2 * pts[0] - pts[1], pts, 2 * pts[-1] - pts[-2]])
    out = []
    for i in range(1, len(P) - 2):
        for t in np.linspace(0, 1, n, endpoint=False):
            a, b, c, d = P[i - 1], P[i], P[i + 1], P[i + 2]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(P[-2])
    return np.array(out, np.float32)


def tube(p, pts, n=6):
    """Tubo continuo lungo una spline; pts = (x, y, z, raggio)."""
    s = spline(pts, n)
    d = np.full(len(p), 9.0, np.float32)
    for a, b in zip(s[:-1], s[1:]):
        d = np.minimum(d, cone(p, a[:3], b[:3], max(a[3], 5e-4), max(b[3], 5e-4)))
    return d


def leaf(p, base, tip, width, thick, normal, bend=0.0, cup=0.0, peak=0.35, tipw=0.05):
    """Lamina affusolata (orecchie, foglie, ciuffi piatti)."""
    a, b = V(*base), V(*tip)
    ax = b - a
    L = float(np.linalg.norm(ax))
    ax /= L
    nz = V(*normal)
    nz = nz - ax * float(nz @ ax)
    nz /= np.linalg.norm(nz)
    ux = np.cross(ax, nz)
    q = p - a
    t = np.clip((q @ ax) / L, 0, 1)
    w = width * (tipw + (1 - tipw) * np.where(t < peak, 0.72 + 0.28 * np.sin(t / peak * np.pi / 2), np.maximum(np.cos(np.clip((t - peak) / (1 - peak), 0, 1) * np.pi / 2), 0) ** 0.8))
    u = q @ ux
    v = q @ nz - bend * t * t - cup * (np.minimum(np.abs(u) / width, 1.2)) ** 2
    al = (q @ ax) - t * L
    th = thick * (1 - 0.55 * t)
    k = np.sqrt((u / w) ** 2 + (v / th) ** 2)
    d2 = np.where(k > 1, np.sqrt(np.maximum(np.abs(u) - w, 0) ** 2 + np.maximum(np.abs(v) - th, 0) ** 2) * 0.6 + (k - 1) * th * 0.35, (k - 1) * th)
    return np.sqrt(np.maximum(d2, 0) ** 2 + al ** 2) + np.minimum(d2, 0)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def U(k, *ds):
    d = ds[0]
    for e in ds[1:]:
        d = smin(d, e, k)
    return d


def sym(p):
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    return q


# ── mesh ─────────────────────────────────────────────────────────────────────
def mesh(fn, lo, hi, vox):
    lo, hi = np.array(lo, np.float32), np.array(hi, np.float32)
    B = 6
    nb = np.ceil((hi - lo) / (vox * B)).astype(int)
    n = nb * B + 1
    gx = [lo[i] + np.arange(0, nb[i] + 1) * vox * B for i in range(3)]
    C = np.stack(np.meshgrid(*gx, indexing='ij'), -1).reshape(-1, 3).astype(np.float32)
    dc = fn(C).reshape([k + 1 for k in nb]).astype(np.float32)
    full = zoom(dc, [n[i] / (nb[i] + 1) for i in range(3)], order=1, grid_mode=False)
    near = np.abs(full) < vox * B * 1.9
    idx = np.argwhere(near)
    for s in range(0, len(idx), 1_500_000):
        ch = idx[s:s + 1_500_000]
        full[ch[:, 0], ch[:, 1], ch[:, 2]] = fn((lo + ch * vox).astype(np.float32))
    v, f, _, _ = marching_cubes(full, 0.0, spacing=(vox,) * 3, allow_degenerate=True)
    v = (v + lo).astype(np.float32)
    return relax(v, f, 3), f.astype(np.int32)


def relax(v, f, it=3):
    """Lisciatura di Taubin: toglie la scalettatura dei voxel senza rimpicciolire."""
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    a, b = np.concatenate([e[:, 0], e[:, 1]]), np.concatenate([e[:, 1], e[:, 0]])
    cnt = np.maximum(np.bincount(a, minlength=len(v)), 1)
    for i in range(it * 2):
        avg = np.stack([np.bincount(a, v[b, c], len(v)) / cnt for c in range(3)], 1)
        v = v + (avg - v) * (.55 if i % 2 == 0 else -.57)
    return v.astype(np.float32)


def normals(v, f):
    t = v[f]
    fn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    n = np.zeros_like(v)
    for i in range(3):
        for c in range(3):
            n[:, c] += np.bincount(f[:, i], fn[:, c], len(v))
    return n / np.maximum(length(n), 1e-9)[:, None]


def strands(p, n, flow, freq=260.0, reach=0.02, seed=0.0, steps=9):
    """Ciocche: rumore fine mediato lungo la direzione del pelo (LIC). Uscita circa [-1, 1]."""
    F = flow - n * np.einsum('ij,ij->i', flow, n)[:, None]
    F /= np.maximum(length(F), 1e-6)[:, None]
    wob = fbm(p, 22, 2, seed + 5)
    side = np.cross(n, F)
    F = F + side * (wob * 0.55)[:, None]
    out = 0
    for t in np.linspace(-1, 1, steps):
        out = out + noise(p + F * (t * reach), freq, seed) * (1 - 0.6 * abs(t))
    return np.clip(out / steps * 5.0, -1.3, 1.3)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    t = np.asarray(t, np.float32)
    return a + (b - a) * (t[:, None] if t.ndim else t)


def rgb(h):
    return V((h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255)
