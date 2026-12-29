"""
Horror Hub: paints the last story's factory as it really is, and writes the pictures the game loads:
  src/games/horror-hub/unknown/{wall, floor, rust}{, -bumps}.webp

Each surface is worked out as heights in metres (tiles, grout, plaster, bricks, cracks, water); its
colours, shine and the direction it faces all follow from that. The shine is in the bumps' blue.
wall.webp holds two walls side by side: a worn one, and one that something has been at.

Run it only to change them; the results are in the repository:
  pip install numpy pillow
  python scripts/paintFactory.py [output folder]
"""
import sys, time
from multiprocessing import Process
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent.parent / 'src/games/horror-hub/unknown')
N, ROOM = 1024, 3.0
rng = np.random.default_rng(5)
Y, X = np.mgrid[0:N, 0:N] / N * ROOM
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
C = lambda *c: np.array(c, float)

def noise(size, soft=1.0, flat=1.0):
    """Repeating noise, about -2..2, with patches `size` metres wide. `flat` stretches it downwards."""
    f = np.fft.fftfreq(N, ROOM / N)
    r = np.hypot(f[None, :], f[:, None] * flat) * size
    v = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * np.where(r > 0, 1 / (0.35 + r) ** (1 + soft), 0) * (r < N)).real
    return v / v.std()

def paint(base, colour, amount):
    return base + (np.asarray(colour) - base) * np.clip(amount, 0, 1)[..., None]

def grid(w, h, gap, stagger=False):
    """Tiles or bricks: how far in from its edge each point is, and a number for each one."""
    row = np.floor(Y / h)
    x = X + (row % 2) * w / 2 * stagger
    col = np.floor(x / w) % round(ROOM / w)
    u, v = x / w % 1, Y / h % 1
    edge = np.minimum(np.minimum(u, 1 - u) * w, np.minimum(v, 1 - v) * h) - gap
    one = (row * 131 + col).astype(int)
    own = lambda seed: np.random.default_rng(seed).random(one.max() + 1)[one]
    return edge, own, u - 0.5, v - 0.5

def cracks(size, width, warp=0.05):
    """Thin breaks, as between the cells of a honeycomb that has been stretched."""
    many = max(3, int((ROOM / size) ** 2))
    p = rng.random((many, 2)) * ROOM
    x, y = X + warp * noise(0.3), Y + warp * noise(0.3)
    d = [np.full((N, N), 9.0), np.full((N, N), 9.0)]
    for px, py in p:
        q = np.hypot((x - px + ROOM / 2) % ROOM - ROOM / 2, (y - py + ROOM / 2) % ROOM - ROOM / 2)
        d[1] = np.minimum(d[1], np.maximum(q, d[0])); d[0] = np.minimum(d[0], q)
    return smooth(width, width * 0.3, d[1] - d[0])

def drawn(strokes, wide, soft):
    """Lines (in metres) as a mask: scratches, smears."""
    image = Image.new('L', (N * 2, N * 2)); pen = ImageDraw.Draw(image)
    for line, k in strokes:
        for (a, b), (c, d) in zip(line, line[1:]):
            pen.line([a / ROOM * N * 2, b / ROOM * N * 2, c / ROOM * N * 2, d / ROOM * N * 2], fill=int(255 * k), width=max(1, round(wide / ROOM * N * 2)))
    return np.asarray(image.resize((N, N), Image.LANCZOS).filter(ImageFilter.GaussianBlur(soft / ROOM * N)), float) / 255

def finish(height, colour, rough):
    """From heights to a picture and its bumps. Hollows are darker: less light gets in."""
    step = ROOM / N
    dx, dy = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * step), (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * step)
    n = np.stack([-dx, dy, np.ones_like(dx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    f = np.fft.fftfreq(N, step); r2 = f[None] ** 2 + f[:, None] ** 2
    around = np.fft.ifft2(np.fft.fft2(height) * np.exp(-r2 * 0.02 ** 2 * 20)).real
    hollow = np.clip((around - height) / 0.007, -0.4, 1)
    colour = colour * (1 - 0.55 * hollow)[..., None]
    return np.clip(colour * 1.3, 0, 1), np.stack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, np.clip(rough, 0.03, 1)], -1)

def save(name, *parts):
    colour, bumps = (np.concatenate(p, 1) for p in zip(*parts))
    for file, data, q in ((f'{name}.webp', colour, 74), (f'{name}-bumps.webp', bumps, 80)):
        Image.fromarray((data * 255 + 0.5).astype(np.uint8)).save(OUT / file, quality=q, method=6)
        print(file, (OUT / file).stat().st_size // 1024, 'kB', flush=True)

def wall(clawed):
    up = ROOM - Y
    # Bricks at the back.
    edge, own, u, v = grid(0.25, 0.075, 0.005, True)
    brick = smooth(-0.004, 0.004, edge + 0.0015 * noise(0.03))
    height = -0.02 + 0.007 * brick + 0.0012 * noise(0.02) + brick * (own(1) - 0.5) * 0.005
    colour = paint(np.tile(C(0.23, 0.21, 0.19), (N, N, 1)), C(0.265, 0.18, 0.15), brick)
    colour = colour * (0.65 + 0.6 * own(2) * brick + 0.1 * noise(0.03))[..., None]
    rough = np.full((N, N), 0.93)
    # Plaster over them, coming off, with paint on it, coming off too.
    n = noise(0.7, 0.9) + 0.25 * noise(0.1)
    left = smooth(-0.62, -0.56, n + 0.7 * smooth(1.5, 2.0, up) - 0.4)
    height = height * (1 - left) + left * (0.0016 * noise(0.25) + 0.0005 * noise(0.012) - 0.004 * cracks(0.7, 0.012))
    colour = colour * (1 - left[..., None]) + paint(np.tile(C(0.40, 0.375, 0.325), (N, N, 1)), C(0.29, 0.26, 0.21), 0.5 + 0.4 * noise(0.2)) * left[..., None]
    flakes = noise(0.35, 1.0) + 0.45 * noise(0.05, 0.6)
    coat = smooth(-0.18, -0.12, flakes) * left
    curl = np.exp(-((flakes + 0.12) / 0.07) ** 2) * left
    height += 0.0011 * coat + 0.0032 * curl * smooth(-0.17, -0.12, flakes)
    colour = paint(colour, C(0.255, 0.30, 0.255) * (1 + 0.10 * noise(0.5))[..., None], coat)
    rough = rough * (1 - coat) + (0.6 + 0.07 * noise(0.1)) * coat
    # Tiles up to the shoulder, chipped, crooked, and some gone.
    edge, own, u, v = grid(0.15, 0.15, 0.0028)
    zone = up < 1.5
    gone = (own(3) < 0.09) | ((own(4) < 0.45) & (noise(0.8) < -1.15))
    chip = smooth(0.0, 0.004, edge - 0.012 * smooth(0.9, 1.9, noise(0.07)))
    tile = zone * ~gone * chip
    split = cracks(0.33, 0.007) * (own(5) < 0.33)
    bed = zone * (1 - tile)
    height = np.where(zone, -0.011 + 0.0016 * noise(0.02) + 0.0008 * np.sin(Y * 2 * np.pi / 0.012) * gone, height)
    colour = np.where(zone[..., None], paint(np.tile(C(0.17, 0.155, 0.13), (N, N, 1)), C(0.08, 0.07, 0.055), 0.4 + 0.4 * noise(0.08)), colour)
    rough = np.where(zone, 0.95, rough)
    tilt = (own(6) - 0.5) * 0.004 * u + (own(7) - 0.5) * 0.004 * v
    dome = -0.0008 * smooth(0.012, 0.0, edge)
    height = height * (1 - tile) + tile * (0.0 + tilt * 2 + dome - 0.002 * split + 0.00012 * noise(0.05))
    trim = (up > 1.35) & zone
    glaze = np.where(trim[..., None], C(0.075, 0.125, 0.10), C(0.50, 0.495, 0.43)) * (0.86 + 0.24 * own(8))[..., None]
    glaze = paint(glaze, C(0.33, 0.28, 0.19), smooth(0.2, 2.2, noise(0.12)) * 0.6)
    glaze = paint(glaze, C(0.05, 0.045, 0.035), split * 0.9)
    colour = colour * (1 - tile[..., None]) + glaze * tile[..., None]
    rough = rough * (1 - tile) + (0.16 + 0.05 * noise(0.2)) * tile
    # Years of water: runs from the ceiling and out of the joints, mould in the damp, dirt at the foot.
    runs = smooth(0.1, 1.7, noise(0.09, 0.7, 20) + 0.5 * noise(0.6)) * (0.35 + 0.65 * smooth(0.3, 2.9, up))
    colour = paint(colour, colour * C(0.30, 0.22, 0.15), runs)
    mould = smooth(0.35, 1.5, noise(0.35, 0.5) + 0.7 * noise(0.03, 0.4) + 1.3 * smooth(2.3, 3.0, up) + 1.0 * smooth(0.6, 0.0, up) - 0.5)
    colour = paint(colour, C(0.03, 0.034, 0.026), mould * 0.84)
    rough += 0.45 * mould - 0.22 * runs * (1 - zone)
    colour *= (0.5 + 0.5 * smooth(-0.05, 0.45, up))[..., None]
    if clawed:
        own_rng = np.random.default_rng(31)
        def drag(x, y, dx, dy, bend, gap, many=4):
            t = np.linspace(0, 1, 26); lines = []
            for i in range(many):
                s = i - (many - 1) / 2
                start, end = own_rng.uniform(0, 0.12), own_rng.uniform(0.8, 1)
                q = start + (end - start) * t
                lines.append((list(zip(x + s * gap + dx * q + bend * np.sin(q * 3), y + dy * q + abs(s) * 0.03 + 0.005 * np.sin(q * 40 + i))), 1 - 0.15 * abs(s)))
            return lines
        marks = drag(0.55, 0.55, 0.5, 1.35, 0.10, 0.075) + drag(2.25, 0.95, -0.35, 1.1, -0.06, 0.07) + drag(1.75, 0.35, 0.18, 0.62, 0.03, 0.06)
        cut, torn = drawn(marks, 0.013, 0.0025), drawn(marks, 0.034, 0.007)
        height -= 0.011 * cut + 0.002 * torn * noise(0.02)
        colour = paint(paint(colour, C(0.38, 0.35, 0.30), torn * 0.55), C(0.05, 0.04, 0.035), cut * 0.92)
        rough += torn * 0.5
        # Hands that were dragged down it, in soot.
        smear = np.zeros((N, N))
        for x, y, s, long in ((1.32, 1.05, 1, 0.75), (1.55, 1.18, -1, 0.95), (2.72, 1.5, 1, 0.5)):
            for i, turn in enumerate((-32, -12, 4, 20, 58)):
                a = np.radians(turn * s); reach = (0.075, 0.09, 0.095, 0.082, 0.06)[i]
                root = (x + np.sin(a) * 0.045, y - np.cos(a) * 0.045); tip = (x + np.sin(a) * (0.045 + reach), y - np.cos(a) * (0.045 + reach))
                smear = np.maximum(smear, drawn([([root, tip], 1)], 0.018, 0.0035))
                fall = [(tip[0] + 0.012 * np.sin(k * 3 + i), tip[1] + long * k * (0.75 + 0.08 * i)) for k in np.linspace(0, 1, 14)]
                smear = np.maximum(smear, drawn([(fall, 0.6)], 0.014, 0.005) * smooth(y + long, y, Y))
            smear = np.maximum(smear, drawn([([(x - 0.012, y + 0.012), (x + 0.012, y + 0.02)], 1)], 0.075, 0.006))
        colour = paint(colour, C(0.025, 0.021, 0.019), smear * (0.78 + 0.22 * noise(0.012)))
        rough += 0.3 * smear
    return finish(height, colour, rough)

def floor():
    broken = cracks(0.75, 0.014, 0.09)
    height = 0.0016 * noise(0.5) + 0.0006 * noise(0.02) + 0.0004 * noise(0.006, 0.3) - 0.006 * broken
    pits = smooth(1.5, 2.3, noise(0.018, 0.4)); height -= 0.002 * pits
    colour = paint(np.tile(C(0.225, 0.21, 0.19), (N, N, 1)), C(0.135, 0.125, 0.115), 0.5 + 0.35 * noise(0.4))
    colour = paint(colour, C(0.30, 0.285, 0.26), smooth(0.8, 2.2, noise(0.04)) * 0.5)
    colour = paint(colour, C(0.17, 0.085, 0.04), smooth(0.9, 2.0, noise(0.3)) * 0.55)
    colour = paint(colour, C(0.04, 0.035, 0.03), smooth(0.7, 2.0, noise(0.5)) * 0.7 + 0.8 * broken + 0.5 * pits)
    rough = 0.80 + 0.08 * noise(0.05)
    joint = smooth(0.012, 0.007, np.minimum(np.minimum(X, ROOM - X), np.minimum(Y, ROOM - Y)))
    height -= 0.008 * joint; colour = paint(colour, C(0.03, 0.028, 0.024), joint * 0.9)
    # Water lying in the hollows: dark, flat, and as shiny as glass.
    low = noise(0.75, 1.6) + 0.12 * noise(0.06)
    water, damp = smooth(0.35, 0.47, low), smooth(-0.35, 0.4, low)
    colour *= (1 - 0.28 * damp - 0.2 * water)[..., None]
    rough = (rough - 0.34 * damp) * (1 - water) + 0.045 * water
    height = height * (1 - water) + 0.0012 * water + 0.00004 * noise(0.1) * water
    return finish(height, colour, rough)

def rust():
    a, b = noise(0.5), noise(0.08, 0.6)
    eaten = smooth(-0.25, 0.35, a + 0.6 * b)
    blister = smooth(0.9, 2.0, noise(0.05))
    height = 0.0011 * eaten * noise(0.012, 0.4) - 0.0012 * eaten + 0.0016 * blister * eaten + 0.0002 * noise(0.02)
    colour = paint(np.tile(C(0.145, 0.17, 0.16), (N, N, 1)), C(0.10, 0.115, 0.11), 0.5 + 0.4 * noise(0.2))
    colour = paint(colour, paint(np.tile(C(0.195, 0.105, 0.062), (N, N, 1)), C(0.085, 0.045, 0.03), 0.5 + 0.55 * noise(0.03)), eaten)
    colour = paint(colour, C(0.29, 0.17, 0.095), smooth(0.7, 1.9, noise(0.025)) * eaten * 0.6)
    runs = smooth(0.4, 1.8, noise(0.07, 0.7, 18))
    colour = paint(colour, C(0.07, 0.035, 0.022), runs * 0.65)
    scrape = drawn([([(x, y), (x + dx, y + dy)], 1) for x, y, dx, dy in np.c_[rng.random((60, 2)) * ROOM, rng.normal(0, 0.09, (60, 2))]], 0.0025, 0.001)
    colour = paint(colour, C(0.34, 0.34, 0.33), scrape * 0.7 * (1 - eaten))
    return finish(height - 0.0006 * scrape, colour, 0.42 + 0.42 * eaten + 0.05 * noise(0.03) - 0.12 * runs)

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = [Process(target=lambda: save('wall', wall(False), wall(True))), Process(target=lambda: save('floor', floor())), Process(target=lambda: save('rust', rust()))]
    for job in jobs: job.start()
    for job in jobs: job.join()
    sys.exit(any(job.exitcode for job in jobs))
