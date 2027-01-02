/**
 * Prison Escape — everything in the prison as shapes: furniture, things to pick up, people, the dog,
 * and what comes at you in a dash. A model is a list of coloured parts that is baked into one mesh,
 * so each costs one draw call, and they all share one material. No model files are loaded.
 *
 * Metres, y up, standing on y = 0. A model's front is towards +z, which is south on the map.
 *
 * Called by: ./escapeWorld3d.ts
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ItemId, ModelId } from './escapeMap';

/** Shape, middle (x, y, z), size (w, h, d), colour, and turns about x, y and z. */
type Part = readonly [shape: 'box' | 'cyl' | 'ball' | 'cone' | 'ring', x: number, y: number, z: number, w: number, h: number, d: number, color: number, rx?: number, ry?: number, rz?: number];

const STEEL = 0x8f9aa5;
const DARK = 0x2b3038;
const WOOD = 0xa9763f;
const WHITE = 0xf1efe6;
const RED = 0xd23c34;
const GOLD = 0xf2c14b;
const NAVY = 0x24406e;
const ORANGE = 0xf07f22;
const SKIN = 0xe7b48c;
const BROWN = 0x6b4526;
const GREEN = 0x4f8f4a;
const Q = Math.PI / 2;

const SHAPES: Record<Part[0], (w: number, h: number, d: number) => THREE.BufferGeometry> = {
  box: (w, h, d) => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.16),
  cyl: (w, h, d) => new THREE.CylinderGeometry(w / 2, d / 2, h, 16),
  ball: (w, h, d) => new THREE.SphereGeometry(0.5, 16, 12).scale(w, h, d),
  cone: (w, h, d) => new THREE.ConeGeometry(0.5, h, 14).scale(w, 1, d),
  // `d` is how thick the ring is.
  ring: (w, h, d) => new THREE.TorusGeometry(0.5, d / 2, 8, 22).scale(w, h, 1),
};

export function bake(parts: readonly Part[]): THREE.BufferGeometry {
  const color = new THREE.Color();
  const baked = parts.map(([shape, x, y, z, w, h, d, hex, rx = 0, ry = 0, rz = 0]) => {
    const raw = SHAPES[shape](w, h, d);
    const geometry = raw.index ? raw.toNonIndexed() : raw;
    if (geometry !== raw) raw.dispose();
    geometry.deleteAttribute('uv');
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    const count = geometry.getAttribute('position').count;
    color.setHex(hex);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
  });
  const merged = mergeGeometries(baked);
  for (const one of baked) one.dispose();
  return merged;
}

/** Four of something, at the corners of a table. */
const legs = (w: number, d: number, h: number, color: number, r = 0.07): Part[] =>
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => ['box', (x! * w) / 2, h / 2, (z! * d) / 2, r, h, r, color]);
const shelf = (color: number): Part[] => [
  ['box', 0, 0.45, -0.15, 1.3, 0.9, 0.6, color],
  ['box', 0, 0.92, -0.15, 1.4, 0.06, 0.7, 0xd9d2c0],
  ['box', -0.32, 0.45, 0.16, 0.56, 0.7, 0.04, 0xffffff],
  ['box', 0.32, 0.45, 0.16, 0.56, 0.7, 0.04, 0xffffff],
  ['ball', -0.1, 0.5, 0.2, 0.06, 0.06, 0.06, DARK],
  ['ball', 0.1, 0.5, 0.2, 0.06, 0.06, 0.06, DARK],
];

export const MODELS: Record<ModelId, readonly Part[]> = {
  bed: [
    ...legs(0.9, 2, 0.45, STEEL),
    ['box', 0, 0.46, 0, 1, 0.1, 2.1, STEEL],
    ['box', 0, 0.58, 0, 0.94, 0.18, 2, WHITE],
    ['box', 0, 0.66, 0.35, 0.98, 0.1, 1.3, 0x5e7f9e],
    ['box', 0, 0.73, -0.72, 0.6, 0.14, 0.36, 0xffffff],
    ['box', 0, 0.75, -1.03, 1, 0.6, 0.06, STEEL],
  ],
  toilet: [
    ['cyl', 0, 0.2, 0, 0.42, 0.4, 0.3, WHITE],
    ['ring', 0, 0.41, 0.03, 0.42, 0.46, 0.09, 0xffffff, Q],
    ['box', 0, 0.62, -0.32, 0.5, 0.5, 0.2, WHITE],
    ['ball', 0.16, 0.9, -0.3, 0.07, 0.05, 0.07, STEEL],
  ],
  table: [...legs(0.8, 0.6, 0.78, DARK), ['box', 0, 0.8, 0, 1, 0.07, 0.8, WOOD], ['box', 0.2, 0.86, 0.1, 0.3, 0.04, 0.22, 0xd6c9a0, 0, 0.4]],
  bench: [...legs(1.5, 0.3, 0.42, DARK), ['box', 0, 0.46, 0, 1.8, 0.08, 0.45, WOOD]],
  washer: [
    ['box', 0, 0.5, 0, 0.95, 1, 0.9, WHITE],
    ['ring', 0, 0.48, 0.46, 0.56, 0.56, 0.1, STEEL],
    ['cyl', 0, 0.48, 0.44, 0.44, 0.05, 0.44, 0x2f5573, Q],
    ['box', 0, 0.9, 0.45, 0.85, 0.13, 0.04, 0xaeb9c4],
    ['ball', 0.3, 0.9, 0.48, 0.08, 0.08, 0.05, RED],
  ],
  rail: [
    ['cyl', -0.8, 0.9, 0, 0.06, 1.8, 0.06, STEEL],
    ['cyl', 0.8, 0.9, 0, 0.06, 1.8, 0.06, STEEL],
    ['cyl', 0, 1.78, 0, 0.05, 1.6, 0.05, STEEL, 0, 0, Q],
    ['box', -0.5, 1.2, 0, 0.1, 1, 0.5, ORANGE],
    ['box', -0.3, 1.2, 0, 0.1, 1, 0.5, ORANGE],
    ['box', 0.55, 1.2, 0, 0.1, 1, 0.5, ORANGE],
  ],
  sink: [['box', 0, 0.84, -0.05, 0.7, 0.2, 0.5, WHITE], ['cyl', 0, 0.4, -0.1, 0.14, 0.8, 0.2, WHITE], ['cyl', 0, 1.02, -0.2, 0.05, 0.22, 0.05, STEEL]],
  shower: [
    ['cyl', 0, 1.3, 0.3, 0.05, 2.1, 0.05, STEEL],
    ['cyl', 0, 2.3, 0.1, 0.05, 0.4, 0.05, STEEL, Q],
    ['cone', 0, 2.22, -0.1, 0.34, 0.16, 0.34, STEEL],
    ['ball', 0, 1.1, 0.24, 0.14, 0.14, 0.1, RED],
    ['cyl', 0, 0.01, -0.3, 0.3, 0.02, 0.3, DARK],
  ],
  workbench: [
    ...legs(2, 0.9, 0.82, 0x5b4630, 0.14),
    ['box', 0, 0.86, 0, 2.4, 0.12, 1.1, WOOD],
    ['box', 0.9, 1.02, 0.3, 0.3, 0.2, 0.24, RED],
    ['box', -0.7, 0.96, 0.1, 0.5, 0.05, 0.1, STEEL, 0, 0.6],
    ['cyl', -0.2, 1, -0.3, 0.16, 0.16, 0.16, 0x2f7fbf],
  ],
  shelf: shelf(0x7d6a52),
  longTable: [
    ...legs(1.5, 0.6, 0.72, STEEL),
    ['box', 0, 0.76, 0, 1.9, 0.07, 0.9, 0xd9c9a3],
    ['box', 0, 0.42, 0.85, 1.8, 0.06, 0.34, 0x7f93a3],
    ['box', 0, 0.42, -0.85, 1.8, 0.06, 0.34, 0x7f93a3],
    ['box', -0.5, 0.81, 0.15, 0.5, 0.03, 0.36, 0x9db36a],
    ['cyl', -0.5, 0.84, 0.15, 0.24, 0.05, 0.18, WHITE],
  ],
  stove: [
    ['box', 0, 0.45, 0, 1.2, 0.9, 0.9, 0xc4ccd4],
    ['box', 0, 0.42, 0.46, 0.9, 0.5, 0.04, DARK],
    ['cyl', -0.3, 0.92, 0, 0.34, 0.04, 0.34, DARK],
    ['cyl', 0.3, 0.92, -0.2, 0.34, 0.04, 0.34, DARK],
    ['cyl', 0.3, 1.1, -0.2, 0.44, 0.34, 0.44, 0xb0362c],
  ],
  fridge: [['box', 0, 1, 0, 0.95, 2, 0.85, 0xe4ebef], ['box', 0, 1.35, 0.43, 0.9, 0.03, 0.02, STEEL], ['cyl', 0.36, 1.1, 0.47, 0.05, 0.36, 0.05, DARK]],
  desk: [
    ['box', 0, 0.76, 0, 1.9, 0.08, 0.9, 0x7a4526],
    ['box', -0.7, 0.37, 0, 0.45, 0.74, 0.8, 0x5d3219],
    ['box', 0.7, 0.37, 0, 0.45, 0.74, 0.8, 0x5d3219],
    ['box', 0, 0.45, 0.36, 1, 0.55, 0.05, 0x6a3b1e],
    ['box', -0.4, 0.82, 0.1, 0.34, 0.03, 0.44, WHITE, 0, 0.2],
    ['cyl', 0.62, 0.95, -0.15, 0.06, 0.3, 0.16, GOLD],
    ['cone', 0.62, 1.16, -0.15, 0.3, 0.2, 0.3, GREEN],
  ],
  lockers: [-0.4, 0, 0.4].flatMap((x): Part[] => [
    ['box', x, 0.95, 0, 0.38, 1.9, 0.5, 0x5c7891],
    ['box', x, 1.5, 0.26, 0.2, 0.03, 0.01, DARK],
    ['box', x, 1.42, 0.26, 0.2, 0.03, 0.01, DARK],
    ['ball', x + 0.12, 1, 0.27, 0.05, 0.05, 0.05, GOLD],
  ]),
  counter: [
    ['box', 0, 0.45, 0, 2, 0.9, 0.7, 0x8a6a44],
    ['box', 0, 0.93, 0, 2.1, 0.07, 0.85, 0xd9d2c0],
    ['box', 0.6, 1.1, 0, 0.5, 0.28, 0.36, 0x5b6b7a],
  ],
  kennel: [
    ['box', 0, 0.5, 0, 1.2, 1, 1.3, 0xb5562f],
    ['box', -0.33, 1.15, 0, 0.9, 0.08, 1.5, 0x5b2a1a, 0, 0, 0.75],
    ['box', 0.33, 1.15, 0, 0.9, 0.08, 1.5, 0x5b2a1a, 0, 0, -0.75],
    ['box', 0, 0.4, 0.64, 0.6, 0.75, 0.06, 0x1d120c],
  ],
  hoop: [
    ['cyl', 0, 1.5, 0, 0.1, 3, 0.1, STEEL],
    ['box', 0, 3, 0.1, 1.2, 0.8, 0.06, WHITE],
    ['box', 0, 2.9, 0.14, 0.5, 0.36, 0.02, RED],
    ['ring', 0, 2.68, 0.42, 0.46, 0.46, 0.06, ORANGE, Q],
  ],
  crate: [['box', 0, 0.5, 0, 1, 1, 1, WOOD], ['box', 0, 0.5, 0.49, 1.02, 0.12, 0.06, BROWN, 0, 0, 0.7], ['box', 0.49, 0.5, 0, 0.06, 0.12, 1.02, BROWN]],
  barrel: [['cyl', 0, 0.45, 0, 0.72, 0.9, 0.72, 0x2f6d8f], ['ring', 0, 0.2, 0, 0.74, 0.74, 0.05, STEEL, Q], ['ring', 0, 0.7, 0, 0.74, 0.74, 0.05, STEEL, Q]],
  bars: [
    ...[-0.8, -0.4, 0, 0.4, 0.8].map((x): Part => ['cyl', x, 1.6, 0, 0.07, 3.2, 0.07, 0x59636e]),
    ['box', 0, 1.1, 0, 2, 0.1, 0.1, 0x59636e],
    ['box', 0, 2.3, 0, 2, 0.1, 0.1, 0x59636e],
  ],
  car: [
    ['box', 0, 0.62, 0, 1.9, 0.62, 4.3, WHITE],
    ['box', 0, 0.6, 0, 1.94, 0.3, 1.5, NAVY],
    ['box', 0, 1.14, -0.2, 1.6, 0.6, 2, 0x1c2733],
    ['box', 0, 1.45, -0.2, 1.5, 0.06, 1.7, WHITE],
    ['box', -0.3, 1.56, -0.2, 0.5, 0.16, 0.26, 0x2f6fff],
    ['box', 0.3, 1.56, -0.2, 0.5, 0.16, 0.26, 0xff3b30],
    ...[[-0.9, 1.3], [0.9, 1.3], [-0.9, -1.35], [0.9, -1.35]].flatMap(([x, z]): Part[] => [
      ['cyl', x!, 0.36, z!, 0.72, 0.26, 0.72, 0x17191c, 0, 0, Q],
      ['cyl', x! * 1.1, 0.36, z!, 0.36, 0.1, 0.36, STEEL, 0, 0, Q],
    ]),
    ['ball', -0.65, 0.68, 2.14, 0.34, 0.22, 0.1, 0xfff6c8],
    ['ball', 0.65, 0.68, 2.14, 0.34, 0.22, 0.1, 0xfff6c8],
    ['box', 0, 0.42, 2.15, 1.5, 0.16, 0.12, DARK],
  ],
  tower: [
    ...legs(2.2, 2.2, 7, 0x6c5a44, 0.25),
    ['box', 0, 7.1, 0, 3.4, 0.25, 3.4, 0x6c5a44],
    ['box', 0, 7.7, 0, 3, 1, 3, 0x7d8b96],
    ['box', 0, 8.6, 0, 2.7, 0.8, 2.7, 0x17222c],
    ['cone', 0, 9.7, 0, 4.6, 1.5, 4.6, 0x8b3a2e],
  ],
  plant: [
    ['cyl', 0, 0.22, 0, 0.5, 0.44, 0.36, 0xb5562f],
    ...[0, 1, 2, 3, 4].map((i): Part => ['ball', Math.cos(i * 1.26) * 0.2, 0.85 + (i % 2) * 0.25, Math.sin(i * 1.26) * 0.2, 0.2, 0.9, 0.34, GREEN, Math.sin(i * 1.26) * 0.5, 0, -Math.cos(i * 1.26) * 0.5]),
  ],
  chimney: [['box', 0, 0.9, 0, 1.3, 1.8, 1.3, 0x9a5340], ['box', 0, 1.85, 0, 1.5, 0.16, 1.5, 0x6e3a2d], ['cyl', 0, 2.1, 0, 0.5, 0.5, 0.5, DARK]],
  helipad: [
    ['cyl', 0, 0.02, 0, 5, 0.04, 5, 0x3c444d],
    ['ring', 0, 0.05, 0, 4.4, 4.4, 0.08, GOLD, Q],
    ['box', -0.6, 0.06, 0, 0.3, 0.04, 2, WHITE],
    ['box', 0.6, 0.06, 0, 0.3, 0.04, 2, WHITE],
    ['box', 0, 0.06, 0, 1, 0.04, 0.3, WHITE],
  ],
  rock: [['ball', 0, 0.4, 0, 1.9, 1.3, 1.6, 0x77716a], ['ball', 0.6, 0.25, 0.5, 1, 0.8, 0.9, 0x8a837a]],
  ladder: [
    ['cyl', -0.3, 2.5, 0.1, 0.06, 5, 0.06, STEEL],
    ['cyl', 0.3, 2.5, 0.1, 0.06, 5, 0.06, STEEL],
    ...Array.from({ length: 12 }, (_, i): Part => ['cyl', 0, 0.3 + i * 0.4, 0.1, 0.05, 0.6, 0.05, STEEL, 0, 0, Q]),
  ],
  vent: [['box', 0, 2.1, 0, 0.9, 0.6, 0.08, 0x6a747e], ...[0, 1, 2, 3].map((i): Part => ['box', 0, 1.92 + i * 0.12, 0.05, 0.76, 0.04, 0.05, DARK, 0.5])],
  fuse: [
    ['box', 0, 1.4, 0, 0.7, 1, 0.16, 0x9aa5a0],
    ['box', 0, 1.5, 0.09, 0.44, 0.4, 0.03, GOLD],
    ['box', -0.03, 1.54, 0.12, 0.06, 0.2, 0.02, DARK, 0, 0, -0.4],
    ['box', 0.03, 1.44, 0.12, 0.06, 0.2, 0.02, DARK, 0, 0, -0.4],
    ['cyl', 0, 2.5, 0, 0.08, 1.3, 0.08, DARK],
  ],
  alarm: [['box', 0, 1.45, 0, 0.34, 0.34, 0.12, RED], ['box', 0, 1.45, 0.07, 0.22, 0.2, 0.02, WHITE], ['cyl', 0, 2.3, 0.05, 0.4, 0.12, 0.4, RED, Q], ['ball', 0, 2.3, 0.12, 0.12, 0.12, 0.1, GOLD]],
  radio: [
    ['box', 0, 0.98, 0, 0.6, 0.34, 0.3, 0x39513c],
    ['cyl', 0.2, 1.3, -0.05, 0.02, 0.6, 0.02, DARK],
    ['cyl', -0.14, 0.98, 0.16, 0.2, 0.03, 0.2, DARK, Q],
    ['ball', 0.16, 1.02, 0.16, 0.07, 0.07, 0.05, RED],
    ['ball', 0.16, 0.9, 0.16, 0.07, 0.07, 0.05, GOLD],
  ],
  mirror: [['box', 0, 1.65, 0, 0.8, 1, 0.06, GOLD], ['box', 0, 1.65, 0.03, 0.68, 0.88, 0.03, 0xbfe3ee]],
  manhole: [['cyl', 0, 0.03, 0, 1.1, 0.06, 1.1, 0x4a5058], ['ring', 0, 0.07, 0, 0.9, 0.9, 0.05, 0x6f7780, Q], ['box', 0, 0.07, 0, 0.6, 0.03, 0.08, 0x6f7780], ['box', 0, 0.07, 0, 0.08, 0.03, 0.6, 0x6f7780]],
  cart: [
    ['box', 0, 0.6, 0, 1.1, 0.8, 0.8, 0x3f6b8a],
    ['ring', 0, 1, 0, 1.2, 0.9, 0.07, STEEL, Q],
    ['ball', -0.2, 1, 0, 0.6, 0.34, 0.5, WHITE],
    ['ball', 0.24, 1, 0.1, 0.5, 0.3, 0.5, 0xf3b57f],
    ...[[-0.45, 0.3], [0.45, 0.3], [-0.45, -0.3], [0.45, -0.3]].map(([x, z]): Part => ['cyl', x!, 0.1, z!, 0.2, 0.06, 0.2, DARK, 0, 0, Q]),
  ],
  frontDoor: [
    ['box', -0.75, 1.3, 0, 1.45, 2.6, 0.12, 0x31583f],
    ['box', 0.75, 1.3, 0, 1.45, 2.6, 0.12, 0x31583f],
    ['box', -0.75, 1.8, 0.05, 0.9, 1, 0.06, 0xcfeaf5],
    ['box', 0.75, 1.8, 0.05, 0.9, 1, 0.06, 0xcfeaf5],
    ['cyl', -0.12, 1.1, 0.12, 0.05, 0.4, 0.05, GOLD],
    ['cyl', 0.12, 1.1, 0.12, 0.05, 0.4, 0.05, GOLD],
  ],
  crack: [
    ['box', 0, 1.3, 0, 0.05, 1, 0.03, 0x151515, 0, 0, 0.2],
    ['box', 0.16, 1.9, 0, 0.05, 0.5, 0.03, 0x151515, 0, 0, -0.5],
    ['box', -0.2, 0.8, 0, 0.05, 0.5, 0.03, 0x151515, 0, 0, -0.6],
    ['box', 0.24, 1.3, 0, 0.04, 0.5, 0.03, 0x151515, 0, 0, 1.2],
    ['box', 0.01, 1.35, 0.01, 0.03, 0.3, 0.03, 0xfff3c0, 0, 0, 0.2],
  ],
  grate: [
    ['cyl', 0, 1.1, 0, 1.7, 0.06, 1.7, 0xd9f4ff, Q],
    ['ring', 0, 1.1, 0.04, 1.75, 1.75, 0.14, STEEL],
    ...[-0.5, -0.17, 0.17, 0.5].map((x): Part => ['cyl', x, 1.1, 0.06, 0.07, 1.5, 0.07, 0x59636e]),
  ],
  lamp: [['box', 0, 3.14, 0, 1.3, 0.08, 0.4, 0xffffff]],
};

/** What the game adds or takes away: shown by the world while the rules say so. */
export const EXTRAS = {
  head: [['ball', 0, 0.9, -0.66, 0.42, 0.46, 0.44, SKIN], ['ball', 0, 1.02, -0.78, 0.5, 0.36, 0.4, BROWN], ['ball', -0.09, 1.12, -0.6, 0.06, 0.03, 0.06, DARK], ['ball', 0.09, 1.12, -0.6, 0.06, 0.03, 0.06, DARK], ['box', 0, 0.74, 0.3, 0.6, 0.26, 1.2, 0x5e7f9e]],
  tunnel: [['cyl', 0, 1, 0, 1, 0.06, 1, 0x1a100a, Q], ['ring', 0, 1, 0.02, 1.05, 1.05, 0.14, 0x7c6a58], ['ball', 0.3, 0.1, 0.3, 0.7, 0.3, 0.5, 0x7c6a58]],
  hole: [['cyl', 0, 1.15, 0.02, 1.7, 0.06, 1.9, 0x9fd4ee, Q], ['box', 0, 0.62, 0.05, 1.5, 0.5, 0.04, 0xe5cf94], ['ring', 0, 1.15, 0.04, 1.75, 1.9, 0.18, 0x6f6a63], ['ball', 0.7, 0.1, 0.4, 0.6, 0.3, 0.5, 0x8d877e]],
  open: [['cyl', 0, 0.08, 0, 1, 0.02, 1, 0x060807], ['cyl', 1.1, 0.06, 0.2, 1.1, 0.06, 1.1, 0x4a5058]],
  plank: [['box', 0, 0.98, 0, 4.2, 0.08, 0.5, WOOD, 0, 0, 0.16]],
  dug: [['ball', 0, 0.02, 0, 1.3, 0.08, 1, 0x1a100a], ['ball', 0.8, 0.1, 0.1, 0.8, 0.5, 0.7, 0x6b4a2c], ['ball', -0.7, 0.08, -0.3, 0.6, 0.34, 0.5, 0x6b4a2c]],
  rotor: [['box', 0, 0, 0, 7, 0.05, 0.3, DARK], ['box', 0, 0, 0, 0.3, 0.05, 7, DARK]],
  heli: [
    ['ball', 0, 1.3, 0.3, 1.9, 1.9, 3, 0xe0523a],
    ['ball', 0, 1.45, 1.1, 1.5, 1.3, 1.6, 0x1c2733],
    ['cyl', 0, 1.6, -2.6, 0.5, 3.6, 0.2, 0xe0523a, Q],
    ['box', 0, 2.1, -4.2, 0.1, 1.2, 0.6, 0xe0523a],
    ['cyl', 0, 2.5, 0.2, 0.16, 0.6, 0.16, DARK],
    ['box', -0.8, 0.2, 0.3, 0.1, 0.1, 2.8, DARK],
    ['box', 0.8, 0.2, 0.3, 0.1, 0.1, 2.8, DARK],
  ],
  ropeLadder: [
    ['cyl', -0.25, -2, 0, 0.04, 5, 0.04, 0xcdb688],
    ['cyl', 0.25, -2, 0, 0.04, 5, 0.04, 0xcdb688],
    ...Array.from({ length: 10 }, (_, i): Part => ['cyl', 0, 0.3 - i * 0.48, 0, 0.05, 0.5, 0.05, WOOD, 0, 0, Q]),
  ],
  hay: [['box', 0, 0.5, 0, 5, 1, 3, 0xe0b84e], ['box', 0.5, 1.4, 0, 3, 0.9, 2.4, 0xebc55c]],
} as const satisfies Record<string, readonly Part[]>;

export const ITEMS: Record<ItemId, readonly Part[]> = {
  spoon: [['ball', 0, 0.03, -0.14, 0.12, 0.04, 0.17, 0xdfe6ec], ['box', 0, 0.03, 0.08, 0.03, 0.02, 0.3, 0xdfe6ec]],
  ball: [['ball', 0, 0.16, 0, 0.34, 0.34, 0.34, ORANGE], ['ring', 0, 0.16, 0, 0.34, 0.34, 0.015, DARK], ['ring', 0, 0.16, 0, 0.34, 0.34, 0.015, DARK, 0, Q]],
  mop: [['cyl', 0, 0.9, 0, 0.05, 1.5, 0.05, WOOD, 0.14], ['ball', 0, 0.14, 0.12, 0.44, 0.28, 0.44, 0xe8dfc8], ['cone', 0, 0.3, 0.1, 0.34, 0.3, 0.34, 0xd6c9a8]],
  paint: [['cyl', 0, 0.16, 0, 0.3, 0.32, 0.3, STEEL], ['cyl', 0, 0.33, 0, 0.27, 0.02, 0.27, 0xe7a57a], ['ring', 0, 0.36, 0, 0.3, 0.3, 0.015, DARK]],
  drill: [['box', 0, 0.16, 0, 0.14, 0.16, 0.34, GOLD], ['box', 0, 0.06, -0.1, 0.1, 0.2, 0.1, DARK], ['cone', 0, 0.16, 0.34, 0.07, 0.34, 0.07, STEEL, Q]],
  wrench: [['box', 0, 0.04, 0, 0.07, 0.04, 0.4, STEEL], ['ring', 0, 0.04, 0.24, 0.16, 0.16, 0.05, STEEL, Q], ['ring', 0, 0.04, -0.24, 0.14, 0.14, 0.05, STEEL, Q]],
  pliers: [['box', -0.05, 0.04, -0.1, 0.04, 0.04, 0.3, RED, 0, 0.2], ['box', 0.05, 0.04, -0.1, 0.04, 0.04, 0.3, RED, 0, -0.2], ['cone', 0, 0.04, 0.14, 0.14, 0.24, 0.06, STEEL, Q]],
  peg: [['box', -0.025, 0.05, 0, 0.03, 0.05, 0.22, 0xe8c684, 0, 0.1], ['box', 0.025, 0.05, 0, 0.03, 0.05, 0.22, 0xe8c684, 0, -0.1], ['ring', 0, 0.05, 0.02, 0.08, 0.08, 0.02, STEEL]],
  socks: [['box', -0.1, 0.06, 0, 0.13, 0.1, 0.36, 0x9a9a52], ['box', 0.12, 0.06, 0.05, 0.13, 0.1, 0.36, 0x8d8f46, 0, 0.5], ['ball', 0, 0.4, 0, 0.1, 0.1, 0.1, 0xa8d15a], ['ball', 0.1, 0.56, 0, 0.07, 0.07, 0.07, 0xa8d15a]],
  sheet: [['box', 0, 0.06, 0, 0.5, 0.1, 0.38, 0xffffff], ['box', 0, 0.15, 0, 0.48, 0.09, 0.36, 0xdcebf7]],
  basket: [['cyl', 0, 0.26, 0, 0.7, 0.5, 0.56, 0xc08a45], ['ring', 0, 0.5, 0, 0.72, 0.72, 0.07, BROWN, Q], ['cyl', 0, 0.52, 0, 0.6, 0.02, 0.6, 0x3a2412]],
  burner: [['cyl', 0, 0.16, 0, 0.26, 0.32, 0.26, 0x2f7fbf], ['cyl', 0, 0.38, 0, 0.14, 0.12, 0.2, DARK], ['cone', 0, 0.52, 0, 0.1, 0.2, 0.1, ORANGE]],
  sausages: [0, 1, 2].map((i): Part => ['ball', -0.18 + i * 0.18, 0.06, (i % 2) * 0.06, 0.22, 0.11, 0.11, 0xb5452f, 0, 0.3]),
  plank: [['box', 0, 1.1, 0, 0.3, 2.2, 0.07, WOOD, -0.1]],
  weights: [['cyl', 0, 0.22, 0, 0.05, 1.2, 0.05, STEEL, 0, 0, Q], ['cyl', -0.45, 0.22, 0, 0.44, 0.12, 0.44, DARK, 0, 0, Q], ['cyl', 0.45, 0.22, 0, 0.44, 0.12, 0.44, DARK, 0, 0, Q]],
  box: [['box', 0, 0.45, 0, 1, 0.9, 1, 0xc79a5b], ['box', 0, 0.46, 0, 0.16, 0.92, 1.02, 0xb3854a]],
  tape: [['ring', 0, 0.06, 0, 0.24, 0.24, 0.1, 0xb98a3c, Q]],
  stamps: [-0.1, 0.05].map((x, i): Part => ['box', x, 0.02 + i * 0.015, 0, 0.16, 0.01, 0.2, i ? RED : 0x3a72b8, 0, i * 0.4]),
  bucket: [['cyl', 0, 0.2, 0, 0.42, 0.4, 0.3, 0x3a72b8], ['cyl', 0, 0.41, 0, 0.38, 0.02, 0.38, 0x9fd4ee], ['ring', 0, 0.44, 0, 0.42, 0.42, 0.02, STEEL]],
  flare: [['cyl', 0, 0.05, 0, 0.07, 0.34, 0.07, RED, 0, 0, Q], ['cyl', 0.19, 0.05, 0, 0.08, 0.05, 0.08, GOLD, 0, 0, Q]],
  brush: [['box', 0, 0.06, 0, 0.36, 0.05, 0.12, WOOD], ['box', 0, 0.11, 0, 0.34, 0.08, 0.1, DARK]],
  glue: [['cyl', 0, 0.12, 0, 0.14, 0.24, 0.14, WHITE], ['cone', 0, 0.3, 0, 0.1, 0.14, 0.1, ORANGE]],
  suit: [['box', 0, 0.6, 0, 0.5, 0.95, 0.14, 0x4b3f63], ['box', 0, 0.86, 0.08, 0.12, 0.4, 0.02, WHITE], ['box', 0, 0.84, 0.1, 0.05, 0.34, 0.02, RED]],
  wood: [['cyl', 0, 0.12, 0, 0.24, 1.9, 0.2, 0xb99a72, 0, 0, Q], ['cyl', 0.4, 0.24, 0, 0.06, 0.3, 0.06, 0xb99a72, 0, 0, 0.5]],
  rope: [['ring', 0, 0.05, 0, 0.5, 0.5, 0.08, 0xd8bd82, Q], ['ring', 0, 0.12, 0, 0.46, 0.46, 0.08, 0xcaae72, Q], ['ring', 0, 0.19, 0, 0.5, 0.5, 0.08, 0xd8bd82, Q]],
  head: [['ball', 0, 0.2, 0, 0.36, 0.4, 0.36, SKIN], ['ball', 0, 0.34, -0.04, 0.44, 0.26, 0.42, 0xe8dfc8], ['ball', -0.08, 0.22, 0.17, 0.06, 0.06, 0.04, DARK], ['ball', 0.08, 0.22, 0.17, 0.06, 0.06, 0.04, DARK], ['box', 0, 0.11, 0.16, 0.14, 0.03, 0.04, RED]],
  balloon: [['ball', 0, 0.8, 0, 0.9, 1, 0.9, WHITE], ['ball', 0, 0.8, 0, 0.5, 1.02, 0.92, 0xb9d6ee], ['cyl', 0, 0.1, 0, 0.3, 0.22, 0.26, 0xc08a45]],
  parcel: [['box', 0, 0.3, 0, 0.7, 0.6, 0.5, 0xc79a5b], ['box', 0, 0.3, 0, 0.1, 0.62, 0.52, 0xb3854a], ['box', -0.18, 0.4, 0.25, 0.14, 0.05, 0.02, DARK], ['box', 0.18, 0.4, 0.25, 0.14, 0.05, 0.02, DARK]],
  moustache: [['ball', -0.1, 0.1, 0, 0.24, 0.14, 0.1, BROWN, 0, 0, 0.35], ['ball', 0.1, 0.1, 0, 0.24, 0.14, 0.1, BROWN, 0, 0, -0.35], ['cone', -0.24, 0.13, 0, 0.09, 0.2, 0.08, BROWN, 0, 0, 0.9], ['cone', 0.24, 0.13, 0, 0.09, 0.2, 0.08, BROWN, 0, 0, -0.9]],
  key: [['ring', 0, 0.3, 0, 0.2, 0.2, 0.05, GOLD], ['box', 0, 0.08, 0, 0.05, 0.3, 0.04, GOLD], ['box', 0.05, -0.02, 0, 0.1, 0.04, 0.04, GOLD], ['box', 0.05, 0.05, 0, 0.08, 0.04, 0.04, GOLD]],
};

/** What comes at you, three looks for each dash. */
export const BLOCKS: Record<string, readonly (readonly Part[])[]> = {
  drive: [
    MODELS.car.map((part) => [...part] as unknown as Part),
    [['box', 0, 0.7, 0, 2, 0.3, 0.2, WHITE], ['box', -0.5, 0.7, 0.02, 0.4, 0.31, 0.2, RED], ['box', 0.5, 0.7, 0.02, 0.4, 0.31, 0.2, RED], ...legs(1.6, 0.5, 0.7, DARK, 0.1)],
    [-0.6, 0, 0.6].flatMap((x): Part[] => [['cone', x, 0.45, 0, 0.5, 0.9, 0.5, ORANGE], ['box', x, 0.05, 0, 0.6, 0.08, 0.6, ORANGE], ['cyl', x, 0.5, 0, 0.2, 0.12, 0.28, WHITE]]),
  ],
  sail: [
    // A shark's back, its fin, and its grin.
    [['ball', 0, 0, 0, 1.2, 0.9, 3, 0x66798a], ['cone', 0, 0.8, -0.2, 0.16, 1.2, 0.9, 0x55687a, -0.3], ['cone', 0, 0.35, -1.7, 0.1, 0.9, 0.6, 0x55687a, -0.6], ['ball', 0, 0.06, 1.25, 0.8, 0.34, 0.6, 0xf3f3f3], ['ball', -0.34, 0.26, 1.02, 0.14, 0.14, 0.14, 0x101418], ['ball', 0.34, 0.26, 1.02, 0.14, 0.14, 0.14, 0x101418]],
    [['cone', 0, 0.8, 0, 1.6, 2.2, 1.4, 0x6e6a66], ['cone', 0.6, 0.4, 0.3, 1, 1.3, 1, 0x827d77]],
    [['ball', 0, 0.3, 0, 1.3, 1.1, 1.3, RED], ['cyl', 0, 1.2, 0, 0.14, 1.2, 0.3, WHITE], ['ball', 0, 1.9, 0, 0.3, 0.3, 0.3, GOLD]],
  ],
  climb: [
    // A window with a light on, a loose air conditioner, a gargoyle of pipes.
    [['box', 0, 0.06, 0, 1.9, 0.16, 1.6, WHITE], ['box', 0, 0.12, 0, 1.6, 0.1, 1.3, 0xffdf7a], ['box', 0, 0.16, 0, 0.08, 0.1, 1.3, WHITE], ['ball', 0.2, 0.4, 0.1, 0.5, 0.5, 0.55, SKIN], ['box', 0.2, 0.5, -0.1, 0.6, 0.5, 0.2, NAVY]],
    [['box', 0, 0.45, 0, 1.7, 0.9, 1.1, 0xc9d2d8], ['ring', 0, 0.92, 0, 0.8, 0.8, 0.07, DARK, Q], ['box', 0, 0.92, 0, 0.7, 0.03, 0.1, DARK]],
    [['cyl', 0, 0.5, 0, 0.3, 1.9, 0.3, 0x8b5a3a, 0, 0, Q], ['cyl', -0.8, 0.25, 0, 0.3, 0.5, 0.3, 0x8b5a3a], ['cyl', 0.8, 0.25, 0, 0.3, 0.5, 0.3, 0x8b5a3a], ['ball', 0, 0.6, 0, 0.5, 0.5, 0.5, RED]],
  ],
  balloon: [
    // A goose, a storm cloud, a stray kite.
    [['ball', 0, 0, 0, 0.7, 0.6, 1.3, WHITE], ['ball', 0, 0.35, 0.8, 0.3, 0.34, 0.36, WHITE], ['cone', 0, 0.33, 1.1, 0.14, 0.34, 0.1, ORANGE, Q], ['box', -0.8, 0.2, 0, 1.3, 0.07, 0.6, 0xdfe5ea, 0, 0, -0.35], ['box', 0.8, 0.2, 0, 1.3, 0.07, 0.6, 0xdfe5ea, 0, 0, 0.35]],
    [['ball', 0, 0, 0, 1.5, 1.1, 1.2, 0x59636e], ['ball', -0.7, -0.1, 0, 1.1, 0.8, 1, 0x6c7782], ['ball', 0.7, -0.1, 0.1, 1.1, 0.8, 1, 0x4a545e], ['box', 0, -0.9, 0, 0.14, 0.8, 0.06, GOLD, 0, 0, 0.5], ['box', 0.1, -1.4, 0, 0.14, 0.7, 0.06, GOLD, 0, 0, -0.4]],
    [['box', 0, 0, 0, 1.3, 1.3, 0.05, 0xe05aa0, 0, 0, 0.785], ['box', 0, 0, 0.03, 0.05, 1.8, 0.05, WOOD], ['box', 0, -1.5, 0, 0.3, 0.16, 0.05, GOLD], ['box', 0, -1.1, 0, 0.3, 0.16, 0.05, 0x3a72b8]],
  ],
  run: [
    [['cyl', 0, 2, 0, 0.5, 4, 0.7, BROWN], ['cone', 0, 4, 0, 3, 3, 3, 0x2f5f38], ['cone', 0, 5.6, 0, 2.2, 2.4, 2.2, 0x3a7044]],
    [['ball', 0, 0.5, 0, 1.8, 1.3, 1.5, 0x77716a], ['ball', -0.3, 1, 0, 1, 0.5, 0.9, 0x5d8a4a]],
    [['cyl', 0, 0.5, 0, 0.9, 2, 0.9, BROWN, 0, 0, Q], ['cyl', 1.01, 0.5, 0, 0.8, 0.03, 0.8, 0xd9b27c, 0, 0, Q], ['ball', -0.3, 1, 0, 0.5, 0.16, 0.5, 0x5d8a4a]],
  ],
};

/** What stands beside the way. */
export const SIDES: Record<string, readonly Part[]> = {
  drive: [['cyl', 0, 1.2, 0, 0.3, 2.4, 0.4, BROWN], ['ball', 0, 3.2, 0, 2.6, 2.8, 2.6, GREEN]],
  sail: [['cone', 0, 1.4, 0, 3, 3.6, 2.6, 0x6e6a66], ['cone', 1.2, 0.8, 0.5, 2, 2.2, 2, 0x827d77]],
  climb: [['cyl', 0, 0.3, 0, 0.3, 6, 0.3, STEEL, Q], ['box', 0, 0.2, 1, 0.6, 0.3, 0.2, DARK]],
  balloon: [['ball', 0, 0, 0, 5, 2, 3, WHITE], ['ball', 2, 0.4, 0, 3, 2, 2.4, 0xf6f9fc], ['ball', -2, -0.2, 0.4, 3, 1.4, 2, 0xe9eff5]],
  run: [['cyl', 0, 2, 0, 0.5, 4, 0.7, BROWN], ['cone', 0, 4, 0, 3.4, 3.4, 3.4, 0x24502f], ['cone', 0, 6, 0, 2.4, 2.8, 2.4, 0x2f5f38]],
};
BLOCKS.heli = [BLOCKS.balloon![0]!, BLOCKS.balloon![1]!, [['box', 0, 0, 0, 0.9, 0.24, 0.9, DARK], ...legs(1.4, 1.4, 0.1, DARK, 0.4), ['ball', 0, -0.2, 0.3, 0.3, 0.3, 0.3, RED], ['box', 0, 0.2, 0, 2, 0.03, 0.1, STEEL, 0, 0.785], ['box', 0, 0.2, 0, 2, 0.03, 0.1, STEEL, 0, -0.785]]];
SIDES.heli = SIDES.balloon!;

/** What you hold or sit in during a dash, seen from your eyes: x right, y up, -z ahead. */
export const COCKPITS: Record<string, readonly Part[]> = {
  drive: [
    ['box', 0, -0.62, -0.9, 2.4, 0.4, 0.5, 0x22262b],
    ['ring', -0.25, -0.42, -0.72, 0.52, 0.52, 0.06, 0x111316, -0.35],
    ['box', -0.25, -0.42, -0.72, 0.46, 0.05, 0.03, 0x111316, -0.35],
    ['ball', -0.49, -0.38, -0.7, 0.13, 0.12, 0.12, SKIN],
    ['ball', -0.01, -0.38, -0.7, 0.13, 0.12, 0.12, SKIN],
    ['box', 0, 0.72, -0.95, 2.6, 0.12, 0.2, 0x22262b],
    ['box', -1.28, 0.1, -0.95, 0.12, 1.5, 0.12, 0x22262b, 0, 0, 0.16],
    ['box', 1.28, 0.1, -0.95, 0.12, 1.5, 0.12, 0x22262b, 0, 0, -0.16],
    ['box', 0, -0.5, -1.7, 2.1, 0.1, 1.2, WHITE, 0.06],
    ['box', 0.5, -0.48, -0.66, 0.4, 0.16, 0.05, 0x3fe07f, -0.3],
  ],
  sail: [
    ...[-0.75, -0.45, -0.15, 0.15, 0.45, 0.75].map((x): Part => ['cyl', x, -0.95 + Math.abs(x) * 0.16, -1.6, 0.3, 2.6, 0.26, 0xb99a72, Q]),
    ['box', 0, -0.78, -1.2, 2, 0.08, 0.16, BROWN],
    ['box', 0, -0.78, -2.3, 2, 0.08, 0.16, BROWN],
    ['cyl', 0.62, -0.1, -2, 0.07, 2.4, 0.08, BROWN],
    ['box', 0.95, 0.3, -2, 0.7, 1, 0.03, WHITE, 0, -0.5],
  ],
  climb: [],
  balloon: [
    ['cyl', 0, -1, -0.5, 2.4, 0.5, 2.1, 0xc08a45],
    ['ring', 0, -0.72, -0.5, 2.4, 2.4, 0.13, BROWN, Q],
    ['cyl', -0.95, 0.2, -1.1, 0.04, 2.2, 0.04, 0xd8bd82, 0, 0, -0.1],
    ['cyl', 0.95, 0.2, -1.1, 0.04, 2.2, 0.04, 0xd8bd82, 0, 0, 0.1],
  ],
  heli: [
    ['cyl', -0.3, 0.2, -0.75, 0.05, 2.6, 0.05, 0xcdb688],
    ['cyl', 0.3, 0.2, -0.75, 0.05, 2.6, 0.05, 0xcdb688],
    ...[-0.75, -0.35, 0.75].map((y): Part => ['cyl', 0, y, -0.75, 0.06, 0.62, 0.06, WOOD, 0, 0, Q]),
  ],
  run: [],
};

/** A hand in a sleeve, seen from your eyes, pointing ahead. */
export const hand = (sleeve: number): Part[] => [
  ['cyl', 0, 0, 0.22, 0.17, 0.5, 0.2, sleeve, Q],
  ['cyl', 0, 0, -0.04, 0.2, 0.06, 0.2, WHITE, Q],
  ['box', 0, 0, -0.17, 0.17, 0.15, 0.2, SKIN],
  ['box', -0.08, 0.05, -0.15, 0.06, 0.07, 0.13, SKIN],
];

// ---------------------------------------------------------------- people

export type Role = 'guard' | 'boss' | 'prisoner';
const LOOKS: Record<Role, { body: number; legs: number; hat: Part[] }> = {
  guard: { body: NAVY, legs: 0x1b2f52, hat: [['cyl', 0, 1.86, 0, 0.5, 0.14, 0.42, NAVY], ['cyl', 0, 1.79, 0.1, 0.44, 0.03, 0.5, 0x111722], ['ball', 0, 1.87, 0.22, 0.09, 0.1, 0.04, GOLD]] },
  boss: { body: 0x6a2f45, legs: 0x3a2030, hat: [['cyl', 0, 1.83, 0, 0.62, 0.04, 0.62, 0x1a1418], ['cyl', 0, 2, 0, 0.36, 0.34, 0.36, 0x1a1418], ['ball', -0.1, 1.55, 0.22, 0.2, 0.08, 0.1, 0xe9e2d6], ['ball', 0.1, 1.55, 0.22, 0.2, 0.08, 0.1, 0xe9e2d6]] },
  prisoner: { body: ORANGE, legs: ORANGE, hat: [['ball', 0, 1.78, -0.03, 0.4, 0.24, 0.4, BROWN]] },
};

/** Somebody: what stands still, and the limbs that swing from the hip and shoulder. */
export interface Body {
  readonly group: THREE.Group;
  readonly torso: THREE.Mesh;
  readonly limbs: readonly THREE.Mesh[];
}

const headParts = (hat: readonly Part[]): Part[] => [
  ['cyl', 0, 1.42, 0, 0.15, 0.14, 0.17, SKIN],
  ['ball', 0, 1.64, 0, 0.38, 0.42, 0.4, SKIN],
  ['ball', -0.08, 1.68, 0.18, 0.06, 0.08, 0.04, 0x15181c],
  ['ball', 0.08, 1.68, 0.18, 0.06, 0.08, 0.04, 0x15181c],
  ['ball', 0, 1.61, 0.21, 0.08, 0.08, 0.08, 0xd99a76],
  ['ball', -0.2, 1.64, 0, 0.07, 0.11, 0.09, SKIN],
  ['ball', 0.2, 1.64, 0, 0.07, 0.11, 0.09, SKIN],
  ...hat,
];

export function person(role: Role, material: THREE.Material): Body {
  const { body, legs: trousers, hat } = LOOKS[role];
  const wide = role === 'boss' ? 1.25 : 1;
  const torso = new THREE.Mesh(
    bake([
      ['box', 0, 1.1, 0, 0.52 * wide, 0.62, 0.3 * wide, body],
      ['box', 0, 0.8, 0, 0.5 * wide, 0.1, 0.31 * wide, 0x14171b],
      ['box', 0, 0.8, 0.15 * wide, 0.1, 0.08, 0.04, GOLD],
      ...(role === 'guard' ? ([['ball', -0.13, 1.24, 0.15, 0.1, 0.12, 0.04, GOLD], ['box', 0, 1.2, 0.15, 0.07, 0.34, 0.02, 0x0f1826]] as Part[]) : []),
      ...(role === 'boss' ? ([['box', 0, 1.2, 0.18, 0.2, 0.4, 0.03, WHITE], ['box', 0, 1.18, 0.2, 0.07, 0.34, 0.02, GOLD]] as Part[]) : []),
      ...(role === 'prisoner' ? ([['box', 0, 1.25, 0, 0.53, 0.07, 0.31, WHITE], ['box', 0, 1.02, 0, 0.53, 0.07, 0.31, WHITE]] as Part[]) : []),
      ...headParts(hat),
    ]),
    material,
  );
  const limb = (x: number, y: number, parts: Part[]): THREE.Mesh => {
    const mesh = new THREE.Mesh(bake(parts), material);
    mesh.position.set(x, y, 0);
    return mesh;
  };
  const leg: Part[] = [['box', 0, -0.36, 0, 0.19, 0.7, 0.22, trousers], ['box', 0, -0.72, 0.05, 0.19, 0.12, 0.34, 0x15171a]];
  const arm: Part[] = [['box', 0, -0.24, 0, 0.15, 0.56, 0.17, body], ['ball', 0, -0.56, 0, 0.15, 0.16, 0.15, SKIN]];
  const limbs = [limb(-0.13, 0.78, leg), limb(0.13, 0.78, leg), limb(-0.35 * wide, 1.36, arm), limb(0.35 * wide, 1.36, arm)];
  return { group: new THREE.Group().add(torso, ...limbs), torso, limbs };
}

/** A guard who has lost his uniform: a vest and spotted shorts. */
export const UNDRESSED: readonly Part[] = [
  ['box', 0, 1.1, 0, 0.5, 0.6, 0.29, WHITE],
  ['box', 0, 0.72, 0, 0.5, 0.26, 0.31, 0xfbe3ea],
  ...[-0.17, 0, 0.17].map((x): Part => ['ball', x, 0.72 + (x ? 0.05 : -0.04), 0.15, 0.08, 0.08, 0.03, RED]),
  ...[-0.13, 0.13].flatMap((x): Part[] => [['box', x, 0.34, 0, 0.16, 0.6, 0.18, SKIN], ['box', x, 0.07, 0.04, 0.17, 0.14, 0.3, 0x3a72b8]]),
  ...[-0.33, 0.33].map((x): Part => ['box', x, 1.08, 0, 0.13, 0.6, 0.15, SKIN]),
  ...headParts([['ball', 0, 1.8, -0.02, 0.36, 0.16, 0.36, BROWN]]),
];

export const DOG: readonly Part[] = [
  ['ball', 0, 0.5, 0, 0.44, 0.46, 0.95, 0x8a5a32],
  ['ball', 0, 0.78, 0.46, 0.38, 0.38, 0.4, 0x8a5a32],
  ['ball', 0, 0.7, 0.7, 0.2, 0.17, 0.3, 0xc99a68],
  ['ball', 0, 0.75, 0.84, 0.08, 0.07, 0.07, DARK],
  ['ball', -0.1, 0.86, 0.62, 0.05, 0.07, 0.05, DARK],
  ['ball', 0.1, 0.86, 0.62, 0.05, 0.07, 0.05, DARK],
  ['box', -0.18, 0.86, 0.4, 0.07, 0.28, 0.18, 0x5a3519, 0, 0, 0.3],
  ['box', 0.18, 0.86, 0.4, 0.07, 0.28, 0.18, 0x5a3519, 0, 0, -0.3],
  ['ring', 0, 0.62, 0.34, 0.4, 0.4, 0.07, RED],
  ...[[-0.13, 0.3], [0.13, 0.3], [-0.13, -0.3], [0.13, -0.3]].map(([x, z]): Part => ['cyl', x!, 0.17, z!, 0.12, 0.36, 0.1, 0x8a5a32]),
];
export const TAIL: readonly Part[] = [['cyl', 0, 0.16, 0, 0.05, 0.36, 0.1, 0x8a5a32]];

/** The stars round the head of somebody who has been knocked out. */
export const STARS: readonly Part[] = [0, 1, 2, 3].map((i): Part => ['ball', Math.cos(i * Q) * 0.34, 0, Math.sin(i * Q) * 0.34, 0.1, 0.1, 0.1, 0xffe14d]);
