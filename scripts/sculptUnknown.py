"""
Horror Hub: sculpts the last story's creature and writes the files the game loads:
  src/games/horror-hub/unknown/{body.glb, skin.webp, skin-bumps.webp}

He is modelled as one solid (a signed distance field: bones, muscles and skin melted together), cut
down to a light mesh, and the detail the light mesh lost is baked into its textures: in the bumps, red
and green are the slope and blue is the roughness.

Run it only to change him; the results are in the repository:
  pip install numpy scipy scikit-image fast-simplification xatlas pillow
  python scripts/sculptUnknown.py [output folder]
"""
import json, struct, sys, time
from multiprocessing.pool import ThreadPool
from pathlib import Path
import numpy as np
import fast_simplification, xatlas
from PIL import Image
from scipy.ndimage import distance_transform_edt, map_coordinates
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent.parent / 'src/games/horror-hub/unknown')
STEP = 0.006
LOW, HIGH = np.array([-0.95, -0.03, -1.55]), np.array([0.95, 2.42, 0.78])
TRIANGLES = 17000
SIZE = 2048
rng = np.random.default_rng(12)
began = time.time()
V = lambda *a: np.array(a, float)
say = lambda *a: print(f'{time.time() - began:5.1f}s', *a, flush=True)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

# --- Noise: a smooth block of it that repeats, looked up at any scale.
def block(n=96, feature=6.0):
    f = np.fft.fftfreq(n)
    r2 = f[:, None, None] ** 2 + f[None, :, None] ** 2 + f[None, None, :] ** 2
    v = np.fft.ifftn(np.fft.fftn(rng.standard_normal((n, n, n))) * np.exp(-r2 * feature ** 2 * 6)).real
    return (v / v.std()).astype(np.float32)
CUBE = block()
def noise(p, scale, seed=0):
    """About -2..2, with bumps `1 / scale` metres apart."""
    q = p * scale * 12 + np.array([17.3, 5.1, 40.7]) * (seed + 1)
    return map_coordinates(CUBE, np.moveaxis(q, -1, 0), order=1, mode='grid-wrap')
def ridges(p, scale, seed=0):
    """1 on thin winding lines, 0 between them."""
    return np.exp(-np.abs(noise(p, scale, seed)) * 5)

# --- The solid.
AXES = [np.arange(a, b, STEP, dtype=np.float32) for a, b in zip(LOW, HIGH)]
solid = np.full([len(a) for a in AXES], 1.0, np.float32)

def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return a * h + b * (1 - h) - k * h * (1 - h)

def blend(shape, low, high, k, cut=False):
    """Melts a shape into the solid (or out of it), `k` metres soft."""
    pad = k + 0.03
    s = [slice(*np.clip([int((l - pad - o) / STEP), int((h + pad - o) / STEP) + 2], 0, len(a))) for l, h, o, a in zip(low, high, LOW, AXES)]
    x, y, z = AXES[0][s[0]][:, None, None], AXES[1][s[1]][None, :, None], AXES[2][s[2]][None, None, :]
    d = shape(x, y, z).astype(np.float32)
    part = solid[tuple(s)]
    solid[tuple(s)] = -smin(-part, d, k) if cut else smin(part, d, k)

def bone(a, b, ra, rb, k=0.03):
    ab = b - a
    def shape(x, y, z):
        t = np.clip(((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / (ab @ ab), 0, 1)
        return np.sqrt((x - a[0] - t * ab[0]) ** 2 + (y - a[1] - t * ab[1]) ** 2 + (z - a[2] - t * ab[2]) ** 2) - (ra + (rb - ra) * t)
    r = max(ra, rb)
    blend(shape, np.minimum(a, b) - r, np.maximum(a, b) + r, k)

def lump(c, along, long, wide, deep=None, k=0.04, cut=False, side=V(1, 0, 0)):
    """An egg: half as long as `long` each way along `along`."""
    w = unit(along); u = unit(side - w * (side @ w)); v = np.cross(w, u)
    r = V(wide, deep or wide, long)
    def shape(x, y, z):
        p = [((x - c[0]) * e[0] + (y - c[1]) * e[1] + (z - c[2]) * e[2]) for e in (u, v, w)]
        k0 = np.sqrt(sum((q / s) ** 2 for q, s in zip(p, r)))
        k1 = np.sqrt(sum((q / s ** 2) ** 2 for q, s in zip(p, r)))
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
    m = r.max()
    blend(shape, c - m, c + m, k, cut)

def curve(points, n):
    """A smooth line through the points."""
    p = np.array(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for t in np.linspace(0, len(points) - 1 - 1e-6, n):
        i, f = int(t), t % 1
        a, b, c, d = p[i:i + 4]
        out.append(0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3))
    return np.array(out)

mirror = lambda p, s: V(p[0] * s, p[1], p[2])
SPINE = [V(0, 1.16, -1.2), V(0, 1.31, -1.02), V(0, 1.33, -0.78), V(0, 1.42, -0.5), V(0, 1.47, -0.25), V(0, 1.47, -0.08)]
NECK = [V(0, 1.33, -0.16), V(0, 1.58, -0.02), V(0, 1.80, 0.05), V(0, 1.93, 0.16), V(0, 1.95, 0.34)]
SHOULDER, ELBOW, WRIST = V(0.2, 1.36, -0.16), V(0.55, 1.36, -0.34), V(0.58, 0.27, -0.04)
HIP, KNEE, HOCK, TOE = V(0.14, 1.2, -1.0), V(0.35, 0.82, -0.7), V(0.35, 0.44, -1.2), V(0.36, 0.08, -1.04)

# The trunk: a starved ribcage, almost no belly, and hips.
lump(V(0, 1.21, -0.38), V(0, 0.12, 1), 0.38, 0.2, 0.25)
bone(V(0, 1.24, -0.6), V(0, 1.2, -1.0), 0.125, 0.105, 0.1)
lump(V(0, 1.2, -1.0), V(0, 0.3, 1), 0.2, 0.15, 0.13, k=0.06)
lump(V(0, 1.05, -0.62), V(0, 0.4, 1), 0.16, 0.1, 0.1, k=0.05, cut=True)
for s in (-1, 1):
    for i in range(9):
        a = np.radians(np.linspace(12, 150 - i * 5, 15))
        z = -0.12 - i * 0.072 + 0.13 * (a / 2.6) - 0.03 * np.sin(a)
        grow = 1.045 * np.sqrt(np.clip(1 - ((z + 0.38) / 0.46) ** 2, 0.12, 1))
        rib = np.stack([s * 0.2 * grow * np.sin(a), 1.215 + 0.25 * grow * np.cos(a) - (z + 0.38) * -0.12, z], -1)
        for p, q in zip(rib, rib[1:]):
            bone(p, q, 0.0135, 0.0135, 0.014)
    lump(mirror(V(0.13, 1.43, -0.27), s), V(0.25 * s, -0.5, 1), 0.17, 0.035, 0.085, k=0.03, side=V(s, 0.8, 0))
    lump(mirror(V(0.1, 1.27, -1.03), s), V(0.3 * s, 0.6, 1), 0.11, 0.03, 0.06, k=0.03, side=V(s, 0.4, 0))
    # Cords from the skull to the shoulders.
    for q, r in ((V(0.17, 1.42, -0.2), 0.045), (V(0.1, 1.2, -0.06), 0.035)):
        bone(mirror(q, s), mirror(V(0.09, 1.72, 0.04), s), r, 0.03, 0.05)
back = curve(SPINE, 19)
for i, p in enumerate(back):
    n = back[min(i + 1, 18)] - back[max(i - 1, 0)]
    up = unit(np.cross(n, V(1, 0, 0))) * 1
    up = up if up[1] > 0 else -up
    lump(p + up * 0.012, up, 0.052 + 0.012 * np.sin(i * 2.2), 0.017, 0.022, k=0.022)

def joint(c, r, k=0.025):
    lump(c, V(0, 1, 0), r * 1.1, r, r, k=k)

for s in (-1, 1):
    S, E, W = (mirror(p, s) for p in (SHOULDER, ELBOW, WRIST))
    out = V(s, 0, 0)
    bone(S, E, 0.058, 0.036, 0.05)
    lump(S + V(0.05 * s, 0.03, 0), E - S, 0.13, 0.072, 0.066, k=0.05)
    lump(S * 0.45 + E * 0.55 + V(0, 0.035, 0.0), E - S, 0.13, 0.04, 0.034, k=0.03)
    lump(S * 0.5 + E * 0.5 + V(0, -0.045, 0.01), E - S, 0.15, 0.04, 0.036, k=0.03)
    joint(E, 0.046); lump(E + V(0.012 * s, 0.03, -0.03), V(0.2 * s, 0.5, -1), 0.05, 0.022, k=0.02)
    down = W - E
    bone(E, W, 0.038, 0.026, 0.03)
    for off, long, wide, t in ((V(0.02 * s, 0, 0.026), 0.24, 0.04, 0.22), (V(-0.024 * s, 0, 0.006), 0.22, 0.035, 0.27), (V(0.012 * s, 0, -0.026), 0.27, 0.031, 0.3)):
        lump(E + down * t + off, down, long, wide, k=0.022)
    for off in (V(0.017 * s, 0, 0.02), V(-0.016 * s, 0, 0.022), V(0, 0, -0.026)):
        bone(E + down * 0.45 + off, W + off * 0.9, 0.0085, 0.0075, 0.012)
    joint(W, 0.034, 0.02)
    H, K, A, T = (mirror(p, s) for p in (HIP, KNEE, HOCK, TOE))
    bone(H, K, 0.085, 0.045, 0.05)
    lump(H * 0.6 + K * 0.4 + V(0, 0.03, 0.03), K - H, 0.22, 0.066, 0.075, k=0.04)
    lump(H * 0.55 + K * 0.45 + V(0, -0.04, -0.05), K - H, 0.2, 0.055, 0.055, k=0.04)
    joint(K, 0.05); lump(K + V(0, 0.012, 0.03), V(0, 1, 0.3), 0.045, 0.03, k=0.02)
    bone(K, A, 0.04, 0.027, 0.03)
    lump(K * 0.7 + A * 0.3 + V(0, -0.02, -0.03), A - K, 0.19, 0.042, 0.046, k=0.03)
    bone(K * 0.55 + A * 0.45 + V(0, -0.02, -0.04), A + V(0, 0.02, -0.03), 0.011, 0.012, 0.014)
    joint(A, 0.032, 0.02); lump(A + V(0, 0.02, -0.032), V(0, 0.6, -1), 0.035, 0.02, k=0.015)
    bone(A, T, 0.028, 0.03, 0.025)
    for x in (-0.013, 0.013):
        bone(A + V(x, 0, 0.018), T + V(x * 1.5, 0.03, 0.01), 0.008, 0.008, 0.012)

# Hands to walk on, long in the finger, and claws (kept apart: they are horn, not skin).
CLAWS = []
for s in (-1, 1):
    for at, base, reach, r in ((WRIST, V(0, -0.2, 0.05), 1.0, 0.0165), (TOE, V(0, -0.015, 0.04), 0.72, 0.0175)):
        palm = mirror(at + base, s)
        if at is WRIST:
            bone(mirror(at, s), palm + V(0, 0.03, 0), 0.03, 0.034, 0.025)
        lump(palm, V(0, 0.15, 1), 0.075, 0.056, 0.03, k=0.025)
        for i, turn in enumerate((-46, -17, 8, 33) if at is WRIST else (-34, -8, 18, 44)):
            a = np.radians(turn) * s
            way = V(np.sin(a), 0, np.cos(a))
            long = reach * (0.86, 1.0, 1.04, 0.9)[i]
            root = palm + way * 0.045 + V(0, 0.008, 0)
            k1 = root + way * 0.105 * long + V(0, 0.034, 0)
            k2 = k1 + way * 0.095 * long + V(0, -0.012, 0)
            tip = k2 + way * 0.05 * long + V(0, -0.052, 0)
            for p, q, ra, rb in ((root, k1, r, r * 0.86), (k1, k2, r * 0.84, r * 0.74), (k2, tip, r * 0.76, r * 0.7)):
                bone(p, q, ra, rb, 0.01)
            joint(k1, r * 1.22, 0.01); joint(k2, r * 1.08, 0.01)
            bone(palm + V(0, 0.028, -0.02) + way * 0.01, k1 + V(0, 0.012, 0), 0.005, 0.005, 0.008)
            CLAWS.append((at is WRIST, s, tip - way * 0.01 + V(0, 0.006, 0), unit(way * 0.9 + V(0, -0.22, 0)), 0.088 * long, 0.0125))

# The neck of a worm: rings of skin that slide over one another.
line = curve(NECK, 60)
length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
near = cKDTree(line)
def worm(x, y, z):
    p = np.stack(np.broadcast_arrays(x, y, z), -1)
    d, i = near.query(p.reshape(-1, 3), workers=-1)
    d, i = d.reshape(p.shape[:-1]), i.reshape(p.shape[:-1])
    j = np.clip(i, 1, len(line) - 2)
    t = unit(line[j + 1] - line[j - 1])
    along = length[i] + ((p - line[i]) * t).sum(-1)
    along = along + 0.011 * noise(p, 3.0, 3)
    r = np.interp(along, [0, 0.2, 0.45, 0.65, length[-1]], [0.2, 0.158, 0.146, 0.155, 0.2])
    fold = np.sqrt(np.abs(np.sin(np.pi * along / 0.068)))
    return d - r - 0.021 * fold + 0.012
blend(worm, line.min(0) - 0.22, line.max(0) + 0.22, 0.05)

# --- The head: a round mouth on a shelf of eyes.
AXIS = lambda z: 1.95 - 0.5 * np.maximum(0, 0.4 - z) ** 2
OUTER = ([0.12, 0.22, 0.34, 0.43, 0.475, 0.515, 0.56, 0.62, 0.68], [0.14, 0.17, 0.29, 0.362, 0.352, 0.268, 0.224, 0.226, 0.23])
INNER = ([0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.58, 0.64, 0.68], [0.03, 0.055, 0.075, 0.1, 0.13, 0.158, 0.182, 0.2, 0.212])
RIM = 0.665
fine = lambda table: (lambda g: (g, np.convolve(np.pad(np.interp(g, *table), 12, 'edge'), np.hanning(25) / np.hanning(25).sum(), 'valid')))(np.linspace(table[0][0], table[0][-1], 300))
OUTER, INNER = fine(OUTER), fine(INNER)
RINGS = [0.615, 0.545, 0.468, 0.39, 0.312, 0.24]
CREASES = np.sort((np.arange(21) + rng.uniform(-0.28, 0.28, 21)) / 21 * 2 * np.pi)
def polar(x, y, z):
    dy = y - AXIS(z)
    return np.hypot(x, dy), np.arctan2(x, dy)
def gap(a):
    d = np.abs((a[..., None] - CREASES + np.pi) % (2 * np.pi) - np.pi)
    return d.min(-1)
def head(x, y, z):
    r, a = polar(x, y, z)
    z = np.broadcast_to(z, r.shape)
    lip = smooth(0.5, 0.63, z)
    pinch = np.exp(-(gap(a) / 0.045) ** 2)
    skin = np.interp(z, *OUTER) - 0.02 * pinch * lip + 0.008 * np.sin(z * 140 + 2 * np.sin(a * 3)) * smooth(0.52, 0.56, z)
    # Cords and slack folds of skin behind the eyes.
    behind = smooth(0.45, 0.38, z) * smooth(0.16, 0.28, z)
    skin = skin + behind * (0.011 * np.sin(a * 9 + 2 * np.sin(a * 2)) - 0.016 * np.sqrt(np.abs(np.sin(z * 62 + 0.8 * np.sin(a * 3 + 1)))) + 0.01)
    d = (r - skin) * np.interp(z, [0.2, 0.34, 0.45, 0.52, 0.56], [0.95, 0.8, 0.85, 0.6, 1])
    return -smin(-d, RIM + 0.012 * np.cos(a * 7) - 0.014 * pinch - z, 0.045)
def throat(x, y, z):
    r, a = polar(x, y, z)
    z = np.broadcast_to(z, r.shape)
    gum = sum(np.exp(-((z - ring + 0.012) / 0.017) ** 2) for ring in RINGS)
    wall = np.interp(z, *INNER) * (1 - 0.13 * gum) - 0.006 * np.sin(a * 23 + z * 30) * (1 - gum)
    return -smin(-(r - wall), z - 0.13, 0.04)
blend(head, V(-0.4, 1.54, 0.2), V(0.4, 2.36, 0.7), 0.04)
blend(throat, V(-0.24, 1.7, 0.12), V(0.24, 2.2, 0.78), 0.018, cut=True)

# Twelve eyes: how far round from the top, how far out, and how big. No two sides quite match.
EYES = []
for turn, out, r in ((20, 0.328, 0.049), (46, 0.316, 0.035), (70, 0.332, 0.053), (97, 0.315, 0.031), (121, 0.329, 0.041), (149, 0.314, 0.027)):
    for s in (-1, 1):
        a = np.radians(turn + rng.uniform(-4, 4)) * s
        out2, r2 = out + rng.uniform(-0.006, 0.006), r * rng.uniform(0.92, 1.08)
        z = np.interp(-out2, -OUTER[1][(OUTER[0] > 0.44) & (OUTER[0] < 0.56)], OUTER[0][(OUTER[0] > 0.44) & (OUTER[0] < 0.56)])
        radial = V(np.sin(a), np.cos(a), 0)
        look = unit(radial * 0.42 + V(0, 0, 1))
        c = V(0, 1.95, z) + radial * out2 + look * r2 * 0.12
        EYES.append((c, look, r2))
        lump(c - look * r2 * 0.25, look, r2 * 1.3, r2 * 1.42, k=0.022)
        # Heavy lids: a thick fold over each eye and a thinner one under it.
        across = unit(np.cross(V(0, 1, 0), look)); up = np.cross(look, across)
        for tilt, thick in ((1, 0.3), (-1, 0.21)):
            arc = np.radians(np.linspace(-78, 78, 9)) + 0.25 * s * tilt
            fold = [c + across * np.sin(q) * r2 * 1.12 + up * tilt * np.cos(q) * r2 * 1.0 + look * r2 * (0.18 + 0.32 * np.cos(q)) for q in arc]
            for f, (p, q) in enumerate(zip(fold, fold[1:])):
                bone(p, q, r2 * thick * (0.6 + 0.4 * np.sin((f + 0.5) / 8 * np.pi)), r2 * thick * (0.6 + 0.4 * np.sin((f + 1.5) / 8 * np.pi)), 0.01)
for c, look, r in EYES:
    lump(c + look * r * 0.25, look, r * 1.35, r * 1.02, r * 0.86, k=0.008, cut=True, side=V(1, 0, 0))
say('solid', solid.shape)

def field(p):
    return map_coordinates(solid, ((p - LOW) / STEP).T, order=1, mode='nearest')
def slope(f, p, e):
    return np.stack([f(p + d) - f(p - d) for d in np.eye(3) * e], -1) / (2 * e)

points, faces, _, _ = marching_cubes(solid, 0, spacing=(STEP,) * 3)
points = points + LOW
# Keep the creature, drop any crumbs.
graph = coo_matrix((np.ones(len(faces) * 2), (np.r_[faces[:, 0], faces[:, 1]], np.r_[faces[:, 1], faces[:, 2]])), shape=(len(points),) * 2)
_, part = connected_components(graph, directed=False)
faces = faces[part[faces[:, 0]] == np.bincount(part).argmax()]
say('mesh', len(faces))
# The face gets more of the triangles, and later more of the picture: it is what you see up close.
heart, FACE, MORE = V(0, 1.95, 0.45), 0.42, 1.1
def swell(p, back=False):
    r = np.linalg.norm(p - heart, axis=1, keepdims=True)
    q = np.where(r < FACE * (1 + MORE), r / (1 + MORE), r - FACE * MORE) if back else r + MORE * np.minimum(r, FACE)
    return heart + (p - heart) * q / np.maximum(r, 1e-9)
used, faces = np.unique(faces, return_inverse=True); faces = faces.reshape(-1, 3); points = points[used]
points, faces = swell(points), faces.astype(np.int32)
for target, how in ((TRIANGLES * 2, 3), (TRIANGLES, 5)):
    points, faces = fast_simplification.simplify(points.astype(np.float32), faces, target_count=target, agg=how)
swollen, points = points.astype(float), swell(points.astype(float), back=True)
say('light mesh', len(points), len(faces))

# --- The picture: every point of it is a place on the skin, and gets the colour, shape and wetness of that place.
apart = xatlas.Atlas()
apart.add_mesh(swollen.astype(np.float32), faces.astype(np.uint32))
cut = xatlas.ChartOptions(); cut.max_cost = 6; cut.normal_deviation_weight = 1.0; cut.normal_seam_weight = 1; cut.max_iterations = 3
pack = xatlas.PackOptions(); pack.resolution = SIZE; pack.padding = 5; pack.bilinear = True
apart.generate(cut, pack)
old, faces, uv = apart[0]
points, faces = points[old].astype(float), faces.astype(int)
uv = uv.astype(float) / max(uv.max(), 1) if uv.max() > 1 else uv.astype(float)
for _ in range(2):  # back out to the true surface, which the light mesh cuts across
    n = unit(slope(field, points, 0.008)); points = points - n * np.clip(field(points), -0.01, 0.01)[:, None]
normals = unit(slope(field, points, 0.012))
say('unwrapped', len(points), 'corners', apart.chart_count, 'pieces', apart.width, apart.height, round(apart.utilization, 2))

where = np.full((SIZE, SIZE), -1); weigh = np.zeros((SIZE, SIZE, 3), np.float32)
for f, (a, b, c) in enumerate(uv[faces] * SIZE - 0.5):
    (x0, y0), (x1, y1) = np.floor(np.minimum(np.minimum(a, b), c)).astype(int), np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
    gx, gy = np.meshgrid(np.arange(max(x0, 0), min(x1, SIZE)), np.arange(max(y0, 0), min(y1, SIZE)))
    area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(area) < 1e-9: continue
    v = ((gx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (gy - a[1])) / area
    w = ((b[0] - a[0]) * (gy - a[1]) - (gx - a[0]) * (b[1] - a[1])) / area
    ok = (v >= -0.02) & (w >= -0.02) & (v + w <= 1.02)
    where[gy[ok], gx[ok]] = f
    weigh[gy[ok], gx[ok]] = np.stack([1 - v - w, v, w], -1)[ok]
full = where >= 0
tri, bary = where[full], weigh[full][..., None].astype(float)
mix = lambda values: (values[faces[tri]] * bary).sum(1)
p, flat = mix(points), unit(mix(normals))
for _ in range(2):
    n = unit(slope(field, p, 0.007)); p = p - n * np.clip(field(p), -0.008, 0.008)[:, None]
n = unit(slope(field, p, 0.007))
say('painting', len(p), 'points,', round(full.mean() * 100), '% of the picture')

mouth = np.hypot(p[:, 0], p[:, 1] - AXIS(p[:, 2]))
inside = smooth(0.0, -0.02, mouth - np.interp(p[:, 2], *INNER) - 0.022) * smooth(0.1, 0.14, p[:, 2]) * smooth(1.7, 1.75, p[:, 1])
necked = smooth(1.42, 1.55, p[:, 1]) * smooth(-0.16, -0.08, p[:, 2]) * (1 - inside)
def relief(q):
    """How far the skin stands out here, in metres: creases, veins, warts and grain."""
    bent = q + 0.02 * np.stack([noise(q, 4, 8), noise(q, 4, 9), noise(q, 4, 10)], -1)
    ringed = q * (1 + necked[:, None] * np.array([-0.6, 1.2, 0.2]))
    creases = -0.0024 * ridges(bent, 7, 1) - 0.0013 * ridges(ringed, 17, 2) - 0.0007 * ridges(ringed, 38, 4)
    veins = 0.0026 * np.exp(-np.abs(noise(bent, 3.2, 6)) * 11) * smooth(-0.3, 0.6, noise(q, 1.6, 7))
    warts = 0.0022 * smooth(1.5, 2.5, noise(q, 15, 11)) + 0.0012 * smooth(1.2, 2.2, noise(q, 34, 12))
    grain = 0.00055 * noise(q, 50, 13) + 0.0004 * noise(q, 95, 14)
    gums = -0.0016 * ridges(q * np.array([1, 1, 0.25]), 14, 15) + 0.0003 * noise(q, 40, 16)
    return (creases + veins + warts + grain) * (1 - inside) + gums * inside
height = relief(p)
lean = np.stack([relief(p + d) - height for d in np.eye(3) * 0.0008], -1) / 0.0008
rough_n = unit(n - (lean - n * (lean * n).sum(-1, keepdims=True)))

# How much of the open air each place can see.
def open_air(turn):
    way, clear = unit(n * 1.05 + turn), np.ones(len(p))
    for far in (0.012, 0.03, 0.07, 0.15, 0.3):
        clear = np.minimum(clear, np.clip(field(p + n * 0.004 + way * far) / (far * 0.55) + 0.25, 0, 1))
    return clear
with ThreadPool(4) as pool:
    shade = np.mean(list(pool.imap(open_air, unit(rng.standard_normal((12, 3))))), 0)
say('shade')

tint = lambda *c: np.array(c)
paint = lambda base, colour, amount: base + (colour - base) * np.clip(amount, 0, 1)[:, None]
blot, fleck = noise(p, 1.8, 20), noise(p, 6, 21)
skin = paint(np.tile(tint(0.50, 0.44, 0.39), (len(p), 1)), tint(0.33, 0.28, 0.29), smooth(-0.6, 1.4, blot))
skin = paint(skin, tint(0.57, 0.53, 0.43), smooth(0.4, 1.8, noise(p, 3.5, 22)) * 0.7)
skin = paint(skin, tint(0.43, 0.28, 0.25), smooth(0.2, 1.6, fleck) * 0.35)
bony = smooth(0.02, 0.0, np.min([np.linalg.norm(p * [np.sign(1), 1, 1] - mirror(j, s), axis=1) - 0.055 for s in (-1, 1) for j in (ELBOW, KNEE, HOCK, WRIST)], 0))
skin = paint(skin, tint(0.55, 0.33, 0.29), bony * 0.5)
skin = paint(skin, tint(0.42, 0.27, 0.26), smooth(0.24, 0.08, p[:, 1]) * 0.75)
skin = paint(skin, tint(0.13, 0.105, 0.11), smooth(0.0, 0.9, n[:, 1] + 0.35 * blot) * smooth(1.1, 1.3, p[:, 1]) * smooth(0.45, 0.3, p[:, 2]) * 0.8)
skin = paint(skin, tint(0.22, 0.19, 0.29), np.exp(-np.abs(noise(p + 0.02 * np.stack([noise(p, 4, 8), noise(p, 4, 9), noise(p, 4, 10)], -1), 3.2, 6)) * 9) * smooth(-0.3, 0.6, noise(p, 1.6, 7)) * 0.7)
lips = smooth(0.5, 0.6, p[:, 2]) * (1 - inside)
skin = paint(skin, tint(0.31, 0.19, 0.185), lips * (0.75 + 0.2 * fleck))
skin = paint(skin, paint(np.tile(tint(0.27, 0.13, 0.13), (len(p), 1)), tint(0.05, 0.018, 0.022), smooth(0.6, 0.3, p[:, 2])), inside)
skin = skin * (1 - 0.55 * np.clip(-height / 0.0036, 0, 1))[:, None] * (0.93 + 0.05 * noise(p, 60, 23))[:, None]
skin = skin * (0.3 + 0.7 * shade[:, None] ** 0.8)
wet = 0.56 + 0.10 * fleck - 0.20 * np.clip(-height / 0.003, 0, 1) - 0.10 * smooth(0.6, 1.8, noise(p, 2.4, 24))
wet = np.clip(wet * (1 - 0.6 * inside) - 0.16 * lips, 0.14, 0.9)
wet = wet + (0.9 - wet) * inside * smooth(0.32, 0.2, p[:, 2])  # nothing shines at the bottom

# The shape is stored as a lean away from the light mesh's own direction.
e1, e2 = points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]]
d1, d2 = uv[faces[:, 1]] - uv[faces[:, 0]], uv[faces[:, 2]] - uv[faces[:, 0]]
turn = np.sign(d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1])
right = unit((e1 * d2[:, 1:] - e2 * d1[:, 1:]) * turn[:, None])[tri]; upward = unit((e2 * d1[:, :1] - e1 * d2[:, :1]) * turn[:, None])[tri]
right = unit(right - flat * (right * flat).sum(-1, keepdims=True)); upward = unit(upward - flat * (upward * flat).sum(-1, keepdims=True))
local = unit(np.stack([(rough_n * right).sum(-1), (rough_n * upward).sum(-1), np.maximum((rough_n * flat).sum(-1), 0.05)], -1))

nearest = distance_transform_edt(~full, return_distances=False, return_indices=True)
def save(name, values, size, **how):
    image = np.zeros((SIZE, SIZE, 3)); image[full] = values
    image = image[tuple(nearest)]  # run the colours over the seams
    Image.fromarray((np.clip(image, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((size, size), Image.LANCZOS).save(OUT / name, method=6, **how)
    say(name, (OUT / name).stat().st_size // 1024, 'kB')
OUT.mkdir(parents=True, exist_ok=True)
save('skin.webp', skin, 1536, quality=80)
save('skin-bumps.webp', np.stack([local[:, 0] * 0.5 + 0.5, local[:, 1] * 0.5 + 0.5, wet], -1), 1536, quality=84)

# --- The bones, and how much each one pulls on the skin.
JOINTS = [('body', None, V(0, 1.22, -0.7)), ('chest', 'body', V(0, 1.36, -0.32)), ('neck1', 'chest', V(0, 1.42, -0.12)), ('neck2', 'neck1', V(0, 1.66, 0.01)),
          ('neck3', 'neck2', V(0, 1.86, 0.09)), ('head', 'neck3', V(0, 1.95, 0.24)), ('throat', 'head', V(0, 1.95, 0.3))]
LIPS = 8
around = lambda i: 2 * np.pi * i / LIPS
JOINTS += [(f'lip{i}', 'head', V(np.sin(around(i)) * 0.235, 1.95 + np.cos(around(i)) * 0.235, 0.53)) for i in range(LIPS)]
for s, side in ((-1, 'R'), (1, 'L')):
    JOINTS += [(f'arm{side}', 'chest', mirror(SHOULDER, s)), (f'fore{side}', f'arm{side}', mirror(ELBOW, s)), (f'hand{side}', f'fore{side}', mirror(WRIST, s))]
    JOINTS += [(f'thigh{side}', 'body', mirror(HIP, s)), (f'shin{side}', f'thigh{side}', mirror(KNEE, s)), (f'heel{side}', f'shin{side}', mirror(HOCK, s)), (f'foot{side}', f'heel{side}', mirror(TOE, s))]
name = [j[0] for j in JOINTS]
rest = {j[0]: j[2] for j in JOINTS}
reach = {'body': (V(0, 1.2, -1.1), 0.12), 'chest': (V(0, 1.24, -0.52), 0.2), 'neck1': (rest['neck2'], 0.16), 'neck2': (rest['neck3'], 0.15), 'neck3': (rest['head'], 0.16), 'head': (V(0, 1.95, 0.66), 0.2)}
for side, s in (('R', -1), ('L', 1)):
    reach |= {f'arm{side}': (rest[f'fore{side}'], 0.06), f'fore{side}': (rest[f'hand{side}'], 0.04), f'hand{side}': (mirror(WRIST + V(0, -0.21, 0.2), s), 0.06),
              f'thigh{side}': (rest[f'shin{side}'], 0.07), f'shin{side}': (rest[f'heel{side}'], 0.04), f'heel{side}': (rest[f'foot{side}'], 0.035), f'foot{side}': (mirror(TOE + V(0, -0.02, 0.2), s), 0.06)}
pull = np.zeros((len(points), len(JOINTS)))
off = np.full_like(pull, 9.0)
for one, (end, r) in reach.items():
    a, ab = rest[one], end - rest[one]
    t = np.clip(((points - a) @ ab) / (ab @ ab), 0, 1)
    off[:, name.index(one)] = np.maximum(np.linalg.norm(points - a - t[:, None] * ab, axis=1) - r, 0)
trunk = off[:, :6].min(1) < off[:, 7 + LIPS:].min(1)
pull = np.exp(-(off - off.min(1, keepdims=True)) / np.where(trunk, 0.045, 0.02)[:, None])
_, weld = np.unique(np.round(points, 6), axis=0, return_inverse=True); weld = weld.reshape(-1)  # corners the picture's seams pulled apart move as one
links = np.r_[faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]
links = weld[np.r_[links, links[:, ::-1]]]
count = weld.max() + 1
spread = coo_matrix((np.ones(len(links)), (links[:, 0], links[:, 1])), shape=(count, count)).tocsr()
spread = spread.multiply(1 / np.maximum(spread.sum(1), 1)).tocsr()
one = np.zeros((count, len(JOINTS))); one[weld] = pull / pull.sum(1, keepdims=True)
for _ in range(5): one = 0.5 * one + 0.5 * (spread @ one)
pull = one[weld]
r, a = np.hypot(points[:, 0], points[:, 1] - AXIS(points[:, 2])), np.arctan2(points[:, 0], points[:, 1] - AXIS(points[:, 2])) % (2 * np.pi)
upper = points[:, 1] > 1.6
lip = smooth(0.5, 0.63, points[:, 2]) * upper
gulp = smooth(0.53, 0.42, points[:, 2]) * smooth(0.1, 0.2, points[:, 2]) * smooth(0.03, 0.005, r - np.interp(points[:, 2], *INNER)) * upper
pull = pull * (1 - np.maximum(lip, gulp))[:, None]
pull[:, name.index('throat')] += gulp
share = a / (2 * np.pi) * LIPS
low = np.floor(share).astype(int)
for i, w in ((low % LIPS, 1 - share % 1), ((low + 1) % LIPS, share % 1)):
    pull[np.arange(len(points)), name.index('lip0') + i] += lip * (w * w * (3 - 2 * w))
best = np.argsort(-pull, 1)[:, :4]
load = np.take_along_axis(pull, best, 1); load = load / load.sum(1, keepdims=True)

# --- Horn: teeth, claws and the quills down his back.
horn = dict(p=[], n=[], c=[], j=[], w=[], f=[])
skinned = cKDTree(points)
def spike(root, bend, tip, r, colours, sides=7, steps=5):
    k = np.linspace(0, 1, steps + 1)[:, None]
    path = root * (1 - k) ** 2 + bend * 2 * k * (1 - k) + tip * k ** 2
    way = unit(np.gradient(path, axis=0))
    u = unit(np.cross(way, V(0.31, 0.2, 0.93) if abs(way[0] @ V(0.31, 0.2, 0.93)) < 0.9 else V(1, 0, 0))); v = np.cross(way, u)
    ring = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    wide = r * (1 - k ** 1.25) + 0.0003
    out = u[:, None] * np.cos(ring)[None, :, None] + v[:, None] * np.sin(ring)[None, :, None]
    start = sum(map(len, horn['p']))
    horn['p'].append((path[:, None] + out * wide[:, None]).reshape(-1, 3))
    horn['n'].append(unit(out + way[:, None] * 0.18).reshape(-1, 3))
    shades = np.stack([np.interp(k[:, 0], np.linspace(0, 1, len(colours)), [c[i] for c in colours]) for i in range(3)], -1) * rng.uniform(0.45, 1.05)
    horn['c'].append(np.repeat(shades, sides, 0) * rng.uniform(0.72, 1.12, (len(path) * sides, 1)))
    i = skinned.query(root)[1]
    horn['j'].append(np.repeat(best[i:i + 1], len(path) * sides, 0)); horn['w'].append(np.repeat(load[i:i + 1], len(path) * sides, 0))
    g = np.arange(steps * sides).reshape(steps, sides)
    q = np.roll(g, -1, 1)
    horn['f'].append(start + np.concatenate([np.stack([g, q, g + sides], -1), np.stack([q, q + sides, g + sides], -1)]).reshape(-1, 3))
TOOTH = [(0.035, 0.014, 0.011), (0.09, 0.045, 0.024), (0.27, 0.18, 0.085), (0.42, 0.32, 0.18), (0.50, 0.42, 0.28)]
NAIL = [(0.09, 0.05, 0.035), (0.05, 0.03, 0.025), (0.02, 0.014, 0.012)]
for ring, (z, many, long) in enumerate(zip(RINGS, (25, 24, 21, 18, 15, 12), (0.108, 0.088, 0.08, 0.068, 0.055, 0.04))):
    for i in range(many):
        q = (i + 0.5 * (ring % 2) + rng.uniform(-0.16, 0.16)) / many * 2 * np.pi
        size = long * rng.uniform(0.72, 1.16)
        out, z2 = V(np.sin(q), np.cos(q), 0), z + rng.uniform(-0.006, 0.006)
        root = V(0, AXIS(z2), z2) + out * (np.interp(z2, *INNER) * 0.9 + 0.02)
        lean = V(np.cos(q), -np.sin(q), 0) * size * rng.uniform(-0.16, 0.16)
        spike(root, root - out * size * 0.55 + V(0, 0, size * 0.4), root - out * size * 1.1 + lean + V(0, 0, size * (0.06 - 0.1 * (ring > 1))), size * 0.15, TOOTH, sides=8 if ring < 2 else 6)
for front, s, root, way, long, r in CLAWS:
    spike(root, root + way * long * 0.55 + V(0, 0.012, 0), V(root[0], 0.004, root[2]) + V(way[0], 0, way[2]) * long, r, NAIL)
for i in range(64):
    c = back[1] + (back[-1] - back[1]) * rng.uniform(0, 1); c[1] = np.interp(c[2], back[:, 2], back[:, 1])
    side = rng.uniform(-0.07, 0.07)
    q = V(side, c[1] + 0.12, c[2])
    for _ in range(12): q = q - unit(slope(field, q[None], 0.01))[0] * field(q[None])[0]
    way = unit(V(side * 5, 1, -0.55) + rng.normal(0, 0.12, 3)); size = rng.uniform(0.05, 0.16)
    spike(q - way * 0.01, q + way * size * 0.55, q + way * size + V(0, 0, -size * 0.3), 0.0038, NAIL, sides=4, steps=3)
horn = {k: np.concatenate(v) for k, v in horn.items()}
say('horn', len(horn['f']), 'triangles')

# --- One glTF file, with small numbers: a position is a share of REACH, which the bones undo.
REACH = 2.5
chunks, views, accessors = [], [], []
def store(data, kind, part, count, target, stride=None, **more):
    raw = data.tobytes(); raw += b'\0' * (-len(raw) % 4)
    views.append(dict(buffer=0, byteOffset=sum(map(len, chunks)), byteLength=len(raw), **({'target': target} if target else {}), **({'byteStride': stride} if stride else {})))
    chunks.append(raw)
    accessors.append(dict(bufferView=len(views) - 1, componentType=part, count=count, type=kind, **more))
    return len(accessors) - 1
def corners(p, n, j, w):
    q = np.zeros((len(p), 4), np.int16); q[:, :3] = np.round(p / REACH * 32767)
    m = np.zeros((len(p), 4), np.int8); m[:, :3] = np.round(n * 127)
    b = np.round(w * 255).astype(int); b[:, 0] += 255 - b.sum(1)
    return dict(POSITION=store(q, 'VEC3', 5122, len(p), 34962, 8, normalized=True, min=q[:, :3].min(0).tolist(), max=q[:, :3].max(0).tolist()),
                NORMAL=store(m, 'VEC3', 5120, len(p), 34962, 4, normalized=True), JOINTS_0=store(j.astype(np.uint8), 'VEC4', 5121, len(p), 34962), WEIGHTS_0=store(b.astype(np.uint8), 'VEC4', 5121, len(p), 34962, normalized=True))
index = lambda f: store(f.astype(np.uint16).reshape(-1), 'SCALAR', 5123, f.size, 34963)
body = corners(points, normals, best, load) | dict(TEXCOORD_0=store(np.round(uv * 65535).astype(np.uint16), 'VEC2', 5123, len(uv), 34962, normalized=True))
colour = np.zeros((len(horn['c']), 4), np.uint8); colour[:, :3] = np.clip(horn['c'], 0, 1) * 255; colour[:, 3] = 255
spikes = corners(horn['p'], horn['n'], horn['j'], horn['w']) | dict(COLOR_0=store(colour, 'VEC4', 5121, len(colour), 34962, normalized=True))
undo = np.zeros((len(JOINTS), 16), np.float32)
undo[:, [0, 5, 10]] = REACH; undo[:, 15] = 1; undo[:, 12:15] = -np.array([j[2] for j in JOINTS])
nodes = [dict(name=n, translation=(at - (rest[up] if up else 0)).round(5).tolist(), children=[i for i, j in enumerate(JOINTS) if j[1] == n]) for n, up, at in JOINTS]
# The eyes ride on the skull: `scale` is how big, and the turn is where each looks at rest.
for i, (c, look, r) in enumerate(EYES):
    half = unit(look + V(0, 0, 1)); q = np.r_[np.cross(V(0, 0, 1), half), half[2]]
    nodes[name.index('head')]['children'].append(len(nodes))
    nodes.append(dict(name=f'eye{i}', translation=(c - rest['head']).round(5).tolist(), rotation=q.round(5).tolist(), scale=[round(float(r), 5)] * 3))
for n in nodes:
    if n.get('children') == []: del n['children']
nodes += [dict(name='skin', mesh=0, skin=0), dict(name='horn', mesh=1, skin=0)]
doc = dict(asset=dict(version='2.0'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=[0, len(nodes) - 2, len(nodes) - 1])], nodes=nodes,
           meshes=[dict(primitives=[dict(attributes=body, indices=index(faces))]), dict(primitives=[dict(attributes=spikes, indices=index(horn['f']))])],
           skins=[dict(joints=list(range(len(JOINTS))), inverseBindMatrices=store(undo, 'MAT4', 5126, len(JOINTS), None))], bufferViews=views, accessors=accessors, buffers=[dict(byteLength=sum(map(len, chunks)))])
text = json.dumps(doc, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
data = b''.join(chunks)
(OUT / 'body.glb').write_bytes(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(data)) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(data), 0x004E4942) + data)
say('body.glb', (OUT / 'body.glb').stat().st_size // 1024, 'kB')
