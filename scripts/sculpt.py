"""
Horror Hub: the tools that the monsters are sculpted with. A monster is one or more solids (signed
distance fields: bones, muscles and cloth melted together). Each is cut down to a light mesh, and the
detail the light mesh lost is baked into its pictures: in the bumps, red and green are the slope and
blue is the roughness. Used by sculptUnknown.py and sculptPeople.py.
"""
import json, struct, time
from multiprocessing.pool import ThreadPool
import numpy as np
import fast_simplification, xatlas
from PIL import Image
from scipy.ndimage import distance_transform_edt, map_coordinates
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

rng = np.random.default_rng(12)
began = time.time()
V = lambda *a: np.array(a, float)
say = lambda *a: print(f'{time.time() - began:5.1f}s', *a, flush=True)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
mirror = lambda p, s: V(p[0] * s, p[1], p[2])
tint = lambda *c: np.array(c)
paint = lambda base, colour, amount: base + (colour - base) * np.clip(amount, 0, 1)[:, None]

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

def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return a * h + b * (1 - h) - k * h * (1 - h)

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

def slope(f, p, e):
    return np.stack([f(p + d) - f(p - d) for d in np.eye(3) * e], -1) / (2 * e)

class Solid:
    pieces = 1.0
    """A block of space that knows how far each point of it is from the surface, `step` metres apart."""
    def __init__(self, low, high, step):
        self.low, self.high, self.step = np.array(low, float), np.array(high, float), step
        self.axes = [np.arange(a, b, step, dtype=np.float32) for a, b in zip(low, high)]
        self.d = np.full([len(a) for a in self.axes], 1.0, np.float32)

    def blend(self, shape, low, high, k, cut=False):
        """Melts a shape into the solid (or out of it), `k` metres soft."""
        pad = k + 5 * self.step
        s = [slice(*np.clip([int((l - pad - o) / self.step), int((h + pad - o) / self.step) + 2], 0, len(a))) for l, h, o, a in zip(low, high, self.low, self.axes)]
        x, y, z = self.axes[0][s[0]][:, None, None], self.axes[1][s[1]][None, :, None], self.axes[2][s[2]][None, None, :]
        d = shape(x, y, z).astype(np.float32)
        part = self.d[tuple(s)]
        self.d[tuple(s)] = -smin(-part, d, k) if cut else smin(part, d, k)

    def bone(self, a, b, ra, rb, k=0.03, cut=False):
        ab = b - a
        def shape(x, y, z):
            t = np.clip(((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / (ab @ ab), 0, 1)
            return np.sqrt((x - a[0] - t * ab[0]) ** 2 + (y - a[1] - t * ab[1]) ** 2 + (z - a[2] - t * ab[2]) ** 2) - (ra + (rb - ra) * t)
        r = max(ra, rb)
        self.blend(shape, np.minimum(a, b) - r, np.maximum(a, b) + r, k, cut)

    def lump(self, c, along, long, wide, deep=None, k=0.04, cut=False, side=V(1, 0, 0)):
        """An egg: half as long as `long` each way along `along`."""
        w = unit(along); u = unit(side - w * (side @ w)); v = np.cross(w, u)
        r = V(wide, deep or wide, long)
        def shape(x, y, z):
            p = [((x - c[0]) * e[0] + (y - c[1]) * e[1] + (z - c[2]) * e[2]) for e in (u, v, w)]
            k0 = np.sqrt(sum((q / s) ** 2 for q, s in zip(p, r)))
            k1 = np.sqrt(sum((q / s ** 2) ** 2 for q, s in zip(p, r)))
            return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
        m = r.max()
        self.blend(shape, c - m, c + m, k, cut)

    def tower(self, rows, k, fold=None):
        """Rings on top of one another: each is a height, half its width and depth, and how far forward its middle is."""
        y0, wide, deep, front = np.array(sorted(rows), float).T
        def shape(x, y, z):
            rx, rz, cz = (np.interp(y, y0, v) for v in (wide, deep, front))
            r = np.sqrt((x / rx) ** 2 + ((z - cz) / rz) ** 2)
            d = (r - 1) * np.minimum(rx, rz)
            if fold: d = d - fold(x, y, z - cz)
            return -smin(-d, -np.maximum(y - y0[-1], y0[0] - y), 0.03)
        m = max(wide.max(), deep.max()) * 1.25
        self.blend(shape, V(-m, y0[0], -m + front.min()), V(m, y0[-1], m + front.max()), k)

    def push(self, rise, low=None, high=None):
        """Moves the surface out by `rise(points)` metres."""
        s = [slice(*np.clip([int((l - o) / self.step), int((h - o) / self.step) + 1], 0, len(a))) for l, h, o, a in zip(self.low if low is None else low, self.high if high is None else high, self.low, self.axes)]
        near = np.argwhere(np.abs(self.d[tuple(s)]) < 0.06) + [q.start for q in s]
        for few in np.array_split(near, max(1, len(near) // 400000)):
            self.d[tuple(few.T)] -= rise(self.low + few * self.step).astype(np.float32)

    def joint(self, c, r, k=0.025):
        self.lump(c, V(0, 1, 0), r * 1.1, r, r, k=k)

    def field(self, p):
        return map_coordinates(self.d, ((p - self.low) / self.step).T, order=1, mode='nearest')

    def onto(self, p, times=12):
        """The nearest place on the surface."""
        for _ in range(times): p = p - unit(slope(self.field, p, 0.01)) * self.field(p)[:, None]
        return p

    def mesh(self, triangles, swell=None):
        """A light mesh: its corners, the same with its best parts `swell`ed for the unwrapping, and its triangles."""
        swell = swell or (lambda p, back=False: p)
        points, faces, _, _ = marching_cubes(self.d, 0, spacing=(self.step,) * 3)
        points = points + self.low
        # Keep the biggest piece, and any others at least `pieces` of its size.
        graph = coo_matrix((np.ones(len(faces) * 2), (np.r_[faces[:, 0], faces[:, 1]], np.r_[faces[:, 1], faces[:, 2]])), shape=(len(points),) * 2)
        _, part = connected_components(graph, directed=False)
        size = np.bincount(part)
        faces = faces[size[part[faces[:, 0]]] >= size.max() * self.pieces]
        say('mesh', len(faces))
        used, faces = np.unique(faces, return_inverse=True); faces = faces.reshape(-1, 3); points = points[used]
        points, faces = swell(points), faces.astype(np.int32)
        for target, how in ((triangles * 2, 3), (triangles, 5)):
            points, faces = fast_simplification.simplify(points.astype(np.float32), faces, target_count=target, agg=how)
        swollen, points = points.astype(float), swell(points.astype(float), back=True)
        say('light mesh', len(points), len(faces))
        return points, swollen, faces

class Skin:
    """A light mesh laid out flat: every point of its picture is a place `p` on the true surface, which faces `n` there."""
    def __init__(self, solid, triangles, size, swell=None, out=0.008):
        self.solid, self.size = solid, size
        points, swollen, faces = solid.mesh(triangles, swell)
        field = solid.field
        apart = xatlas.Atlas()
        apart.add_mesh(swollen.astype(np.float32), faces.astype(np.uint32))
        cut = xatlas.ChartOptions(); cut.max_cost = 6; cut.normal_deviation_weight = 1.0; cut.normal_seam_weight = 1; cut.max_iterations = 3
        pack = xatlas.PackOptions(); pack.resolution = size; pack.padding = 5; pack.bilinear = True
        apart.generate(cut, pack)
        old, faces, uv = apart[0]
        points, faces = points[old].astype(float), faces.astype(int)
        uv = uv.astype(float) / max(uv.max(), 1) if uv.max() > 1 else uv.astype(float)
        for _ in range(2):  # back out to the true surface, which the light mesh cuts across
            n = unit(slope(field, points, out)); points = points - n * np.clip(field(points), -0.01, 0.01)[:, None]
        self.points, self.faces, self.uv, self.normals = points, faces, uv, unit(slope(field, points, out * 1.5))
        say('unwrapped', len(points), 'corners', apart.chart_count, 'pieces', apart.width, apart.height, round(apart.utilization, 2))

        where = np.full((size, size), -1); weigh = np.zeros((size, size, 3), np.float32)
        for f, (a, b, c) in enumerate(uv[faces] * size - 0.5):
            (x0, y0), (x1, y1) = np.floor(np.minimum(np.minimum(a, b), c)).astype(int), np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
            gx, gy = np.meshgrid(np.arange(max(x0, 0), min(x1, size)), np.arange(max(y0, 0), min(y1, size)))
            area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
            if abs(area) < 1e-9: continue
            v = ((gx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (gy - a[1])) / area
            w = ((b[0] - a[0]) * (gy - a[1]) - (gx - a[0]) * (b[1] - a[1])) / area
            ok = (v >= -0.02) & (w >= -0.02) & (v + w <= 1.02)
            where[gy[ok], gx[ok]] = f
            weigh[gy[ok], gx[ok]] = np.stack([1 - v - w, v, w], -1)[ok]
        self.full = where >= 0
        self.tri, bary = where[self.full], weigh[self.full][..., None].astype(float)
        mix = lambda values: (values[faces[self.tri]] * bary).sum(1)
        p, self.flat = mix(points), unit(mix(self.normals))
        for _ in range(2):
            n = unit(slope(field, p, 0.875 * out)); p = p - n * np.clip(field(p), -0.008, 0.008)[:, None]
        self.p, self.n = p, unit(slope(field, p, 0.875 * out))
        say('painting', len(p), 'points,', round(self.full.mean() * 100), '% of the picture')

    def bend(self, relief, e=0.0008):
        """The heights that `relief` adds, in metres, and which way the skin faces with them."""
        height = relief(self.p)
        lean = np.stack([relief(self.p + d) - height for d in np.eye(3) * e], -1) / e
        n = self.n
        return height, unit(n - (lean - n * (lean * n).sum(-1, keepdims=True)))

    def shade(self, reaches=(0.012, 0.03, 0.07, 0.15, 0.3)):
        """How much of the open air each place can see."""
        def open_air(turn):
            way, clear = unit(self.n * 1.05 + turn), np.ones(len(self.p))
            for far in reaches:
                clear = np.minimum(clear, np.clip(self.solid.field(self.p + self.n * 0.004 + way * far) / (far * 0.55) + 0.25, 0, 1))
            return clear
        with ThreadPool(4) as pool:
            return np.mean(list(pool.imap(open_air, unit(rng.standard_normal((12, 3))))), 0)

    def save(self, out, name, colour, facing, rough, size, quality=(80, 84)):
        """Writes the two pictures. The shape is stored as a lean away from the light mesh's own direction."""
        points, faces, uv, tri, flat = self.points, self.faces, self.uv, self.tri, self.flat
        e1, e2 = points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]]
        d1, d2 = uv[faces[:, 1]] - uv[faces[:, 0]], uv[faces[:, 2]] - uv[faces[:, 0]]
        turn = np.sign(d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1])
        right = unit((e1 * d2[:, 1:] - e2 * d1[:, 1:]) * turn[:, None])[tri]; upward = unit((e2 * d1[:, :1] - e1 * d2[:, :1]) * turn[:, None])[tri]
        right = unit(right - flat * (right * flat).sum(-1, keepdims=True)); upward = unit(upward - flat * (upward * flat).sum(-1, keepdims=True))
        local = unit(np.stack([(facing * right).sum(-1), (facing * upward).sum(-1), np.maximum((facing * flat).sum(-1), 0.05)], -1))
        nearest = distance_transform_edt(~self.full, return_distances=False, return_indices=True)
        out.mkdir(parents=True, exist_ok=True)
        for file, values, q in ((f'{name}.webp', colour, quality[0]), (f'{name}-bumps.webp', np.stack([local[:, 0] * 0.5 + 0.5, local[:, 1] * 0.5 + 0.5, rough], -1), quality[1])):
            image = np.zeros((self.size, self.size, 3)); image[self.full] = values
            image = image[tuple(nearest)]  # run the colours over the seams
            Image.fromarray((np.clip(image, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((size, size), Image.LANCZOS).save(out / file, method=6, quality=q)
            say(file, (out / file).stat().st_size // 1024, 'kB')

    def place(self, size, at):
        """Shrinks it and puts it where it belongs, once its pictures are done."""
        self.points = self.points * size + at

    def soften(self, pull, times=5):
        """Spreads each bone's pull over the corners next to it."""
        _, weld = np.unique(np.round(self.points, 6), axis=0, return_inverse=True); weld = weld.reshape(-1)  # corners the picture's seams pulled apart move as one
        links = np.r_[self.faces[:, [0, 1]], self.faces[:, [1, 2]], self.faces[:, [2, 0]]]
        links = weld[np.r_[links, links[:, ::-1]]]
        count = weld.max() + 1
        spread = coo_matrix((np.ones(len(links)), (links[:, 0], links[:, 1])), shape=(count, count)).tocsr()
        spread = spread.multiply(1 / np.maximum(spread.sum(1), 1)).tocsr()
        one = np.zeros((count, pull.shape[1])); one[weld] = pull / pull.sum(1, keepdims=True)
        for _ in range(times): one = 0.5 * one + 0.5 * (spread @ one)
        return one[weld]

    def grip(self, pull):
        """The four bones that hold each corner, and how hard."""
        pull = np.pad(pull, ((0, 0), (0, max(0, 4 - pull.shape[1]))))
        self.best = np.argsort(-pull, 1)[:, :4]
        load = np.take_along_axis(pull, self.best, 1)
        self.load = load / load.sum(1, keepdims=True)
        self.near = cKDTree(self.points)

class Horn:
    """Teeth, claws and quills: one mesh with its colours in its corners, held where it grows out of a skin."""
    def __init__(self):
        self.parts = dict(p=[], n=[], c=[], j=[], w=[], f=[])

    def spike(self, skin, root, bend, tip, r, colours, sides=7, steps=5, hold=None, taper=1.25, flat=1.0, across=None):
        horn = self.parts
        k = np.linspace(0, 1, steps + 1)[:, None]
        path = root * (1 - k) ** 2 + bend * 2 * k * (1 - k) + tip * k ** 2
        way = unit(np.gradient(path, axis=0))
        aside = V(0.31, 0.2, 0.93) if across is None else np.cross(across, way[0])
        u = unit(np.cross(way, aside if abs(way[0] @ aside) < 0.9 else V(1, 0, 0))); v = np.cross(way, u)
        ring = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        wide = r * (1 - k ** taper) + 0.0003
        out = u[:, None] * np.cos(ring)[None, :, None] + v[:, None] * np.sin(ring)[None, :, None] * flat
        start = sum(map(len, horn['p']))
        horn['p'].append((path[:, None] + out * wide[:, None]).reshape(-1, 3))
        horn['n'].append(unit(out + way[:, None] * 0.18).reshape(-1, 3))
        shades = np.stack([np.interp(k[:, 0], np.linspace(0, 1, len(colours)), [c[i] for c in colours]) for i in range(3)], -1) * rng.uniform(0.45, 1.05)
        horn['c'].append(np.repeat(shades, sides, 0) * rng.uniform(0.72, 1.12, (len(path) * sides, 1)))
        best, load = (np.array([[hold, 0, 0, 0]]), np.array([[1.0, 0, 0, 0]])) if hold is not None else (lambda i: (skin.best[i:i + 1], skin.load[i:i + 1]))(skin.near.query(root)[1])
        horn['j'].append(np.repeat(best, len(path) * sides, 0)); horn['w'].append(np.repeat(load, len(path) * sides, 0))
        g = np.arange(steps * sides).reshape(steps, sides)
        q = np.roll(g, -1, 1)
        horn['f'].append(start + np.concatenate([np.stack([g, q, g + sides], -1), np.stack([q, q + sides, g + sides], -1)]).reshape(-1, 3))

    def done(self):
        return {k: np.concatenate(v) for k, v in self.parts.items()} if self.parts['p'] else None

def write(file, joints, skins, horn=None, extra=(), reach=2.5):
    """
    One glTF file, with small numbers: a position is a share of `reach`, which the bones undo.
    `joints` are (name, parent, place) or (name, parent, place, place when standing), `skins` are
    (name, Skin), and `extra` nodes are (parent, node).
    """
    chunks, views, accessors = [], [], []
    def store(data, kind, part, count, target, stride=None, **more):
        raw = data.tobytes(); raw += b'\0' * (-len(raw) % 4)
        views.append(dict(buffer=0, byteOffset=sum(map(len, chunks)), byteLength=len(raw), **({'target': target} if target else {}), **({'byteStride': stride} if stride else {})))
        chunks.append(raw)
        accessors.append(dict(bufferView=len(views) - 1, componentType=part, count=count, type=kind, **more))
        return len(accessors) - 1
    def corners(p, n, j, w):
        q = np.round(p / reach * 32767).astype(np.int16); w8 = np.round(w * 255).astype(int); w8[:, 0] += 255 - w8.sum(1)
        pad = lambda a: np.c_[a, np.zeros(len(a), a.dtype)]
        return dict(POSITION=store(pad(q), 'VEC3', 5122, len(p), 34962, 8, normalized=True, min=q.min(0).tolist(), max=q.max(0).tolist()),
                    NORMAL=store(pad(np.round(n * 127).astype(np.int8)), 'VEC3', 5120, len(n), 34962, 4, normalized=True),
                    JOINTS_0=store(j.astype(np.uint8), 'VEC4', 5121, len(j), 34962), WEIGHTS_0=store(w8.astype(np.uint8), 'VEC4', 5121, len(w), 34962, normalized=True))
    index = lambda f: store(f.astype(np.uint16).ravel(), 'SCALAR', 5123, f.size, 34963)
    name = [j[0] for j in joints]
    rest = {j[0]: j[2] for j in joints}
    meshes, parts = [], []
    for one, skin in skins:
        body = corners(skin.points, skin.normals, skin.best, skin.load)
        body['TEXCOORD_0'] = store(np.round(skin.uv * 65535).astype(np.uint16), 'VEC2', 5123, len(skin.uv), 34962, normalized=True)
        meshes.append(dict(primitives=[dict(attributes=body, indices=index(skin.faces))])); parts.append(one)
    if horn:
        spikes = corners(horn['p'], horn['n'], horn['j'], horn['w'])
        spikes['COLOR_0'] = store(np.c_[(np.clip(horn['c'], 0, 1) * 255).astype(np.uint8), np.full(len(horn['c']), 255, np.uint8)], 'VEC4', 5121, len(horn['c']), 34962, normalized=True)
        meshes.append(dict(primitives=[dict(attributes=spikes, indices=index(horn['f']))])); parts.append('horn')
    undo = np.tile(np.eye(4, dtype=np.float32) * np.array([reach] * 3 + [1], np.float32), (len(joints), 1, 1))
    undo[:, 3, :3] = [-rest[n] for n in name]
    nodes = [dict(name=j[0], translation=(j[2] - (rest[j[1]] if j[1] else 0)).round(5).tolist(), children=[i for i, k in enumerate(joints) if k[1] == j[0]]) for j in joints]
    for parent, node in extra:
        nodes[name.index(parent)]['children'].append(len(nodes))
        nodes.append(dict(node, translation=(node['translation'] - rest[parent]).round(5).tolist()))
    for n in nodes:
        if n.get('children') == []: del n['children']
    top = [i for i, j in enumerate(joints) if not j[1]]
    first = len(nodes)
    nodes += [dict(name=n, mesh=i, skin=0) for i, n in enumerate(parts)]
    doc = dict(asset=dict(version='2.0'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=top + list(range(first, len(nodes))))], nodes=nodes,
               meshes=meshes, skins=[dict(joints=list(range(len(joints))), inverseBindMatrices=store(undo, 'MAT4', 5126, len(joints), None))], bufferViews=views, accessors=accessors, buffers=[dict(byteLength=sum(map(len, chunks)))])
    text = json.dumps(doc, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
    data = b''.join(chunks)
    file.write_bytes(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(data)) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(data), 0x004E4942) + data)
    say(file.name, file.stat().st_size // 1024, 'kB')
