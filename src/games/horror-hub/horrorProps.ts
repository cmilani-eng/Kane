/**
 * Horror Hub — everything in the rooms that is not a wall or a person: the furniture, the door,
 * the closets, and the jobs (chores, levers and machines). Built with horrorKit.ts.
 *
 * Called by: ./horrorWorld.ts, ./horrorRooms.ts, ./horrorCast.ts
 */
import * as THREE from 'three';
import { paint, paintMoonlight, paintSign, SYMBOLS } from './horrorArt';
import { glowing, lit, mesh, texture } from './horrorHeads';
import { chunk, orb, pieces, ring, rod, sheet, spun, wire, type Kit, type Pieces, type Stuff } from './horrorKit';
import { CELL, type Item, type Point, type StoryId } from './horrorRules';

/** A window: half as wide and half as high as this, round this height. */
export const WINDOW = { wide: 0.75, tall: 0.75, y: 1.65 };

/** A long coat on a hook. */
export function coat(p: Pieces, x: number, y: number, z: number, colour: number, long = 1.05): void {
  const made = sheet(22, 10, (u, v) => {
    const a = u * Math.PI * 2;
    const down = 1 - v;
    const wide = 0.035 + 0.115 * Math.min(1, down * 7) ** 0.6 + 0.045 * down;
    const fold = 1 + 0.16 * down * Math.sin(a * 5 + x * 9) + 0.07 * Math.sin(a * 9 + down * 5);
    return [Math.sin(a) * wide * fold, -down * long, Math.cos(a) * wide * 0.52 * fold];
  }, 0.8, long);
  p.put('cloth', colour, made, x, y, z);
  for (const side of [-1, 1]) p.put('cloth', colour, wire([[side * 0.1, -0.12, 0], [side * 0.165, -0.35, 0.02], [side * 0.17, -0.68, 0.03]], 0.038, 8, 8), x, y, z);
}

/** Something crumpled: a bag, a heap of clothes, a cloth. */
export function crumpled(r: number, own: number, deep = 0.2): THREE.BufferGeometry {
  const made = orb(r, 22, 16);
  const at = made.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i) / r, at.getY(i) / r, at.getZ(i) / r];
    const fold = Math.abs(Math.sin(x * 4.1 + own + Math.sin(z * 3 + own))) + Math.abs(Math.sin(y * 5.3 - own * 2 + x * 2)) + 0.6 * Math.abs(Math.sin(z * 7.7 + y * 3 + own * 3));
    const wide = 1 + deep * (1.1 - fold);
    at.setXYZ(i, x * r * wide, y * r * wide, z * r * wide);
  }
  made.computeVertexNormals();
  return made;
}

/** A balloon with its middle here. `tied`: whether a string holds it down. */
export function balloon(p: Pieces, x: number, y: number, z: number, r: number, colour: number, tied: boolean): void {
  const skin = orb(r, 24, 18);
  const at = skin.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const low = Math.max(0, -at.getY(i) / r);
    const wide = 1 - 0.32 * low ** 2.2;
    at.setXYZ(i, at.getX(i) * wide, at.getY(i) * (1.12 + 0.16 * low), at.getZ(i) * wide);
  }
  skin.computeVertexNormals();
  p.put('gloss', colour, skin, x, y, z);
  p.put('gloss', colour, spun([[0.02, -0.022], [0.006, 0], [0.012, 0.02]], 10), x, y - r * 1.29, z);
  if (tied) p.put('dull', 0x8a8474, wire([[x, y - r * 1.3, z], [x + 0.03, y - r * 1.3 - 0.25, z + 0.02], [x - 0.02, y - r * 1.3 - 0.5, z], [x + 0.01, y - r * 1.3 - 0.75, z - 0.02]], 0.0022, 14, 4));
}

/**
 * An old television that stands on `y` and faces +z, `size` high. `on`: whether its screen shows
 * what the kit's screens are showing.
 */
export function television(p: Pieces, x: number, y: number, z: number, size: number, look: number, on: boolean, turn = 0): void {
  const [w, h, d] = [size * 1.25, size, size * 0.72];
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  const put = (stuff: Parameters<Pieces['put']>[0], colour: number, shape: THREE.BufferGeometry, a: number, b: number, c: number, rx = 0, rz = 0): void =>
    p.put(stuff, colour, shape.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz))), x + a * cos + c * sin, y + b, z - a * sin + c * cos, 0, turn);
  const [stuff, shell, trim] = ([['wood', 0x44260f, 0x17120e], ['dull', 0x24282c, 0x0d0e10], ['wood', 0x5a2a14, 0x1a1512], ['enamel', 0x6a5f45, 0x1c1a16]] as const)[look % 4]!;
  const front = d / 2;
  const [sw, sh] = [w * 0.7, h * 0.76];
  const sx = -w * 0.105;
  put(stuff, shell, chunk(w, h, d * 0.62, size * 0.035), 0, h / 2, front - d * 0.36);
  put('dull', trim, chunk(w * 0.78, h * 0.76, d * 0.4, size * 0.09), 0, h * 0.48, -d * 0.3);
  // The front is a frame round the glass, which sits back in it.
  for (const s of [-1, 1]) {
    put(stuff, shell, chunk(w, h * 0.06, d * 0.08), 0, h / 2 + s * h * 0.47, front - d * 0.02);
    put(stuff, shell, chunk(w * 0.035, h, d * 0.08), s * w * 0.4825, h / 2, front - d * 0.02);
    put('metal', 0x6f6a5c, chunk(sw + size * 0.03, size * 0.014, d * 0.05), sx, h / 2 + s * (sh / 2 + size * 0.012), front - d * 0.02);
    put('dull', trim, chunk(size * 0.05, sh, d * 0.05), sx + s * (sw / 2 + size * 0.012), h / 2, front - d * 0.03);
  }
  put('dull', trim, chunk(w * 0.2, h * 0.86, d * 0.05), w * 0.37, h / 2, front - d * 0.03);
  for (const [i, up] of [0.78, 0.6].entries()) {
    put('metal', 0x8a8474, rod(size * 0.052, size * 0.05, 18, size * 0.044), w * 0.37, h * up, front + size * 0.01, Math.PI / 2);
    put('dull', 0x0a0a0a, chunk(size * 0.008, size * 0.05, size * 0.012), w * 0.37, h * up, front + size * 0.036, 0, i * 1.9 + look);
  }
  for (let i = 0; i < 6; i++) put('metal', 0x4a463c, chunk(w * 0.15, size * 0.012, size * 0.012), w * 0.37, h * (0.13 + i * 0.05), front);
  const glass = (out: number): THREE.BufferGeometry =>
    sheet(10, 8, (u, v) => {
      const [a, b] = [u * 2 - 1, v * 2 - 1];
      return [(a * sw * (1 - 0.05 * b ** 4)) / 2, (b * sh * (1 - 0.05 * a ** 4)) / 2, out * size * (1 - a * a * 0.55 - b * b * 0.45)];
    });
  put(on ? 'screen' : 'gloss', on ? 0xffffff : 0x06080a, glass(0.055), sx, h / 2, front - d * 0.05);
  if (on) put('glass', 0x9ab0c0, glass(0.062), sx, h / 2, front - d * 0.045);
  // Aerials, bent like broken horns.
  if (look % 2 === 0) {
    put('dull', trim, chunk(size * 0.22, size * 0.05, size * 0.14, size * 0.02), 0, h + size * 0.02, 0);
    for (const s of [-1, 1]) {
      const bent = s > 0 ? 0.62 : 0.4;
      put('metal', 0x7c7f84, wire([[s * size * 0.05, h, 0], [s * size * 0.22, h + size * 0.36, 0.01], [s * size * bent, h + size * (s > 0 ? 0.42 : 0.72), 0.03]], size * 0.009, 12, 5), 0, 0, 0);
      put('metal', 0x7c7f84, orb(size * 0.018, 8, 6), s * size * bent, h + size * (s > 0 ? 0.42 : 0.72), 0.03);
    }
  }
}

const candle = (p: Pieces, x: number, y: number, z: number, long: number, colour: number, lit_: boolean): void => {
  p.put('dull', colour, rod(0.0065, long, 8), x, y + long / 2, z);
  p.put('dull', 0x080606, rod(0.0012, 0.014, 4), x, y + long + 0.006, z);
  if (lit_) p.put('glow', 0xffc060, spun([[0.0005, 0], [0.006, 0.009], [0.004, 0.022], [0.0005, 0.036]], 8, 8), x, y + long + 0.012, z);
};

const plate = (r: number): THREE.BufferGeometry => spun([[0, 0.004], [r * 0.55, 0.004], [r * 0.66, 0.011], [r, 0.022], [r, 0.026], [r * 0.66, 0.016], [r * 0.5, 0.01], [0, 0.01]], 28);
const LEG = [[0.024, 0], [0.034, 0.05], [0.022, 0.1], [0.03, 0.32], [0.041, 0.46], [0.026, 0.52], [0.043, 0.56], [0.043, 0.7]] as const;

function diningTable(p: Pieces, n: number): void {
  p.put('wood', 0x3d2210, chunk(2.05, 0.045, 1.3, 0.014), 0, 0.75, 0);
  for (const s of [-1, 1]) {
    p.put('wood', 0x331b0c, chunk(1.8, 0.1, 0.025), 0, 0.68, s * 0.55);
    p.put('wood', 0x331b0c, chunk(0.025, 0.1, 1.06), s * 0.9, 0.68, 0);
    for (const t of [-1, 1]) p.put('wood', 0x3d2210, spun(LEG, 16, 26), s * 0.9, 0.02, t * 0.55);
  }
  // A cloth that was white, with places laid for people who are not coming.
  p.put('cloth', 0x6e6552, sheet(40, 10, (u, v) => {
    const [x, z] = [(u - 0.5) * 2.5, (v - 0.5) * 0.62];
    const over = Math.max(0, Math.abs(x) - 1.03);
    return [Math.sign(x) * (Math.min(Math.abs(x), 1.03) + over * 0.08), 0.777 - over * 0.98, z * (1 + over * 0.3) + 0.02 * over * 4 * Math.sin(z * 20)];
  }, 2.5, 0.62));
  for (const [x, z, turn] of [[-0.55, 0.42, 0.1], [0.55, 0.42, -0.1], [-0.55, -0.42, 0.1], [0.55, -0.42, 0.2]] as const) {
    p.put('gloss', 0x9a937e, plate(0.125), x, 0.774, z);
    for (const s of [-1, 1]) p.put('metal', 0x9a9484, chunk(0.012, 0.003, 0.17, 0.001), x + s * 0.17, 0.776, z, 0, turn * s);
  }
  p.put('gloss', 0x3f5f68, spun([[0.0, 0], [0.05, 0.003], [0.082, 0.07], [0.07, 0.15], [0.032, 0.22], [0.04, 0.25]], 24, 26), 0, 0.778, 0);
  for (let i = 0; i < 9; i++) {
    const [a, out] = [i * 2.4 + n, 0.1 + ((i * 7) % 5) * 0.035];
    const tip = [Math.sin(a) * out * 1.5, 1.2 - out * 1.1, Math.cos(a) * out * 1.5] as const;
    p.put('dull', 0x2c2a14, wire([[0, 0.95, 0], [Math.sin(a) * out * 0.5, 1.2, Math.cos(a) * out * 0.5], tip], 0.003, 10, 4));
    p.put('cloth', [0x3a1f16, 0x4a3a20, 0x2f1c1c][i % 3]!, crumpled(0.026, i, 0.5), ...tip);
  }
  for (const x of [-0.3, 0.3]) {
    p.put('metal', 0x7a6430, spun([[0.05, 0], [0.045, 0.01], [0.012, 0.03], [0.016, 0.09], [0.01, 0.14], [0.026, 0.17]], 18, 22), x, 0.778, 0);
    candle(p, x, 0.945, 0, 0.13, 0x9a8f72, false);
  }
  for (const side of [-1, 1]) {
    for (const x of [-0.55, 0.55]) {
      // One of them has been pushed back in a hurry.
      const hurry = side > 0 && x > 0 && n % 2 === 0;
      chair(p, x, side * (hurry ? 1.12 : 0.98), side > 0 ? Math.PI : 0, hurry ? 0.5 : 0.04 * Math.sin(x * 9 + side));
    }
  }
}

/** A chair whose front is towards +z once it is turned. */
function chair(p: Pieces, x: number, z: number, way: number, askew: number): void {
  const turn = way + askew;
  const put = (shape: THREE.BufferGeometry, a: number, y: number, c: number, rx = 0): void =>
    p.put('wood', 0x3a2011, shape.applyMatrix4(new THREE.Matrix4().makeRotationX(rx)), x + a * Math.cos(turn) + c * Math.sin(turn), y, z - a * Math.sin(turn) + c * Math.cos(turn), 0, turn);
  put(chunk(0.44, 0.035, 0.42, 0.014), 0, 0.45, 0);
  for (const s of [-1, 1]) {
    put(rod(0.014, 0.44, 10, 0.02), s * 0.18, 0.22, 0.17);
    put(rod(0.015, 0.5, 10, 0.018), s * 0.18, 0.72, -0.2, -0.1);
    put(rod(0.014, 0.44, 10, 0.02), s * 0.18, 0.22, -0.18);
    put(rod(0.009, 0.36, 8), s * 0.18, 0.16, 0, Math.PI / 2);
    put(rod(0.008, 0.46, 8), s * 0.06, 0.7, -0.2, -0.1);
  }
  put(chunk(0.42, 0.1, 0.025, 0.012), 0, 0.96, -0.225, -0.1);
}

function sofa(p: Pieces, n: number): void {
  const [dark, light] = ([[0x3a2320, 0x4a2d28], [0x24302a, 0x2e3e36]] as const)[n % 2]!;
  p.put('cloth', dark, chunk(2, 0.26, 0.86, 0.05), 0, 0.25, -0.1);
  p.put('cloth', dark, chunk(2, 0.62, 0.24, 0.09), 0, 0.62, -0.46, -0.12);
  for (const s of [-1, 1]) {
    p.put('cloth', dark, chunk(0.24, 0.42, 0.88, 0.09), s * 0.92, 0.42, -0.1);
    p.put('cloth', light, chunk(0.79, 0.17, 0.7, 0.06), s * 0.4, 0.45, 0, 0.02 * s, 0, 0.015 * s);
    p.put('cloth', light, chunk(0.76, 0.44, 0.16, 0.07), s * 0.4, 0.72, -0.31, -0.2);
    for (const z of [-0.45, 0.26]) p.put('wood', 0x2a170b, rod(0.02, 0.13, 10, 0.028), s * 0.88, 0.065, z);
  }
  // Somebody was here a moment ago.
  p.put('cloth', 0x6a5a30, crumpled(0.17, n + 1, 0.12), -0.62, 0.66, -0.12);
  p.put('cloth', 0x4f5a52, sheet(16, 16, (u, v) => {
    const [x, t] = [0.55 + (u - 0.5) * 0.7, v * 1.3];
    const fold = 0.014 * Math.sin(u * 19 + v * 3) + 0.01 * Math.sin(u * 8 - v * 11);
    return t < 0.5 ? [x, 0.95 - t * 0.7 + fold, -0.24 + t * 0.12 + fold] : t < 1 ? [x + fold, 0.565 + fold, -0.18 + (t - 0.5) * 1.1] : [x + fold, 0.56 - (t - 1) * 0.9, 0.375 + fold * 2];
  }, 0.7, 1.3));
  p.put('wood', 0x35200f, chunk(1.1, 0.035, 0.5, 0.012), 0, 0.4, 0.85);
  for (const x of [-0.48, 0.48]) for (const z of [0.65, 1.05]) p.put('wood', 0x35200f, rod(0.016, 0.39, 8, 0.022), x, 0.195, z);
  p.put('gloss', 0x8a8370, spun([[0, 0.002], [0.025, 0.002], [0.038, 0.07], [0.04, 0.085], [0.034, 0.08]], 18), 0.2, 0.42, 0.85);
  p.put('metal', 0x4a4238, ring(0.024, 0.005, 14, 6), 0.245, 0.46, 0.85);
  for (let i = 0; i < 3; i++) p.put('dull', [0x7a7058, 0x6a3a2a, 0x3a4a5a][i]!, chunk(0.2, 0.022, 0.27, 0.002), -0.2, 0.43 + i * 0.022, 0.85, 0, i * 0.35);
}

function sideboard(p: Pieces, n: number): void {
  p.put('wood', 0x3a1e0d, chunk(1.9, 0.86, 0.52, 0.012), 0, 0.53, 0);
  p.put('wood', 0x3a1e0d, chunk(2, 0.04, 0.58, 0.012), 0, 0.98, 0);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = -0.69 + i * 0.46;
      p.put('wood', 0x47270f, chunk(0.43, 0.16, 0.02), x, 0.85, side * 0.265);
      p.put('wood', 0x47270f, chunk(0.43, 0.56, 0.02), x, 0.46, side * 0.265);
      p.put('wood', 0x331a0a, chunk(0.31, 0.44, 0.014), x, 0.46, side * 0.278);
      p.put('metal', 0x7a6430, orb(0.017, 10, 8), x, 0.85, side * 0.29);
      p.put('metal', 0x7a6430, orb(0.014, 10, 8), x + (i % 2 ? -0.18 : 0.18), 0.5, side * 0.29);
    }
  }
  for (const x of [-0.85, 0.85]) for (const z of [-0.18, 0.18]) p.put('wood', 0x2a1508, rod(0.024, 0.1, 10, 0.034), x, 0.05, z);
  // Family photographs, all turned to the wall but one.
  for (let i = 0; i < 4; i++) {
    const [x, h] = [-0.7 + i * 0.24, 0.2 + (i % 2) * 0.06];
    const turn = i === n % 4 ? 0.15 : Math.PI + 0.1 * Math.sin(i * 3);
    p.put('wood', 0x20120a, chunk(0.16, h, 0.018), x, 1 + h / 2, 0.05, -0.16, turn);
    p.put('dull', 0x7a6f58, new THREE.PlaneGeometry(0.12, h - 0.04), x + Math.sin(turn) * 0.011, 1 + h / 2, 0.05 + Math.cos(turn) * 0.011, -0.16, turn);
  }
  // A lamp with a crooked shade, and a radio.
  p.put('gloss', 0x5a4632, spun([[0.08, 0], [0.09, 0.02], [0.05, 0.09], [0.075, 0.18], [0.02, 0.27], [0.012, 0.34]], 22, 26), 0.72, 1, 0);
  p.put('cloth', 0x6e5c3c, rod(0.17, 0.2, 26, 0.1, true), 0.72, 1.4, 0, 0, 0, 0.12);
  p.put('wood', 0x4a2a12, chunk(0.36, 0.22, 0.17, 0.03), 0.3, 1.11, 0);
  p.put('cloth', 0x6a5a38, chunk(0.17, 0.15, 0.01), 0.23, 1.11, 0.085);
  p.put('gloss', 0x8a7a50, rod(0.045, 0.012, 20), 0.4, 1.13, 0.088, Math.PI / 2);
  for (const x of [0.375, 0.425]) p.put('dull', 0x17110c, rod(0.012, 0.02, 12), x, 1.045, 0.09, Math.PI / 2);
}

const CLOTHS = [[0x6a1c20, 0x8a7a52], [0x24465c, 0x8a8468], [0x6e4c18, 0x7a2a24]] as const;

/** A table laid for a birthday, long ago. */
function partyTable(p: Pieces, n: number): void {
  const [cloth, trim] = CLOTHS[n % 3]!;
  const [hx, hz] = [1.1, 0.68];
  p.put('cloth', cloth, chunk(hx * 2, 0.02, hz * 2, 0.008), 0, 0.8, 0);
  /** A point this far round the edge of the table, 0..1, and the way out from it. */
  const round = 2 * (hx * 2 + hz * 2);
  const edge = (u: number): [number, number, number, number] => {
    const t = (((u % 1) + 1) % 1) * round;
    if (t < hx * 2) return [t - hx, hz, 0, 1];
    if (t < hx * 2 + hz * 2) return [hx, hz - (t - hx * 2), 1, 0];
    if (t < hx * 4 + hz * 2) return [hx - (t - hx * 2 - hz * 2), -hz, 0, -1];
    return [-hx, -hz + (t - hx * 4 - hz * 2), -1, 0];
  };
  const drape = (top: number, low: number, out: number) => (u: number, v: number): [number, number, number] => {
    const [x, z, nx, nz] = edge(u);
    const down = 1 - v;
    const fold = down * (0.035 * Math.sin(u * 130) + 0.025 * Math.sin(u * 47 + 1)) + 0.02 * down + out;
    return [x + nx * fold, top - down * (top - low) + (down > 0.9 ? 0.012 * Math.sin(u * 60) : 0), z + nz * fold];
  };
  p.put('cloth', cloth, sheet(200, 6, drape(0.808, 0.05, 0.004), round, 0.75));
  p.put('cloth', trim, sheet(200, 1, drape(0.812, 0.7, 0.014), round, 0.11));
  // The cake, with one slice gone.
  const icing = [0x9a8f78, 0x9a6a6a][n % 2]!;
  let top = 0.83;
  p.put('metal', 0x8a8474, spun([[0, 0], [0.3, 0], [0.31, 0.012], [0, 0.012]], 40), -0.35, 0.812, 0);
  for (const [r, h] of [[0.26, 0.17], [0.18, 0.14], [0.11, 0.1]] as const) {
    p.put('gloss', icing, spun([[0, 0], [r, 0], [r * 1.01, h * 0.5], [r, h - 0.012], [r - 0.012, h], [0, h]], 40), -0.35, top, 0);
    const beads = Math.round(r * 110);
    for (let i = 0; i < beads; i++) {
      const a = (i / beads) * Math.PI * 2;
      p.put('gloss', [0x7a2a30, 0x2f5a7a][n % 2]!, orb(0.0145, 6, 4), -0.35 + Math.sin(a) * r, top + 0.01, Math.cos(a) * r);
      // It has started to run.
      if (i % 2) p.put('gloss', icing, spun([[0.002, -0.03 - 0.05 * Math.abs(Math.sin(i * 5.1))], [0.012, -0.02 - 0.05 * Math.abs(Math.sin(i * 5.1))], [0.009, 0], [0.012, 0.01]], 6, 4), -0.35 + Math.sin(a) * (r + 0.003), top + h - 0.008, Math.cos(a) * (r + 0.003));
    }
    top += h;
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    candle(p, -0.35 + Math.sin(a) * 0.075, top, Math.cos(a) * 0.075, 0.08, [0x8a3a3a, 0x3a5a8a, 0x8a7a3a][i % 3]!, true);
  }
  // Presents, that nobody dares to open.
  for (const [x, z, w, h, turn, colour, ribbon] of [[0.42, 0.24, 0.34, 0.26, 0.4, 0x2f5a44, 0x9a7a2a], [0.8, -0.22, 0.26, 0.18, -0.3, 0x4a2f5a, 0x8a2a2a], [0.4, -0.3, 0.2, 0.13, 0.9, 0x7a4a1c, 0x3a4a6a]] as const) {
    p.put('gloss', colour, chunk(w, h, w, 0.004), x, 0.815 + h / 2, z, 0, turn);
    for (const side of [0, 1]) p.put('gloss', ribbon, chunk(side ? 0.035 : w + 0.004, h + 0.004, side ? w + 0.004 : 0.035, 0.001), x, 0.815 + h / 2, z, 0, turn);
    for (const side of [-1, 1]) p.put('gloss', ribbon, ring(0.04, 0.009, 14, 5), x, 0.84 + h, z, 0.3, turn, side * 0.9);
  }
  for (const [x, z] of [[-0.85, 0.45], [-0.85, -0.4], [0.05, 0.5], [0.05, -0.5], [0.92, 0.45]] as const) {
    p.put('gloss', 0x8f8872, plate(0.1), x, 0.812, z);
    p.put('dull', [0x8a2f2a, 0x9a7a2a, 0x2f5f86][Math.round(Math.abs(x * 10)) % 3]!, spun([[0, 0.002], [0.024, 0.002], [0.033, 0.09], [0.035, 0.092], [0.03, 0.088]], 16), x + 0.15, 0.812, z * 0.92);
  }
  [0xb8342e, 0xc79a2a, 0x2f6f9a].forEach((colour, i) => balloon(p, 0.7 + i * 0.2, 1.95 + ((i * 2 + n) % 3) * 0.17, 0.46 - i * 0.1, 0.17, colour, true));
}

/** A china doll, sitting with its legs out in front of it. Its eyes have gone. */
function doll(p: Pieces, n: number, x: number, y: number, z: number, turn = 0, lean = 0): void {
  const [dress, hair] = [[0x5a2230, 0x24405a, 0x4a5a34, 0x6a5a38, 0x3a2a4a][n % 5]!, [0x140c06, 0x5a3a14, 0x3a1408][n % 3]!];
  const [face, limb] = [0x7a7264, 0x6a6254];
  /** Each part, where it is on the doll. */
  const put = (stuff: Stuff, colour: number, part: THREE.BufferGeometry, a: number, b: number, c: number): void => p.put(stuff, colour, part.translate(a, b, c), x, y, z, lean, turn);
  put('cloth', dress, spun([[0.135, 0], [0.13, 0.03], [0.07, 0.13], [0.05, 0.2], [0, 0.205]], 22), 0, 0, 0);
  put('cloth', 0x8a8270, spun([[0.075, 0], [0.05, 0.018], [0.03, 0.02]], 18), 0, 0.198, 0);
  put('gloss', face, orb(0.066, 22, 16).scale(0.94, 1.08, 0.94), 0, 0.282, 0.004);
  put('dull', hair, orb(0.073, 20, 14).scale(1, 1.06, 0.88), 0, 0.294, -0.018);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) put('dull', hair, orb(0.024, 10, 8), s * 0.066, 0.29 - i * 0.032, -0.008);
    put('dull', 0x010101, orb(0.0135, 12, 10).scale(1, 1.15, 0.6), s * 0.0245, 0.289, 0.058);
    put('dull', 0x5a2a28, orb(0.012, 10, 8).scale(1, 0.8, 0.3), s * 0.036, 0.262, 0.053);
    put('gloss', limb, rod(0.017, 0.16, 10).rotateX(Math.PI / 2), s * 0.042, 0.025, 0.14);
    put('gloss', 0x0c0a0a, orb(0.024, 12, 8).scale(0.85, 1, 1.2), s * 0.042, 0.03, 0.225);
    put('cloth', dress, rod(0.021, 0.13, 10, 0.017).rotateZ(s * 0.5), s * 0.075, 0.13, 0.02);
    put('gloss', limb, orb(0.017, 10, 8), s * 0.108, 0.072, 0.024);
  }
  put('dull', 0x3a0c0c, orb(0.009, 10, 8).scale(1.4, 0.6, 0.4), 0, 0.245, 0.062);
}

/** Three dolls have sat down to tea. The fourth chair is yours. */
function teaTable(p: Pieces, n: number): void {
  p.put('wood', 0x4a3a2e, rod(0.52, 0.035, 34), 0, 0.5, 0);
  p.put('wood', 0x3a2a20, spun([[0.2, 0], [0.18, 0.03], [0.05, 0.08], [0.045, 0.48]], 20), 0, 0, 0);
  p.put('cloth', 0x8a8270, sheet(48, 1, (u, v) => { const a = u * Math.PI * 2; const r = 0.1 + v * (0.34 + 0.02 * Math.sin(a * 12)); return [Math.sin(a) * r, 0.522, Math.cos(a) * r]; }, 2, 0.4));
  p.put('gloss', 0x7a7468, spun([[0, 0], [0.05, 0], [0.085, 0.05], [0.07, 0.1], [0.03, 0.12], [0.012, 0.13], [0.014, 0.145], [0, 0.15]], 22, 24), 0, 0.525, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + n * 0.4;
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    p.put('gloss', 0x8a8478, plate(0.055), sin * 0.36, 0.524, cos * 0.36);
    p.put('gloss', 0x8a8478, spun([[0, 0], [0.018, 0], [0.032, 0.04], [0.029, 0.04], [0, 0.008]], 16), sin * 0.36, 0.53, cos * 0.36);
    const [x, z] = [sin * 0.78, cos * 0.78];
    p.put('wood', 0x4a2c22, chunk(0.3, 0.03, 0.3), x, 0.3, z, 0, a);
    for (const s of [-1, 1]) for (const t of [-1, 1]) p.put('wood', 0x4a2c22, rod(0.012, 0.3, 8), x + (cos * s + sin * t) * 0.12, 0.15, z + (cos * t - sin * s) * 0.12);
    p.put('wood', 0x4a2c22, chunk(0.3, 0.3, 0.02), x + sin * 0.15, 0.5, z + cos * 0.15, 0, a);
    if (i !== n % 4) doll(p, i + n * 3, x, 0.315, z, a + Math.PI, i === (n + 2) % 4 ? 0.25 : 0);
  }
}

/** Adds what fills its cell to the rest of the furniture. */
export function furnish(p: Pieces, id: StoryId, n: number, tile: string): void {
  if (tile === 't') return teaTable(p, n);
  if (tile === 'b') {
    // Whoever slept in it got up in a hurry.
    bedstead(p, 1.35);
    return unmade(p, 1.35);
  }
  if (id === 'inside') return [diningTable, sofa, sideboard][n % 3]!(p, n);
  if (id === 'watching') return partyTable(p, n);
  p.put('wood', 0x3a2413, chunk(2.3, 0.05, 2.3, 0.012), 0, 0.56, 0);
  for (const s of [-1, 1]) {
    p.put('wood', 0x2c1a0d, chunk(2.16, 0.1, 0.03), 0, 0.48, s * 1.06);
    p.put('wood', 0x2c1a0d, chunk(0.03, 0.1, 2.16), s * 1.06, 0.48, 0);
    for (const t of [-1, 1]) p.put('metal', 0x35383b, chunk(0.05, 0.54, 0.05), s * 1.02, 0.27, t * 1.02);
    p.put('wood', 0x2c1a0d, chunk(2.05, 0.03, 0.9), 0, 0.14, s * 0.5);
  }
  // Four sets, back to back, so that there is always one looking at you.
  ([[-0.55, 0.52, 0.72, 0], [0.56, 0.6, 0.58, 0.12], [-0.52, -0.6, 0.54, Math.PI - 0.15], [0.52, -0.52, 0.68, Math.PI]] as const).forEach(([x, z, size, turn], i) => television(p, x, 0.585, z, size, i + n, (i + n) % 2 === 0 || i === 3, turn));
  // One that fell.
  if (n % 2) television(p, 0.3, 0.155, 0.62, 0.32, 1, true, 0.3);
}

type Add = (color: number, w: number, h: number, d: number, x: number, y: number, z: number) => THREE.Mesh;

/** Adds a painted box that stands on `y`. */
const boxes =
  (group: THREE.Group): Add =>
  (color, w, h, d, x, y, z) => {
    const made = mesh(new THREE.BoxGeometry(w, h, d), lit(color), x, y + h / 2, z);
    group.add(made);
    return made;
  };

/** What fills a cell of the last story while everything there is still painted: crates and drums. */
export function crates(): THREE.Group {
  const group = new THREE.Group();
  const add = boxes(group);
  add(0x7a5a34, 1.3, 1.2, 1.3, -0.62, 0, -0.55);
  add(0x5c4426, 1.36, 0.1, 1.36, -0.62, 0.55, -0.55);
  add(0x4a5a5c, 1.1, 0.8, 1.2, 0.7, 0, 0.65);
  for (const [x, z] of [[0.75, -0.65], [-0.7, 0.8]] as const) {
    group.add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.15, 18), lit(0x8a3b22), x, 0.575, z));
    for (const y of [0.35, 0.8]) group.add(mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.05, 18), lit(0x3a2a22), x, y, z));
  }
  return group;
}

export function paintDoor(): HTMLCanvasElement {
  return paint(128, 192, (ctx) => {
    ctx.fillStyle = '#3a2a20';
    ctx.fillRect(0, 0, 128, 192);
    ctx.fillStyle = '#7b4b2c';
    ctx.fillRect(10, 8, 108, 184);
    ctx.fillStyle = '#5a351d';
    for (const [x, y, w, h] of [[22, 22, 36, 62], [70, 22, 36, 62], [22, 104, 36, 70], [70, 104, 36, 70]] as const) ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#e8c35a';
    ctx.beginPath();
    ctx.arc(108, 98, 5, 0, Math.PI * 2);
    ctx.fill();
  });
}

/** The way out: a panelled door in its frame, that stands on y = 0 and faces +z. */
export function makeDoor(kit: Kit): THREE.Group {
  const p = pieces(kit, 41);
  const [paint_, frame] = [0x3a1f16, 0x20140e];
  p.put('wood', paint_, chunk(1.5, 2.36, 0.05), 0, 1.18, 0.02);
  for (const s of [-1, 1]) {
    p.put('wood', frame, chunk(0.16, 2.5, 0.13), s * 0.83, 1.25, 0.03);
    for (const [y, h] of [[0.62, 0.86], [1.72, 0.98]] as const) {
      p.put('wood', 0x4a281c, chunk(0.52, h, 0.03, 0.012), s * 0.34, y, 0.05);
      for (const t of [-1, 1]) {
        p.put('wood', frame, chunk(0.6, 0.028, 0.03), s * 0.34, y + t * (h / 2 + 0.02), 0.052);
        p.put('wood', frame, chunk(0.028, h + 0.06, 0.03), s * 0.34 + t * 0.29, y, 0.052);
      }
    }
    for (const y of [0.35, 1.2, 2.05]) p.put('metal', 0x5a5040, rod(0.014, 0.12, 8), -0.74, y, 0.05);
  }
  p.put('wood', frame, chunk(1.84, 0.16, 0.15), 0, 2.45, 0.035);
  p.put('metal', 0x8a7030, chunk(0.07, 0.24, 0.012), 0.66, 1.08, 0.05);
  p.put('metal', 0x8a7030, wire([[0.66, 1.12, 0.05], [0.66, 1.12, 0.11], [0.6, 1.12, 0.125], [0.54, 1.115, 0.12]], 0.011, 12, 8));
  p.put('dull', 0x020202, rod(0.008, 0.004, 10), 0.66, 1.02, 0.058, Math.PI / 2);
  // Bolts and a chain: it takes a while to open.
  for (const y of [0.9, 1.45]) {
    p.put('metal', 0x5a5c5e, rod(0.012, 0.3, 8), 0.62, y + 0.12, 0.075, 0, 0, Math.PI / 2);
    for (const x of [0.52, 0.72]) p.put('metal', 0x5a5c5e, chunk(0.03, 0.05, 0.03), x, y + 0.12, 0.065);
  }
  p.put('metal', 0x3a3c3e, chunk(0.62, 0.24, 0.1, 0.012), 0, 2.68, 0.03);
  return p.done();
}

export interface Closet {
  readonly group: THREE.Group;
  /** `inside`: the player is in this one. `opened`: and he has pulled its doors open. */
  animate(inside: boolean, opened: boolean): void;
}

/** The light somebody left on in a closet, behind the coats. */
const paintLeftOn = (): HTMLCanvasElement =>
  paint(64, 96, (ctx) => {
    const glow = ctx.createRadialGradient(32, 16, 2, 32, 34, 72);
    [[0, '#ffdf9a'], [0.12, '#c98a3c'], [0.45, '#5e3410'], [1, '#160a03']].forEach(([at, colour]) => glow.addColorStop(at as number, colour as string));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 64, 96);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let x = 0; x < 64; x += 8) ctx.fillRect(x, 0, 1, 96);
  });

/** How far each door stands open when nobody is in there, and when it has just been used, as an angle. */
const AJAR = [0.05, 0.62] as const;
const WIDE_OPEN = 1.9;

/** A big old closet that stands at the wall on the +z side of its cell: two doors, slats to look out through, a drawer, and coats. */
export function makeCloset(kit: Kit, n: number): Closet {
  const front = CELL / 2 + 0.34;
  const [half, top, back] = [0.76, 2.26, 0.62];
  const [wood, dark, door] = ([[0x3f2310, 0x1c0f07, 0x4f2d14], [0x2c190d, 0x140b06, 0x3a2211], [0x4a2c17, 0x20120a, 0x5a371c]] as const)[n % 3]!;
  const deep = front - back;
  const p = pieces(kit, 51 + n);
  for (const s of [-1, 1]) {
    p.put('wood', wood, chunk(0.05, top - 0.1, deep), s * (half - 0.025), 0.1 + (top - 0.1) / 2, back + deep / 2);
    p.put('wood', wood, chunk(0.09, top - 0.1, 0.05, 0.014), s * (half - 0.045), 0.1 + (top - 0.1) / 2, front);
    for (const z of [front - 0.04, front - 0.3]) p.put('wood', dark, spun([[0.03, 0], [0.05, 0.03], [0.055, 0.07], [0.035, 0.1]], 16, 12), s * (half - 0.07), 0, z);
  }
  for (const [y, h] of [[0.12, 0.05], [0.44, 0.05], [top - 0.06, 0.13]] as const) p.put('wood', wood, chunk(half * 2 - 0.1, h, 0.05, 0.012), 0, y, front);
  p.put('wood', dark, chunk(half * 2 - 0.1, 0.03, deep), 0, 0.43, back + deep / 2);
  p.put('wood', dark, chunk(half * 2, 0.03, deep), 0, top - 0.015, back + deep / 2);
  // The top of it, a step at a time, and what was put up there and forgotten.
  for (const [w, d, y] of [[1.6, 0.42, 0.02], [1.68, 0.47, 0.055], [1.76, 0.52, 0.095]] as const) p.put('wood', wood, chunk(w, 0.04, d, 0.014), 0, top + y, front - 0.16);
  p.put('cloth', [0x3a2415, 0x24303a, 0x43231c][n % 3]!, chunk(0.62, 0.19, 0.34, 0.03), -0.28, top + 0.215, front - 0.17, 0, 0.09);
  for (const x of [-0.46, -0.1]) p.put('metal', 0x7a6430, chunk(0.05, 0.05, 0.012), x, top + 0.24, front + 0.005, 0, 0.09);
  p.put('cloth', [0x6a5a42, 0x4a2a30, 0x4a5240][n % 3]!, rod(0.17, 0.2, 26), 0.42, top + 0.215, front - 0.16);
  p.put('cloth', 0x2a2018, rod(0.178, 0.05, 26), 0.42, top + 0.3, front - 0.16);
  // One long drawer.
  p.put('wood', door, chunk(half * 2 - 0.2, 0.25, 0.03, 0.012), 0, 0.28, front + 0.012);
  p.put('wood', dark, chunk(half * 2 - 0.34, 0.13, 0.012, 0.005), 0, 0.28, front + 0.024);
  for (const x of [-0.38, 0.38]) {
    p.put('metal', 0x8a7030, orb(0.014, 10, 8), x, 0.3, front + 0.04);
    p.put('metal', 0x8a7030, ring(0.032, 0.005, 18, 6), x, 0.27, front + 0.045);
  }
  // Coats on their hangers, one of them with nobody's shape in it.
  p.put('metal', 0x5a5448, rod(0.014, half * 2 - 0.1, 12), 0, 2.02, back + 0.36, 0, 0, Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const x = -0.54 + i * 0.27 + 0.03 * Math.sin(i * 5 + n);
    p.put('metal', 0x6a6458, wire([[x, 2, back + 0.36], [x, 2.055, back + 0.375], [x, 2.04, back + 0.34], [x, 1.96, back + 0.36]], 0.004, 10, 4));
    coat(p, x, 1.94, back + 0.36, [0x35181c, 0x1c2a33, 0x2a2f1c, 0x463a24, 0x1a1a1e][(i + n) % 5]!, 0.72 + ((i * 3 + n) % 4) * 0.16);
  }
  for (const x of [-0.42, -0.27, 0.3, 0.45]) p.put('dull', 0x120d0a, chunk(0.09, 0.08, 0.26, 0.03), x, 0.49, back + 0.42, 0, 0.2 * Math.sin(x * 9));
  const group = p.done();
  const light = mesh(new THREE.PlaneGeometry(half * 2 - 0.06, top - 0.45), new THREE.MeshBasicMaterial({ map: texture(paintLeftOn()) }), 0, 0.45 + (top - 0.45) / 2, back + 0.02);
  group.add(light);
  const [wide, tall, low] = [half - 0.095, 1.66, 0.48];
  const doors = [-1, 1].map((side) => {
    const d = pieces(kit, 61 + n * 2 + side);
    for (const x of [0.035, wide - 0.035]) d.put('wood', door, chunk(0.07, tall, 0.035, 0.01), -side * x, tall / 2, 0);
    for (const [y, h] of [[0.045, 0.09], [0.7, 0.09], [tall - 0.045, 0.09]] as const) d.put('wood', door, chunk(wide - 0.12, h, 0.033, 0.008), (-side * wide) / 2, y, 0);
    // Slats above, to look out through, and a panel below.
    for (let y = 0.78; y < tall - 0.1; y += 0.074) d.put('wood', door, chunk(wide - 0.12, 0.007, 0.044, 0.003), (-side * wide) / 2, y, 0, 0.62);
    d.put('wood', dark, chunk(wide - 0.12, 0.6, 0.012), (-side * wide) / 2, 0.37, -0.004);
    d.put('wood', door, chunk(wide - 0.24, 0.42, 0.024, 0.012), (-side * wide) / 2, 0.37, 0.004);
    d.put('metal', 0x8a7030, chunk(0.032, 0.15, 0.006, 0.003), -side * (wide - 0.035), 0.72, 0.02);
    d.put('metal', 0x8a7030, orb(0.021, 14, 10), -side * (wide - 0.035), 0.75, 0.045);
    if (side > 0) d.put('metal', 0x5a5040, wire([[-wide + 0.035, 0.68, 0.02], [-wide + 0.035, 0.68, 0.06], [-wide + 0.05, 0.665, 0.075], [-wide + 0.035, 0.65, 0.06]], 0.004, 14, 6));
    for (const y of [0.2, tall - 0.2]) d.put('metal', 0x8a7030, rod(0.009, 0.08, 8), 0, y, 0.02);
    const made = d.done();
    made.position.set(side * (half - 0.09), low, front + 0.005);
    group.add(made);
    return made;
  });
  const swing: number[] = [...AJAR];
  let was = false;
  return {
    group,
    animate(inside, opened) {
      // Getting in or out, the doors have to open first.
      if (inside !== was) swing.fill(1.25);
      was = inside;
      swing.forEach((now, i) => {
        swing[i] = now + ((opened ? WIDE_OPEN : inside ? 0 : AJAR[i]!) - now) * (opened ? 0.3 : 0.1);
        doors[i]!.rotation.y = (i ? 1 : -1) * swing[i]!;
      });
      // With you in there it would give you away.
      light.visible = !inside;
    },
  };
}

export interface Windows {
  readonly group: THREE.Group;
  /** `since` is how long ago they broke, in seconds. */
  animate(broken: boolean, since: number): void;
}

const SHARDS_EACH = 26;
/** By now every piece of glass is on the floor. */
const SETTLED = 2;

/** All the windows at once. Each is on a wall at `x`, `z`, and looks into the room along `dx`, `dz`. */
export function makeWindows(kit: Kit, spots: readonly (Point & { dx: number; dz: number; up: number })[]): Windows {
  const group = new THREE.Group();
  const [frames, panes, teeth] = [pieces(kit, 71), pieces(kit, 72), pieces(kit, 73)];
  const { wide, tall, y } = WINDOW;
  const painted = 0x5a5443;
  spots.forEach(({ x, z, dx, dz, up }, n) => {
    const way = Math.atan2(dx, dz);
    for (const p of [frames, panes, teeth]) p.from(x, up, z, way);
    for (const s of [-1, 1]) {
      // The wall is thick: there is a way through it before the glass.
      frames.put('wood', painted, chunk(0.03, tall * 2, 0.26), s * (wide - 0.012), y, -0.12);
      frames.put('wood', painted, chunk(wide * 2, 0.03, 0.26), 0, y + s * (tall - 0.012), -0.12);
      frames.put('wood', painted, chunk(0.11, tall * 2 + 0.22, 0.035), s * (wide + 0.045), y, 0.015);
      frames.put('wood', painted, chunk(wide * 2 + 0.24, 0.11, 0.04), 0, y + s * (tall + 0.045), 0.018);
      for (const [w, h, a, b] of [[0.05, tall * 2, s * (wide - 0.045), 0], [wide * 2, 0.05, 0, s * (tall - 0.045)]] as const) frames.put('wood', painted, chunk(w, h, 0.045), a, y + b, -0.17);
      // Curtains, that have been there as long as the paper.
      frames.put('cloth', 0x3a2f26, sheet(18, 10, (u, v) => {
        const a = (u - 0.5) * 0.42 * (0.72 + 0.5 * Math.abs(v - 0.38));
        return [s * (wide + 0.1) + a, 0.35 + v * 2.2, 0.1 + 0.035 * Math.sin(u * 27 + 2 * Math.sin(v * 2)) * (1.1 - 0.5 * v)];
      }, 0.7, 2.2));
      frames.put('metal', 0x6a5228, orb(0.032, 12, 8), s * 1.16, 2.58, 0.1);
    }
    frames.put('wood', painted, chunk(wide * 2 + 0.3, 0.04, 0.17), 0, y - tall - 0.01, 0.06);
    frames.put('metal', 0x6a5228, rod(0.014, 2.3, 10), 0, 2.58, 0.1, 0, 0, Math.PI / 2);
    panes.put('wood', painted, chunk(0.035, tall * 2, 0.035), 0, y, -0.17);
    panes.put('wood', painted, chunk(wide * 2, 0.035, 0.035), 0, y, -0.17);
    panes.put('glass', 0x7a90a8, new THREE.PlaneGeometry(wide * 2, tall * 2), 0, y, -0.17);
    // Broken: what is left of the bars, and teeth of glass all the way round.
    teeth.put('wood', painted, chunk(0.035, 0.34, 0.035), 0, y + tall - 0.17, -0.17, 0, 0, 0.05);
    teeth.put('wood', painted, chunk(0.3, 0.035, 0.035), -wide + 0.15, y, -0.17, 0, 0, 0.12);
    for (let i = 0; i < 34; i++) {
      const [side, own] = [i % 4, Math.abs(Math.sin(i * 12.9 + n * 7.7))];
      const [along, deep] = [((Math.floor(i / 4) + 0.5) / 8.5 - 0.5) * 2, 0.08 + own * 0.3];
      const [reach, half] = side % 2 ? [wide, tall] : [tall, wide];
      const tooth = new THREE.BufferGeometry();
      const lean = (Math.sin(i * 5.1) * deep) / 2;
      tooth.setAttribute('position', new THREE.Float32BufferAttribute([along * half - 0.09, reach, 0, along * half + 0.09, reach, 0, along * half + lean, reach - deep, 0.015], 3));
      tooth.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0.2, 0, 1, 0, 0.2, 1], 3));
      tooth.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
      teeth.put('glass', 0xc8dcf4, tooth, 0, y, -0.17, 0, 0, (side * Math.PI) / 2);
    }
  });
  const [whole, smashed] = [panes.done(), teeth.done()];
  const shine_ = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
  const moonlight = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.7, 3.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: texture(paintMoonlight()), color: 0x6a7a90, ...shine_ }), spots.length);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xa9c8f5, emissive: 0x1a2a40, side: THREE.DoubleSide, transparent: true, opacity: 0.55, roughness: 0.05, clearcoat: 1 });
  const shards = new THREE.InstancedMesh(new THREE.CircleGeometry(0.075, 3), glass, spots.length * SHARDS_EACH);
  const at = new THREE.Object3D();
  spots.forEach(({ x, z, dx, dz, up }, i) => {
    at.rotation.set(0, Math.atan2(dx, dz), 0);
    at.position.set(x + dx * 1.7, up + 0.02, z + dz * 1.7);
    at.updateMatrix();
    moonlight.setMatrixAt(i, at.matrix);
  });
  // Each piece: along the window, up it, how fast it flies in and spins, and its size.
  const flying = Array.from({ length: shards.count }, () => [Math.random() - 0.5, Math.random(), Math.random(), Math.random() - 0.5, Math.random()] as const);
  for (const each of [moonlight, shards]) each.frustumCulled = false;
  group.add(frames.done(), whole, smashed, moonlight, shards);
  let drawn = -1;
  return {
    group,
    animate(broken, since) {
      whole.visible = !broken;
      smashed.visible = moonlight.visible = shards.visible = broken;
      const age = Math.min(since, SETTLED);
      if (!broken || age === drawn) return;
      drawn = age;
      flying.forEach(([along, up, fast, spin, size], i) => {
        const { x, z, dx, dz, up: floor } = spots[Math.floor(i / SHARDS_EACH)]!;
        const top = 0.95 + up * 1.4;
        const lands = Math.sqrt(top / 4.9);
        const t = Math.min(age, lands);
        const into = 0.05 + t * (0.6 + fast * 3.4);
        const aside = along * 1.4 * (1 + t);
        at.position.set(x + dx * into + dz * aside, floor + Math.max(0.025, top - 4.9 * t * t), z + dz * into - dx * aside);
        // Flat on the floor in the end, at whatever angle it stopped.
        at.rotation.set(t < lands ? spin * t * 22 : -Math.PI / 2, t < lands ? along * t * 18 : 0, spin * 9);
        at.scale.set(0.3 + size * 1.1, 0.3 + (1 - size) * 1.2, 1);
        at.updateMatrix();
        shards.setMatrixAt(i, at.matrix);
      });
      at.scale.setScalar(1);
      shards.instanceMatrix.needsUpdate = true;
    },
  };
}

export interface Job {
  readonly group: THREE.Group;
  readonly glow: number;
  animate(time: number): void;
  /** How it looks before and after it is done. */
  set(done: boolean): void;
}

/** A job that swaps one lot of shapes for another when it is done. Everything outside the two stays. */
export function chore(build: (p: Pieces, was: Pieces, is: Pieces) => void): (kit: Kit) => Job {
  return (kit) => {
    const all = [pieces(kit, 81), pieces(kit, 82), pieces(kit, 83)] as const;
    build(...all);
    const group = new THREE.Group();
    const [stays, was, is] = all.map((one) => one.done()) as [THREE.Group, THREE.Group, THREE.Group];
    group.add(stays, was, is);
    return {
      group,
      glow: 0xffd36a,
      animate: () => undefined,
      set(done) {
        was.visible = !done;
        is.visible = done;
      },
    };
  };
}

/** A leaf as long as this that bends as it goes: up and over for 1, straight for 0. */
const leaf = (long: number, wide: number, bend: number): THREE.BufferGeometry =>
  sheet(4, 8, (u, v) => {
    const half = wide * Math.sin(Math.min(1, v * 1.02) * Math.PI) ** 0.7 * (1 - 0.3 * v);
    const a = v * bend;
    const [out, up] = bend ? [(long * (1 - Math.cos(a))) / bend, (long * Math.sin(a)) / bend] : [0, v * long];
    return [(u - 0.5) * half, up - Math.abs(u - 0.5) * half * 0.35, out];
  });

/** The same, but everything is this many times as big. */
const sized = (p: Pieces, size: number): Pick<Pieces, 'put'> => ({
  put: (stuff, colour, part, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => p.put(stuff, colour, part.scale(size, size, size), x * size, y * size, z * size, rx, ry, rz),
});

/** An iron bed with a mattress on it. */
function bedstead(at: Pieces, size = 1): void {
  const p = sized(at, size);
  for (const x of [-0.54, 0.54]) {
    p.put('metal', 0x2c2a28, rod(0.022, 1.02, 12), x, 0.51, -0.76);
    p.put('metal', 0x2c2a28, rod(0.022, 0.62, 12), x, 0.31, 0.72);
    for (const [y, z] of [[1.04, -0.76], [0.64, 0.72]] as const) p.put('metal', 0x7a6430, orb(0.034, 14, 10), x, y, z);
    p.put('metal', 0x2c2a28, chunk(0.03, 0.05, 1.44), x, 0.28, -0.02);
  }
  for (const [y, z] of [[0.96, -0.76], [0.58, -0.76], [0.56, 0.72], [0.26, 0.72]] as const) p.put('metal', 0x2c2a28, rod(0.014, 1.08, 10), 0, y, z, 0, 0, Math.PI / 2);
  for (let i = -4; i <= 4; i++) {
    p.put('metal', 0x2c2a28, rod(0.008, 0.38, 8), i * 0.115, 0.77, -0.76);
    p.put('metal', 0x2c2a28, rod(0.008, 0.3, 8), i * 0.115, 0.41, 0.72);
  }
  p.put('cloth', 0x6f6858, chunk(1.03, 0.2, 1.42, 0.05), 0, 0.4, -0.02);
}

/** Its blanket, thrown back. */
function unmade(at: Pieces, size = 1): void {
  const p = sized(at, size);
  p.put('cloth', 0x2f4456, sheet(34, 30, (u, v) => {
    const [x, z] = [-0.4 + u * 1.05, -0.1 + v * 0.85];
    const fold = Math.abs(Math.sin(x * 9 + Math.sin(z * 7) * 2)) * 0.09 + Math.abs(Math.sin(z * 11 + x * 4)) * 0.07 + 0.05 * Math.sin(x * 23 + z * 9) * Math.sin(z * 5);
    const over = Math.max(0, x - 0.5);
    return [Math.min(x, 0.55 + 0.02 * Math.sin(z * 9)), 0.52 + fold - over * 3, z + 0.05 * Math.sin(x * 8)];
  }, 1, 0.85));
  p.put('cloth', 0x8a8474, crumpled(0.17, 3, 0.1).scale(1.3, 0.6, 0.85), -0.22, 0.58, -0.42, 0, 0.7);
}

/** Its blanket, as it should be. */
function made(at: Pieces, size = 1): void {
  const p = sized(at, size);
  p.put('cloth', 0x2f4456, sheet(30, 24, (u, v) => {
    const [x, z] = [(u - 0.5) * 1.62, -0.34 + v * 1.05];
    const over = Math.max(0, Math.abs(x) - 0.53);
    return [Math.sign(x) * (Math.min(Math.abs(x), 0.53) + over * 0.1), 0.525 - over * 1.05 + 0.006 * Math.sin(z * 14 + x * 5) + 0.02 * Math.cos(x * 2.6), z + over * 0.12 * Math.sin(z * 20)];
  }, 1.6, 1.05));
  p.put('cloth', 0x9a9484, sheet(20, 3, (u, v) => [(u - 0.5) * 1.07, 0.548 + 0.02 * Math.cos((u - 0.5) * 2.8), -0.36 + v * 0.14]));
  p.put('cloth', 0xa09a8a, chunk(0.72, 0.16, 0.34, 0.07), 0, 0.57, -0.52, -0.16);
}

/** The housework, by number. The names are in messages.ts, as `horror.chore.0` to `9`. */
const CHORES: readonly ((kit: Kit) => Job)[] = [
  // Wash up: a sink with a tower of dirty plates.
  chore((p, was, is) => {
    p.put('enamel', 0x4a5244, chunk(1.16, 0.8, 0.62), 0, 0.44, -0.02);
    p.put('dull', 0x0d0c0a, chunk(1.1, 0.08, 0.56), 0, 0.04, -0.03);
    for (const x of [-0.285, 0.285]) {
      p.put('enamel', 0x566050, chunk(0.53, 0.66, 0.02), x, 0.46, 0.295);
      p.put('metal', 0x8a8474, wire([[x - Math.sign(x) * 0.2, 0.68, 0.3], [x - Math.sign(x) * 0.2, 0.68, 0.33], [x - Math.sign(x) * 0.2, 0.56, 0.33], [x - Math.sign(x) * 0.2, 0.56, 0.3]], 0.006, 12, 6));
    }
    // The top goes round the basin.
    for (const [w, d, x, z] of [[0.62, 0.68, 0.29, 0], [0.08, 0.68, -0.56, 0], [0.5, 0.12, -0.27, -0.28], [0.5, 0.1, -0.27, 0.29]] as const) p.put('wood', 0x4a3018, chunk(w, 0.045, d), x, 0.862, z);
    p.put('enamel', 0x8a877c, sheet(14, 14, (u, v) => {
      const [a, b] = [u * 2 - 1, v * 2 - 1];
      return [a * 0.25, -0.19 * (1 - Math.max(Math.abs(a), Math.abs(b)) ** 6), -b * 0.23];
    }, 0.5, 0.46), -0.27, 0.884, 0.01);
    p.put('metal', 0x5a5850, rod(0.03, 0.006, 16), -0.27, 0.70, 0.01);
    p.put('metal', 0xa09c90, wire([[-0.27, 0.88, -0.27], [-0.27, 1.16, -0.27], [-0.27, 1.22, -0.2], [-0.27, 1.2, -0.1], [-0.27, 1.13, -0.08]], 0.014, 22, 10));
    for (const x of [-0.39, -0.15]) {
      p.put('metal', 0xa09c90, rod(0.014, 0.06, 12), x, 0.91, -0.28);
      for (const turn of [0.3, 1.87]) p.put('metal', 0xa09c90, rod(0.007, 0.075, 8), x, 0.945, -0.28, Math.PI / 2, 0, turn);
    }
    for (let i = 0; i < 7; i++) for (const y of [1.0, 1.16]) p.put('gloss', 0x8a8672, chunk(0.155, 0.155, 0.01, 0.004), -0.48 + i * 0.16, y, -0.345);
    for (let i = 0; i < 8; i++) was.put('gloss', i % 3 ? 0x8f8a78 : 0x6a5c40, plate(0.14 - (i % 3) * 0.012), 0.3 + 0.018 * Math.sin(i * 3), 0.886 + i * 0.026, 0.02 + 0.015 * Math.cos(i * 5), 0.05 * Math.sin(i * 2), i, 0.05 * Math.cos(i * 3));
    was.put('metal', 0x3a3a3a, spun([[0, 0], [0.1, 0], [0.11, 0.08], [0.115, 0.082], [0.105, 0.08], [0.095, 0.01], [0, 0.01]], 24), -0.25, 0.72, 0.02, 0.35);
    was.put('gloss', 0x3f5a62, spun([[0, 0.003], [0.03, 0.003], [0.042, 0.08], [0.037, 0.078], [0.026, 0.012], [0, 0.012]], 18), 0.5, 0.886, 0.18);
    is.put('metal', 0x8a8c8e, chunk(0.46, 0.012, 0.34), 0.29, 0.892, 0.02);
    for (let i = 0; i < 7; i++) {
      is.put('gloss', 0xb4afa0, plate(0.13), 0.12 + i * 0.055, 1.03, 0.02, 0, 0, Math.PI / 2 - 0.12);
      is.put('metal', 0x8a8c8e, ring(0.07, 0.003, 12, 5, Math.PI), 0.145 + i * 0.055, 0.895, 0.02, 0, Math.PI / 2);
    }
  }),
  // Make the bed.
  chore((p, was, is) => {
    bedstead(p);
    unmade(was);
    made(is);
  }),
  // Water the plant.
  chore((p, was, is) => {
    p.put('dull', 0x6e3820, spun([[0, 0], [0.18, 0], [0.24, 0.32], [0.27, 0.33], [0.275, 0.41], [0.25, 0.41], [0.235, 0.36], [0, 0.35]], 30), 0, 0.02, 0);
    p.put('dull', 0x5a3018, spun([[0, 0], [0.24, 0], [0.28, 0.035], [0.27, 0.035], [0.23, 0.012], [0, 0.012]], 30), 0, 0, 0);
    p.put('plaster', 0x1a110a, crumpled(0.22, 2, 0.08).scale(1, 0.18, 1), 0, 0.37, 0);
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4;
      const [r, long] = [0.03 + (i % 5) * 0.012, 0.36 + ((i * 7) % 6) * 0.055];
      was.put('dull', [0x3a2f12, 0x4a3a18, 0x2c2610][i % 3]!, leaf(long, 0.1, 2.5), Math.sin(a) * r, 0.38, Math.cos(a) * r, 0.12, a);
      is.put('dull', [0x1c4a1c, 0x2a5a24, 0x163c1a][i % 3]!, leaf(long * 1.5, 0.12, 0.5 + (i % 4) * 0.25), Math.sin(a) * r, 0.38, Math.cos(a) * r, 0.08, a);
      if (i % 4 === 0) {
        const [x, y, z] = [Math.sin(a) * 0.17, 0.98 + (i % 3) * 0.07, Math.cos(a) * 0.17];
        is.put('dull', 0x1c4a1c, wire([[Math.sin(a) * r, 0.38, Math.cos(a) * r], [x * 0.7, 0.75, z * 0.7], [x, y, z]], 0.005, 12, 5));
        for (let k = 0; k < 6; k++) is.put('dull', [0xa86a74, 0xa89050, 0xa09a90][(i / 4) % 3]!, leaf(0.075, 0.05, 1), x, y, z, 1.1, k * 1.047);
        is.put('dull', 0x8a6a14, orb(0.014, 8, 6), x, y + 0.012, z);
      }
    }
    for (let i = 0; i < 4; i++) was.put('dull', 0x3a2f12, leaf(0.14, 0.07, 0.6), 0.3 * Math.sin(i * 2), 0.012, 0.3 * Math.cos(i * 2), 1.45, i * 1.7);
  }),
  // Feed the cat, who is black, and looking at something behind you.
  chore((p, was, is) => {
    const fur = 0x040405;
    p.put('dull', fur, spun([[0, 0], [0.17, 0.01], [0.2, 0.09], [0.175, 0.22], [0.115, 0.36], [0.085, 0.44], [0, 0.47]], 26, 30).scale(0.88, 1, 1.05), 0, 0, -0.1);
    p.put('dull', fur, orb(0.105, 22, 16).scale(1.08, 0.94, 1), 0, 0.53, -0.02);
    p.put('dull', fur, orb(0.05, 14, 10).scale(1.15, 0.8, 1), 0, 0.5, 0.07);
    p.put('dull', 0x3a2422, orb(0.011, 8, 6), 0, 0.516, 0.119);
    for (const s of [-1, 1]) {
      p.put('dull', fur, spun([[0.05, 0], [0.034, 0.045], [0.003, 0.105]], 12).scale(1, 1, 0.5), s * 0.068, 0.595, -0.02, -0.1, s * 0.4, -s * 0.24);
      p.put('glow', 0xa8b030, orb(0.021, 14, 10), s * 0.044, 0.548, 0.071);
      p.put('dull', 0x000000, orb(0.012, 8, 8).scale(0.42, 1.3, 1), s * 0.043, 0.548, 0.083);
      p.put('dull', fur, rod(0.03, 0.3, 12, 0.04), s * 0.06, 0.15, 0.07);
      p.put('dull', fur, orb(0.036, 12, 8).scale(1, 0.6, 1.4), s * 0.06, 0.02, 0.1);
      p.put('dull', fur, orb(0.1, 16, 12).scale(0.6, 0.9, 1.2), s * 0.13, 0.1, -0.12);
      for (const k of [-1, 0, 1]) p.put('dull', 0x8a8474, wire([[s * 0.03, 0.5, 0.11], [s * 0.1, 0.505 + k * 0.012, 0.12], [s * 0.17, 0.49 + k * 0.03, 0.1]], 0.0009, 6, 3));
    }
    p.put('dull', fur, wire([[0.05, 0.04, -0.28], [0.22, 0.03, -0.26], [0.3, 0.03, -0.06], [0.24, 0.035, 0.12], [0.16, 0.05, 0.14]], 0.024, 28, 10));
    p.put('gloss', 0x7a2420, spun([[0, 0], [0.12, 0], [0.15, 0.06], [0.145, 0.065], [0.125, 0.056], [0.1, 0.02], [0, 0.018]], 28), 0.02, 0, 0.38);
    was.put('dull', 0x3a2414, crumpled(0.008, 1), 0.06, 0.024, 0.4);
    for (let i = 0; i < 34; i++) is.put('dull', [0x5a3418, 0x6a4020, 0x4a2a12][i % 3]!, crumpled(0.017, i), 0.02 + Math.sin(i * 2.4) * 0.016 * Math.sqrt(i), 0.06 - 0.0009 * i, 0.38 + Math.cos(i * 2.4) * 0.016 * Math.sqrt(i));
  }),
  // Do the washing.
  chore((p, was, is) => {
    p.put('enamel', 0x4e4e48, chunk(0.8, 0.96, 0.68, 0.02), 0, 0.5, 0);
    p.put('enamel', 0x4e4e48, chunk(0.82, 0.03, 0.7, 0.012), 0, 0.99, 0);
    p.put('dull', 0x23262a, chunk(0.76, 0.12, 0.015), 0, 0.89, 0.342);
    p.put('enamel', 0x6a685e, chunk(0.24, 0.085, 0.02), -0.23, 0.89, 0.35);
    p.put('metal', 0x8f8c80, rod(0.04, 0.035, 22, 0.034), 0.1, 0.89, 0.365, Math.PI / 2);
    for (const x of [0.22, 0.27]) p.put('dull', 0x8a8678, chunk(0.026, 0.026, 0.014), x, 0.89, 0.355);
    p.put('metal', 0x9a988e, ring(0.215, 0.034, 40, 10), 0, 0.47, 0.35);
    p.put('dull', 0x1c1e20, ring(0.175, 0.02, 40, 8), 0, 0.47, 0.365);
    p.put('metal', 0x4a4c4e, new THREE.CircleGeometry(0.17, 36), 0, 0.47, 0.345);
    const door = (): THREE.BufferGeometry => new THREE.SphereGeometry(0.24, 28, 8, 0, Math.PI * 2, 0, 0.78).rotateX(Math.PI / 2).translate(0, 0, -0.17);
    p.put('glass', 0x8aa0b0, door(), 0, 0.47, 0.345);
    p.put('dull', 0x8a8678, chunk(0.03, 0.08, 0.03), 0.235, 0.47, 0.38);
    p.put('dull', 0x15171a, chunk(0.2, 0.09, 0.01), 0.25, 0.1, 0.342);
    [0x4a2430, 0x24384a, 0x4a4430].forEach((colour, i) => was.put('cloth', colour, crumpled(0.15 + i * 0.02, i * 2 + 1, 0.3).scale(1.3, 0.62, 1), -0.2 + i * 0.22, 0.08, 0.55 + (i % 2) * 0.06));
    [0x3a5a7a, 0x7a3a4a, 0x7a744a].forEach((colour, i) => is.put('cloth', colour, crumpled(0.085, i * 3, 0.3).scale(1, 1, 0.25), Math.sin(i * 2.1) * 0.08, 0.45 + Math.cos(i * 2.1) * 0.07, 0.355));
    is.put('glow', 0x4ae080, orb(0.012, 10, 8), 0.33, 0.89, 0.352);
  }),
  // Tie up the rubbish.
  chore((p, was, is) => {
    p.put('metal', 0x55585a, spun([[0, 0], [0.24, 0], [0.25, 0.02], [0.29, 0.7], [0.305, 0.71], [0.305, 0.73], [0.285, 0.73], [0.24, 0.03], [0, 0.03]], 34), 0, 0, 0);
    for (let i = 0; i < 22; i++) p.put('metal', 0x55585a, rod(0.0055, 0.62, 5), Math.sin(i * 0.2856) * 0.272, 0.36, Math.cos(i * 0.2856) * 0.272, 0.055 * Math.cos(i * 0.2856), 0, -0.055 * Math.sin(i * 0.2856));
    for (const s of [-1, 1]) p.put('metal', 0x55585a, ring(0.05, 0.007, 14, 6, Math.PI), s * 0.3, 0.56, 0, 0, 0, -s * (Math.PI / 2));
    was.put('gloss', 0x0b0b0d, crumpled(0.29, 4, 0.22), 0, 0.8, 0);
    was.put('gloss', 0x0b0b0d, crumpled(0.2, 6, 0.25), 0.46, 0.16, 0.08);
    was.put('cloth', 0x5a452a, chunk(0.24, 0.16, 0.18, 0.004), -0.04, 1.08, 0.04, 0.4, 0.6, 0.3);
    was.put('cloth', 0x6a5a3a, chunk(0.2, 0.012, 0.3, 0.002), -0.42, 0.01, 0.2, 0, 0.5);
    was.put('metal', 0x8a7a72, rod(0.034, 0.1, 16), -0.34, 0.036, -0.1, Math.PI / 2, 0, 0.8);
    is.put('metal', 0x66696b, spun([[0, 0.1], [0.05, 0.098], [0.24, 0.05], [0.31, 0.015], [0.315, 0], [0.3, 0]], 34, 20), 0, 0.735, 0);
    is.put('metal', 0x66696b, ring(0.05, 0.009, 14, 6, Math.PI), 0, 0.83, 0);
    is.put('gloss', 0x0b0b0d, crumpled(0.2, 6, 0.18), 0.48, 0.19, 0.08);
    is.put('gloss', 0x0b0b0d, crumpled(0.05, 2, 0.4).scale(1, 1.5, 1), 0.48, 0.42, 0.08);
  }),
  // Put the dolls away. They like it better on the shelf: they can see you from there.
  chore((p, was, is) => {
    for (const y of [0.5, 1.02, 1.54]) p.put('wood', 0x3a2414, chunk(1.3, 0.035, 0.32), 0, y, -0.28);
    for (const s of [-1, 1]) p.put('wood', 0x3a2414, chunk(0.04, 1.6, 0.32), s * 0.66, 0.8, -0.28);
    p.put('wood', 0x24160c, chunk(1.3, 1.5, 0.02), 0, 0.82, -0.43);
    [[-0.42, 0.3], [0.1, 0.42], [0.5, 0.18], [-0.12, 0.02]].forEach(([x, z], i) => doll(was, i, x!, 0.1, z!, i * 1.9 + 0.6, i % 2 ? 1.5 : -1.4));
    [[-0.42, 0.52], [0.02, 0.52], [0.44, 0.52], [-0.2, 1.04]].forEach(([x, y], i) => doll(is, i, x!, y!, -0.26, 0.12 * Math.sin(i * 4)));
    doll(p, 4, 0.36, 1.04, -0.26, -0.2);
  }),
  // Wind up the clock on the landing. It stopped at the hour he comes.
  chore((p, was, is) => {
    const case_ = 0x33190b;
    p.put('wood', case_, chunk(0.56, 0.42, 0.36, 0.014), 0, 0.21, -0.25);
    p.put('wood', case_, chunk(0.44, 1.02, 0.3, 0.012), 0, 0.92, -0.27);
    p.put('wood', case_, chunk(0.56, 0.52, 0.36, 0.014), 0, 1.68, -0.25);
    p.put('wood', case_, chunk(0.64, 0.05, 0.42, 0.014), 0, 1.96, -0.25);
    for (const s of [-1, 0, 1]) p.put('wood', case_, spun([[0.02, 0], [0.035, 0.03], [0.012, 0.07], [0.022, 0.1], [0, 0.13]], 14, 14), s * 0.26, 1.98, -0.12);
    p.put('dull', 0x050403, chunk(0.3, 0.8, 0.01), 0, 0.92, -0.115);
    p.put('gloss', 0x8a8064, rod(0.2, 0.012, 40), 0, 1.68, -0.064, Math.PI / 2);
    p.put('metal', 0x8a7030, ring(0.205, 0.012, 40, 8), 0, 1.68, -0.056);
    for (let i = 0; i < 12; i++) p.put('dull', 0x0a0808, chunk(i % 3 ? 0.008 : 0.016, 0.034, 0.003, 0.001), Math.sin(i * 0.5236) * 0.165, 1.68 + Math.cos(i * 0.5236) * 0.165, -0.055, 0, 0, -i * 0.5236);
    const hands = (to: Pieces, hour: number, minute: number): void => {
      for (const [a, long, wide] of [[hour, 0.1, 0.014], [minute, 0.15, 0.009]] as const) to.put('dull', 0x0a0808, chunk(wide, long, 0.004, 0.001), (Math.sin(a) * long) / 2, 1.68 + (Math.cos(a) * long) / 2, -0.05, 0, 0, -a);
    };
    hands(was, 1.6, 0.05);
    hands(is, 2.4, 3.7);
    for (const [to, lean] of [[was, 0.34], [is, -0.12]] as const) {
      to.put('metal', 0x9a7a30, rod(0.005, 0.6, 6), Math.sin(lean) * 0.3, 1.24 - Math.cos(lean) * 0.3, -0.105, 0, 0, lean);
      to.put('metal', 0x9a7a30, rod(0.062, 0.012, 26), Math.sin(lean) * 0.6, 1.24 - Math.cos(lean) * 0.6, -0.1, Math.PI / 2);
    }
    was.put('metal', 0x8a7030, wire([[0.3, 0.012, 0.12], [0.36, 0.012, 0.14], [0.38, 0.012, 0.1], [0.34, 0.012, 0.09], [0.32, 0.012, 0.12]], 0.006, 16, 6));
  }),
  // Let the bath out. That is a lot of hair.
  chore((p, was, is) => {
    p.put('enamel', 0x7a786c, spun([[0, 0.13], [0.24, 0.13], [0.31, 0.26], [0.335, 0.58], [0.365, 0.6], [0.365, 0.62], [0.33, 0.62], [0.295, 0.27], [0.22, 0.16], [0, 0.155]], 40).scale(2, 1, 1), 0, 0, -0.05);
    for (const s of [-1, 1]) for (const t of [-1, 1]) p.put('metal', 0x8a7030, spun([[0.02, 0], [0.045, 0.02], [0.03, 0.09], [0.05, 0.16]], 12, 10), s * 0.4, 0, -0.05 + t * 0.17);
    for (const x of [-0.07, 0.07]) {
      p.put('metal', 0x9a968a, rod(0.014, 0.9, 12), x, 0.45, -0.44);
      p.put('metal', 0x9a968a, wire([[x, 0.88, -0.44], [x, 0.94, -0.42], [x, 0.93, -0.33], [x, 0.86, -0.32]], 0.013, 18, 10));
      for (const turn of [0, Math.PI / 2]) p.put('metal', 0x9a968a, rod(0.007, 0.08, 8), x, 0.97, -0.43, Math.PI / 2, 0, turn);
    }
    was.put('gloss', 0x0a0c0a, new THREE.CircleGeometry(0.318, 40).rotateX(-Math.PI / 2).scale(1.99, 1, 0.98), 0, 0.53, -0.05);
    for (let i = 0; i < 46; i++) {
      const [a, long] = [i * 2.399, 0.14 + ((i * 7) % 9) * 0.035];
      const at = (r: number, off: number): [number, number, number] => [0.12 + Math.sin(a + off) * r * 1.2, 0.534 + (i % 3) * 0.001, -0.03 + Math.cos(a + off) * Math.min(r, 0.25)];
      was.put('gloss', 0x060504, wire([at(0.02, 0), at(long * 0.4, 0.3), at(long * 0.75, 0.1), at(long, 0.5)], 0.0025, 10, 4));
    }
    is.put('dull', 0x2a241a, ring(0.302, 0.005, 40, 5).rotateX(Math.PI / 2).scale(2, 1, 1), 0, 0.42, -0.05);
    is.put('metal', 0x5a5850, rod(0.03, 0.006, 16), -0.4, 0.165, -0.05);
    for (let i = 0; i < 9; i++) is.put('gloss', 0x060504, wire([[-0.4, 0.17, -0.05], [-0.36 + 0.02 * (i % 4), 0.168, -0.05 + Math.sin(i) * 0.06], [-0.26 + 0.03 * (i % 3), 0.168, -0.05 + Math.sin(i * 1.7) * 0.09]], 0.0025, 10, 4));
  }),
  // Rock the cradle. Somebody tucked a doll in.
  chore((p, was, is) => {
    const wood = 0x3f2614;
    for (const s of [-1, 1]) {
      p.put('wood', wood, chunk(0.03, 0.3, 0.86), s * 0.25, 0.42, 0, 0, 0, -s * 0.14);
      p.put('wood', wood, ring(0.5, 0.022, 20, 8, 1.2).rotateZ(-Math.PI / 2 - 0.6), 0, 0.52, s * 0.36);
      for (let i = 0; i < 5; i++) p.put('wood', 0x24140a, chunk(0.008, 0.16, 0.05, 0.002), s * 0.272, 0.43, -0.3 + i * 0.15, 0, 0, -s * 0.14);
    }
    p.put('wood', wood, chunk(0.46, 0.34, 0.03), 0, 0.42, 0.42);
    p.put('wood', wood, chunk(0.5, 0.6, 0.03), 0, 0.55, -0.42);
    p.put('wood', wood, chunk(0.46, 0.03, 0.84), 0, 0.28, 0);
    // The hood.
    p.put('wood', wood, rod(0.27, 0.34, 24, 0.27, true).rotateX(Math.PI / 2).scale(1, 0.75, 1).translate(0, 0, 0), 0, 0.64, -0.26);
    p.put('cloth', 0x8a8270, chunk(0.4, 0.09, 0.78, 0.04), 0, 0.34, 0);
    was.put('cloth', 0x4a3a44, crumpled(0.17, 5, 0.12).scale(1.05, 0.6, 1.5), 0, 0.42, 0.12);
    is.put('cloth', 0x4a3a44, sheet(18, 16, (u, v) => [(u - 0.5) * 0.44, 0.43 + 0.05 * Math.cos((u - 0.5) * 3) + 0.008 * Math.sin(u * 17 + v * 9), -0.1 + v * 0.48], 0.44, 0.5));
    doll(is, 1, 0, 0.42, 0.02, 0, -1.15);
  }),
];

/** A lever under a sign with its shape on. */
function lever(kit: Kit, kind: number): Job {
  const p = pieces(kit, 91 + kind);
  const colour = Number.parseInt(SYMBOLS[kind]!.slice(1), 16);
  p.put('enamel', 0x2c2430, chunk(0.52, 0.9, 0.52, 0.014), 0, 0.47, 0);
  p.put('metal', 0x4a4640, chunk(0.6, 0.06, 0.6, 0.012), 0, 0.03, 0);
  p.put('metal', 0x4a4640, chunk(0.58, 0.05, 0.58, 0.012), 0, 0.945, 0);
  for (let side = 0; side < 4; side++) {
    const [sin, cos] = [Math.round(Math.sin((side * Math.PI) / 2)), Math.round(Math.cos((side * Math.PI) / 2))];
    p.put('metal', 0x4a4640, chunk(0.36, 0.5, 0.014), sin * 0.262, 0.46, cos * 0.262, 0, (side * Math.PI) / 2);
    for (const a of [-0.15, 0.15]) for (const y of [0.25, 0.67]) p.put('metal', 0x8a8474, orb(0.013, 8, 6), sin * 0.272 + cos * a, y, cos * 0.272 + sin * a);
    // Small lamps round the sign.
    for (let i = 0; i < 12; i++) {
      const t = i % 3 / 3 + 1 / 6 - 0.5;
      const [a, b] = [[t, 0.5], [0.5, -t], [-t, -0.5], [-0.5, t]][Math.floor(i / 3)]! as [number, number];
      p.put('glow', 0xffce80, orb(0.017, 8, 6), sin * 0.275 + cos * a * 0.56, 1.95 + b * 0.56, cos * 0.275 - 0.18 - sin * a * 0.56);
    }
  }
  // The slot it moves in, and a toothed wheel at its foot.
  p.put('dull', 0x050505, chunk(0.07, 0.012, 0.42), 0, 0.972, 0.03);
  for (const x of [-0.055, 0.055]) p.put('metal', 0x6a6458, ring(0.17, 0.012, 24, 6, Math.PI), x, 0.965, 0.08, 0, Math.PI / 2);
  p.put('metal', 0x35322e, rod(0.026, 0.62, 12), 0, 1.27, -0.18);
  p.put('dull', 0x14101a, chunk(0.62, 0.62, 0.52, 0.02), 0, 1.95, -0.18);
  const group = p.done();
  const sign = glowing(texture(paintSign(kind)));
  for (let side = 0; side < 4; side++) {
    const face = mesh(new THREE.PlaneGeometry(0.47, 0.47), sign);
    face.position.set(0, 1.95, side % 2 ? 0.313 : 0.263).applyAxisAngle(new THREE.Vector3(0, 1, 0), (side * Math.PI) / 2);
    face.position.z -= 0.18;
    face.rotation.y = (side * Math.PI) / 2;
    group.add(face);
  }
  const a = pieces(kit, 95);
  a.put('metal', 0x8a8a88, rod(0.024, 0.5, 14, 0.016), 0, 0.25, 0);
  a.put('metal', 0x6a6458, orb(0.045, 16, 12), 0, 0.02, 0);
  a.put('metal', 0x8a8a88, ring(0.028, 0.008, 18, 6), 0, 0.43, 0, Math.PI / 2);
  a.put('gloss', colour, orb(0.075, 22, 16), 0, 0.52, 0);
  const arm = a.done();
  arm.position.set(0, 0.97, 0.08);
  group.add(arm);
  let to = -0.7;
  return {
    group,
    glow: colour,
    animate: () => void (arm.rotation.x += (to - arm.rotation.x) * 0.2),
    set(done) {
      to = done ? 1.1 : -0.7;
      sign.color.set(done ? 0x4a4a4a : 0xffffff);
    },
  };
}

/** A machine to shut down. */
function machine(): Job {
  const group = new THREE.Group();
  const face = new THREE.MeshBasicMaterial({ color: 0xff5a2a });
  const [w, h, d] = [0.8, 1.3, 0.6];
  const iron = lit(0x6d747a);
  /** Iron, which horrorWorld.ts makes look like it when it can. */
  const metal = (geometry: THREE.BufferGeometry, x: number, y: number, z: number): THREE.Mesh => {
    const made = mesh(geometry, iron, x, y, z);
    made.userData.metal = true;
    group.add(made);
    return made;
  };
  metal(new THREE.BoxGeometry(w, h, d), 0, h / 2, 0);
  metal(new THREE.BoxGeometry(w + 0.1, 0.1, d + 0.1), 0, 0.05, 0);
  metal(new THREE.BoxGeometry(w + 0.08, 0.07, d + 0.08), 0, h, 0);
  metal(new THREE.CylinderGeometry(0.09, 0.09, 1.7, 14), 0.2, 2.15, 0);
  metal(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 14), 0.2, 1.4, 0);
  metal(new THREE.CylinderGeometry(0.17, 0.17, 0.42, 20), -0.18, 1.5, 0);
  const wheel = metal(new THREE.TorusGeometry(0.13, 0.016, 8, 22), -0.18, 1.78, 0);
  wheel.rotation.x = Math.PI / 2;
  // A furnace behind bars on each side, so it can be seen from any way in.
  for (let side = 0; side < 4; side++) {
    const wide = (side % 2 ? d : w) * 0.72;
    const out = (side % 2 ? w : d) / 2;
    const turn = (side * Math.PI) / 2;
    const put = (one: THREE.Object3D, x: number, y: number, z: number): void => {
      one.position.set(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
      one.rotation.y = turn;
    };
    const panel = mesh(new THREE.PlaneGeometry(wide, h * 0.3), face);
    put(panel, 0, 0.92, out + 0.006);
    group.add(panel);
    for (let i = 0; i < 7; i++) put(metal(new THREE.BoxGeometry(0.022, h * 0.33, 0.03), 0, 0, 0), ((i - 3) / 6) * wide, 0.92, out + 0.025);
    for (const y of [0.92 - h * 0.165, 0.92 + h * 0.165]) put(metal(new THREE.BoxGeometry(wide + 0.08, 0.05, 0.05), 0, 0, 0), 0, y, out + 0.02);
    for (const x of [-1, 1]) for (const y of [0.2, 0.55]) put(metal(new THREE.SphereGeometry(0.018, 8, 6), 0, 0, 0), x * wide * 0.55, y, out);
  }
  return { group, glow: 0xff6a30, animate: () => undefined, set: (done) => void face.color.set(done ? 0x0c0f12 : 0xff5a2a) };
}

export function makeJob(kit: Kit, id: StoryId, { kind, when }: Item): Job {
  if (id === 'watching') return lever(kit, kind);
  return id === 'unknown' && when === 'danger' ? machine() : CHORES[kind]!(kit);
}
