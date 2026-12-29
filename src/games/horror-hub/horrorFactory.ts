/**
 * Horror Hub — the last story's factory as it really is, once the painted walls are gone: broken
 * tiles, wet concrete, rust, and what is made there. Its surfaces are painted by
 * scripts/paintFactory.py. Nothing here can be walked into that the story's map does not know of.
 *
 * Called by: ./horrorWorld.ts
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paintEye, paintGlow } from './horrorArt';
import { mesh, texture } from './horrorHeads';
import { CELL, cellsWith, isWall, middleOf, type Cell, type Point, type Story } from './horrorRules';
import { real } from './horrorUnknown';
import floorUrl from './unknown/floor.webp';
import floorBumpsUrl from './unknown/floor-bumps.webp';
import rustUrl from './unknown/rust.webp';
import rustBumpsUrl from './unknown/rust-bumps.webp';
import wallUrl from './unknown/wall.webp';
import wallBumpsUrl from './unknown/wall-bumps.webp';

const HIGH = 3;
const SIDES = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;
/** One lamp in this many places, and how far its light goes. */
const LAMPS_EVERY = 3;
const DUST = 260;
const DUST_BOX = 5;

export interface Factory {
  readonly root: THREE.Group;
  /** What every machine in it is made of. */
  readonly metal: THREE.Material;
  /** A steel door that stands on y = 0 and faces +z. */
  readonly door: THREE.Group;
  /** Where there are lamps that still work. */
  readonly lamps: readonly Point[];
  /** Breaks the floor open here, or mends it. */
  breakFloor(at: Point | null): void;
  /** `power` is how well the lamps are doing, 0..1, and `beam` how strong the torch is. */
  animate(time: number, eye: THREE.Vector3, power: number, beam: number): void;
}

export async function makeFactory(story: Story): Promise<Factory> {
  const [wall, floor, metal] = await Promise.all([real(wallUrl, wallBumpsUrl), real(floorUrl, floorBumpsUrl), real(rustUrl, rustBumpsUrl, { metalness: 0.25 })]);
  const root = new THREE.Group();
  // The same every time, so that the player can learn the place.
  let seed = 11;
  const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const between = (a: number, b: number): number => a + random() * (b - a);
  const open = story.map.flatMap((line, row) => [...line].map((_, col) => ({ col, row }))).filter((cell) => !isWall(story, cell));
  const walk = open.filter(({ col, row }) => story.map[row]![col] !== 'o');
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, casts = false): THREE.Mesh => {
    const made = new THREE.Mesh(geometry, material);
    made.castShadow = casts;
    made.receiveShadow = true;
    root.add(made);
    return made;
  };

  /** Many flat squares in one: each has a middle, the two ways along it, and its part of the picture. */
  const quads = (): { put(middle: number[], right: number[], up: number[], uv: [number, number, number, number], turn?: number): void; done(): THREE.BufferGeometry } => {
    const [position, normal, uvs, index]: number[][] = [[], [], [], []];
    return {
      put([x, y, z], [rx, ry, rz], [ux, uy, uz], [u0, v0, u1, v1], turn = 0) {
        const first = position!.length / 3;
        const corners = [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]] as const;
        const half = CELL / 2;
        corners.forEach(([a, b], i) => {
          const [, , u, v] = corners[(i + turn) % 4]!;
          position!.push(x! + (rx! * a + ux! * b) * half, y! + (ry! * a + uy! * b) * half, z! + (rz! * a + uz! * b) * half);
          normal!.push(ry! * uz! - rz! * uy!, rz! * ux! - rx! * uz!, rx! * uy! - ry! * ux!);
          uvs!.push(u, v);
        });
        index!.push(first, first + 1, first + 2, first, first + 2, first + 3);
      },
      done() {
        const made = new THREE.BufferGeometry();
        made.setAttribute('position', new THREE.Float32BufferAttribute(position!, 3));
        made.setAttribute('normal', new THREE.Float32BufferAttribute(normal!, 3));
        made.setAttribute('uv', new THREE.Float32BufferAttribute(uvs!, 2));
        made.setIndex(index!);
        return made;
      },
    };
  };
  const [walls, ground, roof] = [quads(), quads(), quads()];
  const faces: { x: number; z: number; dx: number; dz: number }[] = [];
  for (const cell of open) {
    const { x, z } = middleOf(cell);
    ground.put([x, 0, z], [1, 0, 0], [0, 0, -1], [0, 0, 1, 1], Math.floor(random() * 4));
    roof.put([x, HIGH, z], [1, 0, 0], [0, 0, 1], [0, 0, 1, 1], Math.floor(random() * 4));
    for (const [c, r] of SIDES) {
      if (!isWall(story, { col: cell.col + c, row: cell.row + r })) continue;
      const half = random() < 0.3 ? 0.501 : 0.001;
      const [u0, u1] = [half, half + 0.498];
      walls.put([x + (c * CELL) / 2, HIGH / 2, z + (r * CELL) / 2], [-r, 0, c], [0, 1, 0], [u0, 0, u1, 1]);
      faces.push({ x: x + (c * CELL) / 2, z: z + (r * CELL) / 2, dx: -c, dz: -r });
    }
  }
  add(walls.done(), wall);
  floor.color.setScalar(1.7);
  add(ground.done(), floor);
  const slab = floor.clone();
  slab.onBeforeCompile = floor.onBeforeCompile;
  slab.color.setScalar(0.7);
  slab.roughness = 1.4;
  add(roof.done(), slab);

  /** Pieces of one material, made into a single mesh at the end. */
  const [iron, stone, rubber]: THREE.BufferGeometry[][] = [[], [], []];
  const piece = (list: THREE.BufferGeometry[], geometry: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, detail = 0.5, lengthwise = detail): void => {
    const uv = geometry.getAttribute('uv');
    const [u, v] = [random(), random()];
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * detail + u, uv.getY(i) * lengthwise + v);
    list.push(geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)));
  };
  /** A box whose picture is not stretched over its long sides. */
  const box = (w: number, h: number, d: number): THREE.BufferGeometry => {
    const made = new THREE.BoxGeometry(w, h, d);
    const uv = made.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      const [across, up] = ([[d, h], [w, d], [w, h]] as const)[Math.floor(i / 8)]!;
      uv.setXY(i, uv.getX(i) * across, uv.getY(i) * up);
    }
    return made;
  };
  const tube = (r: number, long: number, sides = 12): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, long, sides, 1);

  for (const { x, z, dx, dz } of faces) {
    const way = Math.atan2(dx, dz);
    piece(stone!, box(CELL, 0.13, 0.07), x + dx * 0.035, 0.065, z + dz * 0.035, 0, way);
    // Here and there a pipe comes down the wall.
    if (random() < 0.16) {
      const off = between(-1.1, 1.1);
      const [px, pz] = [x + dx * 0.1 + dz * off, z + dz * 0.1 - dx * off];
      piece(iron!, tube(0.055, HIGH), px, HIGH / 2, pz, 0, 0, 0, 0.2, 1);
      for (const y of [0.5, 1.7, 2.6]) piece(iron!, tube(0.078, 0.07), px, y, pz);
    }
  }
  // Steel on the corners people would walk into.
  for (const cell of cellsWith(story, '#')) {
    const { x, z } = middleOf(cell);
    for (const [c, r] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      if (isWall(story, { col: cell.col + c, row: cell.row }) || isWall(story, { col: cell.col, row: cell.row + r })) continue;
      piece(iron!, box(0.13, HIGH, 0.13), x + c * (CELL / 2 - 0.045), HIGH / 2, z + r * (CELL / 2 - 0.045));
    }
  }
  /** Every straight run of open cells, one way or the other. */
  const runs = (across: boolean): Cell[][] => {
    const found: Cell[][] = [];
    for (const cell of [...open].sort((a, b) => (across ? a.row - b.row || a.col - b.col : a.col - b.col || a.row - b.row))) {
      const end = found.at(-1)?.at(-1);
      if (end && (across ? end.row === cell.row && end.col === cell.col - 1 : end.col === cell.col && end.row === cell.row - 1)) found.at(-1)!.push(cell);
      else found.push([cell]);
    }
    return found.filter((run) => run.length > 1);
  };
  for (const across of [true, false]) {
    for (const run of runs(across)) {
      const [from, long] = [middleOf(run[0]!), run.length * CELL];
      /** A point this far along the run, this far to its side. */
      const along = (d: number, aside: number): [number, number] => (across ? [from.x - CELL / 2 + d, from.z + aside] : [from.x + aside, from.z - CELL / 2 + d]);
      const lie = across ? Math.PI / 2 : 0;
      for (let d = CELL; d < long; d += CELL) {
        const [x, z] = along(d, 0);
        piece(iron!, across ? box(0.16, 0.2, CELL) : box(CELL, 0.2, 0.16), x, HIGH - 0.1, z);
        piece(iron!, across ? box(0.3, 0.03, CELL) : box(CELL, 0.03, 0.3), x, HIGH - 0.2, z);
      }
      for (const [r, aside, y, often] of [[0.1, -1.1, 2.58, 0.8], [0.05, -0.86, 2.68, 0.65], [0.07, 1.16, 2.62, 0.45]] as const) {
        if (random() > often) continue;
        const height = y - Number(across) * 0.16;
        const [x, z] = along(long / 2, aside);
        piece(iron!, tube(r, long), x, height, z, across ? 0 : Math.PI / 2, 0, lie, 0.25, long / 3);
        for (let d = between(0.3, 1.2); d < long; d += between(1.3, 2.2)) {
          const [fx, fz] = along(d, aside);
          piece(iron!, tube(r * 1.45, 0.06), fx, height, fz, across ? 0 : Math.PI / 2, 0, lie);
        }
      }
      // Cables that have come loose.
      for (let n = 0; n < run.length * 0.7; n++) {
        const [start, span, aside] = [between(0.2, long - 1), between(0.9, 2.4), between(-1.2, 1.2)];
        const sag = between(0.12, 0.62);
        const points = [0, 0.25, 0.5, 0.75, 1].map((k) => {
          const [x, z] = along(Math.min(long - 0.1, start + span * k), aside + k * 0.2);
          return new THREE.Vector3(x, HIGH - 0.05 - sag * (1 - (2 * k - 1) ** 2), z);
        });
        rubber!.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 14, between(0.008, 0.02), 6));
      }
    }
  }

  // Lamps in cages. Only one at a time gives light: the one the player is under.
  const lamps = walk.filter(({ col, row }) => (col * 2 + row * 3) % LAMPS_EVERY === 0 && !'I'.includes(story.map[row]![col]!)).map(middleOf);
  const bulb = new THREE.MeshStandardMaterial({ color: 0x3a3324, emissive: 0xffc27a, emissiveIntensity: 1, roughness: 0.3 });
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 14, 10), bulb, lamps.length);
  lamps.forEach(({ x, z }, i) => {
    piece(rubber!, tube(0.01, 0.34, 6), x, HIGH - 0.17, z);
    piece(iron!, new THREE.CylinderGeometry(0.05, 0.17, 0.12, 18, 1, true), x, HIGH - 0.36, z);
    for (const y of [0.44, 0.5]) piece(iron!, new THREE.TorusGeometry(0.095, 0.005, 3, 12), x, HIGH - y, z, Math.PI / 2);
    for (let k = 0; k < 4; k++) piece(iron!, new THREE.TorusGeometry(0.095, 0.005, 3, 7, Math.PI), x, HIGH - 0.44, z, Math.PI, (k * Math.PI) / 4);
    bulbs.setMatrixAt(i, new THREE.Matrix4().setPosition(x, HIGH - 0.45, z));
  });
  root.add(bulbs);

  // What fills the floor: tanks with something in them, and shelves of jars.
  const eyeMap = texture(paintEye('#93a35a', 24));
  const wetEye = new THREE.MeshPhysicalMaterial({ map: eyeMap, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04, emissive: 0x6f8a3a, emissiveMap: eyeMap, emissiveIntensity: 0.35 });
  const eyeball = new THREE.SphereGeometry(1, 28, 20).rotateY(-Math.PI / 2);
  const watchers: THREE.Mesh[] = [];
  const jars: { at: THREE.Vector3; size: number }[] = [];
  cellsWith(story, 'o').forEach((cell, n) => {
    const { x, z } = middleOf(cell);
    if (n % 3 !== 2) {
      piece(iron!, tube(1.02, 2.1, 28), x, 1.2, z, 0, 0, 0, 2);
      piece(iron!, new THREE.SphereGeometry(1.02, 28, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 1), x, 2.25, z, 0, 0, 0, 1.5);
      for (const y of [0.18, 0.85, 1.55, 2.22]) piece(iron!, new THREE.TorusGeometry(1.03, 0.035, 6, 28), x, y, z, Math.PI / 2, 0, 0, 2);
      for (let k = 0; k < 4; k++) piece(iron!, box(0.2, 0.3, 0.2), x + Math.sin(k * 1.571 + 0.8) * 0.85, 0.12, z + Math.cos(k * 1.571 + 0.8) * 0.85);
      piece(iron!, tube(0.16, 0.6), x + 0.3, 2.7, z - 0.2);
      SIDES.forEach(([c, r], side) => {
        if (isWall(story, { col: cell.col + c, row: cell.row + r })) return;
        const way = Math.atan2(c, r);
        // A round window with bolts, and an eye the size of a football behind it.
        piece(iron!, new THREE.TorusGeometry(0.29, 0.055, 8, 20), x + c * 1.03, 1.35, z + r * 1.03, 0, way);
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          piece(iron!, new THREE.SphereGeometry(0.02, 5, 3), x + c * 1.09 + Math.cos(a) * 0.29 * r, 1.35 + Math.sin(a) * 0.29, z + r * 1.09 - Math.cos(a) * 0.29 * c);
        }
        if ((n + side) % 2) return void piece(rubber!, new THREE.CircleGeometry(0.28, 24), x + c * 1.045, 1.35, z + r * 1.045, 0, way);
        const eye = mesh(eyeball, wetEye, x + c * 0.86, 1.35, z + r * 0.86);
        eye.scale.setScalar(0.27);
        eye.userData.way = way;
        watchers.push(eye);
        root.add(eye);
      });
      return;
    }
    for (const c of [-1.1, 1.1]) for (const r of [-0.5, 0.5]) piece(iron!, box(0.07, 2.4, 0.07), x + c, 1.2, z + r);
    for (const y of [0.3, 0.95, 1.6, 2.25]) {
      piece(iron!, box(2.3, 0.04, 1.1), x, y, z);
      if (y > 2) continue;
      for (let k = 0; k < 14; k++) {
        if (random() < 0.3) continue;
        jars.push({ at: new THREE.Vector3(x - 0.96 + (k % 7) * 0.32 + between(-0.05, 0.05), y + 0.02, z + (k < 7 ? -0.28 : 0.28) + between(-0.08, 0.08)), size: between(0.8, 1.2) });
      }
    }
  });
  const many = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number): void => {
    const made = new THREE.InstancedMesh(geometry, material, jars.length);
    const spot = new THREE.Object3D();
    jars.forEach(({ at, size }, i) => {
      spot.position.set(at.x, at.y + y * size, at.z);
      spot.rotation.set(0.3 * Math.sin(i * 7), i * 2.4, 0);
      if (y !== 0.12) spot.rotation.set(0, 0, 0);
      spot.scale.setScalar(size);
      spot.updateMatrix();
      made.setMatrixAt(i, spot.matrix);
    });
    root.add(made);
  };
  many(new THREE.SphereGeometry(0.062, 11, 8).rotateY(-Math.PI / 2), wetEye, 0.12);
  many(tube(0.108, 0.03, 12), metal, 0.275);
  many(
    tube(0.1, 0.26, 12),
    new THREE.MeshPhysicalMaterial({ color: 0x6f7a3c, transparent: true, opacity: 0.34, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, emissive: 0x2a3310, depthWrite: false }),
    0.13,
  );

  // Rubble, swept to the sides by something.
  const rubble = new THREE.InstancedMesh(box(1, 1, 1), floor.clone(), faces.length * 5);
  (rubble.material as THREE.MeshPhysicalMaterial).onBeforeCompile = floor.onBeforeCompile;
  const spot = new THREE.Object3D();
  const tone = new THREE.Color();
  for (let i = 0; i < rubble.count; i++) {
    const { x, z, dx, dz } = faces[i % faces.length]!;
    const [off, out] = [between(-1.4, 1.4), 0.06 + random() ** 2 * 0.8];
    const tile = random() < 0.55;
    const size = between(0.02, 0.085);
    spot.scale.set(size * between(0.7, 1.7), tile ? 0.009 : size * between(0.5, 1), size * between(0.7, 1.4));
    spot.position.set(x + dx * out + dz * off, spot.scale.y / 2 + 0.002, z + dz * out - dx * off);
    spot.rotation.set(tile ? between(-0.15, 0.15) : random(), random() * 6, tile ? between(-0.15, 0.15) : random());
    spot.updateMatrix();
    rubble.setMatrixAt(i, spot.matrix);
    rubble.setColorAt(i, tone.setScalar(tile ? between(1.6, 3) : between(0.6, 1.3)));
  }
  rubble.receiveShadow = true;
  root.add(rubble);

  // Chains with hooks, and on some of them its eggs.
  const link = (n: number): THREE.BufferGeometry => new THREE.TorusGeometry(0.026, 0.0065, 4, 8).scale(1, 1.5, 1).rotateY((n % 2) * 1.571).translate(0, -0.026 - n * 0.058, 0);
  const chain = (links: number): THREE.BufferGeometry =>
    mergeGeometries([...Array.from({ length: links }, (_, n) => link(n)), new THREE.TorusGeometry(0.06, 0.011, 7, 16, 4).rotateZ(2.2).translate(0.01, -links * 0.058 - 0.07, 0)]);
  const [longer, shorter] = [chain(19), chain(9)];
  const membrane = floor.clone();
  membrane.onBeforeCompile = floor.onBeforeCompile;
  Object.assign(membrane, { side: THREE.DoubleSide, clearcoat: 0.9, clearcoatRoughness: 0.2, roughness: 0.7 });
  membrane.color.setRGB(2.3, 1.75, 1.3);
  /** An egg, in a skin that is too tight for whatever is folded up in it. */
  const egg = (n: number): THREE.BufferGeometry => {
    const outline = [[0.012, 0], [0.02, -0.1], [0.05, -0.2], [0.14, -0.36], [0.25, -0.6], [0.31, -0.86], [0.29, -1.1], [0.2, -1.3], [0.08, -1.41], [0.012, -1.44]];
    const made = new THREE.LatheGeometry(new THREE.SplineCurve(outline.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(52), 40);
    const at = made.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      const a = Math.atan2(x, z);
      const cords = 1 - Math.abs(Math.sin(a * 4.5 + Math.sin(y * 5 + n * 2) * 0.9 + n));
      const coil = Math.sin(y * 13 + a + n * 2) * Math.max(0, Math.sin(a - n));
      const wide = 1 + cords ** 3 * 0.09 + coil * 0.075 + 0.03 * Math.sin(a * 3 + y * 17);
      at.setXYZ(i, x * wide, y, z * wide);
    }
    made.computeVertexNormals();
    // The two edges of it meet at the back, and must agree on which way they face.
    const normal = made.getAttribute('normal');
    const row = at.count / 41;
    for (let i = 0; i < row; i++) normal.setXYZ(at.count - row + i, normal.getX(i), normal.getY(i), normal.getZ(i));
    const uv = made.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + n * 0.31, uv.getY(i) * 0.7);
    return made;
  };
  const eggs = [0, 1, 2].map(egg);
  const hanging = faces
    .filter(() => random() < 0.2)
    .map(({ x, z, dx, dz }, n) => {
      const heavy = n % 3 === 0;
      const swing = new THREE.Group();
      const [off, out] = [between(-0.9, 0.9), heavy ? 0.46 : between(0.35, 1)];
      swing.position.set(x + dx * out + dz * off, HIGH - 0.02, z + dz * out - dx * off);
      const parts = [new THREE.Mesh(heavy ? shorter : longer, metal)];
      const sac = heavy ? new THREE.Mesh(eggs[(n / 3) % 3]!, membrane) : null;
      if (sac) {
        sac.position.y = -0.58;
        sac.rotation.y = random() * 6;
        parts.push(sac);
      }
      for (const part of parts) part.castShadow = part.receiveShadow = true;
      swing.add(...parts);
      root.add(swing);
      return { swing, sac, own: random() * 9 };
    });

  add(mergeGeometries(iron!), metal, true);
  add(mergeGeometries(stone!), floor);
  add(mergeGeometries(rubber!), new THREE.MeshStandardMaterial({ color: 0x0b0a0a, roughness: 0.55 }), true);

  // Where the floor gave way.
  const hole = new THREE.Group();
  const pit = mesh(new THREE.CircleGeometry(0.74, 28), new THREE.MeshBasicMaterial({ color: 0x000000 }), 0, 0.006, 0);
  pit.rotation.x = -Math.PI / 2;
  const broken = Array.from({ length: 34 }, (_, i) => {
    const [a, r, size] = [i * 2.4, i < 17 ? 0.74 : between(0.85, 1.5), i < 17 ? between(0.26, 0.42) : between(0.05, 0.17)];
    const slabPiece = new THREE.BoxGeometry(size, 0.075, size * between(0.6, 0.95), 2, 1, 2);
    return slabPiece.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(Math.sin(a) * r, i < 17 ? 0.07 : 0.035, Math.cos(a) * r),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(i < 17 ? between(-0.9, -0.35) : random(), a, between(-0.3, 0.3), 'YXZ')),
        new THREE.Vector3(1, 1, 1),
      ),
    );
  });
  const slabs = new THREE.Mesh(mergeGeometries(broken), floor);
  slabs.castShadow = slabs.receiveShadow = true;
  hole.add(pit, slabs);
  hole.visible = false;
  root.add(hole);

  const door = new THREE.Group();
  const plates: THREE.BufferGeometry[] = [];
  piece(plates, box(1.42, 2.36, 0.07), 0, 1.18, 0);
  for (const side of [-1, 1]) {
    piece(plates, box(0.16, 2.6, 0.2), side * 0.79, 1.3, 0);
    piece(plates, box(0.1, 2.3, 0.03), side * 0.6, 1.18, 0.05);
    for (const y of [0.45, 1.95]) piece(plates, tube(0.035, 0.26), side * 0.69, y, 0.08);
  }
  for (const [y, h] of [[0.09, 0.14], [0.86, 0.12], [1.5, 0.1], [2.29, 0.12]] as const) piece(plates, box(1.3, h, 0.035), 0, y, 0.05);
  piece(plates, box(1.74, 0.18, 0.2), 0, 2.46, 0);
  for (let i = 0; i < 40; i++) piece(plates, new THREE.SphereGeometry(0.014, 5, 3), i < 20 ? (i % 2 ? 0.6 : -0.6) : -0.55 + ((i % 10) * 1.1) / 9, i < 20 ? 0.2 + Math.floor(i / 2) * 0.22 : i < 30 ? 0.86 : 1.5, 0.07);
  // A wheel to turn, and a slot to look out of.
  piece(plates, new THREE.TorusGeometry(0.17, 0.018, 8, 26), 0.1, 1.18, 0.15);
  for (const turn of [0, 1.05, 2.1]) piece(plates, tube(0.012, 0.34, 6), 0.1, 1.18, 0.15, 0, 0, turn);
  piece(plates, tube(0.03, 0.14, 10), 0.1, 1.18, 0.1, Math.PI / 2);
  piece(plates, box(0.5, 0.2, 0.04), 0, 1.85, 0.05);
  const steel = new THREE.Mesh(mergeGeometries(plates), metal);
  steel.castShadow = steel.receiveShadow = true;
  door.add(steel, mesh(new THREE.PlaneGeometry(0.4, 0.09), new THREE.MeshBasicMaterial({ color: 0x000000 }), 0, 1.85, 0.075));

  const motes = new THREE.BufferGeometry();
  const seeds = Float32Array.from({ length: DUST * 3 }, () => random() * DUST_BOX);
  motes.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DUST * 3), 3));
  const mote = new THREE.PointsMaterial({ map: texture(paintGlow()), color: 0xffe9cc, size: 0.013, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false });
  const dust = new THREE.Points(motes, mote);
  dust.frustumCulled = false;
  root.add(dust);

  const to = new THREE.Vector3();
  return {
    root,
    metal,
    door,
    lamps,
    breakFloor(at) {
      hole.visible = !!at;
      if (at) hole.position.set(at.x, 0, at.z);
    },
    animate(time, eye, power, beam) {
      bulb.emissiveIntensity = 0.05 + power * 5;
      for (const { swing, sac, own } of hanging) {
        swing.rotation.set(Math.sin(time * 0.9 + own) * (sac ? 0.02 : 0.05), own, Math.sin(time * 0.7 + own * 2) * (sac ? 0.016 : 0.045));
        // It breathes, and now and then something in it turns over.
        const stir = Math.max(0, Math.sin(time * 0.37 + own)) ** 12 * Math.sin(time * 9);
        sac?.scale.set(1 + 0.03 * Math.sin(time * 1.3 + own) + 0.05 * stir, 1, 1 + 0.03 * Math.sin(time * 1.3 + own) - 0.05 * stir);
      }
      // Whatever is in the tanks turns to look, slowly, and only as far as its window lets it.
      for (const one of watchers) {
        to.copy(eye).sub(one.position);
        const aside = Math.atan2(to.x, to.z) - (one.userData.way as number);
        const turn = THREE.MathUtils.clamp(Math.atan2(Math.sin(aside), Math.cos(aside)), -0.75, 0.75);
        one.rotation.y += ((one.userData.way as number) + turn - one.rotation.y) * 0.05;
        one.rotation.x = Math.sin(time * 0.4 + one.position.x) * 0.08;
      }
      mote.opacity = 0.42 * beam;
      const at = motes.getAttribute('position');
      const drift = (value: number, move: number, middle: number): number => middle - DUST_BOX / 2 + ((((value + move - middle) % DUST_BOX) + DUST_BOX) % DUST_BOX);
      for (let i = 0; i < DUST; i++) {
        const [a, b, c] = [seeds[i * 3]!, seeds[i * 3 + 1]!, seeds[i * 3 + 2]!];
        at.setXYZ(i, drift(a, Math.sin(time * 0.2 + b) * 0.3, eye.x), (b + 9 - time * 0.03) % HIGH, drift(c, Math.cos(time * 0.17 + a) * 0.3, eye.z));
      }
      at.needsUpdate = true;
    },
  };
}
