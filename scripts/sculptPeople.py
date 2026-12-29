"""
Horror Hub: sculpts the other three monsters and the party guests, and writes the files the game loads:
  src/games/horror-hub/{static, inside, watching}/{body.glb, face, suit ...}.webp

Faces are modelled at four times life size, in centimetres, and shrunk; bodies hang straight down
from their joints, which is how horrorCast.ts expects to find them.

Run it only to change them; the results are in the repository:
  pip install numpy scipy scikit-image fast-simplification xatlas pillow
  python scripts/sculptPeople.py [output folder] [who ...]
"""
import os, subprocess, sys
from pathlib import Path
import numpy as np
from sculpt import *

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent.parent / 'src/games/horror-hub')
QUICK = int(os.environ.get('QUICK', 1))  # 2 for half the detail, while trying things out
CM = 0.04
c = lambda *a: np.array(a, float) * CM
SIDES = (-1, 1)
HINGE = c(0, -2.2, 0.6)

class Face:
    """A head at four times life size. `o` is what makes it his: see the three below."""
    def __init__(self, **o):
        self.o = o = dict(gaunt=1.0, gape=4.2, wide=3.4, smile=0.9, nose=1.0, brow=1.0, chin=0.0, lip=0.55, old=1.0, open_eyes=1.0, neck=((0, -16, -3.6), (1.6, -16, 1.2)), triangles=11000, size=1536) | o
        s = self.s = Solid(c(-9.4, min(-15, -12.4 - o['gape'] - o['chin']), -11.6), c(9.4, 13, 14.8), 0.0042 * QUICK)
        lump, bone = s.lump, s.bone
        g = o['gaunt']
        # The skull, and the flesh of the face hung on the front of it.
        lump(c(0, 4.0, -1.0), V(0, 0, 1), 9.5 * CM, 7.35 * CM, 7.9 * CM)
        lump(c(0, 0.6, 3.2), V(0, 1, 0), 7.2 * CM, 5.9 * CM, 5.9 * CM, k=1.6 * CM)
        lump(c(0, -4.6, 4.3), V(0, 1, -0.1), 6.6 * CM, 4.5 * CM, 5.2 * CM, k=1.6 * CM)
        self.low = low = -7.0 - o['gape']  # where the lower lip is
        chin = self.chin = c(0, low - 2.9 - o['chin'], 7.4 - 0.28 * o['gape'])
        for q in SIDES:
            bone(c(5.5 * q, -5.0, 0.9), chin + c(2.0 * q, 0.6, 0.0), 1.35 * CM, 1.25 * CM, 1.3 * CM)
            bone(c(6.2 * q, -1.0, 0.4), c(5.6 * q, -6.0, 0.9), 1.3 * CM, 1.35 * CM, 1.4 * CM)
        lump(chin, V(1, 0, 0), 2.7 * CM, 1.9 * CM, 1.7 * CM, k=1.2 * CM, side=V(0, 1, 0))
        # The neck it stands on: cords, a windpipe.
        down, cord = o['neck']
        bone(c(0, -3, -2.6), c(*down), 4.7 * CM, 4.3 * CM, 1.6 * CM)
        for q in SIDES:
            bone(c(6.0 * q, -3.0, -2.4), c(*cord) * [q, 1, 1], 1.15 * CM, 1.0 * CM, 0.7 * CM)
        for q in SIDES:
            # Cheekbones, and the hollows under them and at the temples.
            arch = curve([c(2.9 * q, -2.0, 8.1), c(4.6 * q, -1.9, 7.2), c(6.1 * q, -1.4, 4.8), c(6.9 * q, -0.7, 1.4)], 8)
            for a, b in zip(arch, arch[1:]): bone(a, b, 1.05 * CM, 1.0 * CM, 1.0 * CM)
            lump(c(6.4 * q, -5.0, 5.6), V(0.25 * q, 1, 0.25), 3.6 * CM, 1.7 * CM * g, 2.6 * CM, k=1.6 * CM, cut=True)
            lump(c(8.0 * q, 3.6, 4.4), V(0, 1, -0.3), 3.0 * CM, 1.1 * CM * g, 2.6 * CM, k=1.6 * CM, cut=True)
            # The brow, and the pit the eye sits in.
            ridge = curve([c(0.9 * q, 1.75, 9.0), c(2.6 * q, 2.45, 8.9), c(4.6 * q, 2.2, 7.5), c(5.9 * q, 0.8, 5.6)], 7)
            for a, b in zip(ridge, ridge[1:]): bone(a, b, 0.85 * CM * o['brow'], 0.8 * CM * o['brow'], 1.0 * CM)
            lump(c(3.25 * q, 0.0, 9.0), V(1, 0.05 * q, -0.45 * q), 2.15 * CM, 1.55 * CM, 2.1 * CM, k=0.9 * CM, cut=True, side=V(0, 1, 0))
            # Ears.
            rim = curve([c(7.3 * q, -2.6, 0.4), c(8.0 * q, -1.2, -0.9), c(8.7 * q, 1.0, -1.9), c(8.5 * q, 2.6, -1.4), c(7.7 * q, 2.6, 0.1), c(7.2 * q, 0.9, 0.6)], 12)
            for a, b in zip(rim, rim[1:]): bone(a, b, 0.42 * CM, 0.42 * CM, 0.25 * CM)
            lump(c(7.7 * q, 0.4, -0.5), V(0.1 * q, 1, -0.25), 2.4 * CM, 0.42 * CM, 1.3 * CM, k=0.3 * CM)
            lump(c(8.3 * q, 0.2, 0.0), V(0, 1, -0.2), 1.0 * CM, 0.55 * CM, 0.6 * CM, k=0.3 * CM, cut=True)
        # A nose with a bone in it.
        n = o['nose']
        bone(c(0, 1.0, 8.9), c(0, -2.0, 10.0 + 0.6 * n), 0.62 * CM, 0.72 * CM, 0.9 * CM)
        bone(c(0, -2.0, 10.0 + 0.6 * n), c(0, -3.9, 10.6 + 0.9 * n), 0.72 * CM, 0.85 * CM, 0.6 * CM)
        lump(c(0, -4.1, 10.9 + 0.9 * n), V(0, -0.3, 1), 1.05 * CM, 0.98 * CM, 0.9 * CM, k=0.5 * CM)
        for q in SIDES:
            lump(c(1.3 * q, -4.5, 10.1 + 0.4 * n), V(0.25 * q, -0.1, 1), 1.15 * CM, 0.62 * CM, 0.8 * CM, k=0.4 * CM)
        # The mouth: a hole, with lips stretched round it.
        up, wide, smile = -6.7, o['wide'], o['smile']
        mid, half = (up + low) / 2, (up - low) / 2
        self.mid, self.half = mid, half
        ring = np.linspace(0, 2 * np.pi, 41)
        x, y = wide * np.cos(ring), mid + half * np.sin(ring)
        y = y + smile * (np.abs(x) / wide) ** 2.2 * 1.6
        z = self.front(x, y)
        self.rim = rim = np.stack([x, y, z], -1) * CM
        fat = (0.42 + 0.36 * np.sin(ring) ** 2) * o['lip']
        # Cheeks and chin, drawn tight to the edge of it.
        for q in SIDES:
            for k in (3, 7, 33, 37):
                a = rim[k if q > 0 else (20 - k) % 40]
                bone(a - c(0, 0, 0.75), c(5.0 * q, -4.6, 3.4) if k < 20 else 0.55 * c(5.5 * q, -5.0, 0.9) + 0.45 * (chin + c(2.0 * q, 0.6, 0)), 0.75 * CM, 1.25 * CM, 1.1 * CM)
        for k in range(23, 38): bone(rim[k] - c(0, 0.2, 0.75), chin + c(0.35 * x[k], 0, 0), 0.7 * CM, 1.0 * CM, 0.9 * CM)
        for i in range(40): bone(rim[i] - c(0, 0, 0.35), rim[i + 1] - c(0, 0, 0.35), 0.62 * CM, 0.62 * CM, 0.8 * CM)
        inner = lambda x_, y_: smile * (np.minimum(np.abs(x_) / CM / wide, 1.2)) ** 2.2 * 1.6 * CM
        def hole(x_, y_, z_):
            y0 = y_ - mid * CM - inner(x_, y_)
            r = np.sqrt((x_ / (wide - 0.35)) ** 2 + (y0 / (half - 0.35)) ** 2 + (np.minimum(z_ - 8.0 * CM, 0) / 6.8) ** 2) / CM
            return (r - 1) * min(wide, half) * 0.8 * CM
        s.blend(hole, c(-wide, low - 0.5, 0.5), c(wide, up + smile * 1.6 + 1, 14), 0.25 * CM, cut=True)
        for i in range(40): bone(rim[i], rim[i + 1], fat[i] * CM, fat[i + 1] * CM, 0.22 * CM)
        # Gums, where the teeth grow, and a tongue.
        for top in (True, False):
            arch = [self.gum(a, top) for a in np.linspace(-1.12, 1.12, 13)]
            for a, b in zip(arch, arch[1:]): bone(a, b, 0.62 * CM, 0.62 * CM, 0.3 * CM)
        lump(c(0, low + 0.9, 5.2), V(0, -0.12, 1), 3.2 * CM, 1.7 * CM, 0.75 * CM, k=0.4 * CM)
        # Folds beside the mouth, where all that skin had to go.
        for q in SIDES:
            for i, (out, deep) in enumerate(((1.0, 0.34), (2.0, 0.26), (2.9, 0.18))):
                fold = curve([c((1.5 + out * 0.5) * q, -4.2 + 0.25 * i, 9.9 - 0.8 * out), c((wide + out) * q, mid + 1.4 + smile, 8.0 - 0.95 * out), c((wide + out * 0.9) * q, mid - half * 0.5, 7.3 - 1.0 * out), c((wide * 0.62 + out) * q, low - 0.9, 7.2 - 0.9 * out)], 12)
                fold = s.onto(fold)
                for a, b in zip(fold, fold[1:]): bone(a, b, deep * CM, deep * CM, 0.45 * CM, cut=True)
        # Eyes, with lids over them. The balls themselves are made in the game.
        self.eyes = []
        for q in SIDES:
            at, look, r = c(3.2 * q, 0.0, 7.35), unit(V(0.10 * q, -0.02, 1)), 1.28 * CM
            self.eyes.append((at, look, r))
            lump(at - look * r * 0.1, look, r * 1.12, r * 1.2, k=0.3 * CM)
            across = unit(np.cross(V(0, 1, 0), look)); above = np.cross(look, across)
            # The lids are a shell over the ball, slit open.
            lump(at, look, r * 1.17, r * 1.17, k=0.45 * CM)
            def slit(x_, y_, z_):
                d = [x_ - at[0], y_ - at[1], z_ - at[2]]
                u, v, w = (sum(a * b for a, b in zip(d, e)) for e in (across, above, look))
                v = v - 0.10 * u * q
                tall = np.maximum(1 - (np.abs(u) / (1.02 * r)) ** 2.1, -0.6) * np.where(v > 0, 0.60, 0.52) * r * o['open_eyes']
                return np.maximum((np.abs(v) - tall) * 0.75, 0.25 * r - w)
            s.blend(slit, at - r * 1.5, at + r * 1.6, 0.05 * CM, cut=True)
            arc = np.radians(np.linspace(-80, 80, 11))
            for tilt, k, much in ((1, 1.02, 0.15), (1, 1.42, 0.2), (-1, 0.95, 0.17), (-1, 1.45, 0.17)):  # and the creases round them
                crease = s.onto(np.array([at + across * np.sin(v) * r * (0.75 + 0.5 * k) + above * tilt * np.cos(v) * r * k + look * r * 1.1 for v in arc]))
                for a, b in zip(crease, crease[1:]): bone(a, b, r * much * 0.6, r * much * 0.6, 0.22 * CM, cut=True)
        for at, look, r in self.eyes:
            def ball(x_, y_, z_, at=at, r=r): return np.sqrt((x_ - at[0]) ** 2 + (y_ - at[1]) ** 2 + (z_ - at[2]) ** 2) - r * 1.01
            s.blend(ball, at - r, at + r, 0.05 * CM, cut=True)
        for q in () if 'more' in o else SIDES:
            n0 = c(0.72 * q, -5.0, 10.5 + 0.6 * n)
            lump(n0, V(0.25 * q, 0.35, 1), 0.75 * CM, 0.36 * CM, 0.9 * CM, k=0.15 * CM, cut=True)
        if 'more' in o: o['more'](self)

    def front(self, x, y):
        """How far forward the lips are."""
        return 9.4 - 0.15 * x ** 2 - 0.34 * np.maximum(0, -6.9 - y)

    def gum(self, a, top):
        """A place on the arch of the jaw, `a` round from the middle."""
        y = (-6.35 + self.o['smile'] * 1.1 * a * a) if top else self.low + 0.55 + self.o['smile'] * 0.9 * a * a
        z = 4.6 + (4.0 if top else 3.75 - 0.16 * self.o['gape']) * np.cos(a)
        return c(3.15 * np.sin(a) * (1 if top else 0.95), y, z)

    def jaw(self, p):
        """0..1: how much of this place goes with the jaw."""
        d = p - HINGE
        turn = np.degrees(np.arctan2(-d[:, 1], d[:, 2]))
        top = np.degrees(np.arctan2(6.7 - 2.2, 9.0)); low = np.degrees(np.arctan2(-self.low - 2.2, 7.6 - 0.2 * self.o['gape']))
        lift = self.o['smile'] * 1.6 * np.minimum(np.abs(p[:, 0]) / CM / self.o['wide'], 1.3) ** 2.2 * 5
        return smooth(top + 0.12 * (low - top), top + 0.88 * (low - top), turn + lift) * smooth(118, 78, turn) * smooth(-1.5 * CM, 1.8 * CM, p[:, 2])

    def bake(self, colours, relief=None):
        o = self.o
        size = 2048 // QUICK
        skin = self.skin = Skin(self.s, o['triangles'], size, out=0.007)
        p, n = skin.p, skin.n
        q = p / CM
        x, y, z = q.T
        ax = np.abs(x)
        self.inside = inside = smooth(0.1, -0.5, self.hole(q)) * smooth(0.4, -0.5, z - self.front(x, y))
        def wrinkles(v):
            w = v / CM
            wx, wy, wz = w.T
            wax = np.abs(wx)
            warp = v + 0.02 * np.stack([noise(v, 4, 8), noise(v, 4, 9), noise(v, 4, 10)], -1)
            front = smooth(2, 6, wz)
            # Lines on the forehead, at the corners of the eyes, down the cheeks and across the lips.
            brow = np.exp(-np.abs(np.sin(wy * 2.3 + 0.9 * np.cos(wx * 0.6) + 1.3 * noise(v, 1.3, 30))) * 6) * smooth(-0.7, 0.8, noise(v * np.array([0.6, 2, 1]), 1.5, 34)) * smooth(2.8, 4.0, wy) * smooth(9.5, 7.5, wy) * front * smooth(6.5, 4.5, wax)
            ex, ey = wax - 4.4, wy - 0.0
            feet = np.exp(-np.abs(np.sin(np.arctan2(ey, ex) * 9 + 0.4 * noise(v, 3, 31))) * 5) * smooth(0.3, 1.2, np.hypot(ex, ey)) * smooth(3.6, 1.8, np.hypot(ex, ey)) * smooth(0, 0.8, ex)
            hang = np.exp(-np.abs(np.sin(wax * 3.1 + 0.25 * wy + 0.9 * noise(v, 2.2, 32))) * 6) * smooth(-2.2, -4.5, wy) * smooth(3.0, 5.0, wax) * smooth(-13, -9, wy) * front
            ring = self.edge(w)
            lips = np.exp(-(ring / 0.75) ** 2)
            pucker = np.exp(-np.abs(np.sin(np.arctan2(wy - self.mid, wx) * 26 + noise(v, 4, 33))) * 4) * np.exp(-((ring - 0.5) / 1.1) ** 2)
            creases = -0.0062 * brow - 0.0052 * feet - 0.0052 * hang - 0.0052 * pucker
            fine = -0.0024 * ridges(warp, 5.5, 1) - 0.0016 * ridges(warp, 11, 2)
            pores = -0.0014 * smooth(0.7, 1.8, noise(v, 24, 12)) * (1 - lips) + 0.0005 * noise(v, 36, 13)
            veins = 0.0032 * np.exp(-np.abs(noise(warp, 1.7, 6)) * 13) * smooth(0.1, 0.9, noise(v, 0.9, 7)) * smooth(2.5, 5, wax)
            gums = -0.0024 * ridges(v * np.array([1, 0.35, 1]), 9, 15) + 0.0008 * noise(v, 20, 16)
            put = (o['old'] * (creases + fine + pores) + veins) * (1 - inside) + gums * inside
            return put + (relief(v, w) if relief else 0)
        height, facing = skin.bend(wrinkles, 0.0016)
        shade = skin.shade((0.02, 0.045, 0.09, 0.18, 0.34))
        self.lips = np.exp(-(self.edge(q) / 0.62) ** 2) * (1 - inside)
        colour, rough = colours(self, p, q, n, height, shade)
        flesh = paint(np.tile(tint(0.20, 0.10, 0.10), (len(p), 1)), tint(0.035, 0.014, 0.016), smooth(6.5, 3.0, z))
        colour = paint(colour, flesh, inside)
        rough = rough * (1 - inside) + (0.32 + 0.5 * smooth(6, 3, z)) * inside
        colour = colour * (1 - 0.5 * np.clip(-height / 0.007, 0, 1) * (1 - inside))[:, None] * (0.24 + 0.76 * shade[:, None] ** 0.85)
        self.save = lambda out, name: skin.save(out, name, colour, facing, np.clip(rough, 0.05, 0.95), o['size'] // QUICK)
        return self

    def hole(self, q):
        """How far outside the hole of the mouth this is, in centimetres."""
        x, y = q[:, 0], q[:, 1]
        o = self.o
        y0 = y - self.mid - o['smile'] * np.minimum(np.abs(x) / o['wide'], 1.2) ** 2.2 * 1.6
        return (np.hypot(x / o['wide'], y0 / self.half) - 1) * min(o['wide'], self.half)

    def edge(self, q):
        return np.where(q[:, 2] > 4, np.abs(self.hole(q)), 9)

def dead(face, p, q, n, height, shade):
    """Skin with no blood in it: grey, thin, bruised round the eyes."""
    x, y, z = q.T
    blot, fleck = noise(p, 1.3, 20), noise(p, 4.5, 21)
    skin = paint(np.tile(tint(0.52, 0.475, 0.42), (len(p), 1)), tint(0.39, 0.345, 0.335), smooth(-0.6, 1.4, blot))
    skin = paint(skin, tint(0.60, 0.55, 0.45), smooth(0.4, 1.8, noise(p, 2.4, 22)) * 0.6)
    skin = paint(skin, tint(0.47, 0.31, 0.28), smooth(0.4, 1.7, fleck) * 0.35)
    warp = p + 0.02 * np.stack([noise(p, 4, 8), noise(p, 4, 9), noise(p, 4, 10)], -1)
    skin = paint(skin, tint(0.25, 0.24, 0.31), np.exp(-np.abs(noise(warp, 1.7, 6)) * 9) * smooth(0.0, 0.9, noise(p, 0.9, 7)) * 0.55)
    eye = np.min([np.linalg.norm((p - at) * np.array([0.8, 1, 0.6]), axis=1) for at, _, _ in face.eyes], 0) / CM
    skin = paint(skin, tint(0.17, 0.115, 0.125), smooth(3.0, 1.2, eye) * 0.8)
    skin = paint(skin, tint(0.36, 0.16, 0.14), smooth(1.5, 1.3, eye) * 0.55)
    skin = paint(skin, tint(0.23, 0.135, 0.13), face.lips * 0.85)
    skin = paint(skin, tint(0.20, 0.17, 0.15), smooth(0.9, 2.2, noise(p, 9, 25)) * 0.35)
    rough = 0.60 + 0.07 * fleck - 0.12 * np.clip(-height / 0.006, 0, 1) - 0.22 * face.lips - 0.25 * smooth(1.6, 1.36, eye)
    return skin * (0.93 + 0.05 * noise(p, 30, 23))[:, None], rough

STAIN = [(0.03, 0.02, 0.014), (0.12, 0.075, 0.035), (0.33, 0.26, 0.14), (0.43, 0.37, 0.24), (0.42, 0.36, 0.25)]

def teeth(face, horn, size, at, jaw, many, long, wide, taper, crooked, skip=0.0):
    """Two rows of them, growing out of the gums. `jaw` is which bone the lower ones move with."""
    for top in (True, False):
        for i in range(many):
            a = (i - (many - 1) / 2) / (many / 2) * 1.08
            if rng.random() < skip and i not in (many // 2 - 1, many // 2): continue
            root = face.gum(a, top)
            tall = long * (1 if top else 0.85) * rng.uniform(1 - crooked * 0.5, 1 + crooked * 0.4) * (1 - 0.25 * abs(a))
            out = V(np.sin(a), 0, np.cos(a))
            across = V(np.cos(a), 0, -np.sin(a))
            down = V(0, -1 if top else 1, 0)
            lean = across * rng.normal(0, crooked * 0.22) + out * rng.uniform(-0.1, 0.2)
            root = root + out * 0.12 * CM
            tip = root + unit(down + lean) * tall * CM
            horn.spike(face.skin, root * size + at, ((root + tip) / 2 + out * 0.16 * CM) * size + at, tip * size + at, wide * CM * size * rng.uniform(0.85, 1.12), STAIN, sides=8, steps=6, hold=jaw if not top else 0, taper=taper, flat=0.7, across=across)

def strand(horn, face, size, at, root, way, long, curl, colours, r=0.0022, steps=6):
    """One lock of hair: it leaves along `way` and then hangs, or curls."""
    root, way = root * size + at, unit(way)
    drop = V(0, -1, 0) * long * (1 - curl)
    horn.spike(face.skin, root, root + way * long * (0.14 + 0.4 * curl), root + way * long * (0.6 * curl + 0.06) + drop + rng.normal(0, 0.03 + 0.25 * curl, 3) * long, r, colours, sides=3, steps=steps, hold=0, taper=3)

# --- Bodies.
LEAN = np.radians(27)  # the arms are held out while they are made, or they would grow into his sides
def swing(q, angle=LEAN):
    a = angle * q
    return np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
def along(p, a, b):
    """How far off the line from a to b, how far along it 0..1, and the angle round it."""
    ab = b - a
    t = ((p - a) @ ab) / (ab @ ab)
    d = p - a - np.clip(t, 0, 1)[:, None] * ab
    u = unit(np.cross(ab, V(0, 0, 1))); w = np.cross(unit(ab), u)
    return np.linalg.norm(d, axis=1), t, np.arctan2(d @ u, d @ w)

class Body:
    def __init__(self, spine, head, shoulder, upper, lower, hip, thigh, shin, hand, step=0.0058, tall=0.1, deep=0.0):
        self.spine, self.head, self.hand = V(0, spine, 0), V(*head), hand
        self.joints = [('body', None, V(0, 0, 0)), ('spine', 'body', self.spine), ('head', 'spine', self.head), ('jaw', 'head', self.head)]
        self.arms, self.legs = [], []
        for q, side in zip(SIDES, 'RL'):
            R, S = swing(q), V(shoulder[0] * q, shoulder[1], 0)
            E, W = S + R @ V(0, -upper, 0), S + R @ V(0, -upper - lower, 0)
            self.arms.append((q, R, S, E, W))
            self.joints += [(f'arm{side}', 'spine', S), (f'fore{side}', f'arm{side}', S - V(0, upper, 0)), (f'hand{side}', f'fore{side}', S - V(0, upper + lower, 0))]
        for q, side in zip(SIDES, 'RL'):
            H = V(hip[0] * q, hip[1], 0)
            K, A = H - V(0, thigh, 0), H - V(0, thigh + shin, 0)
            self.legs.append((q, H, K, A))
            self.joints += [(f'thigh{side}', 'body', H), (f'shin{side}', f'thigh{side}', K)]
        self.name = [j[0] for j in self.joints]
        reach = shoulder[0] + (upper + lower) * np.sin(LEAN) + 0.36 * hand
        self.s = Solid([-reach, -0.03, -0.46], [reach, head[1] + tall, 0.5 + deep], step * (1.35 if QUICK > 1 else 1))
        self.tips = []

    def fingers(self, thick, long=1.0, nails=True):
        """Hands, palm to the back, with fingers that go on too long."""
        s, h = self.s, self.hand
        for q, R, S, E, W in self.arms:
            put = lambda x, y, z: W + R @ (V(x, y, z) * h)
            bone = lambda a, b, ra, rb, k=0.008: s.bone(put(*a), put(*b), ra * h * thick, rb * h * thick, k)
            bone((0, 0.05, 0), (0, -0.03, 0.004), 0.024, 0.026, 0.02)
            for i in range(4):
                o = i - 1.5
                far = (1 - abs(i - 1.3) * 0.13) * long
                root, knuckle = (o * 0.021, -0.045, 0.004), (o * 0.027, -0.105, 0.016)
                first, second, tip = (o * 0.042, -0.105 - 0.12 * far, 0.044), (o * 0.05, -0.105 - 0.215 * far, 0.028), (o * 0.05, -0.105 - 0.29 * far, -0.02)
                bone(root, knuckle, 0.0165, 0.0145, 0.018)
                bone(knuckle, first, 0.0125, 0.0105); bone(first, second, 0.0102, 0.0092); bone(second, tip, 0.009, 0.0076)
                for at, r in ((knuckle, 0.0155), (first, 0.0128), (second, 0.0108)): s.joint(put(*at), r * h * thick, 0.006)
                self.tips.append((q, put(*tip), R @ unit(V(0.0, -0.75, -0.5)), h * 0.05, R @ V(1, 0, 0)))
            a, b, d = (-0.024 * q, -0.02, 0.008), (-0.062 * q, -0.085, 0.016), (-0.074 * q, -0.17 * long, -0.012)
            bone(a, b, 0.0165, 0.0125, 0.014); bone(b, d, 0.0115, 0.0088); s.joint(put(*b), 0.0145 * h * thick, 0.006)
            self.tips.append((q, put(*d), R @ unit(V(-0.1 * q, -0.8, -0.4)), h * 0.045, R @ V(0, 0, 1)))
        if not nails: self.tips = []

    def bake(self, clothes, triangles, size, relief):
        self.skin = skin = Skin(self.s, triangles, 2048 // QUICK)
        height, facing = skin.bend(relief)
        colour, rough = clothes(skin.p, skin.n, height)
        shade = skin.shade()
        colour = colour * (1 - 0.45 * np.clip(-height / 0.004, 0, 1))[:, None] * (0.28 + 0.72 * shade[:, None] ** 0.85)
        self.save = lambda out, name: skin.save(out, name, colour, facing, rough, size // QUICK, (78, 82))

    def bones(self, skirt=None, neck=None):
        """Gives the skin its bones, then lets the arms hang."""
        skin, name, p = self.skin, self.name, self.skin.points
        off = np.full((len(p), len(name)), 9.0)
        off[:, 1] = np.maximum(np.linalg.norm(p * [0.7, 0, 1], axis=1) - 0.11, 0) + np.maximum(self.spine[1] - 0.05 - p[:, 1], 0)
        for (q, R, S, E, W), side in zip(self.arms, 'RL'):
            for one, a, b, r in ((f'arm{side}', S, E, 0.05), (f'fore{side}', E, W, 0.04), (f'hand{side}', W, W + R @ V(0, -0.35 * self.hand, 0), 0.05)):
                off[:, name.index(one)] = np.maximum(along(p, a, b)[0] - r, 0)
        for (q, H, K, A), side in zip(self.legs, 'RL'):
            for one, a, b in ((f'thigh{side}', H - V(0, 0.08, 0), K), (f'shin{side}', K, A)):
                off[:, name.index(one)] = np.maximum(along(p, a, b)[0] - 0.05, 0) + np.maximum(-p[:, 0] * q, 0)
        pull = np.exp(-(off - off.min(1, keepdims=True)) / 0.022)
        if skirt is not None: pull = skirt(p, pull, name)
        pull = skin.soften(pull, 6)
        if neck is not None:
            up = neck(p)[:, None]
            pull = pull * (1 - up); pull[:, 2] += up[:, 0]
        skin.grip(pull)
        horn = Horn()
        for i, (q, tip, way, long, across) in enumerate(self.tips):
            horn.spike(skin, tip - way * long * 0.35, tip + way * long * 0.3, tip + way * long * rng.uniform(0.75, 1.1), 0.0088 * self.hand, NAIL, sides=7, steps=4, taper=2.6, flat=0.4, across=across)
        self.horn = horn
        # Down with the arms: the pictures do not care.
        for (q, R, S, E, W), side in zip(self.arms, 'RL'):
            i = name.index(f'arm{side}')
            for points, normals, best, load in [(skin.points, skin.normals, skin.best, skin.load)] + list(zip(horn.parts['p'], horn.parts['n'], horn.parts['j'], horn.parts['w'])):
                w = (load * ((best >= i) & (best < i + 3))).sum(1)[:, None]
                points += w * ((points - S) @ R + S - points)
                normals += w * (normals @ R - normals); normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
NAIL = [(0.16, 0.12, 0.085), (0.12, 0.085, 0.05), (0.05, 0.036, 0.024)]

def creases(p, scale, seed):
    """Cloth that has been slept in: long soft ridges."""
    return 1 - np.abs(noise(p + 0.03 * np.stack([noise(p, 1.5, seed + 1), noise(p, 1.5, seed + 2), noise(p, 1.5, seed + 3)], -1), scale, seed))

def static_man():
    b = Body(1.18, (0, 2.38, 0.12), (0.24, 1.95), 0.62, 0.66, (0.085, 1.18), 0.6, 0.58, 1.15)
    s = b.s
    s.tower([(1.02, 0.165, 0.115, 0), (1.12, 0.17, 0.12, 0), (1.32, 0.135, 0.1, 0), (1.45, 0.137, 0.1, 0), (1.72, 0.19, 0.125, 0), (1.86, 0.215, 0.12, 0), (1.95, 0.2, 0.095, -0.01), (2.0, 0.09, 0.07, -0.01)], 0.04)
    s.bone(V(0, 1.96, 0.0), V(0, 2.08, 0.03), 0.062, 0.055, 0.03)  # a collar with no neck in it
    for q, R, S, E, W in b.arms:
        s.lump(S + V(-0.03 * q, 0.012, 0), V(1, -0.25 * q, 0), 0.1, 0.07, 0.062, k=0.035)
        s.bone(S, E, 0.066, 0.05, 0.025); s.bone(E, W + (E - W) * 0.06, 0.051, 0.044, 0.015)
        s.bone(W + (E - W) * 0.09, W + (E - W) * 0.025, 0.033, 0.034, 0.004)  # a shirt cuff
    for q, H, K, A in b.legs:
        s.bone(H - V(0, 0.02, 0), K, 0.083, 0.062, 0.03); s.bone(K, A + V(0, 0.09, -0.005), 0.062, 0.058, 0.015)
        s.lump(A + V(0.012 * q, 0.045, 0.075), V(0.12 * q, -0.05, 1), 0.17, 0.052, 0.043, k=0.012, side=V(1, 0, 0))
        s.lump(A + V(0.004 * q, 0.05, -0.02), V(0, 0, 1), 0.075, 0.046, 0.05, k=0.015)
        s.blend(lambda x, y, z: y + 0 * x + 0 * z, A + V(-0.12, -0.05, -0.15), A + V(0.12, 0.0, 0.3), 0.003, cut=True)
    def rise(p):
        bent = np.min([np.abs(along(p, a, e)[1] * np.linalg.norm(e - a) - np.linalg.norm(e - a)) + 9 * (along(p, a, e)[0] > 0.12) for a, e in [(S, E) for _, _, S, E, _ in b.arms] + [(H, K) for _, H, K, _ in b.legs]], 0)
        hands = np.min([np.linalg.norm(p - W - R @ V(0, -0.2, 0), axis=1) for _, R, _, _, W in b.arms], 0)
        much = (0.006 + 0.008 * np.exp(-(bent / 0.13) ** 2)) * smooth(0.2, 0.26, hands) * smooth(0.1, 0.16, p[:, 1])
        return much * (creases(p * [1, 1.5, 1], 1.5, 40) - 0.4) + 0.4 * much * (creases(p * [1, 2, 1], 3.2, 45) - 0.4)
    s.push(rise)
    b.fingers(1.0, 1.0)
    # How the front of a jacket goes: the edge of the opening, the lapel beside it, a tie down the middle.
    edge = lambda y: np.interp(y, [1.42, 2.0], [0.004, 0.085])
    def front(p):
        x, y, z = p.T
        ax = np.abs(x)
        on = smooth(0.0, 0.03, z) * (y > 1.0) * smooth(0.235, 0.215, ax)
        v = edge(y)
        lapel = on * smooth(-0.003, 0.0, ax - v) * smooth(0.0, -0.003, ax - v - np.interp(y, [1.42, 1.80, 1.815, 1.86, 2.0], [0.0, 0.085, 0.062, 0.075, 0.06])) * (y > 1.42) * (y < 2.0)
        shirt = on * smooth(0.002, -0.002, ax - v) * (y > 1.42)
        tie = shirt * smooth(0.002, -0.002, ax - np.interp(y, [1.42, 1.90, 1.93, 1.99], [0.036, 0.022, 0.017, 0.028]))
        return on, lapel, shirt, tie
    def cloth(p):
        x, y, z = p.T
        on, lapel, shirt, tie = front(p)
        hem = np.exp(-((y - 1.055) / 0.004) ** 2)
        shut = on * np.exp(-((x - 0.012) / 0.003) ** 2) * (y < 1.42) * (y > 1.0)
        pocket = on * (np.abs(np.abs(x) - 0.1) < 0.055) * (np.exp(-((y - 1.24) / 0.0035) ** 2) + np.exp(-((y - 1.205) / 0.0035) ** 2))
        button = on * smooth(0.012, 0.009, np.hypot(x - 0.002, np.minimum(np.abs(y - 1.385), np.abs(y - 1.26))))
        seams = np.max([np.exp(-(np.sin(along(p, a, e)[2] / 2 + 0.6) * 0.06 / 0.0025) ** 2) * (along(p, a, e)[0] < 0.1) for a, e in [(S, W) for _, _, S, _, W in b.arms] + [(H, A) for _, H, _, A in b.legs]], 0)
        return 0.0035 * lapel - 0.003 * shirt + 0.006 * tie + 0.0045 * button - 0.0028 * (hem + shut + pocket) - 0.0014 * seams + 0.0005 * noise(p, 40, 13) + 0.0011 * (creases(p, 6, 50) - 0.5) + 0.0006 * shirt * (creases(p, 11, 54) - 0.5)
    def worn(p, n, height):
        x, y, z = p.T
        on, lapel, shirt, tie = front(p)
        hand = np.max([smooth(0.012, 0.0, -((p - W) @ (R @ V(0, -1, 0)))) * (along(p, W, W + R @ V(0, -0.5, 0))[0] < 0.15) for _, R, _, _, W in b.arms], 0)
        cuff = np.max([smooth(-0.075, -0.067, (p - W) @ (R @ V(0, -1, 0))) * (np.linalg.norm(p - W, axis=1) < 0.2) * smooth(0.043, 0.039, along(p, E, W)[0]) for _, R, _, E, W in b.arms], 0) * (1 - hand)
        shoe = smooth(0.105, 0.095, y)
        fleck = noise(p, 30, 21)
        colour = np.tile(tint(0.062, 0.066, 0.078), (len(p), 1)) * (1 + 0.12 * fleck + 0.2 * noise(p, 2, 22))[:, None]
        colour = paint(colour, tint(0.115, 0.118, 0.13), (np.abs(np.sin(np.arctan2(x, z) * 17)) > 0.985) * (y > 1.0) * 0.5)
        colour = paint(colour, tint(0.26, 0.25, 0.23), smooth(0.35, 1.0, n[:, 1]) * smooth(0.0, 1.6, noise(p, 3, 23) + 0.5) * 0.55 + smooth(0.5, 0.05, y) * 0.35 * smooth(-0.5, 1.2, noise(p, 4, 24)))
        linen = paint(np.tile(tint(0.47, 0.45, 0.39), (len(p), 1)), tint(0.25, 0.21, 0.14), smooth(0.0, 1.8, noise(p, 5, 25)))
        colour = paint(colour, linen, np.maximum(shirt, cuff))
        colour = paint(colour, tint(0.028, 0.03, 0.036), tie)
        colour = paint(colour, tint(0.024, 0.02, 0.018), shoe)
        dry = paint(np.tile(tint(0.33, 0.335, 0.34), (len(p), 1)), tint(0.19, 0.18, 0.205), smooth(-0.5, 1.3, noise(p, 7, 26)))
        colour = paint(colour, dry, hand)
        rough = 0.86 - 0.36 * shoe - 0.3 * hand + 0.03 * fleck - 0.28 * tie
        # Where the cloth has given way there is only static. The game puts it where nothing else would be this smooth.
        rip = noise(p, 1.5, 60) + 0.42 * noise(p, 7, 61) + 0.2 * noise(p, 20, 62)
        limit = 1.55 - 0.4 * smooth(0.75, 0.0, y)
        torn = smooth(limit, limit + 0.03, rip) * (1 - hand) * (1 - shoe)
        colour = paint(colour, tint(0.11, 0.105, 0.1), smooth(limit - 0.12, limit, rip) * (1 - hand) * 0.6)
        colour = paint(colour, tint(0, 0, 0), torn)
        return colour, np.clip(rough, 0.2, 0.95) * (1 - torn)
    b.bake(worn, 11000, 1536, cloth)
    b.bones()
    return b, None

def man_inside():
    b = Body(0.98, (0, 2.0, 0.34), (0.27, 1.70), 0.6, 0.62, (0.1, 0.98), 0.5, 0.5, 1.3, tall=0.45, deep=0.12)
    s = b.s
    folds = lambda x, y, z: (lambda a, low: np.minimum(low, 0.75) * (0.03 * np.sin(a * 8 + 1.2 * np.sin(a * 3)) + 0.018 * np.sin(a * 15 + 4 * y)))(np.arctan2(x, z), np.maximum(0, 1.15 - y))
    for q, H, K, A in b.legs:
        s.bone(H + V(0, 0.1, 0), K, 0.075, 0.06, 0.03); s.bone(K, A + V(0, 0.07, 0), 0.06, 0.05, 0.015)
        s.lump(A + V(0.012 * q, 0.04, 0.07), V(0.15 * q, -0.04, 1), 0.165, 0.056, 0.046, k=0.012); s.lump(A + V(0, 0.07, -0.01), V(0, 1, 0), 0.09, 0.055, 0.062, k=0.02)
        s.blend(lambda x, y, z: y + 0 * x + 0 * z, A + V(-0.12, -0.05, -0.15), A + V(0.12, 0.0, 0.3), 0.003, cut=True)
    # The coat: a shell from the waist down, with the legs moving inside it.
    coat = Solid(s.low, s.high, s.step)
    rows = [(0.17, 0.33, 0.245, -0.01), (0.42, 0.3, 0.215, -0.01), (0.75, 0.235, 0.17, 0), (1.0, 0.2, 0.145, 0), (1.2, 0.205, 0.145, 0), (1.5, 0.25, 0.165, -0.01), (1.66, 0.265, 0.16, -0.03), (1.75, 0.2, 0.13, -0.03), (1.82, 0.09, 0.09, 0.0)]
    coat.tower(rows, 0.02, folds)
    inner = Solid(s.low, s.high, s.step)
    inner.tower([(y, w - 0.021, d - 0.021, f) for y, w, d, f in rows if y < 1.02], 0.02, folds)
    x, y, z = coat.axes[0][:, None, None], coat.axes[1][None, :, None], coat.axes[2][None, None, :]
    a = np.arctan2(x, z)
    ragged = 0.24 + 0.09 * np.abs(np.sin(a * 5.5) + np.sin(a * 2.5 + 1)) + 0.05 * np.abs(np.sin(a * 17 + 2)) * np.abs(np.sin(a * 3))
    slit = np.exp(-((np.abs(np.abs(a) - 0.12)) / 0.05) ** 2) * (z > 0)
    ragged = ragged + 0.25 * slit
    coat.d = np.maximum(coat.d, -np.where(y < 1.0, inner.d, 9)); coat.d = np.maximum(coat.d, ragged - y)
    s.d = np.minimum(s.d, coat.d)
    s.lump(V(0, 1.62, -0.1), V(0, 1, 0.35), 0.17, 0.2, 0.1, k=0.06)  # the hump he carries his head on
    for q, R, S, E, W in b.arms:
        s.lump(S + V(-0.04 * q, 0.0, -0.01), V(1, -0.35 * q, 0), 0.105, 0.078, 0.075, k=0.05)
        s.bone(S, E, 0.075, 0.057, 0.03); s.bone(E, W + (E - W) * 0.12, 0.057, 0.06, 0.015)
        s.lump(W + (E - W) * 0.085, R @ V(0, 1, 0), 0.05, 0.043, k=0.004, cut=True)
        s.bone(W + (E - W) * 0.3, W, 0.03, 0.026, 0.004)
    # The collar stands up round a bent neck.
    for r, y0, high in ((0.115, 1.76, 0.12), (0.125, 1.75, 0.1)):
        def collar(x, y, z, r=r, y0=y0, high=high):
            a = np.arctan2(x, z - 0.02)
            ring = np.hypot(x * 0.92, z - 0.02) - r - (y - y0) * 0.32
            top = y0 + high * (0.75 + 0.35 * np.cos(a)) + 0.012 * np.sin(a * 5) * -1
            return np.maximum(np.maximum(np.abs(ring) - 0.0085, y - top), np.maximum(y0 - 0.05 - y, 0.32 - np.abs(a)))
        s.blend(collar, V(-0.24, y0 - 0.05, -0.2), V(0.24, y0 + 0.2, 0.26), 0.012)
    throat = curve([V(0, 1.68, -0.02), V(0, 1.80, 0.06), V(0, 1.86, 0.17), V(0, 1.90, 0.27)], 9)
    for p, q in zip(throat, throat[1:]): s.bone(p, q, 0.06, 0.056, 0.02)
    for side in SIDES:
        cord = throat + V(0.036 * side, 0.006, 0.02)
        for p, q in zip(cord, cord[1:]): s.bone(p, q, 0.022, 0.02, 0.01)
    # A hat that was a good one once.
    crown = V(0, 2.150, 0.325)
    def hat(x, y, z):
        z = z - crown[2]; y = y - crown[1] + 0.16 * z
        a, r = np.arctan2(x, z), np.hypot(x * 1.09, z)
        t = np.clip(y / 0.17, 0, 1)
        dent = 0.045 * np.exp(-(x / 0.035) ** 2) * smooth(0.13, -0.08, z) + 0.02 * np.exp(-((np.abs(x) - 0.075) / 0.03) ** 2 - ((z - 0.09) / 0.05) ** 2)
        top = -smin(0.173 - 0.028 * t + 0.004 * np.sin(a * 3) - r, 0.175 - dent + 0.02 * np.sin(a + 1) - y, 0.03)
        brim = np.maximum(np.abs(y + 0.35 * np.maximum(r - 0.15, 0) ** 1.4 - 0.016 * np.sin(a * 2 + 0.6) * smooth(0.14, 0.27, r) - 0.008 * np.sin(a * 5 + 2) * smooth(0.18, 0.27, r)) - 0.009, r - 0.268 - 0.012 * np.sin(a * 3 + 1) - 0.004 * np.sin(a * 13)) * 0.8
        return smin(np.maximum(top, -0.012 - y), brim, 0.012)
    s.blend(hat, crown + V(-0.31, -0.13, -0.31), crown + V(0.31, 0.26, 0.31), 0.002)
    s.pieces = 0.05
    onhat = lambda p: smooth(2.02, 2.04, p[:, 1])
    def rise(p):
        hands = np.min([np.linalg.norm(p - W - R @ V(0, -0.22, 0), axis=1) for _, R, _, _, W in b.arms], 0)
        neck = along(p, throat[2], throat[-1])[0]
        much = (0.02 - 0.015 * onhat(p)) * smooth(0.27, 0.33, hands) * smooth(0.07, 0.11, neck) * smooth(0.1, 0.16, p[:, 1])
        return much * (creases(p * [1, 1.2, 1], 1.4, 40) - 0.4) + 0.4 * much * (creases(p * [1, 1.8, 1], 3.0, 45) - 0.4)
    s.push(rise)
    b.fingers(1.0, 1.12)
    skinned = lambda p: np.maximum(np.max([smooth(0.13, 0.11, -((p - W) @ (R @ V(0, -1, 0)))) * (along(p, W, W + R @ V(0, -0.5, 0))[0] < 0.17) * np.maximum(smooth(0.037, 0.033, along(p, E, W)[0]), (p - W) @ (R @ V(0, -1, 0)) > 0) for _, R, _, E, W in b.arms], 0),
                                   smooth(0.078, 0.07, np.min([along(p, u, v)[0] for u, v in zip(throat, throat[1:])], 0)) * smooth(0.0, 0.03, p[:, 2]) * (p[:, 1] > 1.74))
    def cloth(p):
        x, y, z = p.T
        bare = skinned(p)
        on = smooth(0.0, 0.03, z) * (1 - bare) * (y > 0.3) * (y < 1.8)
        lap = on * np.exp(-((x - 0.03 - 0.02 * np.sin(y * 3)) / 0.0035) ** 2)
        lapel = on * (y > 1.32) * smooth(0.0, -0.004, np.abs(x) - np.interp(y, [1.32, 1.62, 1.635, 1.72], [0.02, 0.135, 0.105, 0.12])) * smooth(-0.004, 0.0, np.abs(x) - np.interp(y, [1.32, 1.8], [0.0, 0.06]))
        button = on * np.max([smooth(0.0165, 0.013, np.hypot(np.abs(x - 0.0) - 0.055, y - h)) for h in (1.24, 1.04, 0.84)], 0)
        pocket = on * (np.abs(np.abs(x) - 0.13) < 0.06) * np.exp(-((y - 0.98 + 0.3 * np.abs(x)) / 0.004) ** 2)
        band = np.exp(-((y - 2.178 + 0.16 * (z - 0.325)) / 0.017) ** 4) * onhat(p) * (np.hypot(x * 1.09, z - 0.325) < 0.18)
        veins = 0.0016 * np.exp(-np.abs(noise(p, 5, 6)) * 9) - 0.0012 * ridges(p, 16, 2)
        return (0.006 * lapel - 0.005 * lap + 0.007 * button - 0.0045 * pocket + 0.004 * band + 0.0006 * noise(p, 38, 13) + 0.003 * (creases(p * [1, 0.7, 1], 5, 50) - 0.5)) * (1 - bare) + veins * bare
    def worn(p, n, height):
        x, y, z = p.T
        bare = skinned(p)
        fleck = noise(p, 30, 21)
        colour = np.tile(tint(0.072, 0.062, 0.058), (len(p), 1)) * (1 + 0.14 * fleck + 0.25 * noise(p, 2, 22))[:, None]
        colour = paint(colour, tint(0.155, 0.13, 0.10), smooth(0.4, 1.0, n[:, 1]) * 0.45 + smooth(0.75, 0.2, y) * 0.75 * smooth(-0.8, 1.0, noise(p, 3, 24)))
        colour = paint(colour, tint(0.11, 0.115, 0.075), smooth(0.8, 2.0, noise(p, 4, 27)) * 0.5)
        colour = paint(colour, tint(0.02, 0.018, 0.018), smooth(1.0, 2.0, noise(p * [1, 0.4, 1], 5, 28)) * 0.6)
        boot = smooth(0.13, 0.11, y)
        colour = paint(colour, tint(0.045, 0.034, 0.026), boot)
        colour = paint(colour, tint(0.05, 0.044, 0.04) * 1.0, onhat(p) * 0.75)
        flesh = paint(np.tile(tint(0.47, 0.42, 0.37), (len(p), 1)), tint(0.27, 0.22, 0.23), smooth(-0.6, 1.3, noise(p, 6, 26)))
        flesh = paint(flesh, tint(0.36, 0.22, 0.2), smooth(0.6, 1.8, noise(p, 14, 29)) * 0.5)
        far = np.max([smooth(0.15, 0.55, (p - W) @ (R @ V(0, -1, 0))) * (np.linalg.norm(p - W, axis=1) < 0.7) for _, R, _, _, W in b.arms], 0)
        flesh = paint(flesh, tint(0.10, 0.075, 0.07), far * 0.8)
        colour = paint(colour, flesh, bare)
        return colour, np.clip(0.9 - 0.36 * bare - 0.25 * boot + 0.03 * fleck, 0.2, 0.95)
    b.bake(worn, 13000, 1536, cloth)
    def skirt(p, pull, name):
        # The coat goes with the chest, and lower down a little with whichever leg pushes it.
        low = smooth(1.05, 0.5, p[:, 1])
        r = np.hypot(p[:, 0] / 1.3, p[:, 2])
        shell = smooth(-0.045, -0.02, r - np.interp(p[:, 1], [0.17, 0.42, 0.75, 1.0], [0.245, 0.215, 0.17, 0.12])) * (p[:, 1] < 1.0) * (p[:, 1] > 0.2)
        arms = pull[:, 4:10].sum(1) / pull.sum(1) > 0.5
        shell = np.where(arms, 0, shell)[:, None]
        to = np.zeros_like(pull)
        left = smooth(-0.12, 0.12, p[:, 0])
        to[:, 1] = 1 - 0.45 * low; to[:, name.index('thighL')] = 0.45 * low * left; to[:, name.index('thighR')] = 0.45 * low * (1 - left)
        return pull / pull.sum(1, keepdims=True) * (1 - shell) + to * shell
    b.bones(skirt, lambda p: np.maximum(onhat(p), smooth(0.08, 0.28, p[:, 2]) * smooth(1.76, 1.82, p[:, 1]) * smooth(0.09, 0.075, np.abs(p[:, 0]))))
    face = FACES['inside']().bake(dead)
    return b, (face, 0.44, dead)

def greasepaint(face, p, q, n, height, shade):
    """White paint, cracked and sweated off, over the same dead skin."""
    x, y, z = q.T
    skin, rough = dead(face, p, q, n, height, shade)
    front = smooth(-1.5, 1.5, z) * smooth(-17.5, -14.5, y) * smooth(10.5, 8.5, y + 0.08 * x ** 2)
    crack = ridges(p + 0.03 * np.stack([noise(p, 3, 8), noise(p, 3, 9), noise(p, 3, 10)], -1), 3.4, 70) ** 3
    gone = smooth(1.1, 1.7, noise(p, 2.2, 71) + 0.5 * noise(p, 11, 72) + 0.9 * crack + 0.5 * np.clip(-height / 0.006, 0, 1))
    white = np.tile(tint(0.66, 0.635, 0.57), (len(p), 1)) * (0.93 + 0.07 * noise(p, 8, 73))[:, None]
    colour = paint(skin, white, front * (1 - 0.85 * gone) * 0.95)
    # A blue-black point above and below each eye, run at the edges; a smile that goes up past the cheekbones.
    run = 0.14 * noise(p, 7, 74)
    for q0 in SIDES:
        d = np.abs(x - 3.2 * q0) / 1.75 + np.abs(y - 0.35) / np.where(y > 0.35, 4.4, 4.0)
        colour = paint(colour, tint(0.035, 0.05, 0.085), smooth(1.04, 0.94, d + run) * front * (1 - 0.6 * gone))
    curl = np.abs(x) - 4.4
    line = face.mid + face.o['smile'] * 1.3 * (np.abs(x) / face.o['wide']) ** 2.1
    lips = smooth(1.25, 1.05, face.edge(q) + run * 2)
    tail = smooth(0.12, -0.12, np.abs(y - line - 0.35) - 0.95 * smooth(3.6, 0.0, curl)) * smooth(-0.3, 0.2, curl) * smooth(3.7, 3.4, curl)
    red = np.maximum(lips, tail) * front
    colour = paint(colour, tint(0.40, 0.06, 0.05), red * (1 - 0.5 * gone))
    nose = smooth(0.12, -0.05, np.linalg.norm(p - c(0, -3.7, 12.0), axis=1) - 2.0 * CM)
    colour = paint(colour, tint(0.42, 0.035, 0.03), nose)
    colour = paint(colour, tint(0.30, 0.10, 0.09), np.max([smooth(1.5, 1.28, np.linalg.norm((p - at) * np.array([0.8, 1, 0.6]), axis=1) / CM) for at, _, _ in face.eyes], 0) * 0.8)
    colour = colour * (1 - 0.6 * crack * front * (1 - nose))[:, None]
    rough = rough * (1 - front) + front * (0.52 + 0.1 * noise(p, 8, 73)) + 0.08 * red
    return colour, rough * (1 - nose) + 0.22 * nose

def clown():
    b = Body(1.12, (0, 2.30, 0.1), (0.27, 1.86), 0.6, 0.62, (0.13, 1.1), 0.55, 0.53, 1.35)
    s = b.s
    puff = lambda x, y, z: (lambda a: 0.012 * np.sin(a * 12 + 2 * np.sin(a * 3)) * (0.4 + 0.6 * np.abs(np.sin(y * 9))))(np.arctan2(x, z))
    s.tower([(0.86, 0.23, 0.17, 0), (1.0, 0.31, 0.235, 0.01), (1.16, 0.335, 0.255, 0.02), (1.3, 0.315, 0.24, 0.02), (1.54, 0.25, 0.185, 0), (1.78, 0.27, 0.175, -0.01), (1.92, 0.21, 0.13, -0.01), (1.98, 0.09, 0.08, 0)], 0.04, puff)
    for q, R, S, E, W in b.arms:
        s.lump(S + V(-0.01 * q, -0.01, 0), R @ V(0, 1, 0), 0.14, 0.115, 0.11, k=0.05)
        s.bone(S, E, 0.105, 0.085, 0.04); s.bone(E, W + (E - W) * 0.16, 0.087, 0.095, 0.03); s.bone(W + (E - W) * 0.16, W + (E - W) * 0.07, 0.085, 0.036, 0.02)
        # A frill at the wrist.
        def frill(x, y, z, R=R, W=W):
            d = [x - W[0], y - W[1], z - W[2]]
            u, v, w = (sum(a * r for a, r in zip(d, R[:, k])) for k in range(3))
            r, a = np.hypot(u, w), np.arctan2(u, w)
            return np.maximum(np.abs(v - 0.03 + (r - 0.03) * 0.7 + 0.014 * np.sin(a * 9) * r / 0.09) - 0.0065, np.maximum(r - 0.105 - 0.006 * np.sin(a * 9 + 1), 0.02 - r)) * 0.75
        s.blend(frill, W - 0.14, W + 0.14, 0.006)
    for q, H, K, A in b.legs:
        s.bone(H - V(0, 0.02, 0), K, 0.15, 0.125, 0.05); s.bone(K, A + V(0, 0.2, 0), 0.125, 0.12, 0.03); s.bone(A + V(0, 0.2, 0), A + V(0, 0.1, 0), 0.11, 0.05, 0.02)
        s.lump(A + V(0.02 * q, 0.075, 0.27), V(0.1 * q, -0.05, 1), 0.17, 0.115, 0.078, k=0.03); s.lump(A + V(0, 0.07, 0.05), V(0.05 * q, 0.1, 1), 0.2, 0.078, 0.075, k=0.03)
        s.lump(A + V(0, 0.1, -0.01), V(0, 1, 0), 0.07, 0.065, 0.07, k=0.02)
        s.blend(lambda x, y, z: y + 0 * x + 0 * z, A + V(-0.2, -0.05, -0.2), A + V(0.2, 0.0, 0.5), 0.003, cut=True)
    def rise(p):
        hands = np.min([np.linalg.norm(p - W - R @ V(0, -0.2, 0), axis=1) for _, R, _, _, W in b.arms], 0)
        much = 0.016 * smooth(0.24, 0.3, hands) * smooth(0.16, 0.24, p[:, 1]) * smooth(1.96, 1.9, p[:, 1])
        return much * (creases(p * [1, 0.8, 1], 1.3, 40) - 0.45) + 0.35 * much * (creases(p, 3.4, 45) - 0.4)
    s.push(rise)
    pompoms = [V(0, y, z) for y, z in ((1.74, 0.175), (1.48, 0.2), (1.22, 0.285))]
    for at in pompoms: s.lump(at, V(0, 0, 1), 0.045, 0.05, k=0.008)
    # A ruff in three layers of pleats.
    for y0, wide, many, up in ((1.945, 0.315, 15, 0.16), (1.975, 0.285, 13, 0.3), (2.0, 0.24, 11, 0.5)):
        def ruff(x, y, z, y0=y0, wide=wide, many=many, up=up):
            r, a = np.hypot(x, z - 0.01), np.arctan2(x, z - 0.01)
            sheet = np.abs(y - y0 - up * np.maximum(r - 0.1, 0) + 0.9 * np.maximum(r - 0.22, 0) ** 2 * 4 - 0.036 * np.sin(a * many) * smooth(0.06, 0.26, r)) * 0.62 - 0.0062
            return np.maximum(sheet, r - wide - 0.012 * np.sin(a * many * 2))
        s.blend(ruff, V(-0.34, y0 - 0.06, -0.34), V(0.34, y0 + 0.16, 0.35), 0.006)
    s.bone(V(0, 1.9, 0), V(0, 2.2, 0.05), 0.062, 0.056, 0.01)
    for q in SIDES: s.bone(V(0.035 * q, 1.93, 0.03), V(0.042 * q, 2.2, 0.06), 0.02, 0.02, 0.01)
    for y in np.arange(2.03, 2.2, 0.028): s.lump(V(0, y, 0.05 + (y - 1.9) * 0.15), V(0, 1, 0), 0.011, 0.03, 0.016, k=0.01)
    b.fingers(1.45, 0.82, nails=False)
    limbs = [(S, E, W) for _, _, S, E, W in b.arms] + [(H, K, A) for _, H, K, A in b.legs]
    reach = lambda p: np.max([(p - W) @ (R @ V(0, -1, 0)) - 9 * (np.linalg.norm(p - W, axis=1) > 0.6) for _, R, _, _, W in b.arms], 0)
    def parts(p):
        x, y, z = p.T
        far = reach(p)
        lace = np.maximum(smooth(1.9, 1.92, y) * smooth(0.075, 0.09, np.hypot(x, z - 0.03)) * smooth(0.36, 0.33, np.abs(x)), np.max([smooth(-0.072, -0.065, (p - W) @ (R @ V(0, -1, 0))) * smooth(0.04, 0.046, along(p, E, W)[0]) * (np.abs((p - W) @ (R @ V(0, -1, 0))) < 0.075) for _, R, _, E, W in b.arms], 0))
        glove = smooth(-0.03, -0.02, far) * (1 - lace)
        neck = smooth(0.09, 0.075, np.hypot(x, z - 0.03)) * smooth(1.97, 1.99, y)
        shoe = smooth(0.165, 0.155, y)
        fluff = np.max([smooth(0.062, 0.055, np.linalg.norm(p - at, axis=1)) for at in pompoms], 0)
        return lace * (1 - neck), glove, neck, shoe, fluff
    def cloth(p):
        x, y, z = p.T
        lace, glove, neck, shoe, fluff = parts(p)
        silk = np.clip(1 - lace - glove - neck - shoe - fluff, 0, 1)
        darts = glove * np.max([np.exp(-(((p - W) @ (R @ V(1, 0, 0)) - o * 0.03) / 0.0035) ** 2) * smooth(0.0, 0.01, (p - W) @ (R @ V(0, 0, 1))) * (np.abs((p - W) @ (R @ V(0, -1, 0)) - 0.08) < 0.05) for _, R, _, _, W in b.arms for o in (-1, 0, 1)], 0)
        sole = shoe * (np.exp(-((y - 0.028) / 0.004) ** 2))
        laces = shoe * np.max([np.exp(-((z - A[2] - 0.06 - 0.035 * k) / 0.006) ** 2) * (np.abs(x - A[0]) < 0.045) * smooth(0.09, 0.11, y) for _, _, _, A in b.legs for k in range(4)], 0)
        return silk * (0.0022 * (creases(p, 5, 50) - 0.5) + 0.0003 * noise(p, 45, 13)) + fluff * 0.006 * noise(p, 22, 14) + lace * 0.0012 * noise(p, 14, 15) + glove * 0.0012 * (creases(p, 9, 51) - 0.5) + 0.003 * darts - 0.004 * sole + 0.005 * laces - neck * 0.002 * ridges(p, 9, 2) + shoe * 0.0012 * (creases(p, 7, 52) - 0.5)
    def worn(p, n, height):
        x, y, z = p.T
        lace, glove, neck, shoe, fluff = parts(p)
        # Diamonds, round the body and round each limb.
        round_, up = np.arctan2(x, z) * 0.285, y
        for S, E, W in limbs:
            for a, e in ((S, E), (E, W)):
                d, t, turn = along(p, a, e)
                own = (d < 0.15) & (t > -0.02) & (t < 1.05) & ((np.abs(S[0]) < 0.2) & (y < 0.98) | (np.abs(S[0]) > 0.2) & (np.abs(x) > 0.3))
                round_ = np.where(own, turn * 0.115, round_)
        wx, wy = round_ + 0.006 * noise(p, 4, 30), up + 0.006 * noise(p, 4, 31)
        i, j = np.floor(wx / 0.12 + wy / 0.2), np.floor(wx / 0.12 - wy / 0.2)
        which = ((i + j) % 2).astype(int)[:, None]
        other = ((i // 1 + 2 * j) % 3).astype(int)
        dark = np.where((other == 0)[:, None], tint(0.21, 0.028, 0.034), np.where((other == 1)[:, None], tint(0.05, 0.105, 0.12), tint(0.24, 0.15, 0.03)))
        colour = np.where(which == 1, dark, tint(0.42, 0.37, 0.27))
        seam = np.minimum(np.abs((wx / 0.12 + wy / 0.2) % 1 - 0.5), np.abs((wx / 0.12 - wy / 0.2) % 1 - 0.5))
        colour = colour * (1 - 0.45 * smooth(0.47, 0.495, 0.5 - 0 + 0 * seam - np.minimum(np.abs((wx / 0.12 + wy / 0.2 + 0.5) % 1 - 0.5), np.abs((wx / 0.12 - wy / 0.2 + 0.5) % 1 - 0.5))))[:, None]
        colour = paint(colour, tint(0.40, 0.375, 0.31), lace); colour = paint(colour, tint(0.45, 0.43, 0.37), glove)
        colour = paint(colour, tint(0.30, 0.03, 0.03), fluff); colour = paint(colour, tint(0.24, 0.032, 0.026), shoe)
        colour = paint(colour, tint(0.05, 0.04, 0.035), shoe * smooth(0.034, 0.024, y))
        flesh = paint(np.tile(tint(0.44, 0.39, 0.34), (len(p), 1)), tint(0.27, 0.2, 0.21), smooth(-0.6, 1.3, noise(p, 6, 26)))
        colour = paint(colour, flesh, neck)
        # Years of parties: stains, damp at the hems, dirt in the pleats.
        dirt = smooth(0.2, 1.9, noise(p, 2.6, 23) + 0.5 * noise(p, 9, 24))
        colour = paint(colour, colour * tint(0.42, 0.33, 0.22), dirt * 0.8)
        colour = paint(colour, tint(0.07, 0.055, 0.04), smooth(0.5, 0.12, y) * smooth(-0.9, 1.1, noise(p, 3.4, 25)) * 0.65 + glove * smooth(0.05, 0.4, reach(p)) * 0.55)
        colour = colour * (0.94 + 0.06 * noise(p, 30, 21))[:, None]
        rough = 0.55 + 0.25 * dirt + 0.3 * lace + 0.25 * glove - 0.3 * shoe + 0.35 * fluff - 0.05 * neck + 0.04 * noise(p, 12, 22)
        return colour, np.clip(rough, 0.18, 0.95)
    b.bake(worn, 15000, 1536, cloth)
    b.bones(None, lambda p: smooth(1.99, 2.2, p[:, 1]) * smooth(0.1, 0.085, np.hypot(p[:, 0], p[:, 2] - 0.04)))
    def nose(face): face.s.lump(c(0, -3.7, 12.0), V(0, 0, 1), 2.0 * CM, 2.0 * CM, k=0.1 * CM)
    face = Face(gaunt=0.5, gape=4.4, wide=4.6, smile=2.0, nose=0.2, brow=0.9, open_eyes=1.3, lip=0.75, more=nose).bake(greasepaint)
    return b, (face, 0.46, greasepaint)

def hair(who, face, horn, size, at):
    if who == 'watching':
        FRIZZ = [(0.05, 0.012, 0.006), (0.30, 0.075, 0.02), (0.36, 0.11, 0.03)]
        for q in SIDES:
            for _ in range(620 // QUICK):
                a, r = rng.uniform(0, 2 * np.pi), rng.uniform(0, 1) ** 0.5
                root = face.s.onto(c(7.6 * q, 2.6 + 3.6 * r * np.sin(a), -2.6 + 4.2 * r * np.cos(a))[None])[0]
                way = unit(V(q * 1.0, 0.25 + 0.5 * r * np.sin(a), 0.55 * r * np.cos(a)) + rng.normal(0, 0.28, 3))
                strand(horn, face, size, at, root, way, rng.uniform(0.10, 0.2), 1.0, FRIZZ, 0.0032, 5)
    else:
        LANK = [(0.02, 0.017, 0.015), (0.035, 0.03, 0.026), (0.06, 0.052, 0.045)]
        for _ in range(230 // QUICK):
            a = rng.uniform(1.15, 2 * np.pi - 1.15)
            root = face.s.onto(c(6.4 * np.sin(a), 5.2 + rng.uniform(-1.2, 1.4), -1.4 + 7.6 * np.cos(a))[None])[0]
            strand(horn, face, size, at, root, V(np.sin(a), -0.15, np.cos(a) * 0.8) + rng.normal(0, 0.12, 3), rng.uniform(0.16, 0.42), 0.08, LANK, 0.0034, 6)

def guest():
    """Everyone at the party has the same head on, made of paper and paste."""
    b = Body(0.92, (0, 1.42, 0.02), (0.165, 1.34), 0.29, 0.27, (0.085, 0.86), 0.42, 0.38, 0.8, tall=0.72, deep=-0.14)
    s = b.s
    s.tower([(0.78, 0.15, 0.11, 0), (0.92, 0.158, 0.118, 0), (1.06, 0.135, 0.1, 0.0), (1.24, 0.155, 0.112, 0), (1.34, 0.14, 0.09, 0), (1.42, 0.06, 0.055, 0)], 0.03)
    for q, R, S, E, W in b.arms:
        s.bone(S + V(-0.02 * q, 0, 0), E, 0.056, 0.047, 0.03); s.bone(E, W + (E - W) * 0.05, 0.047, 0.042, 0.015)
    for q, H, K, A in b.legs:
        s.bone(H - V(0, 0.02, 0), K, 0.082, 0.062, 0.03); s.bone(K, A + V(0, 0.07, 0), 0.062, 0.055, 0.015)
        s.lump(A + V(0.01 * q, 0.035, 0.05), V(0.12 * q, -0.03, 1), 0.125, 0.045, 0.038, k=0.012, side=V(1, 0, 0)); s.lump(A + V(0, 0.05, -0.01), V(0, 1, 0), 0.05, 0.042, 0.05, k=0.015)
        s.blend(lambda x, y, z: y + 0 * x + 0 * z, A + V(-0.12, -0.05, -0.12), A + V(0.12, 0.0, 0.2), 0.003, cut=True)
    s.push(lambda p: (0.004 + 0.006 * smooth(0.95, 0.6, p[:, 1])) * (creases(p * [1, 1.4, 1], 2.0, 40) - 0.4) * smooth(1.40, 1.36, p[:, 1]) * smooth(0.06, 0.1, p[:, 1]))
    b.fingers(1.35, 0.72, nails=False)
    m = V(0, 1.585, 0.02)  # the head
    s.lump(m, V(0, 1, 0), 0.185, 0.162, 0.158, k=0.012); s.lump(m + V(0, -0.07, 0.03), V(0, 0, 1), 0.125, 0.135, 0.095, k=0.05)
    s.lump(m + V(0, -0.01, 0.165), V(0, 0, 1), 0.03, 0.028, k=0.02)
    for q in SIDES:
        s.lump(m + V(0.082 * q, -0.035, 0.12), V(0.4 * q, 0, 1), 0.035, 0.05, k=0.04)
        s.lump(m + V(0.155 * q, 0.0, 0.0), V(0, 1, 0), 0.04, 0.02, 0.03, k=0.012)
        s.lump(m + V(0.06 * q, 0.04, 0.165), V(0.25 * q, 0, 1), 0.05, 0.024, 0.032, k=0.006, cut=True, side=V(1, 0, 0))
    grin = s.onto(np.array([m + V(0.1 * np.sin(a), -0.075 + 0.045 * (1 - np.cos(a)) * 1.6, 0.17) for a in np.linspace(-1.1, 1.1, 13)]))
    for u, v in zip(grin, grin[1:]): s.bone(u, v, 0.0085, 0.0085, 0.006, cut=True)
    s.bone(m + V(0.03, 0.15, -0.01), m + V(0.07, 0.38, -0.03), 0.095, 0.004, 0.004)  # and a party hat
    face = lambda p: smooth(1.405, 1.415, p[:, 1])
    cone = lambda p: smooth(0.0, 0.004, (p - m - V(0.03, 0.155, -0.01)) @ unit(V(0.04, 0.23, -0.02))) * face(p)
    def cloth(p):
        x, y, z = p.T
        up = face(p)
        paper = 0.0012 * noise(p, 9, 13) + 0.0014 * smooth(0.0, 0.25, noise(p * [1, 1.6, 1], 6, 14)) - 0.0022 * ridges(p, 7, 70) ** 2
        belt = np.exp(-((y - 0.93) / 0.016) ** 4)
        placket = np.exp(-(x / 0.0025) ** 2) * (z > 0) * (y > 0.94)
        return up * paper + (1 - up) * (0.0022 * (creases(p, 7, 50) - 0.5) + 0.0004 * noise(p, 45, 12) + 0.002 * belt - 0.002 * placket)
    def worn(p, n, height):
        x, y, z = p.T
        up, hat = face(p), cone(p)
        d = p - m
        hand = np.max([smooth(0.0, 0.006, (p - W) @ (R @ V(0, -1, 0))) * (along(p, W, W + R @ V(0, -0.4, 0))[0] < 0.1) for _, R, _, _, W in b.arms], 0)
        colour = np.tile(tint(0.30, 0.285, 0.27), (len(p), 1)) * (1 + 0.1 * noise(p, 3, 22))[:, None]
        stripe = np.sin(np.arctan2(x, z) * 0.14 * 230) > 0.55
        colour = paint(colour, tint(0.42, 0.40, 0.36), stripe * (y > 0.94) * 0.6)
        colour = paint(colour, tint(0.09, 0.088, 0.095), smooth(0.945, 0.935, y) * (np.min([along(p, E, W)[0] for _, _, _, E, W in b.arms], 0) > 0.07))
        colour = paint(colour, tint(0.03, 0.026, 0.024), smooth(0.09, 0.08, y))
        colour = paint(colour, tint(0.46, 0.33, 0.25), hand)
        crack = ridges(p, 7, 70) ** 2
        paper = np.tile(tint(0.58, 0.52, 0.41), (len(p), 1)) * (0.9 + 0.1 * noise(p, 5, 73))[:, None]
        rosy = np.max([smooth(0.05, 0.02, np.linalg.norm(d - V(0.085 * q, -0.04, 0.14), axis=1)) for q in SIDES], 0)
        paper = paint(paper, tint(0.42, 0.13, 0.10), rosy * 0.75)
        eye = np.min([np.hypot((np.abs(d[:, 0]) - 0.06) / 0.03, (d[:, 1] - 0.042) / 0.036)], 0)
        paper = paint(paper, tint(0.05, 0.04, 0.035), smooth(1.35, 1.2, eye) * (d[:, 2] > 0.05))
        paper = paint(paper, tint(0.004, 0.003, 0.003), smooth(0.95, 0.8, eye) * (d[:, 2] > 0.05))
        lips = np.min([along(p, u, v)[0] for u, v in zip(grin, grin[1:])], 0)
        paper = paint(paper, tint(0.24, 0.05, 0.045), smooth(0.022, 0.017, lips + 0.002 * noise(p, 12, 74)))
        paper = paint(paper, tint(0.02, 0.012, 0.011), smooth(0.009, 0.006, lips))
        brow = smooth(0.0065, 0.0045, np.abs(d[:, 1] - 0.105 + 3.2 * (np.abs(d[:, 0]) - 0.062) ** 2 * 3)) * (np.abs(np.abs(d[:, 0]) - 0.062) < 0.034) * (d[:, 2] > 0)
        hair = smooth(0.0, 0.006, d[:, 1] - 0.115 + 1.1 * np.maximum(-d[:, 2] + 0.05, 0) ** 1 - 0.012 * np.abs(np.sin(np.arctan2(d[:, 0], d[:, 2]) * 7))) * (1 - hat)
        paper = paint(paper, tint(0.05, 0.033, 0.024), np.maximum(brow, hair))
        paper = paint(paper, paper * tint(0.45, 0.36, 0.25), smooth(0.2, 1.8, noise(p, 4, 75)) * 0.7 + 0.7 * crack)
        ring = ((d[:, 1] * 9 + np.arctan2(d[:, 0] - 0.05, d[:, 2] + 0.02) / 6.283) % 1)[:, None]
        paper = paint(paper, np.where(ring < 0.5, tint(0.30, 0.055, 0.05), tint(0.42, 0.33, 0.14)), hat)
        colour = paint(colour, paper, up)
        return colour, np.clip(0.85 - 0.25 * up * (1 - hat) - 0.35 * smooth(0.09, 0.08, y) - 0.25 * hand + 0.15 * crack * up, 0.2, 0.95)
    b.bake(worn, 7500, 1024, cloth)
    b.bones(None, face)
    return b, None

PEOPLE = dict(static=static_man, inside=man_inside, watching=clown, guest=guest)
FACES = dict(
    static=lambda: Face(gaunt=1.5, gape=5.2, wide=3.0, smile=0.3, brow=1.1, open_eyes=1.25, lip=0.5),
    inside=lambda: Face(neck=((0, -8.4, -5.2), (1.9, -8.6, -3.2)), gaunt=1.65, gape=4.4, wide=4.7, smile=1.25, nose=0.5, brow=1.15, open_eyes=1.12, lip=0.34),
    watching=lambda: Face(gaunt=0.5, gape=4.4, wide=4.6, smile=2.0, nose=0.2, brow=0.9, open_eyes=1.3, lip=0.75),
)

def make(who):
    b, head = PEOPLE[who]()
    # The guests are in the clown's story.
    out, name = (OUT / 'watching', 'guest') if who == 'guest' else (OUT / who, 'suit')
    b.save(out, name)
    skins, extra, horn = [(name, b.skin)], [], b.horn
    if head:
        face, size, _ = head
        at = b.head + V(0, 0.03, 0)
        face.save(out, 'face')
        jaw = face.jaw(face.skin.points)
        b.joints[3] = ('jaw', 'head', HINGE * size + at)
        sway = np.zeros((len(jaw), 4)); sway[:, 2], sway[:, 3] = 1 - jaw, jaw
        low = smooth(-12.5, -16.0, face.skin.points[:, 1] / CM) * smooth(1.5, 0.0, face.skin.points[:, 2] / CM)
        sway[:, 1] = low * (0.5 if who == 'watching' else 0.0); sway[:, 2] = np.maximum(sway[:, 2] - sway[:, 1], 0)
        face.skin.grip(sway)
        face.skin.place(size, at)
        start = len(horn.parts['j'])
        if who == 'watching': teeth(face, horn, size, at, 1, 12, 1.7, 0.42, 5, 0.5, 0.06)
        else: teeth(face, horn, size, at, 1, 17, 2.1, 0.27, 2.2, 1.0, 0.08)
        hair(who, face, horn, size, at)
        for j in horn.parts['j'][start:]: j[:, 0] += 2  # from the head's own numbers to the body's
        skins.append(('face', face.skin))
        extra = [('head', dict(name=f'eye{i}', translation=e * size + at, scale=[round(r * size, 5)] * 3)) for i, (e, look, r) in enumerate(face.eyes)]
    write(out / ('guest.glb' if who == 'guest' else 'body.glb'), b.joints, skins, horn.done(), extra, 3.2)

if __name__ == '__main__' and not os.environ.get('TRY'):
    who = sys.argv[2:] or list(PEOPLE)
    if len(who) == 1: make(who[0])
    else: sys.exit(max(run.wait() for run in [subprocess.Popen([sys.executable, __file__, str(OUT), one]) for one in who]))
if __name__ == '__main__' and os.environ.get('TRY') in FACES:
    who = os.environ['TRY']
    face = FACES[who]().bake(dead)
    face.save(OUT, 'face')
    face.skin.grip(np.stack([1 - face.jaw(face.skin.points), face.jaw(face.skin.points)], -1))
    face.skin.place(0.375, V(0, 0, 0))
    horn = Horn()
    if who == 'watching': teeth(face, horn, 0.375, 0, 1, 12, 1.7, 0.42, 5, 0.5, 0.06)
    else: teeth(face, horn, 0.375, 0, 1, 17, 2.1, 0.27, 2.2, 1.0, 0.08)
    write(OUT / 'face.glb', [('head', None, V(0, 0, 0)), ('jaw', 'head', HINGE * 0.375)], [('face', face.skin)], horn.done(), [('head', dict(name=f'eye{i}', translation=at * 0.375, scale=[r * 0.375] * 3)) for i, (at, look, r) in enumerate(face.eyes)])
