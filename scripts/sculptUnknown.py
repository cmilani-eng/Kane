"""
Horror Hub: sculpts the last story's creature and writes the files the game loads:
  src/games/horror-hub/unknown/{body.glb, skin.webp, skin-bumps.webp}

Run it only to change him; the results are in the repository:
  pip install numpy scipy scikit-image fast-simplification xatlas pillow
  python scripts/sculptUnknown.py [output folder]
"""
import sys
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from sculpt import *

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent.parent / 'src/games/horror-hub/unknown')
solid = Solid([-0.95, -0.03, -1.55], [0.95, 2.42, 0.78], 0.006)
blend, bone, lump, joint = solid.blend, solid.bone, solid.lump, solid.joint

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
# The face gets more of the triangles, and later more of the picture: it is what you see up close.
heart, FACE, MORE = V(0, 1.95, 0.45), 0.42, 1.1
def swell(p, back=False):
    r = np.linalg.norm(p - heart, axis=1, keepdims=True)
    q = np.where(r < FACE * (1 + MORE), r / (1 + MORE), r - FACE * MORE) if back else r + MORE * np.minimum(r, FACE)
    return heart + (p - heart) * q / np.maximum(r, 1e-9)
skin = Skin(solid, 17000, 2048, swell)
points, p, n = skin.points, skin.p, skin.n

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
height, facing = skin.bend(relief)
shade = skin.shade()
say('shade')

blot, fleck = noise(p, 1.8, 20), noise(p, 6, 21)
colour = paint(np.tile(tint(0.50, 0.44, 0.39), (len(p), 1)), tint(0.33, 0.28, 0.29), smooth(-0.6, 1.4, blot))
colour = paint(colour, tint(0.57, 0.53, 0.43), smooth(0.4, 1.8, noise(p, 3.5, 22)) * 0.7)
colour = paint(colour, tint(0.43, 0.28, 0.25), smooth(0.2, 1.6, fleck) * 0.35)
bony = smooth(0.02, 0.0, np.min([np.linalg.norm(p * [np.sign(1), 1, 1] - mirror(j, s), axis=1) - 0.055 for s in (-1, 1) for j in (ELBOW, KNEE, HOCK, WRIST)], 0))
colour = paint(colour, tint(0.55, 0.33, 0.29), bony * 0.5)
colour = paint(colour, tint(0.42, 0.27, 0.26), smooth(0.24, 0.08, p[:, 1]) * 0.75)
colour = paint(colour, tint(0.13, 0.105, 0.11), smooth(0.0, 0.9, n[:, 1] + 0.35 * blot) * smooth(1.1, 1.3, p[:, 1]) * smooth(0.45, 0.3, p[:, 2]) * 0.8)
colour = paint(colour, tint(0.22, 0.19, 0.29), np.exp(-np.abs(noise(p + 0.02 * np.stack([noise(p, 4, 8), noise(p, 4, 9), noise(p, 4, 10)], -1), 3.2, 6)) * 9) * smooth(-0.3, 0.6, noise(p, 1.6, 7)) * 0.7)
lips = smooth(0.5, 0.6, p[:, 2]) * (1 - inside)
colour = paint(colour, tint(0.31, 0.19, 0.185), lips * (0.75 + 0.2 * fleck))
colour = paint(colour, paint(np.tile(tint(0.27, 0.13, 0.13), (len(p), 1)), tint(0.05, 0.018, 0.022), smooth(0.6, 0.3, p[:, 2])), inside)
colour = colour * (1 - 0.55 * np.clip(-height / 0.0036, 0, 1))[:, None] * (0.93 + 0.05 * noise(p, 60, 23))[:, None]
colour = colour * (0.3 + 0.7 * shade[:, None] ** 0.8)
wet = 0.56 + 0.10 * fleck - 0.20 * np.clip(-height / 0.003, 0, 1) - 0.10 * smooth(0.6, 1.8, noise(p, 2.4, 24))
wet = np.clip(wet * (1 - 0.6 * inside) - 0.16 * lips, 0.14, 0.9)
wet = wet + (0.9 - wet) * inside * smooth(0.32, 0.2, p[:, 2])  # nothing shines at the bottom

skin.save(OUT, 'skin', colour, facing, wet, 1536)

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
pull = skin.soften(pull)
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
skin.grip(pull)

# --- Horn: teeth, claws and the quills down his back.
horn = Horn()
TOOTH = [(0.035, 0.014, 0.011), (0.09, 0.045, 0.024), (0.27, 0.18, 0.085), (0.42, 0.32, 0.18), (0.50, 0.42, 0.28)]
NAIL = [(0.09, 0.05, 0.035), (0.05, 0.03, 0.025), (0.02, 0.014, 0.012)]
for ring, (z, many, long) in enumerate(zip(RINGS, (25, 24, 21, 18, 15, 12), (0.108, 0.088, 0.08, 0.068, 0.055, 0.04))):
    for i in range(many):
        q = (i + 0.5 * (ring % 2) + rng.uniform(-0.16, 0.16)) / many * 2 * np.pi
        size = long * rng.uniform(0.72, 1.16)
        out, z2 = V(np.sin(q), np.cos(q), 0), z + rng.uniform(-0.006, 0.006)
        root = V(0, AXIS(z2), z2) + out * (np.interp(z2, *INNER) * 0.9 + 0.02)
        lean = V(np.cos(q), -np.sin(q), 0) * size * rng.uniform(-0.16, 0.16)
        horn.spike(skin, root, root - out * size * 0.55 + V(0, 0, size * 0.4), root - out * size * 1.1 + lean + V(0, 0, size * (0.06 - 0.1 * (ring > 1))), size * 0.15, TOOTH, sides=8 if ring < 2 else 6)
for front, s, root, way, long, r in CLAWS:
    horn.spike(skin, root, root + way * long * 0.55 + V(0, 0.012, 0), V(root[0], 0.004, root[2]) + V(way[0], 0, way[2]) * long, r, NAIL)
for i in range(64):
    c = back[1] + (back[-1] - back[1]) * rng.uniform(0, 1); c[1] = np.interp(c[2], back[:, 2], back[:, 1])
    side = rng.uniform(-0.07, 0.07)
    q = V(side, c[1] + 0.12, c[2])
    q = solid.onto(q[None])[0]
    way = unit(V(side * 5, 1, -0.55) + rng.normal(0, 0.12, 3)); size = rng.uniform(0.05, 0.16)
    horn.spike(skin, q - way * 0.01, q + way * size * 0.55, q + way * size + V(0, 0, -size * 0.3), 0.0038, NAIL, sides=4, steps=3)
# The eyes ride on the skull: `scale` is how big, and the turn is where each looks at rest.
eyes = []
for i, (c, look, r) in enumerate(EYES):
    half = unit(look + V(0, 0, 1)); q = np.r_[np.cross(V(0, 0, 1), half), half[2]]
    eyes.append(('head', dict(name=f'eye{i}', translation=c, rotation=q.round(5).tolist(), scale=[round(float(r), 5)] * 3)))
write(OUT / 'body.glb', JOINTS, [('skin', skin)], horn.done(), eyes)
