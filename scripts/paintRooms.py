"""
Horror Hub: paints the shop, the house and the party of the first three stories, and what the things
in them are made of, and writes the pictures the game loads:
  src/games/horror-hub/{static, inside, watching}/{wall, floor}{, -bumps}.webp
  src/games/horror-hub/things/{wood, cloth, enamel, plaster}{, -bumps}.webp

It works like paintFactory.py, whose tools it uses. A wall is one place wide and as high as the room.
The things' surfaces are pale and grey, for the game to tint.

Run it only to change them; the results are in the repository:
  pip install numpy pillow
  python scripts/paintRooms.py [output folder] [wall ...]
"""
import sys, time
from multiprocessing import Process
from pathlib import Path
import numpy as np
import paintFactory as made
from paintFactory import C, cracks, drawn, finish, grid, noise, paint, smooth

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent.parent / 'src/games/horror-hub')
flat = lambda *c: np.tile(C(*c), (made.N, made.N, 1))
blob = lambda size, a, b, soft=1.0, flat_=1.0: smooth(a, b, noise(size, soft, flat_))

def sheet(pixels, metres):
    """How big a picture is from here on, and how much of a wall it shows."""
    made.N, made.ROOM = pixels, metres
    made.Y, made.X = np.mgrid[0:pixels, 0:pixels] / pixels * metres
    return made.X, made.Y, metres - made.Y

def put(under, over, mask):
    """Lays (height, colour, rough) over another, where the mask is 1."""
    m = np.clip(mask, 0, 1)
    return under[0] * (1 - m) + over[0] * m, paint(under[1], over[1], m), under[2] * (1 - m) + over[2] * m

def grain(X, Y, seed=0.0):
    """Wood, with its grain along Y: rings, knots and pores, 0..1."""
    x = X + 0.012 * noise(0.4, 1.2, 5) + 0.004 * noise(0.12, 1.0, 6) + seed
    rings = 0.5 + 0.5 * np.sin(x * 260 + 3.4 * noise(0.16, 1.5, 6))
    pores = smooth(0.7, 1.9, noise(0.010, 0.6, 14))
    return np.clip(0.55 * rings ** 1.6 + 0.25 + 0.12 * noise(0.02, 0.8, 12), 0, 1), pores

def aged(surface, up, damp=1.0, dirt=1.0):
    """What the years do to every wall: runs from the ceiling, mould, and black at the foot."""
    height, colour, rough = surface
    runs = smooth(0.4, 1.9, noise(0.1, 0.7, 20) + 0.5 * noise(0.7)) * (0.3 + 0.7 * smooth(0.6, 2.9, up)) * damp
    colour = paint(colour, colour * C(0.46, 0.34, 0.22), runs * 0.85)
    patch = noise(0.8, 1.1) + 0.12 * noise(0.05)
    stain = smooth(0.95, 1.05, patch + 0.7 * smooth(2.2, 3.0, up)) * damp
    colour = paint(colour, colour * C(0.70, 0.58, 0.40), stain * 0.7)
    colour = paint(colour, colour * C(0.45, 0.32, 0.18), np.exp(-((patch + 0.7 * smooth(2.2, 3.0, up) - 1.0) / 0.05) ** 2) * 0.8 * damp)
    mould = smooth(0.9, 1.9, noise(0.35, 0.5) + 0.7 * noise(0.03, 0.4) + 1.1 * smooth(2.5, 3.0, up) + 0.9 * smooth(0.45, 0.0, up) - 0.2) * damp
    colour = paint(colour, C(0.03, 0.033, 0.027), mould * 0.75)
    colour = colour * (1 - 0.5 * dirt * smooth(0.5, -0.05, up + 0.05 * noise(0.2)))[..., None]
    return height, colour, np.clip(rough + 0.3 * mould - 0.12 * runs, 0.05, 1)

def shop_wall():
    X, Y, up = sheet(1024, 3.0)
    plaster = (-0.002 + 0.0012 * noise(0.2) + 0.0004 * noise(0.012) - 0.003 * cracks(0.8, 0.011), flat(0.42, 0.39, 0.34) * (1 + 0.08 * noise(0.2))[..., None], np.full((1024, 1024), 0.92))
    # Two bands of orange and cream round a shop that was modern once.
    band = lambda a, b: smooth(a - 0.003, a + 0.003, up) * smooth(b + 0.003, b - 0.003, up)
    coat = flat(0.075, 0.185, 0.19) * (1 + 0.07 * noise(0.6))[..., None]
    coat = paint(coat, C(0.47, 0.17, 0.035), band(1.36, 1.50)); coat = paint(coat, C(0.46, 0.40, 0.29), band(1.51, 1.56)); coat = paint(coat, C(0.46, 0.40, 0.29), band(1.28, 1.35))
    flakes = noise(0.4, 1.0) + 0.45 * noise(0.05, 0.6)
    on = smooth(-1.32, -1.26, flakes); curl = np.exp(-((flakes + 1.26) / 0.06) ** 2) * smooth(-1.31, -1.26, flakes)
    # Rolled on: it is not quite flat, and shines a little.
    s = put(plaster, (0.0004 + 0.0002 * noise(0.02, 0.4) + 0.0028 * curl, coat, 0.42 + 0.06 * noise(0.15)), on)
    # Holes with a rust stain under them, where shelves used to be.
    for x in np.arange(0.35, 3, 0.75):
        for y in (1.75, 2.15):
            hole = smooth(0.011, 0.007, np.hypot(X - x, up - y))
            s = put(s, (-0.012, C(0.03, 0.025, 0.02), 0.95), hole)
            s = put(s, (s[0], s[1] * C(0.55, 0.33, 0.16), s[2]), smooth(0.03, 0.0, np.abs(X - x + 0.004 * noise(0.1))) * smooth(y - 0.45, y - 0.02, up) * (up < y) * 0.8)
    # Cream tiles up to the waist.
    edge, own, u, v = grid(0.15, 0.15, 0.0022)
    gone = own(3) < 0.035
    tile = smooth(0.0, 0.003, edge - 0.012 * smooth(1.2, 2.2, noise(0.07))) * ~gone
    split = cracks(0.33, 0.006) * (own(5) < 0.22)
    glaze = flat(0.47, 0.44, 0.35) * (0.88 + 0.16 * own(8))[..., None]
    glaze = np.where((own(9) < 0.12)[..., None], C(0.42, 0.17, 0.05) * (0.8 + 0.2 * own(8))[..., None], glaze)
    glaze = paint(paint(glaze, C(0.34, 0.27, 0.16), smooth(0.1, 2.2, noise(0.12)) * 0.55), C(0.06, 0.05, 0.04), split * 0.9)
    tiles = put((-0.006 + 0.001 * noise(0.02), flat(0.15, 0.13, 0.10) * (1 + 0.2 * noise(0.08))[..., None], np.full_like(up, 0.95)),
                ((own(6) - 0.5) * 0.006 * u + (own(7) - 0.5) * 0.006 * v - 0.0008 * smooth(0.012, 0, edge) - 0.0015 * split, glaze, 0.14 + 0.05 * noise(0.2)), tile)
    s = put(s, tiles, up < 1.2)
    s = put(s, (0.006 * np.cos((up - 1.215) / 0.02 * 1.5), C(0.05, 0.045, 0.04), 0.3), band(1.2, 1.232))
    return finish(*aged(s, up))

def shop_floor():
    X, Y, up = sheet(1024, 3.0)
    edge, own, u, v = grid(0.3, 0.3, 0.0008)
    dark = (np.floor(X / 0.3) + np.floor(Y / 0.3)) % 2 > 0.5
    fleck = smooth(0.9, 1.6, noise(0.02, 0.5))
    tile = np.where(dark[..., None], C(0.075, 0.095, 0.088), C(0.36, 0.33, 0.255)) * (0.88 + 0.2 * own(1))[..., None]
    tile = paint(tile, np.where(dark[..., None], C(0.16, 0.18, 0.16), C(0.24, 0.215, 0.17)), fleck * 0.7)
    worn = smooth(-0.3, 1.7, noise(0.9))
    lift = np.maximum(0, own(4) - 0.72) * 0.012 * smooth(0.07, 0.0, edge) * (0.5 + 0.5 * np.sin(own(5) * 40 + X * 9 + Y * 7))
    scuffs = drawn([([(x, y), (x + dx, y + dy)], k) for x, y, dx, dy, k in made.rng.uniform([0, 0, -0.25, -0.25, 0.2], [3, 3, 0.25, 0.25, 0.8], (90, 5))], 0.0022, 0.0006)
    s = (lift + 0.0002 * noise(0.03) - 0.0004 * scuffs, paint(tile, tile * C(0.62, 0.52, 0.40), 0.55 * worn + 0.3 * scuffs), 0.27 + 0.3 * worn + 0.25 * scuffs + 0.04 * noise(0.1))
    chip = own(2) < 0.05
    broken = np.maximum(chip * smooth(-0.2, 0.0, noise(0.12) + 0.6), smooth(0.03, 0.02, edge + 0.02 * noise(0.05) + 0.2 * (own(3) > 0.06)))
    glue = (-0.0035 + 0.0006 * np.sin(Y * 700 + 2 * noise(0.1)), flat(0.055, 0.042, 0.03) * (1 + 0.3 * noise(0.05))[..., None], np.full_like(X, 0.8))
    s = put(s, glue, broken)
    s = put(s, (-0.002, C(0.03, 0.026, 0.02), 0.9), smooth(0.0012, 0.0, edge))
    # Water that came through the roof, and what it left when it dried.
    pool = noise(0.8, 1.2)
    height, colour, rough = s
    colour = paint(colour, colour * C(0.5, 0.42, 0.31), np.exp(-((pool - 1.15) / 0.07) ** 2) + 0.5 * smooth(1.1, 1.3, pool))
    colour = paint(colour, colour * C(0.45, 0.4, 0.34), smooth(0.4, 2.0, noise(0.25) + 0.4 * noise(0.03)) * 0.8)
    wet = smooth(1.5, 1.62, pool)
    return finish(height * (1 - wet) + 0.0004 * wet, colour * (1 - 0.35 * wet)[..., None], rough * (1 - wet) + 0.04 * wet)

def house_wall():
    X, Y, up = sheet(1024, 3.0)
    w, h = 0.25, 0.375
    def motif(x, y):
        """One flower of the wallpaper, round (0, 0)."""
        a, r = np.arctan2(x, y), np.hypot(x / 0.075, y / 0.115)
        petals = smooth(0.06, 0.0, r - 0.34 - 0.5 * np.abs(np.cos(a * 2.5)) ** 1.6 * (0.75 + 0.25 * np.cos(a)))
        veins = np.exp(-(np.sin(a * 5) * r / 0.13) ** 2) * (r > 0.22)
        heart = smooth(0.20, 0.16, r) * smooth(0.07, 0.11, r)
        return np.clip(petals * (1 - 0.8 * veins) * (r > 0.24) + heart, 0, 1)
    wrap = lambda t, size: (t + size / 2) % size - size / 2
    warp = 0.0015 * noise(0.4)
    print_ = np.maximum(motif(wrap(X + warp, w), wrap(up, h)), motif(wrap(X + w / 2 + warp, w), wrap(up + h / 2, h)))
    vine = np.min([np.abs(wrap(X + o * w / 2 + 0.052 * np.sin(up * 2 * np.pi / h + o * np.pi), w)) for o in (0, 1)], 0)
    print_ = np.maximum(print_, smooth(0.0065, 0.004, vine) * 0.8)
    paper = flat(0.29, 0.265, 0.165) * (1 + 0.05 * noise(0.5))[..., None]
    paper = paint(paper, C(0.145, 0.165, 0.095), print_ * (0.75 + 0.15 * noise(0.1)))
    paper = paint(paper, C(0.36, 0.32, 0.22), smooth(0.2, 2.0, noise(0.9)) * 0.35)
    # Strips half a metre wide: they have shrunk apart, and come away at the seams and the top.
    seam = np.abs(wrap(X, 0.5))
    loose = noise(0.45, 1.1) - 1.05 + 1.0 * smooth(0.12, 0.0, seam) + 0.5 * smooth(2.4, 3.0, up)
    off = smooth(0.62, 0.66, loose + 0.12 * noise(0.04))
    curl = np.exp(-((loose + 0.12 * noise(0.04) - 0.58) / 0.09) ** 2) * (1 - off)
    bubble = 0.0022 * smooth(0.6, 1.8, noise(0.18))
    wall = (-0.0035 + 0.0008 * noise(0.1) - 0.002 * cracks(0.6, 0.009), flat(0.33, 0.29, 0.225) * (1 + 0.12 * noise(0.12))[..., None], np.full_like(X, 0.95))
    s = put(wall, (0.0003 * print_ + bubble + 0.007 * curl - 0.0012 * smooth(0.0018, 0.0006, seam), paint(paper, C(0.42, 0.38, 0.30), curl * 0.5), 0.72 - 0.1 * print_), 1 - off)
    # Boards up to a rail, painted too many times.
    board = 0.1
    b = np.abs(wrap(X, board))
    number = np.floor((X + board / 2) / board).astype(int) % 30
    own = np.random.default_rng(3).random(31)[number]
    fibre, pores = grain(X, Y)
    wood = (-0.0012 + 0.0004 * fibre, paint(flat(0.17, 0.10, 0.055), C(0.07, 0.04, 0.022), fibre), 0.75 - 0.1 * fibre)
    chips = noise(0.12, 0.8) + 0.5 * noise(0.03, 0.5, 2.5) - 0.7 * smooth(0.5, 0.1, up) - 0.8 * smooth(0.012, 0.004, b)
    painted = (0.0002 * noise(0.02, 0.4, 3) + 0.0008 * np.exp(-((chips + 1.42) / 0.08) ** 2), flat(0.105, 0.125, 0.09) * (0.9 + 0.2 * own)[..., None], 0.36 + 0.05 * noise(0.2))
    low = put(wood, painted, smooth(-1.5, -1.44, chips))
    low = (low[0] - 0.007 * smooth(0.0045, 0.001, b) + 0.004 * np.exp(-((b - 0.011) / 0.004) ** 2) + (own - 0.5) * 0.002, low[1] * (1 - 0.7 * smooth(0.004, 0.001, b))[..., None], low[2])
    s = put(s, low, up < 0.95)
    height, colour, rough = aged(s, up)
    # Paler places, where pictures hung for forty years.
    for x, y, a, c in ((0.62, 1.75, 0.21, 0.27), (2.2, 1.9, 0.15, 0.19)):
        inside = smooth(0.012, -0.002, np.maximum(np.abs(X - x) - a, np.abs(up - y) - c))
        colour = paint(colour, colour * 1.28, inside * (1 - off)); colour = colour * (1 - 0.35 * np.exp(-((np.maximum(np.abs(X - x) - a, np.abs(up - y) - c) - 0.006) / 0.01) ** 2) * (1 - off))[..., None]
    return finish(height, colour, rough)

def boards(wide, tone, dark, shine, worn_, seeds):
    """A floor of boards that run along Y."""
    X, Y = made.X, made.Y
    N, ROOM = made.N, made.ROOM
    many = round(ROOM / wide)
    col = np.floor(X / wide).astype(int) % many
    pick = lambda k: np.random.default_rng(seeds + k).random(many)[col]
    shift = pick(1) * ROOM
    y = (Y + shift) % ROOM
    end = np.minimum(y % (ROOM / 2), ROOM / 2 - y % (ROOM / 2))
    piece = (col * 2 + (y > ROOM / 2)).astype(int)
    own = lambda k: np.random.default_rng(seeds + 20 + k).random(many * 2)[piece]
    side = np.minimum(X % wide, wide - X % wide)
    gap = np.minimum(side, end)
    fibre, pores = grain(X, Y)
    colour = paint(np.tile(C(*tone), (N, N, 1)), C(*dark), 0.85 * fibre) * (0.62 + 0.62 * own(1))[..., None]
    colour = colour * (1 - 0.35 * pores)[..., None]
    worn = smooth(-0.2, 1.5, noise(0.8, 1.1) + 0.35 * noise(0.05, 0.7, 6)) * worn_
    grey = paint(colour, C(0.235, 0.205, 0.165) * (0.7 + 0.5 * fibre)[..., None], 0.6)
    height = 0.0004 * fibre * worn - 0.0003 * pores + (own(2) - 0.5) * 0.0025 + (own(3) - 0.5) * 0.004 * ((X % wide) / wide - 0.5) + 0.0016 * ((X % wide) / wide - 0.5) ** 2 * 4 - 0.007 * smooth(0.0032, 0.0008, gap)
    colour = paint(colour, grey, worn)
    colour = colour * (1 - 0.85 * smooth(0.0036, 0.001, gap))[..., None]
    nail = smooth(0.005, 0.003, np.hypot(np.minimum(np.abs(X % wide - 0.025), np.abs(X % wide - wide + 0.025)), end - 0.03))
    return height - 0.0015 * nail, paint(colour, C(0.05, 0.035, 0.028), nail * 0.9), shine + 0.42 * worn + 0.1 * pores + 0.05 * noise(0.15)

def house_floor():
    X, Y, up = sheet(1024, 3.0)
    height, colour, rough = boards(3 / 22, (0.225, 0.125, 0.062), (0.085, 0.042, 0.02), 0.3, 1.0, 40)
    spill = noise(0.7, 1.2) + 0.08 * noise(0.05)
    colour = paint(colour, colour * C(0.4, 0.34, 0.3), smooth(1.35, 1.45, spill) * 0.8)
    scratch = drawn([([(x, y), (x + dx, y + dy)], k) for x, y, dx, dy, k in made.rng.uniform([0, 0, -0.3, -0.5, 0.2], [3, 3, 0.3, 0.5, 0.9], (50, 5))], 0.0024, 0.0005)
    colour = paint(colour, C(0.30, 0.235, 0.165), scratch * 0.5)
    colour = paint(colour, colour * C(0.5, 0.45, 0.38), smooth(0.5, 2.0, noise(0.3) + 0.4 * noise(0.03)) * 0.7)
    return finish(height - 0.0007 * scratch, colour, np.clip(rough + 0.2 * scratch, 0.1, 1))

def party_wall():
    X, Y, up = sheet(1024, 3.0)
    wide = 0.25
    red = (np.floor(X / wide) % 2 > 0.5)
    seam = np.minimum(X % wide, wide - X % wide)
    fibre, pores = grain(X, Y)
    own = np.random.default_rng(8).random(12)[np.floor(X / wide).astype(int) % 12]
    bare = (-0.001 + 0.0004 * fibre, paint(flat(0.23, 0.165, 0.10), C(0.11, 0.07, 0.04), fibre) * (0.8 + 0.4 * own)[..., None], 0.85 - 0.1 * fibre)
    coat = np.where(red[..., None], C(0.255, 0.028, 0.034), C(0.44, 0.375, 0.255)) * (0.92 + 0.08 * noise(0.5))[..., None]
    # A row of stars along the top of the stripes, in gold that has gone brown.
    star = np.full_like(X, 9.0)
    for i in range(12):
        x, y = X - (i + 0.5) * wide, up - 2.62
        a, r = np.arctan2(x, y), np.hypot(x, y)
        t = np.abs((a + np.pi / 5) % (0.4 * np.pi) - np.pi / 5) / (np.pi / 5)
        star = np.minimum(star, r - 0.08 * (1 - t + 0.42 * t) / (1 + 0.35 * t * (1 - t)))
    gold = smooth(0.003, -0.002, star)
    coat = paint(coat, C(0.33, 0.215, 0.06), gold)
    flakes = noise(0.28, 0.9) + 0.6 * noise(0.04, 0.6, 3)
    line = -0.95 - 0.5 * smooth(0.8, 0.0, up) * -1 - 0.5 * smooth(0.02, 0.004, seam) * -1
    on = smooth(line, line + 0.06, flakes); curl = np.exp(-((flakes - line - 0.06) / 0.07) ** 2) * on
    s = put(bare, (0.0005 + 0.00025 * noise(0.02, 0.4, 3) + 0.0022 * curl - 0.0006 * cracks(0.12, 0.012, 0.02) * (own > 0.5), coat, 0.38 + 0.05 * noise(0.2) - 0.1 * gold), on)
    s = (s[0] - 0.006 * smooth(0.004, 0.001, seam), s[1] * (1 - 0.75 * smooth(0.0045, 0.001, seam))[..., None], s[2])
    # Below the rail: deep panels.
    px, py = np.abs((X % 0.75) - 0.375), np.abs(up - 0.46)
    d = np.maximum(px - 0.29, py - 0.27)
    ridge = 0.008 * np.exp(-((d - 0.01) / 0.009) ** 2) - 0.004 * smooth(0.004, -0.006, d)
    low = put(bare, (0.0002 * noise(0.02, 0.4), flat(0.085, 0.018, 0.028) * (1 + 0.1 * noise(0.4))[..., None], np.full_like(X, 0.33)), smooth(-1.05, -0.99, flakes))
    low = put(low, (low[0], C(0.30, 0.195, 0.055), 0.32), np.exp(-((d - 0.01) / 0.007) ** 2) * smooth(-0.6, -0.4, flakes))
    s = put(s, (low[0] + ridge, low[1], low[2]), up < 0.9)
    height, colour, rough = aged(s, up, 0.8)
    # Small hands, all at one height, all going the same way.
    prints = drawn([(line_, 0.9) for i, x in enumerate(np.arange(0.3, 2.9, 0.62)) for y in [1.72 + 0.05 * np.sin(i * 2.3)] for line_ in
                    [[(x - 0.012, y + 0.02), (x + 0.012, y + 0.02)], [(x, y), (x, y + 0.03)]] + [[(x + 0.012 * (f - 1.5), y), (x + 0.017 * (f - 1.5) + 0.006, y - 0.052 + 0.006 * abs(f - 1.3))] for f in range(4)] + [[(x - 0.02, y + 0.02), (x - 0.045, y - 0.004)]]], 0.0125, 0.0022)
    colour = paint(colour, colour * C(0.24, 0.19, 0.14), prints * (0.75 + 0.2 * noise(0.03)))
    return finish(height, colour, rough)

def party_floor():
    X, Y, up = sheet(1024, 3.0)
    # Diamonds, black and cream.
    p, q = (X + Y) / 0.5, (X - Y) / 0.5
    dark = (np.floor(p) + np.floor(q)) % 2 > 0.5
    e = np.minimum(np.minimum(p % 1, 1 - p % 1), np.minimum(q % 1, 1 - q % 1)) * 0.5 / np.sqrt(2)
    one = ((np.floor(p) % 12) * 12 + np.floor(q) % 12).astype(int)
    own = lambda k: np.random.default_rng(60 + k).random(145)[one]
    swirl = noise(0.12, 1.2) + 0.5 * noise(0.03)
    tile = np.where(dark[..., None], C(0.042, 0.032, 0.036), C(0.40, 0.355, 0.265)) * (0.85 + 0.25 * own(1))[..., None]
    tile = paint(tile, np.where(dark[..., None], C(0.10, 0.08, 0.08), C(0.29, 0.24, 0.17)), smooth(0.5, 1.5, swirl) * 0.6)
    worn = smooth(-0.1, 1.8, noise(0.8))
    height, rough = (own(2) - 0.5) * 0.0012 - 0.0025 * smooth(0.002, 0.0006, e), 0.2 + 0.35 * worn + 0.04 * noise(0.1)
    colour = paint(tile, tile * C(0.6, 0.48, 0.36), 0.6 * worn) * (1 - 0.8 * smooth(0.0026, 0.0008, e))[..., None]
    split = cracks(0.5, 0.006) * (own(3) < 0.25)
    height, colour = height - 0.0015 * split, paint(colour, C(0.03, 0.024, 0.02), split * 0.85)
    spill = noise(0.6, 1.3) + 0.05 * noise(0.04)
    sticky = smooth(1.35, 1.42, spill)
    colour = paint(colour, colour * C(0.62, 0.42, 0.25), sticky * 0.8); rough = rough * (1 - sticky) + 0.1 * sticky
    colour = paint(colour, colour * C(0.5, 0.42, 0.34), smooth(0.4, 2.0, noise(0.25) + 0.4 * noise(0.03)) * 0.8)
    # Confetti nobody has swept up.
    r = np.random.default_rng(77)
    for x, y, a, k in zip(r.random(420) * 3, r.random(420) * 3, r.random(420) * 6.3, r.integers(0, 6, 420)):
        i, j = int(y / 3 * 1024), int(x / 3 * 1024)
        yy, xx = np.mgrid[-5:6, -5:6]; rows, cols = (yy + i) % 1024, (xx + j) % 1024
        u, v = xx * np.cos(a) + yy * np.sin(a), -xx * np.sin(a) + yy * np.cos(a)
        m = (np.hypot(u, v) < 3 if k % 2 else (np.abs(u) < 4) & (np.abs(v) < 1.8)).astype(float)
        tone = C(*[(0.36, 0.06, 0.06), (0.40, 0.29, 0.05), (0.06, 0.18, 0.30), (0.10, 0.25, 0.12), (0.42, 0.40, 0.34), (0.28, 0.10, 0.27)][k]) * r.uniform(0.5, 0.95)
        colour[rows, cols] = paint(colour[rows, cols], tone, m); rough[rows, cols] = rough[rows, cols] * (1 - m) + 0.75 * m; height[rows, cols] += m * (0.0008 + 0.0003 * u / 4)
    return finish(height, colour, rough)

def wood():
    X, Y, up = sheet(512, 1.0)
    fibre, pores = grain(X, Y)
    colour = paint(flat(0.62, 0.56, 0.50), C(0.27, 0.215, 0.18), fibre * 0.85) * (1 - 0.35 * pores)[..., None]
    knocks = drawn([([(x, y), (x + dx, y + dy)], k) for x, y, dx, dy, k in made.rng.uniform([0, 0, -0.08, -0.12, 0.2], [1, 1, 0.08, 0.12, 0.9], (26, 5))], 0.0022, 0.0006)
    worn = smooth(0.2, 1.9, noise(0.3) + 0.4 * noise(0.03, 0.7, 6))
    colour = paint(paint(colour, colour * C(0.55, 0.5, 0.46), worn * 0.7), C(0.62, 0.55, 0.47), knocks * 0.4)
    return finish(0.0003 * fibre - 0.0003 * pores - 0.0007 * knocks + 0.0002 * noise(0.1), colour, np.clip(0.34 + 0.28 * worn + 0.2 * pores + 0.2 * knocks, 0.1, 1))

def cloth():
    X, Y, up = sheet(512, 0.6)
    a, b = np.sin(X * 2 * np.pi / 0.0047), np.sin(Y * 2 * np.pi / 0.0047)
    weave = np.where(np.sin(X * np.pi / 0.0047) * np.sin(Y * np.pi / 0.0047) > 0, a, b)
    folds = 1 - np.abs(noise(0.28, 1.3)) + 0.35 * (1 - np.abs(noise(0.1, 1.1)))
    dirt = smooth(0.2, 2.0, noise(0.3) + 0.3 * noise(0.03))
    colour = flat(0.56, 0.545, 0.52) * (1 + 0.05 * weave + 0.05 * noise(0.01, 0.4))[..., None]
    return finish(0.00022 * weave + 0.0016 * folds, paint(colour, colour * C(0.72, 0.64, 0.54), dirt * 0.5), 0.88 + 0.04 * weave)

def enamel():
    X, Y, up = sheet(512, 1.0)
    rust = (-0.0006 + 0.0006 * noise(0.012) + 0.0004 * noise(0.05), paint(flat(0.16, 0.075, 0.035), C(0.05, 0.03, 0.022), 0.5 + 0.4 * noise(0.03)), np.full_like(X, 0.92))
    chips = noise(0.2, 0.9) + 0.55 * noise(0.03, 0.6)
    on = smooth(-1.86, -1.80, chips); lip = np.exp(-((chips + 1.76) / 0.07) ** 2) * on
    coat = flat(0.60, 0.59, 0.56) * (1 + 0.03 * noise(0.2))[..., None]
    coat = paint(coat, coat * C(0.66, 0.5, 0.34), smooth(0.5, 1.9, noise(0.07, 0.8, 8) + 0.4 * noise(0.3)) * 0.7)
    coat = paint(coat, coat * C(0.6, 0.38, 0.22), np.exp(-((chips + 1.7) / 0.14) ** 2) * 0.8)
    fine = drawn([([(x, y), (x + dx, y + dy)], k) for x, y, dx, dy, k in made.rng.uniform([0, 0, -0.1, -0.1, 0.1], [1, 1, 0.1, 0.1, 0.6], (60, 5))], 0.0016, 0.0005)
    s = put(rust, (0.0006 + 0.00012 * noise(0.012, 0.5) + 0.0005 * lip, coat, 0.26 + 0.07 * noise(0.15) + 0.25 * fine), on)
    return finish(s[0] - 0.0003 * fine, s[1], np.clip(s[2], 0.1, 1))

def plaster():
    X, Y, up = sheet(512, 3.0)
    split = cracks(1.0, 0.014)
    patch = noise(0.9, 1.1) + 0.1 * noise(0.06)
    colour = flat(0.50, 0.48, 0.43) * (1 + 0.06 * noise(0.4))[..., None]
    colour = paint(colour, colour * C(0.66, 0.5, 0.32), smooth(1.0, 1.1, patch) * 0.75); colour = paint(colour, colour * C(0.42, 0.28, 0.15), np.exp(-((patch - 1.05) / 0.07) ** 2) * 0.8)
    colour = paint(paint(colour, C(0.08, 0.07, 0.055), split * 0.85), C(0.05, 0.05, 0.04), smooth(1.2, 2.2, noise(0.4, 0.5) + 0.6 * noise(0.05, 0.4)) * 0.8)
    return finish(0.0012 * noise(0.05, 0.6) + 0.001 * noise(0.4) - 0.004 * split, colour, np.full_like(X, 0.93))

ALL = {'static/wall': shop_wall, 'static/floor': shop_floor, 'inside/wall': house_wall, 'inside/floor': house_floor, 'watching/wall': party_wall, 'watching/floor': party_floor,
       'things/wood': wood, 'things/cloth': cloth, 'things/enamel': enamel, 'things/plaster': plaster}

def run(name):
    made.OUT = OUT
    (OUT / name).parent.mkdir(parents=True, exist_ok=True)
    made.save(name, ALL[name]())

if __name__ == '__main__':
    todo = sys.argv[2:] or list(ALL)
    for few in (todo[i:i + 4] for i in range(0, len(todo), 4)):
        jobs = [Process(target=run, args=(name,)) for name in few]
        for one in jobs: one.start()
        for one in jobs: one.join()
        if any(one.exitcode for one in jobs): sys.exit(1)
