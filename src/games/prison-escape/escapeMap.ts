/**
 * Prison Escape — the place: four areas drawn as text, what stands in them, where things to pick up
 * lie, and how somebody moves, sees and finds the way there. No Phaser and no Three.js.
 *
 * One letter is a square of CELL metres. Positions in the tables below are in squares (the middle of
 * a square is its whole number); everywhere else they are in metres, x to the east and y to the south.
 *
 * Called by: ./escapeRules.ts, ./escapeWorld3d.ts
 * Tested by: ./escapeRules.test.ts
 */
export const CELL = 2;

export type AreaId = 'prison' | 'roof' | 'sewer' | 'beach';
export interface Point {
  x: number;
  y: number;
}

/** # wall · B bars · X electric fence · P parapet · ~ sea. Every other letter is the floor of a zone. */
export const MAPS: Record<AreaId, readonly string[]> = {
  prison: [
    '####################################',
    '#ccc#nnn#nnn#nnn#oooooo#gggggg#mmmm#',
    '#ccc#nnn#nnn#nnn#oooooo#gggggg#mmmm#',
    '#ccc#nnn#nnn#nnn#oooooo#gggggg#mmmm#',
    '##c##BBB#BBB#BBB####o#####g#####m###',
    '#hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh#',
    '#hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh#',
    '###l#####s#######w####hh####e####f##',
    '#llllll#sssss#wwwwwww#hh#eeeeeee#ff#',
    '#llllll#sssss#wwwwwww#hh#eeeeeee#ff#',
    '#llllll#sssss#wwwwwww#hh#eeeeeee#ff#',
    '#llllll#sssss#wwwwwww#hh#eeeeeee#ff#',
    '######################hh####k####ff#',
    '#yyyyyyyyyyyyyyyyyyyyyyy#kkkkkkk#ff#',
    '#yyyyyyyyyyyyyyyyyyyyyyy#kkkkkkk#ff#',
    '#yyyyyyyyyyyyyyyyyyyyyyy#kkkkkkk####',
    '#yyyyyyyyyyyyyyyyyyyyyyy############',
    '#yyyyyyyyyyyyyyyyyyyyyyyaaaaaaa#####',
    '#yyyyyyyyyyyyyyyyyyyyyyy#aaaaaa#####',
    '#yyyyyyyyyyyyyyyyyyyyyyy#aaaaaa#####',
    '#yyyyyyyyyyyyyyyyyyyyyyy############',
    '#yyyyyyyyyyyyyyyyyyyyyyy############',
    '#XXXXXXXXXXXXXXXXXXXXXXX############',
  ],
  roof: [
    'PPPPPPPPPPPPPPPPPP',
    'PrrrrrrrrrrrrrrrrP',
    'PrrrrrrrrrrrrrrrrP',
    'PrrrrrrrrrrrrrrrrP',
    'PrrrrrrrrrrrrrrrrP',
    'PrrrrrrrrrrrrrrrrP',
    'PrrrrrrrrrrrrrrrrP',
    'PrrrrrrrrrrrrrrrrP',
    'PPPPPPPPPPPPPPPPPP',
  ],
  sewer: [
    '#####################',
    '#u#uuuuuuu#uuuuu#uuu#',
    '#u#u#####u#u###u#u#u#',
    '#uuu#uuu#uuu#uuu#u#u#',
    '###u#u#u#####u###u#u#',
    '#uuu#u#uuuuu#uuu#u#u#',
    '#u###u#####u###u#u#u#',
    '#u#uuuuu#uuuuu#uuu#u#',
    '#u#u###u#u###u#####u#',
    '#uuu#uuu#uuu#uuuuuuu#',
    '#####################',
  ],
  beach: [
    '~~~~~###########',
    '~~~~~bbbbbbbbbb#',
    '~~~~~bbbbbbbbbb#',
    '~~~~~bbbbbbbbbb#',
    '~~~~~bbbbbbbbbb#',
    '~~~~~bbbbbbbbbb#',
    '~~~~~bbbbbbbbbb#',
    '~~~~~bbbbbbbbbb#',
    '~~~~~###########',
  ],
};

/** Zones only guards may be in. In your own cell you may be at any time, everywhere else by day. */
export const STAFF: ReadonlySet<string> = new Set(['o', 'g', 'k', 'f', 'a', 'r']);
const SOLID = new Set(['#', 'B', 'X', 'P', '~']);

export type ItemId =
  | 'spoon' | 'ball' | 'mop' | 'paint' | 'drill' | 'wrench' | 'pliers' | 'peg' | 'socks' | 'sheet' | 'basket'
  | 'burner' | 'sausages' | 'plank' | 'weights' | 'box' | 'tape' | 'stamps' | 'bucket' | 'flare' | 'brush'
  | 'glue' | 'suit' | 'wood' | 'rope'
  // Made or given, never found lying about.
  | 'head' | 'balloon' | 'parcel' | 'moustache' | 'key';

/** What lies where: item, area, square, and how high over the floor in metres. */
export const PICKUPS: readonly (readonly [ItemId, AreaId, number, number, number])[] = [
  ['sheet', 'prison', 1, 3, 0.1],
  ['peg', 'prison', 6, 8, 0.9],
  ['sheet', 'prison', 1, 11, 1],
  ['sheet', 'prison', 3, 11, 1],
  ['suit', 'prison', 5, 11, 0.6],
  ['brush', 'prison', 6, 10, 0.1],
  ['basket', 'prison', 1, 8, 0.1],
  ['mop', 'prison', 12, 11, 0.1],
  ['socks', 'prison', 8, 11, 0.1],
  ['bucket', 'prison', 12, 8, 0.1],
  ['drill', 'prison', 14, 8, 0.95],
  ['wrench', 'prison', 14, 11, 0.95],
  ['paint', 'prison', 20, 11, 0.1],
  ['plank', 'prison', 20, 8, 0.1],
  ['spoon', 'prison', 27, 9, 0.85],
  ['burner', 'prison', 31, 13, 0.95],
  ['sausages', 'prison', 25, 15, 0.95],
  ['stamps', 'prison', 22, 1, 0.95],
  ['tape', 'prison', 31, 1, 0.95],
  ['glue', 'prison', 31, 3, 0.95],
  ['box', 'prison', 34, 3, 0.1],
  ['flare', 'prison', 25, 19, 0.95],
  ['pliers', 'prison', 30, 19, 0.95],
  ['ball', 'prison', 5, 19, 0.1],
  ['ball', 'prison', 16, 15, 0.1],
  ['weights', 'prison', 2, 14, 0.1],
  ['wood', 'beach', 9, 1, 0.1],
  ['wood', 'beach', 13, 7, 0.1],
  ['wood', 'beach', 7, 7, 0.1],
  ['rope', 'beach', 13, 1, 0.1],
];

export type ModelId =
  | 'bed' | 'toilet' | 'table' | 'bench' | 'washer' | 'rail' | 'sink' | 'shower' | 'workbench' | 'shelf' | 'longTable'
  | 'stove' | 'fridge' | 'desk' | 'lockers' | 'counter' | 'kennel' | 'hoop' | 'crate' | 'barrel' | 'bars' | 'car' | 'tower'
  | 'plant' | 'chimney' | 'helipad' | 'rock' | 'ladder' | 'vent' | 'fuse' | 'alarm' | 'radio' | 'mirror' | 'manhole' | 'cart'
  | 'frontDoor' | 'crack' | 'grate' | 'lamp';

/** What stands where: model, area, square, quarter turns (its front is to the south at 0), and its solid radius, if any. */
export const THINGS: readonly (readonly [ModelId, AreaId, number, number, number, number])[] = [
  ['bed', 'prison', 3, 1.3, 0, 0.75],
  ['toilet', 'prison', 1, 0.95, 0, 0.4],
  ['table', 'prison', 3.1, 3, 3, 0.55],
  ['vent', 'prison', 2, 0.53, 0, 0],
  // The neighbours.
  ...[6, 10, 14].flatMap((c) => [
    ['bed', 'prison', c + 1, 1.3, 0, 0.7] as const,
    ['toilet', 'prison', c - 1, 0.95, 0, 0.4] as const,
  ]),
  ['fuse', 'prison', 0.56, 6, 1, 0],
  ['alarm', 'prison', 24, 4.56, 0, 0],
  // Laundry.
  ['washer', 'prison', 1, 11.1, 2, 0.6],
  ['washer', 'prison', 2, 11.1, 2, 0.6],
  ['washer', 'prison', 3, 11.1, 2, 0.6],
  ['rail', 'prison', 5, 11.1, 2, 0.5],
  ['shelf', 'prison', 6.1, 8, 3, 0.5],
  ['cart', 'prison', 4.4, 9.2, 0, 0.6],
  ['crack', 'prison', 0.52, 9.5, 1, 0],
  // Showers.
  ['shower', 'prison', 9, 11.3, 2, 0],
  ['shower', 'prison', 10, 11.3, 2, 0],
  ['shower', 'prison', 11, 11.3, 2, 0],
  ['sink', 'prison', 7.9, 9.2, 1, 0.45],
  ['mirror', 'prison', 7.53, 9.2, 1, 0],
  ['manhole', 'prison', 10.5, 9, 0, 0],
  // Workshop.
  ['workbench', 'prison', 17, 9.6, 0, 0.9],
  ['shelf', 'prison', 13.9, 8, 1, 0.5],
  ['shelf', 'prison', 13.9, 11, 1, 0.5],
  // Canteen and kitchen.
  ['longTable', 'prison', 27, 9, 0, 0.9],
  ['longTable', 'prison', 30, 9, 0, 0.9],
  ['longTable', 'prison', 30, 11, 0, 0.9],
  ['stove', 'prison', 31, 13, 3, 0.6],
  ['counter', 'prison', 25, 15, 1, 0.6],
  ['fridge', 'prison', 31.1, 15, 3, 0.6],
  // The warden's office, the guards' room, the post room.
  ['desk', 'prison', 19, 2, 0, 0.8],
  ['shelf', 'prison', 22, 0.95, 0, 0.5],
  ['plant', 'prison', 17, 3, 0, 0.4],
  ['desk', 'prison', 27, 0.9, 0, 0.7],
  ['radio', 'prison', 27, 0.85, 0, 0],
  ['lockers', 'prison', 24, 0.9, 0, 0.6],
  ['bed', 'prison', 29, 2.9, 0, 0.7],
  ['shelf', 'prison', 31, 0.95, 0, 0.5],
  ['shelf', 'prison', 30.9, 3, 1, 0.5],
  ['counter', 'prison', 33.5, 0.9, 0, 0.7],
  // The way out at the front.
  ['desk', 'prison', 34, 11, 3, 0.7],
  ['frontDoor', 'prison', 33.5, 14.45, 2, 0],
  // Yard and garage.
  ['kennel', 'prison', 21, 20, 3, 0.7],
  ['barrel', 'prison', 9, 15, 0, 0.5],
  ['hoop', 'prison', 4, 21.2, 2, 0.2],
  ['bench', 'prison', 12, 20, 0, 0.5],
  ['bench', 'prison', 4, 14, 1, 0.5],
  ['ladder', 'prison', 13, 12.56, 0, 0],
  ['car', 'prison', 28, 18, 3, 1.15],
  ['shelf', 'prison', 24.9, 19, 1, 0.5],
  ['shelf', 'prison', 30.1, 19, 3, 0.5],
  ['tower', 'prison', -1.5, 24.5, 0, 0],
  ['tower', 'prison', 25.5, 24.5, 0, 0],
  // Roof.
  ['ladder', 'roof', 2, 0.6, 0, 0],
  ['chimney', 'roof', 5, 2, 0, 0.8],
  ['chimney', 'roof', 10, 6, 0, 0.8],
  ['helipad', 'roof', 14, 4, 0, 0],
  ['crate', 'roof', 16, 7, 0, 0.6],
  // Sewer and beach.
  ['ladder', 'sewer', 1, 0.56, 0, 0],
  ['grate', 'sewer', 17, 0.54, 0, 0],
  ['rock', 'beach', 10, 5, 0, 0.9],
  ['rock', 'beach', 12, 3, 1, 0.9],
  ['rock', 'beach', 6, 1, 2, 0.9],
];

export const metres = (square: number): number => (square + 0.5) * CELL;
const cellOf = (metre: number): number => Math.floor(metre / CELL);

export function zoneAt(area: AreaId, x: number, y: number): string {
  return MAPS[area][cellOf(y)]?.[cellOf(x)] ?? '#';
}
export const isFloor = (letter: string | undefined): boolean => letter !== undefined && !SOLID.has(letter);

const SOLIDS = Object.fromEntries(
  (Object.keys(MAPS) as AreaId[]).map((area) => [
    area,
    // Everything is round, and the car, which stands east to west, is two of them.
    THINGS.filter(([, where, , , , r]) => where === area && r > 0).flatMap(([id, , c, r, , radius]) =>
      (id === 'car' ? [-0.5, 0.5] : [0]).map((along) => ({ x: metres(c + along), y: metres(r), r: radius })),
    ),
  ]),
) as Record<AreaId, { x: number; y: number; r: number }[]>;

/** Pushes somebody `r` wide out of walls and furniture. Moves `who`. */
export function collide(area: AreaId, who: Point, r: number): void {
  for (const thing of SOLIDS[area]) {
    const [dx, dy] = [who.x - thing.x, who.y - thing.y];
    const far = Math.hypot(dx, dy);
    if (far >= thing.r + r || far === 0) continue;
    who.x = thing.x + (dx / far) * (thing.r + r);
    who.y = thing.y + (dy / far) * (thing.r + r);
  }
  const [c, row] = [cellOf(who.x), cellOf(who.y)];
  // The sides before the corners, or a corner would stop somebody who slides along a flat wall.
  for (const [dc, dr] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    if (isFloor(MAPS[area][row + dr]?.[c + dc])) continue;
    const x = Math.max((c + dc) * CELL, Math.min(who.x, (c + dc + 1) * CELL));
    const y = Math.max((row + dr) * CELL, Math.min(who.y, (row + dr + 1) * CELL));
    const [dx, dy] = [who.x - x, who.y - y];
    const far = Math.hypot(dx, dy);
    if (far >= r || far === 0) continue;
    who.x = x + (dx / far) * r;
    who.y = y + (dy / far) * r;
  }
}

/** Nothing but air (or bars, or a fence) between two points. */
export function sees(area: AreaId, from: Point, to: Point): boolean {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 0.4);
  for (let i = 1; i < steps; i++) {
    if (zoneAt(area, from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps) === '#') return false;
  }
  return true;
}

const FURNISHED = Object.fromEntries(
  (Object.keys(MAPS) as AreaId[]).map((area) => [area, new Set(SOLIDS[area].filter(({ r }) => r >= 0.5).map(({ x, y }) => `${cellOf(x)},${cellOf(y)}`))]),
) as unknown as Record<AreaId, ReadonlySet<string>>;
const fields = new Map<string, Int16Array>();

/** How many squares every square of an area is from the one `to` is in; -1 where no way leads. Kept, as the places never change. */
function fieldTo(area: AreaId, to: Point): Int16Array {
  const [c, r] = [cellOf(to.x), cellOf(to.y)];
  const key = `${area}:${c},${r}`;
  const known = fields.get(key);
  if (known) return known;
  const map = MAPS[area];
  const wide = map[0]!.length;
  const field = new Int16Array(wide * map.length).fill(-1);
  const queue = [[c, r] as const];
  field[r * wide + c] = 0;
  for (const [x, y] of queue) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [nx, ny] = [x + dx, y + dy];
      if (!isFloor(map[ny]?.[nx]) || FURNISHED[area].has(`${nx},${ny}`) || field[ny * wide + nx] !== -1) continue;
      field[ny * wide + nx] = field[y * wide + x]! + 1;
      queue.push([nx, ny]);
    }
  }
  fields.set(key, field);
  return field;
}

/** How many squares it is to walk, or -1. */
export function wayLength(area: AreaId, from: Point, to: Point): number {
  return fieldTo(area, to)[cellOf(from.y) * MAPS[area][0]!.length + cellOf(from.x)] ?? -1;
}

/** Where to head for next on the way from one point to another: the middle of the next square, or the place itself. */
export function nextStep(area: AreaId, from: Point, to: Point): Point {
  const field = fieldTo(area, to);
  const wide = MAPS[area][0]!.length;
  const [c, r] = [cellOf(from.x), cellOf(from.y)];
  const here = field[r * wide + c] ?? -1;
  if (here === 0) return to;
  let best: Point | null = null;
  let least = here < 0 ? Infinity : here;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const far = field[(r + dy) * wide + c + dx] ?? -1;
    if (far < 0 || far >= least) continue;
    least = far;
    best = { x: metres(c + dx), y: metres(r + dy) };
  }
  return best ?? to;
}
