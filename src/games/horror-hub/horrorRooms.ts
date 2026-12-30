/**
 * Horror Hub — the shop, the house and the party as they really are: walls with skirting and rails,
 * windows cut into them, ceilings, lamps, and what stands and hangs along the walls. Nothing here
 * can be walked into that the story's map does not know of.
 *
 * Called by: ./horrorWorld.ts
 */
import * as THREE from 'three';
import { paint, paintGlow, paintPicture, PICTURES_EACH } from './horrorArt';
import { texture } from './horrorHeads';
import { chunk, orb, pieces, quads, ring, rod, sheet, spun, surface, wire, type Kit, type Pieces } from './horrorKit';
import { balloon, coat, crumpled, furnish, television, WINDOW } from './horrorProps';
import { CELL, cellsWith, closetFront, FURNITURE, heightAt, isWall, middleOf, STAIRS, tileAt, UPSTAIRS, type Cell, type Point, type Story, type StoryId } from './horrorRules';
import houseFloorUrl from './inside/floor.webp';
import houseFloorBumpsUrl from './inside/floor-bumps.webp';
import houseWallUrl from './inside/wall.webp';
import houseWallBumpsUrl from './inside/wall-bumps.webp';
import shopFloorUrl from './static/floor.webp';
import shopFloorBumpsUrl from './static/floor-bumps.webp';
import shopWallUrl from './static/wall.webp';
import shopWallBumpsUrl from './static/wall-bumps.webp';
import partyFloorUrl from './watching/floor.webp';
import partyFloorBumpsUrl from './watching/floor-bumps.webp';
import partyWallUrl from './watching/wall.webp';
import partyWallBumpsUrl from './watching/wall-bumps.webp';

export const WALL_H = 3;
/** A picture on a wall: how wide and how high it is, and how high it hangs. */
export const PICTURE = { w: 0.86, h: 1.08, y: 1.68 };
/** The little window in the door of the locked room: half as wide and high as this, round this height. */
export const HATCH = { wide: 0.23, tall: 0.23, y: 1.62 };
/** The same for the way into a closet. */
const CLOSET = { wide: 0.7, tall: 1.1, y: 1.1 };
type Hole = typeof HATCH;
/** How steep the stairs are. They all go up along z. */
const STEEP = UPSTAIRS / (STAIRS * CELL);
export const SIDES = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;
/** How many of the places for a picture have none. */
const PICTURES_EVERY: Record<StoryId, number> = { static: 4, inside: 4, watching: 2, unknown: 4 };

type Place = Exclude<StoryId, 'unknown'>;
const SURFACES: Record<Place, readonly [string, string, string, string]> = {
  static: [shopWallUrl, shopWallBumpsUrl, shopFloorUrl, shopFloorBumpsUrl],
  inside: [houseWallUrl, houseWallBumpsUrl, houseFloorUrl, houseFloorBumpsUrl],
  watching: [partyWallUrl, partyWallBumpsUrl, partyFloorUrl, partyFloorBumpsUrl],
};
const PARTY = [0xb8342e, 0xc79a2a, 0x2f6f9a, 0x4a8a4a, 0x8a4a8a] as const;

/** One side of an open cell with a wall on it, and which way it looks into the room. */
interface Face extends Point {
  readonly dx: number;
  readonly dz: number;
  readonly side: number;
  readonly cell: Cell;
  readonly wall: Cell;
}

export interface Rooms {
  readonly root: THREE.Group;
  readonly ready: Promise<unknown>;
  /** Where light comes from when there is any. */
  readonly lamps: readonly Point[];
  /** The windows, and which way each looks into the room. */
  readonly windows: readonly (Point & { dx: number; dz: number; up: number })[];
  /** The pictures with somebody in them, on the wall and which way they look. */
  readonly portraits: readonly (Point & { dx: number; dz: number })[];
  /** Puts a photograph in every picture of this sort. */
  develop(n: number, photo: HTMLCanvasElement): void;
  /** Makes a way through the walls a closet stands at now. */
  arrange(closet: (wall: Cell) => boolean): void;
  /** `power` is how well the lamps are doing, 0..1. */
  animate(power: number): void;
}

/** Whether a picture hangs on this side of this cell. */
export function hasPicture(story: Story, { col, row }: Cell, side: number): boolean {
  const [c, r] = SIDES[side]!;
  return '.SMI'.includes(tileAt(story, { col, row })) && tileAt(story, { col: col + c, row: row + r }) === '#' && (col * 3 + row * 5 + side * 2) % PICTURES_EVERY[story.id] === 0;
}

/** Always the same number, 0..1, for the same place. */
const chance = ({ col, row }: Cell, own: number): number => {
  const v = Math.sin(col * 127.1 + row * 311.7 + own * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

/** The woodwork of the house: how high and how deep each board is, at what height, and how far off the wall. */
const BOARDS = [
  ['wood', 0x20251b, 0.17, 0.03, 0.085, 0.015],
  ['wood', 0x20251b, 0.03, 0.045, 0.185, 0.02],
  ['wood', 0x20251b, 0.06, 0.05, 0.95, 0.022],
  ['plaster', 0x5a5444, 0.05, 0.14, WALL_H - 0.025, 0.07],
  ['plaster', 0x5a5444, 0.1, 0.07, WALL_H - 0.09, 0.035],
] as const;

/** What goes along every wall: what is at its foot, along its middle and at its top. Local z points into the room. `steep` is how the wall climbs along x. */
const TRIM: Record<Place, (p: Pieces, hole: Hole | null, steep: number) => void> = {
  static(p) {
    p.put('dull', 0x0d0d0f, chunk(CELL, 0.11, 0.018), 0, 0.055, 0.009);
  },
  inside(p, hole, steep) {
    for (const [stuff, colour, h, d, y, z] of BOARDS) {
      // A board stops at a window or a closet it would run across.
      const cut = hole && Math.abs(y - hole.y) < hole.tall + 0.1 ? hole.wide : 0;
      const long = CELL / 2 - cut;
      for (const side of [-1, 1]) p.put(stuff, colour, chunk(long * Math.hypot(1, steep), h, d, stuff === 'plaster' ? 0.02 : 0.009), side * (cut + long / 2), y + side * steep * (cut + long / 2), z, 0, 0, Math.atan(steep));
    }
  },
  watching(p) {
    p.put('wood', 0x1c0a0e, chunk(CELL, 0.13, 0.025), 0, 0.065, 0.012);
    p.put('metal', 0x7d5a22, rod(0.026, CELL, 10), 0, 0.905, 0.035, 0, 0, Math.PI / 2);
    for (const x of [-1, 0, 1]) p.put('metal', 0x7d5a22, orb(0.036, 8, 6), x, 0.905, 0.035);
  },
};

/** What stands or hangs by a wall with no picture on it, if anything. It keeps nearer to the wall than anyone can walk. */
const BY_WALL: Record<Place, (p: Pieces, own: (n: number) => number) => void> = {
  static(p, own) {
    if (own(1) < 0.24) {
      // A shelf of sets nobody came back for.
      p.put('wood', 0x3a2618, chunk(1.7, 0.035, 0.34), 0, 1.72, 0.17);
      for (const x of [-0.7, 0.7]) p.put('metal', 0x3a3d40, chunk(0.03, 0.2, 0.28), x, 1.6, 0.14);
      for (const [i, x] of [-0.52, 0.12, 0.62].entries()) {
        if (own(3 + i) < 0.35) p.put('dull', [0x4a2f1c, 0x22262b, 0x5a4a30][i]!, crumpled(0.13, i + own(1) * 9), x, 1.83, 0.17);
        else television(p, x, 1.74, 0.17, 0.3 + own(6 + i) * 0.09, i + Math.floor(own(2) * 4), false, (own(9 + i) - 0.5) * 0.5);
      }
    } else if (own(1) < 0.5) {
      // The boxes they came in.
      let y = 0;
      for (let i = 0; i < 1 + own(2) * 2.4; i++) {
        const [w, h] = [0.38 + own(3 + i) * 0.16, 0.28 + own(5 + i) * 0.14];
        const [x, turn] = [(own(8) - 0.5) * 1.6, (own(9 + i) - 0.5) * 0.4];
        p.put('cloth', 0x5a3f22, chunk(w, h, 0.36, 0.006), x, y + h / 2, 0.23, 0, turn);
        p.put('dull', 0x86704a, chunk(0.05, h + 0.004, 0.364, 0.001), x, y + h / 2, 0.23, 0, turn);
        y += h;
      }
      if (own(4) < 0.5) p.put('cloth', 0x5a3f22, sheet(3, 1, (u, v) => [u * 0.4 - 0.2, 0.004 + v * 0.05, v * 0.3]), 0.9, 0, 0.15, 0, own(6));
    }
    // Aerial wire, from set to set.
    if (own(12) < 0.4) p.put('dull', 0x0a0a0b, wire([[-1.5, 2.55, 0.02], [-0.7, 2.3 + own(13) * 0.2, 0.025], [0.2, 2.42, 0.02], [0.9, 2.1, 0.03], [1.5, 2.5, 0.02]], 0.006, 24, 4));
  },
  inside(p, own) {
    if (own(1) < 0.16) {
      // Coats, that could be somebody.
      p.put('wood', 0x2a1a10, chunk(1.1, 0.1, 0.025), 0, 1.86, 0.02);
      for (const [i, x] of [-0.42, -0.14, 0.14, 0.42].entries()) {
        p.put('metal', 0x6a5a3a, wire([[x, 1.87, 0.03], [x, 1.84, 0.08], [x, 1.88, 0.1]], 0.007, 8, 5));
        if (own(2 + i) < 0.55) coat(p, x, 1.86, 0.1, [0x16171c, 0x2c2018, 0x23291f, 0x35211f][(i + Math.floor(own(8) * 4)) % 4]!);
      }
    } else if (own(1) < 0.3) {
      // A narrow table with a clock that stopped.
      for (const x of [-0.42, 0.42]) for (const z of [0.05, 0.27]) p.put('wood', 0x38210f, rod(0.014, 0.72, 8, 0.022), x, 0.36, z);
      p.put('wood', 0x38210f, chunk(1, 0.035, 0.32), 0, 0.74, 0.17);
      p.put('wood', 0x38210f, chunk(0.9, 0.09, 0.26), 0, 0.68, 0.16);
      p.put('wood', 0x241208, chunk(0.24, 0.3, 0.13, 0.03), 0.1, 0.9, 0.16);
      p.put('gloss', 0xb5a888, rod(0.085, 0.01, 24), 0.1, 0.94, 0.228, Math.PI / 2);
      p.put('metal', 0x7a6030, ring(0.088, 0.009, 24, 6), 0.1, 0.94, 0.232);
      for (const [turn, long] of [[0.5, 0.06], [2.2, 0.045]] as const) p.put('dull', 0x080808, chunk(0.006, long, 0.003, 0.001), 0.1 + (Math.sin(turn) * long) / 2, 0.94 + (Math.cos(turn) * long) / 2, 0.236, 0, 0, -turn);
      p.put('gloss', 0x4a5a5c, spun([[0.03, 0], [0.06, 0.05], [0.05, 0.13], [0.022, 0.19], [0.03, 0.22]], 18, 14), -0.3, 0.757, 0.16);
    } else if (own(1) < 0.44) {
      // A candle holder with a mirror behind it.
      p.put('metal', 0x6a5228, chunk(0.12, 0.26, 0.012), 0, 1.66, 0.01);
      p.put('metal', 0x6a5228, wire([[0, 1.58, 0.02], [0, 1.54, 0.09], [0, 1.6, 0.13]], 0.008, 10, 6));
      p.put('metal', 0x6a5228, spun([[0.012, 0], [0.045, 0.012], [0.05, 0.025]], 16), 0, 1.6, 0.13);
      p.put('dull', 0x9a9078, rod(0.014, 0.08, 10, 0.012), 0, 1.65, 0.13);
    }
  },
  watching(p, own) {
    if (own(1) < 0.3) {
      // Balloons on the way down.
      for (let i = 0; i < 3; i++) balloon(p, (own(2 + i) - 0.5) * 2.2, 0.17 + i * 0.02, 0.2, 0.15 + own(5 + i) * 0.03, PARTY[Math.floor(own(8 + i) * 5)]!, false);
    } else if (own(1) < 0.5) {
      // Folding chairs, put away for after.
      for (let i = 0; i < 4; i++) {
        const z = 0.07 + i * 0.075;
        for (const x of [-0.19, 0.19]) p.put('metal', 0x55585c, rod(0.011, 0.86, 8), x, 0.42, z, -0.16);
        p.put('enamel', 0x6a2620, chunk(0.36, 0.2, 0.012), 0, 0.72, z - 0.05, -0.16);
        p.put('enamel', 0x6a2620, chunk(0.36, 0.36, 0.014), 0, 0.33, z + 0.015, -0.16);
      }
    } else if (own(1) < 0.68) {
      // Cups and plates where they were dropped.
      for (let i = 0; i < 5; i++) {
        const [x, z] = [(own(2 + i) - 0.5) * 2.4, 0.12 + own(9 + i) * 0.3];
        if (i % 2) p.put('dull', PARTY[i]!, spun([[0.024, 0], [0.034, 0.09], [0.036, 0.092], [0.031, 0.088]], 14), x, 0.035, z, Math.PI / 2, 0, own(i) * 6);
        else p.put('dull', 0xa89c80, spun([[0.0, 0], [0.06, 0.002], [0.09, 0.014]], 18), x, 0.004, z, own(i) * 0.1);
      }
    }
    // Paper streamers from the rail.
    if (own(14) < 0.4) {
      const colour = PARTY[Math.floor(own(15) * 5)]!;
      p.put('cloth', colour, sheet(26, 1, (u, v) => [(u - 0.5) * 2.7, 2.72 - Math.sin(u * Math.PI) * 0.55 + (v - 0.5) * 0.06 * Math.cos(u * 34), 0.05 + (v - 0.5) * 0.06 * Math.sin(u * 34)], 2.7, 0.06));
    }
  },
};

/** A night outside: a low moon, clouds and bare trees. */
function paintNight(): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 256 });
  const ctx = canvas.getContext('2d')!;
  const sky = ctx.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#0b1424');
  sky.addColorStop(0.75, '#2b4364');
  sky.addColorStop(1, '#10192a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 256);
  const moon = ctx.createRadialGradient(270, 84, 10, 270, 84, 120);
  moon.addColorStop(0, 'rgba(226,236,255,1)');
  moon.addColorStop(0.13, 'rgba(214,228,255,0.95)');
  moon.addColorStop(0.17, 'rgba(150,180,226,0.34)');
  moon.addColorStop(1, 'rgba(120,150,200,0)');
  ctx.fillStyle = moon;
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 60; i++) {
    const [x, y, r] = [Math.random() * 512, 60 + Math.random() * 120, 20 + Math.random() * 60];
    const cloud = ctx.createRadialGradient(x, y, 0, x, y, r);
    cloud.addColorStop(0, i % 3 ? 'rgba(10,16,28,0.22)' : 'rgba(130,155,195,0.08)');
    cloud.addColorStop(1, 'rgba(10,16,28,0)');
    ctx.fillStyle = cloud;
    ctx.fillRect(x - r, y - r / 2, r * 2, r);
  }
  ctx.strokeStyle = '#020407';
  ctx.lineCap = 'round';
  const branch = (x: number, y: number, turn: number, long: number): void => {
    if (long < 4) return;
    const [tx, ty] = [x + Math.sin(turn) * long, y - Math.cos(turn) * long];
    ctx.lineWidth = long / 8 + 0.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.sin(turn + 0.3) * long * 0.5, y - Math.cos(turn + 0.3) * long * 0.5, tx, ty);
    ctx.stroke();
    branch(tx, ty, turn - 0.25 - Math.random() * 0.4, long * 0.72);
    branch(tx, ty, turn + 0.2 + Math.random() * 0.45, long * 0.7);
  };
  for (const [x, long] of [[40, 44], [150, 30], [196, 58], [345, 50], [430, 34], [490, 52]] as const) branch(x, 256, (Math.random() - 0.5) * 0.2, long);
  ctx.fillStyle = '#020407';
  for (let x = 0; x < 512; x += 9) ctx.fillRect(x, 226 + Math.sin(x) * 2, 5, 40);
  ctx.fillRect(0, 238, 512, 3);
  return canvas;
}

/** Dark that gathers where two things meet: along one side of the picture. */
const paintShade = (): HTMLCanvasElement =>
  paint(8, 64, (ctx) => {
    const shade = ctx.createLinearGradient(0, 64, 0, 0);
    [[0, 0.62], [0.12, 0.4], [0.35, 0.17], [0.7, 0.04], [1, 0]].forEach(([at, dark]) => shade.addColorStop(at!, `rgba(0,0,0,${dark})`));
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 8, 64);
  });

export function makeRooms(story: Story, order: readonly number[], kit: Kit): Rooms {
  const id = story.id as Place;
  const [wallUrl, wallBumpsUrl, floorUrl, floorBumpsUrl] = SURFACES[id];
  const [wall, floor] = [surface(wallUrl, wallBumpsUrl), surface(floorUrl, floorBumpsUrl)];
  const root = new THREE.Group();
  const open = story.map.flatMap((line, row) => [...line].map((_, col) => ({ col, row }))).filter((cell) => !isWall(story, cell));
  const isStairs = (cell: Cell): boolean => tileAt(story, cell) === '^';
  const walk = open.filter((cell) => !FURNITURE.includes(tileAt(story, cell)) && !isStairs(cell));
  const up = (cell: Cell): number => heightAt(story, middleOf(cell));
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
    const made = new THREE.Mesh(geometry, material);
    made.castShadow = made.receiveShadow = true;
    root.add(made);
    return made;
  };

  const faces: Face[] = open.flatMap((cell) => {
    const { x, z } = middleOf(cell);
    return SIDES.flatMap(([c, r], side) => {
      const next = { col: cell.col + c, row: cell.row + r };
      return isWall(story, next) ? [{ x: x + (c * CELL) / 2, z: z + (r * CELL) / 2, dx: -c, dz: -r, side, cell, wall: next }] : [];
    });
  });
  const isWindow = ({ wall: at, cell }: Face): boolean => {
    if (tileAt(story, at) !== 'W') return false;
    const front = closetFront(story, at);
    return front.col === cell.col && front.row === cell.row;
  };

  const [ground, roof] = [quads(), quads()];
  for (const cell of open) {
    const { x, z } = middleOf(cell);
    // Boards all run the same way; the rest is turned about, so that it does not repeat.
    const turn = id === 'static' ? Math.floor(chance(cell, 3) * 4) : id === 'watching' ? Math.floor(chance(cell, 3) * 2) * 2 : 0;
    const [u, v] = id === 'inside' ? [Math.floor(chance(cell, 4) * 4) / 22, chance({ col: cell.col, row: 0 }, 5) + cell.row] : [0, 0];
    const stairs = isStairs(cell);
    if (!stairs) ground.put([x, up(cell), z], [1, 0, 0], [0, 0, -1], [u, v, u + 1, v + 1], turn);
    roof.put([x, up(cell) + WALL_H, z], [1, 0, 0], [0, stairs ? STEEP : 0, 1], [0, 0, 1, 1], Math.floor(chance(cell, 6) * 4));
  }
  const floorMesh = add(ground.done(), floor.material);
  floorMesh.castShadow = false;
  const roofShape = roof.done();
  const pale = new THREE.Color(id === 'static' ? 0x8a8a80 : id === 'inside' ? 0xb0a58c : 0x4a2a24);
  roofShape.setAttribute('color', new THREE.BufferAttribute(new Float32Array(roofShape.getAttribute('position').count * 3).map((_, i) => pale.toArray()[i % 3]! * 1.4), 3));
  add(roofShape, kit.stuff.plaster);

  // What stands in the way, and the dark under it.
  const furniture = pieces(kit, 11);
  const under = quads();
  for (const cell of cellsWith(story, '^')) {
    // Steps of 20 cm, with a carpet that has been up and down them too often.
    const { x, z } = middleOf(cell);
    const [deep, high] = [0.4, 0.4 * STEEP];
    for (let at = Math.ceil((cell.row * CELL) / deep) * deep; at < (cell.row + 1) * CELL - 0.01; at += deep) {
      const [y, mid] = [up(cell) + (at + deep / 2 - z) * STEEP, at + deep / 2];
      furniture.from(x, y, mid);
      furniture.put('wood', 0x3a1c0c, chunk(CELL, 0.035, deep + 0.03), 0, -0.018, -0.015);
      furniture.put('wood', 0x20251b, chunk(CELL, high, 0.02), 0, -high / 2 - 0.02, -deep / 2 + 0.01);
      furniture.put('cloth', 0x35120f, chunk(0.95, 0.012, deep + 0.045, 0.005), 0, 0.004, -0.018);
      furniture.put('cloth', 0x35120f, chunk(0.95, high, 0.012, 0.004), 0, -high / 2, -deep / 2 - 0.004);
      for (const s of [-1, 1]) furniture.put('metal', 0x6a5228, orb(0.018, 8, 6), s * 0.5, 0.006, -deep / 2 + 0.03);
      furniture.put('metal', 0x6a5228, rod(0.007, 1, 6), 0, 0.012, -deep / 2 + 0.03, 0, 0, Math.PI / 2);
    }
  }
  cellsWith(story, FURNITURE).forEach((cell, i) => {
    const { x, z } = middleOf(cell);
    const y = up(cell);
    furniture.from(x, y, z);
    furnish(furniture, id, i, tileAt(story, cell));
    under.put([x, y + 0.004, z], [1, 0, 0], [0, 0, -1], [0, 0, 1, 1], 0, 1.75, 1.75);
  });
  root.add(furniture.done());
  const dark = { color: 0x000000, transparent: true, depthWrite: false };
  const beneath = new THREE.Mesh(under.done(), new THREE.MeshBasicMaterial({ ...dark, map: texture(paintGlow()), opacity: 0.85 }));
  const shade = new THREE.MeshBasicMaterial({ ...dark, map: texture(paintShade()) });
  root.add(beneath);

  const pictures = Array.from({ length: PICTURES_EACH }, (_, n) => new THREE.MeshPhysicalMaterial({ map: texture(paintPicture(id, n, order)), color: 0x9a9a9a, roughness: 0.8, specularIntensity: 0.4, clearcoat: 0.05, clearcoatRoughness: 0.12 }));
  const hung = faces.filter(({ cell, side }) => hasPicture(story, cell, side));
  /** In the shop, some of them are screens. */
  const isScreen = (n: number): boolean => id === 'static' && n === 0;

  // The walls, and all that is on them. Made again when the closets move.
  let walls: THREE.Mesh | null = null;
  let along: THREE.Group | null = null;
  let shades: THREE.Mesh | null = null;
  let hanging: THREE.Mesh[] = [];
  const arrange = (closet: (at: Cell) => boolean): void => {
    const [flat, p, gloom] = [quads(), pieces(kit), quads()];
    const canvases = pictures.map(() => quads());
    for (const face of faces) {
      const { x, z, dx, dz, cell, side } = face;
      const base = up(cell);
      const steep = isStairs(cell) ? -dx * STEEP : 0;
      const right = [dz, steep, -dx];
      const window = isWindow(face);
      const shift = id === 'static' ? Math.floor(chance(cell, side) * 20) * 0.05 : id === 'watching' ? Math.floor(chance(cell, side) * 2) * 0.5 : 0;
      /** A piece of this wall: its middle along it and up it, and half its size. */
      const part = (a: number, y: number, wide: number, tall: number): void =>
        flat.put([x + right[0]! * a, base + y + steep * a, z + right[2]! * a], right, [0, 1, 0], [shift + (a - wide) / CELL + 0.5, (y - tall) / WALL_H, shift + (a + wide) / CELL + 0.5, (y + tall) / WALL_H], 0, wide, tall);
      const taken = closet(face.wall);
      const hole = window ? WINDOW : taken ? CLOSET : tileAt(story, cell) === ',' && tileAt(story, face.wall) === 'L' ? HATCH : null;
      if (hole) {
        const [w, low, high] = [hole.wide, hole.y - hole.tall, hole.y + hole.tall];
        const beside = (CELL / 2 - w) / 2;
        for (const s of [-1, 1]) part(s * (w + beside), WALL_H / 2, beside, WALL_H / 2);
        if (low > 0) part(0, low / 2, w, low / 2);
        part(0, (high + WALL_H) / 2, w, (WALL_H - high) / 2);
      } else part(0, WALL_H / 2, CELL / 2, WALL_H / 2);
      p.from(x, base, z, Math.atan2(dx, dz));
      TRIM[id](p, hole, steep);
      if (steep) continue;
      // Along the foot and the top of it, and down a corner.
      const corner = SIDES[(side + 1) % 4]!;
      const all: [number, number, number, number] = [0, 0, 1, 1];
      gloom.put([x + dx * 0.3, base + 0.005, z + dz * 0.3], [-right[0]!, 0, -right[2]!], [dx, 0, dz], all, 0, CELL / 2, 0.3);
      gloom.put([x + dx * 0.004, base + 0.25, z + dz * 0.004], right, [0, 1, 0], all, 0, CELL / 2, 0.25);
      gloom.put([x + dx * 0.004, base + WALL_H - 0.3, z + dz * 0.004], [-right[0]!, 0, -right[2]!], [0, -1, 0], all, 0, CELL / 2, 0.3);
      if (isWall(story, { col: cell.col + corner[0], row: cell.row + corner[1] })) {
        // The next side's wall is where this one ends.
        const [cx, cz] = [x + corner[0] * (CELL / 2), z + corner[1] * (CELL / 2)];
        gloom.put([cx - corner[0] * 0.3 + dx * 0.004, base + WALL_H / 2, cz - corner[1] * 0.3 + dz * 0.004], [0, 1, 0], [-corner[0], 0, -corner[1]], all, 0, WALL_H / 2, 0.3);
        gloom.put([cx - corner[0] * 0.004 + dx * 0.3, base + WALL_H / 2, cz - corner[1] * 0.004 + dz * 0.3], [0, -1, 0], [dx, 0, dz], all, 0, WALL_H / 2, 0.3);
      }
      if (taken) continue;
      const n = hung.indexOf(face) % PICTURES_EACH;
      if (n >= 0) {
        const { w, h, y } = PICTURE;
        if (isScreen(n)) {
          p.put('metal', 0x3a3d40, chunk(0.3, 0.05, 0.42), 0, 1.93, 0.2);
          p.put('metal', 0x3a3d40, chunk(0.04, 0.34, 0.04), 0, 1.8, 0.03);
          television(p, 0, 1.955, 0.24, 0.5, cell.col * 2 + 1, true);
          continue;
        }
        const [stuff, colour] = ({ static: ['metal', 0x2a2c2e], inside: ['wood', 0x2a170b], watching: ['metal', 0x8a6428] } as const)[id];
        for (const s of [-1, 1]) {
          p.put(stuff, colour, chunk(w + 0.14, 0.07, 0.045, 0.012), 0, y + s * (h / 2 + 0.03), 0.022);
          p.put(stuff, colour, chunk(0.07, h + 0.14, 0.045, 0.012), s * (w / 2 + 0.03), y, 0.022);
        }
        canvases[n]!.put([x + dx * 0.022, base + y, z + dz * 0.022], right, [0, 1, 0], all, 0, w / 2, h / 2);
      } else if (tileAt(story, face.wall) === '#' && !'I,'.includes(tileAt(story, cell))) BY_WALL[id](p, (k) => chance(cell, side * 31 + k));
    }
    for (const old of [walls, along, shades, ...hanging]) {
      if (!old) continue;
      root.remove(old);
      old.traverse((one) => one instanceof THREE.Mesh && one.geometry.dispose());
    }
    walls = add(flat.done(), wall.material);
    shades = new THREE.Mesh(gloom.done(), shade);
    hanging = canvases.map((one, n) => new THREE.Mesh(one.done(), pictures[n]));
    root.add((along = p.done()), shades, ...hanging);
  };

  const bulb = new THREE.MeshBasicMaterial({ vertexColors: true });
  const lights = pieces({ ...kit, stuff: { ...kit.stuff, glow: bulb } }, 23);
  // Posts on the corners people would walk into.
  for (const cell of cellsWith(story, '#')) {
    const { x, z } = middleOf(cell);
    for (const [c, r] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      if (isWall(story, { col: cell.col + c, row: cell.row }) || isWall(story, { col: cell.col, row: cell.row + r })) continue;
      const [px, pz] = [x + c * (CELL / 2 - 0.02), z + r * (CELL / 2 - 0.02)];
      if (id === 'static') lights.put('metal', 0x6a6c6e, chunk(0.05, WALL_H, 0.05), px, WALL_H / 2, pz);
      else if (id === 'inside') lights.put('wood', 0x20251b, chunk(0.09, WALL_H, 0.09), px, up({ col: cell.col + c, row: cell.row }) + WALL_H / 2, pz);
      else lights.put('metal', 0x7d5a22, rod(0.035, WALL_H, 10), px, WALL_H / 2, pz);
    }
  }
  const lit = walk.filter(({ col, row }) => (id === 'watching' ? (col + row) % 2 === 0 : (col * 2 + row * 3) % 3 === 0));
  for (const cell of open) {
    const { x, z } = middleOf(cell);
    const own = (n: number): number => chance(cell, 60 + n);
    const on = lit.includes(cell);
    lights.from(x, up(cell), z);
    if (id === 'static') {
      // A hanging ceiling, with tiles gone from it.
      for (const a of [-1, 0, 1]) {
        lights.put('metal', 0x6d6f70, chunk(0.025, 0.02, CELL, 0.004), a, WALL_H - 0.012, 0);
        lights.put('metal', 0x6d6f70, chunk(CELL, 0.02, 0.025, 0.004), 0, WALL_H - 0.012, a);
      }
      if (own(1) < 0.3) {
        const [hx, hz] = [Math.floor(own(2) * 2) - 0.5, Math.floor(own(3) * 2) - 0.5];
        lights.put('glow', 0x000000, new THREE.PlaneGeometry(0.97, 0.97), hx, WALL_H - 0.004, hz, Math.PI / 2);
        for (let i = 0; i < 3; i++) {
          const [a, b] = [hx + own(4 + i) * 0.6 - 0.3, hz + own(7 + i) * 0.6 - 0.3];
          lights.put('dull', [0x0c0c0e, 0x3a1412, 0x14202c][i]!, wire([[a, WALL_H, b], [a + 0.05, WALL_H - 0.2 - own(10 + i) * 0.3, b + 0.04], [a - 0.1, WALL_H - 0.3 - own(10 + i) * 0.5, b - 0.06]], 0.006, 10, 4));
        }
      }
      if (on) {
        const down = own(9) < 0.3 ? 0.16 : 0;
        lights.put('enamel', 0x77776c, chunk(1.3, 0.07, 0.24), 0, WALL_H - 0.09 - down / 2, 0.25, 0, 0, down);
        for (const a of [-0.06, 0.06]) lights.put('glow', 0xbfe0ff, rod(0.017, 1.16, 10), 0, WALL_H - 0.14 - down / 2, 0.25 + a, 0, 0, Math.PI / 2 + down);
      }
    } else if (id === 'inside') {
      if (on) {
        lights.put('plaster', 0x5a5444, spun([[0.17, 0], [0.16, 0.012], [0.09, 0.03], [0.03, 0.05]], 28), 0, WALL_H - 0.045, 0);
        lights.put('dull', 0x15110c, rod(0.006, 0.42, 6), 0, WALL_H - 0.22, 0);
        lights.put('cloth', 0x7a6238, rod(0.23, 0.2, 28, 0.11, true), 0, WALL_H - 0.52, 0);
        for (const [r, y] of [[0.23, -0.62], [0.11, -0.42]] as const) lights.put('metal', 0x5a4520, ring(r, 0.005, 28, 5), 0, WALL_H + y, 0, Math.PI / 2);
        for (let i = 0; i < 26; i++) lights.put('cloth', 0x5e4a28, rod(0.0035, 0.055, 4), Math.sin(i * 0.2417) * 0.23, WALL_H - 0.65, Math.cos(i * 0.2417) * 0.23);
        lights.put('glow', 0xffd79a, orb(0.045, 14, 10), 0, WALL_H - 0.55, 0);
      }
    } else {
      // The ceiling is a tent.
      for (const s of [-1, 1]) {
        lights.put('cloth', s > 0 ? 0x5a1016 : 0x6e5c3c, sheet(10, 6, (u, v) => {
          const sag = Math.sin(u * Math.PI) * 0.24 + 0.05 * Math.sin(v * Math.PI) + 0.012 * Math.sin(v * 25 + u * 4);
          return [(u - 0.5) * CELL, WALL_H - 0.03 - sag, (s * CELL) / 4 + (v - 0.5) * (CELL / 2)];
        }, CELL, CELL / 2));
      }
      if (own(1) < 0.35) balloon(lights, own(2) * 1.6 - 0.8, 2.42 + own(3) * 0.1, own(4) * 1.6 - 0.8, 0.15 + own(5) * 0.03, PARTY[Math.floor(own(6) * 5)]!, true);
    }
  }
  if (id === 'watching') {
    // Bulbs and flags on strings, from corner to corner.
    for (const cell of open) {
      const { x, z } = middleOf(cell);
      const flip = (cell.col + cell.row) % 2 ? 1 : -1;
      lights.from(x, 0, z);
      const hang = (t: number): [number, number, number] => [(t - 0.5) * CELL, 2.72 - Math.sin(t * Math.PI) * 0.26, (t - 0.5) * CELL * flip];
      lights.put('dull', 0x0c0a0a, wire([0, 0.25, 0.5, 0.75, 1].map(hang), 0.005, 12, 4));
      for (let i = 1; i < 14; i++) {
        const [a, y, b] = hang(i / 14);
        const colour = PARTY[(i + cell.col) % 5]!;
        if (i % 2) {
          lights.put('metal', 0x2a2622, rod(0.013, 0.03, 5), a, y - 0.012, b);
          // The string is as old as the rest: some have gone.
          const dead = chance(cell, 90 + i) < 0.3;
          lights.put(dead ? 'gloss' : 'glow', dead ? 0x1a1210 : [0xff9a5a, 0xffd070, 0x9ac8ff, 0xa8f0a0, 0xffa8e0][(i >> 1) % 5]!, spun([[0.002, -0.038], [0.02, -0.03], [0.026, -0.012], [0.014, 0.008]], 7), a, y - 0.034, b);
        } else lights.put('cloth', colour, sheet(1, 2, (u, v) => [(u - 0.5) * 0.17 * v, (v - 1) * 0.2, 0.012 * Math.sin(v * 5 + i)], 0.17, 0.2), a, y - 0.004, b, 0.1 * Math.sin(i), -flip * (Math.PI / 4));
      }
    }
  }
  if (id === 'inside') {
    // A runner down every long passage.
    for (let row = 0; row < story.map.length; row++) {
      const cells = walk.filter((cell) => cell.row === row);
      for (let from = 0, i = 1; i <= cells.length; i++) {
        if (i < cells.length && cells[i]!.col === cells[i - 1]!.col + 1) continue;
        const run = cells.slice(from, i);
        from = i;
        if (run.length < 5) continue;
        const [a, b] = [middleOf(run[0]!).x - 0.6, middleOf(run.at(-1)!).x + 0.6];
        const z = middleOf(run[0]!).z;
        const lie = (wide: number, y: number) => (u: number, v: number): [number, number, number] => {
          const x = a + (b - a) * u;
          return [x, y + 0.012 * Math.max(0, Math.sin(x * 2.1) * Math.sin(x * 0.7)), z + (v - 0.5) * wide + 0.03 * Math.sin(x * 1.3)];
        };
        const steps = Math.round((b - a) * 6);
        lights.from(0, up(run[0]!), 0);
        for (const [wide, y, colour] of [[1.2, 0.006, 0x1a120e], [1.1, 0.009, 0x4a1a18], [0.86, 0.0105, 0x6a5a38], [0.8, 0.012, 0x35120f]] as const) lights.put('cloth', colour, sheet(steps, 1, lie(wide, y), b - a, wide));
      }
    }
  }
  const above = lights.done();
  root.add(above);

  const windows = faces.filter(isWindow).map((face) => ({ ...face, up: up(face.cell) }));
  if (windows.length) {
    // The night, bent round behind each window.
    const map = new THREE.CanvasTexture(paintNight());
    map.colorSpace = THREE.SRGBColorSpace;
    const night = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.45, 1.45, 3.4, 24, 1, true, Math.PI / 2, Math.PI), new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false }), windows.length);
    const spot = new THREE.Object3D();
    windows.forEach(({ x, z, dx, dz, up: base }, i) => {
      spot.position.set(x - dx * 0.05, base + 1.75, z - dz * 0.05);
      spot.rotation.y = Math.atan2(dx, dz);
      spot.updateMatrix();
      night.setMatrixAt(i, spot.matrix);
    });
    night.frustumCulled = false;
    root.add(night);
  }

  return {
    root,
    ready: Promise.all([wall.ready, floor.ready, kit.ready]),
    lamps: lit.map(middleOf),
    windows,
    portraits: hung.filter((_, i) => i % PICTURES_EACH),
    develop(n, photo) {
      const map = pictures[n]!.map!;
      map.dispose();
      map.image = paintPicture(id, n, order, photo);
      map.needsUpdate = true;
    },
    arrange,
    animate: (power) => void bulb.color.setScalar(0.03 + power * 1.6),
  };
}
