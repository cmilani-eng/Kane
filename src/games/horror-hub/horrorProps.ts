/**
 * Horror Hub — everything in the rooms that is not a wall or a person: the furniture, the door,
 * the closets, and the jobs (chores, levers and machines). Built from simple shapes.
 *
 * Called by: ./horrorWorld.ts
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint, paintMoonlight, paintSign, paintWindow, SYMBOLS } from './horrorArt';
import { glowing, lit, mesh, shine, texture } from './horrorHeads';
import { CELL, type Item, type Point, type StoryId } from './horrorRules';

type Add = (color: number, w: number, h: number, d: number, x: number, y: number, z: number) => THREE.Mesh;

/** Adds a box that stands on `y`. */
const boxes =
  (group: THREE.Group): Add =>
  (color, w, h, d, x, y, z) => {
    const made = mesh(new THREE.BoxGeometry(w, h, d), lit(color), x, y + h / 2, z);
    group.add(made);
    return made;
  };

/** `screen` is what the televisions in the shop are showing. */
export function furniture(id: StoryId, n: number, screen: THREE.Texture | null): THREE.Group {
  const group = new THREE.Group();
  const add = boxes(group);
  if (id === 'static') {
    add(0x3f2c1e, 2.2, 0.6, 2.2, 0, 0, 0);
    ([[-0.55, -0.55, 0.75], [0.6, -0.5, 0.6], [-0.5, 0.6, 0.55], [0.55, 0.6, 0.7]] as const).forEach(([x, z, size], i) => {
      add([0x5c3a26, 0x2f343c, 0x6e3228, 0x7a7262][(i + n) % 4]!, size * 1.25, size, size * 0.8, x, 0.6, z);
      for (const side of [-1, 1]) {
        const glass = mesh(new THREE.PlaneGeometry(size * 0.95, size * 0.7), screen && i % 2 ? glowing(screen) : lit(0x080a0c), x, 0.6 + size / 2, z + side * (size * 0.4 + 0.01));
        if (side < 0) glass.rotation.y = Math.PI;
        group.add(glass);
      }
    });
  } else if (id === 'inside') {
    add(0x4a2f20, 2.2, 0.09, 1.6, 0, 0.74, 0);
    for (const x of [-1, 1]) for (const z of [-0.7, 0.7]) add(0x3a2418, 0.1, 0.74, 0.1, x, 0, z);
    for (const side of [-1, 1]) {
      for (const x of [-0.55, 0.55]) {
        add(0x5b3a28, 0.5, 0.07, 0.46, x, 0.44, side * 1.05);
        add(0x5b3a28, 0.5, 0.62, 0.06, x, 0.5, side * 1.28);
        add(0x3a2418, 0.42, 0.44, 0.36, x, 0, side * 1.05);
      }
    }
    group.add(mesh(new THREE.SphereGeometry(0.13, 14, 10), lit(0x8fa8b8), 0, 0.95, 0));
    group.rotation.y = (n % 2) * (Math.PI / 2);
  } else if (id === 'watching') {
    // A table laid for a birthday: a cake, presents and balloons.
    add(0xd8cfb8, 2.2, 0.82, 1.4, 0, 0, 0);
    add([0xb8434a, 0x3f7fa8, 0xb88a34][n % 3]!, 2.26, 0.1, 1.46, 0, 0.74, 0);
    const cake = [[0.34, 0.22, 0xf2dcc0], [0.24, 0.18, 0xe8a0ac]] as const;
    let top = 0.84;
    for (const [r, h, color] of cake) {
      group.add(mesh(new THREE.CylinderGeometry(r, r, h, 24), lit(color), -0.4, top + h / 2, 0));
      top += h;
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(0xf4f0e0, 0.02, 0.1, 0.02, -0.4 + Math.cos(a) * 0.16, top, Math.sin(a) * 0.16);
      group.add(shine(0xffb040, 0.1, -0.4 + Math.cos(a) * 0.16, top + 0.13, Math.sin(a) * 0.16));
    }
    add(0x6fbf73, 0.36, 0.28, 0.36, 0.45, 0.84, 0.2).rotation.y = 0.4;
    add(0x9a6fc0, 0.26, 0.2, 0.3, 0.78, 0.84, -0.25).rotation.y = -0.3;
    [0xe8504a, 0xf2c14e, 0x4f9fd8].forEach((color, i) => {
      const [x, y] = [0.75 + i * 0.22, 2 + ((i * 2) % 3) * 0.2];
      group.add(
        mesh(new THREE.SphereGeometry(0.19, 18, 14).scale(1, 1.2, 1), new THREE.MeshPhongMaterial({ color, specular: 0x999999, shininess: 60 }), x, y, 0.45),
        mesh(new THREE.CylinderGeometry(0.004, 0.004, y - 0.85, 4), lit(0xd8d0c0), x, (y + 0.65) / 2, 0.45),
      );
    });
    group.rotation.y = (n % 2) * (Math.PI / 2);
  } else {
    add(0x7a5a34, 1.3, 1.2, 1.3, -0.62, 0, -0.55);
    add(0x5c4426, 1.36, 0.1, 1.36, -0.62, 0.55, -0.55);
    add(0x4a5a5c, 1.1, 0.8, 1.2, 0.7, 0, 0.65);
    for (const [x, z] of [[0.75, -0.65], [-0.7, 0.8]] as const) {
      group.add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.15, 18), lit(0x8a3b22), x, 0.575, z));
      for (const y of [0.35, 0.8]) group.add(mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.05, 18), lit(0x3a2a22), x, y, z));
    }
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

export interface Closet {
  readonly group: THREE.Group;
  /** `far` is how far the player is from its doors, and `dark` whether the lights are out. */
  animate(far: number, dark: boolean): void;
}

/** A closet that fills its cell, opening towards +z, with slats in the doors to look out through. */
export function makeCloset(): Closet {
  const group = new THREE.Group();
  const add = boxes(group);
  const [front, tall, wide] = [CELL / 2 - 0.08, 2.3, 2.3];
  const wood = 0x5a3a24;
  for (const side of [-1, 1]) add(wood, (CELL - wide) / 2, 3, 0.12, (side * (CELL + wide)) / 4, 0, front);
  add(wood, wide, 3 - tall, 0.12, 0, tall, front);
  add(0x2a1a12, CELL, 3, 0.05, 0, 0, -CELL / 2 + 0.05);
  for (const side of [-1, 1]) add(0x2a1a12, 0.05, 3, CELL, side * (CELL / 2 - 0.05), 0, 0);
  add(0x8a6a44, CELL - 0.2, 0.05, 0.05, 0, 2.05, -0.6);
  [0x6b2f3a, 0x2f4a5a, 0x4a5a34, 0x7a6a4a].forEach((color, i) => add(color, 0.42, 1.2, 0.12, -1 + i * 0.66, 0.8, -0.6));
  const doors = [-1, 1].map((side) => {
    const door = new THREE.Group();
    door.position.set((side * wide) / 2, 0, front);
    const put = boxes(door);
    const half = wide / 2;
    for (const x of [0.04, half - 0.05]) put(0x7a5030, 0.08, tall, 0.05, -side * x, 0, 0);
    for (const y of [0, 1.02, tall - 0.12]) put(0x7a5030, half, 0.12, 0.05, (-side * half) / 2, y, 0);
    const slats: THREE.BufferGeometry[] = [];
    for (let y = 0.2; y < tall - 0.16; y += 0.15) {
      if (y > 0.96 && y < 1.16) continue;
      slats.push(new THREE.BoxGeometry(half - 0.12, 0.012, 0.085).rotateX(0.55).translate((-side * half) / 2, y, 0));
    }
    // All in one: drawn one at a time, they would be most of what the house has to draw.
    door.add(mesh(mergeGeometries(slats), lit(0x6b4528)));
    group.add(door);
    return door;
  });
  const lamp = shine(0x8fd0ff, 0.9, 0, 2.55, front + 0.15);
  group.add(lamp);
  let swing = 0;
  return {
    group,
    animate(far, dark) {
      swing += ((far < 1 ? 1 : 0) - swing) * 0.16;
      doors.forEach((door, i) => (door.rotation.y = (i ? 1 : -1) * swing * 1.75));
      lamp.visible = dark;
    },
  };
}

export interface Windows {
  readonly group: THREE.Group;
  /** `since` is how long ago they broke, in seconds. */
  animate(broken: boolean, since: number): void;
}

const SHARDS_EACH = 16;
/** By now every piece of glass is on the floor. */
const SETTLED = 2;

/** All the windows at once. Each is on a wall at `x`, `z`, and looks into the room along `dx`, `dz`. */
export function makeWindows(spots: readonly (Point & { dx: number; dz: number })[]): Windows {
  const group = new THREE.Group();
  const shine = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
  const moon = new THREE.MeshBasicMaterial({ map: texture(paintMoonlight()), ...shine });
  const glass = new THREE.MeshBasicMaterial({ color: 0xa9c8f5, side: THREE.DoubleSide, transparent: true, opacity: 0.8 });
  // No fog: in the dark they are what you find your way by.
  const panes = (broken: boolean): THREE.InstancedMesh =>
    new THREE.InstancedMesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: texture(paintWindow(broken)), fog: false }), spots.length);
  const [whole, smashed] = [panes(false), panes(true)];
  const moonlight = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.7, 3.2).rotateX(-Math.PI / 2), moon, spots.length);
  const shards = new THREE.InstancedMesh(new THREE.CircleGeometry(0.09, 3), glass, spots.length * SHARDS_EACH);
  const at = new THREE.Object3D();
  const put = (target: THREE.InstancedMesh, i: number): void => {
    at.updateMatrix();
    target.setMatrixAt(i, at.matrix);
  };
  spots.forEach(({ x, z, dx, dz }, i) => {
    at.rotation.set(0, Math.atan2(dx, dz), 0);
    at.position.set(x + dx * 0.02, 1.65, z + dz * 0.02);
    put(whole, i);
    put(smashed, i);
    at.position.set(x + dx * 1.7, 0.02, z + dz * 1.7);
    put(moonlight, i);
  });
  // Each piece: along the window, up it, how fast it flies in and spins, and its size.
  const pieces = Array.from({ length: shards.count }, () => [Math.random() - 0.5, Math.random(), Math.random(), Math.random() - 0.5, Math.random()] as const);
  for (const each of [whole, smashed, moonlight, shards]) each.frustumCulled = false;
  group.add(whole, smashed, moonlight, shards);
  let drawn = -1;
  return {
    group,
    animate(broken, since) {
      whole.visible = !broken;
      smashed.visible = moonlight.visible = shards.visible = broken;
      const age = Math.min(since, SETTLED);
      if (!broken || age === drawn) return;
      drawn = age;
      pieces.forEach(([along, up, fast, spin, size], i) => {
        const { x, z, dx, dz } = spots[Math.floor(i / SHARDS_EACH)]!;
        const top = 0.95 + up * 1.4;
        const lands = Math.sqrt(top / 4.9);
        const t = Math.min(age, lands);
        const into = 0.05 + t * (0.6 + fast * 3.4);
        const aside = along * 1.4 * (1 + t);
        at.position.set(x + dx * into + dz * aside, Math.max(0.025, top - 4.9 * t * t), z + dz * into - dx * aside);
        // Flat on the floor in the end, at whatever angle it stopped.
        at.rotation.set(t < lands ? spin * t * 22 : -Math.PI / 2, t < lands ? along * t * 18 : 0, spin * 9);
        at.scale.setScalar(0.4 + size);
        put(shards, i);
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
function chore(glow: number, build: (add: Add, before: Add, after: Add, group: THREE.Group, was: THREE.Group, is: THREE.Group) => void): Job {
  const [group, was, is] = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
  build(boxes(group), boxes(was), boxes(is), group, was, is);
  group.add(was, is);
  return {
    group,
    glow,
    animate: () => undefined,
    set(done) {
      was.visible = !done;
      is.visible = done;
    },
  };
}

const ball = (r: number, color: number, x: number, y: number, z: number, tall = 1): THREE.Mesh => {
  const made = mesh(new THREE.SphereGeometry(r, 16, 12), lit(color), x, y, z);
  made.scale.y = tall;
  return made;
};

/** The housework, by number. The names are in messages.ts, as `horror.chore.0` to `5`. */
const CHORES: readonly (() => Job)[] = [
  // Wash up: a sink with a tower of dirty plates.
  () =>
    chore(0xffd36a, (add, before, after) => {
      add(0xb9b2a0, 1.1, 0.85, 0.7, 0, 0, 0);
      add(0x8f9aa0, 0.6, 0.03, 0.46, -0.2, 0.84, 0);
      add(0xc4ccd0, 0.05, 0.3, 0.05, -0.2, 0.86, -0.26);
      add(0xc4ccd0, 0.05, 0.05, 0.22, -0.2, 1.13, -0.17);
      for (let i = 0; i < 6; i++) before(i % 2 ? 0x8a7a5a : 0xd8d2c4, 0.32, 0.045, 0.32, 0.32 + Math.sin(i * 3) * 0.03, 0.86 + i * 0.055, 0.02).rotation.y = i;
      for (let i = 0; i < 4; i++) after(0xffffff, 0.03, 0.32, 0.32, 0.2 + i * 0.09, 0.86, 0);
    }),
  // Make the bed.
  () =>
    chore(0xffd36a, (add, before, after) => {
      add(0x5b3a28, 1.1, 0.35, 1.5, 0, 0, 0);
      add(0x4a2f20, 1.1, 0.9, 0.08, 0, 0, -0.74);
      add(0xd8d2c4, 1.02, 0.14, 1.42, 0, 0.35, 0);
      before(0x5f7fa0, 0.7, 0.2, 0.6, 0.2, 0.48, 0.35).rotation.set(0.2, 0.7, 0.25);
      before(0xe8e2d4, 0.45, 0.13, 0.28, -0.3, 0.5, 0.1).rotation.y = 0.9;
      after(0x5f7fa0, 1.06, 0.1, 1, 0, 0.48, 0.22);
      after(0xe8e2d4, 0.7, 0.13, 0.3, 0, 0.5, -0.5);
    }),
  // Water the plant.
  () =>
    chore(0xffd36a, (_add, _before, _after, group, was, is) => {
      group.add(mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.45, 18), lit(0xb4643c), 0, 0.225, 0));
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9;
        const limp = mesh(new THREE.ConeGeometry(0.07, 0.6, 5), lit(0x7a6a34), Math.cos(a) * 0.28, 0.4, Math.sin(a) * 0.28);
        limp.rotation.set(Math.sin(a) * 2.4, 0, -Math.cos(a) * 2.4);
        was.add(limp);
        const leaf = mesh(new THREE.ConeGeometry(0.09, 0.8, 5), lit(0x3f9a4a), Math.cos(a) * 0.14, 0.8, Math.sin(a) * 0.14);
        leaf.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
        is.add(leaf, ball(0.09, [0xff8fa3, 0xffd23f, 0xffffff][i % 3]!, Math.cos(a) * 0.3, 1.18, Math.sin(a) * 0.3));
      }
    }),
  // Feed the cat, who is black, and looking at something behind you.
  () =>
    chore(0xffd36a, (_add, _before, _after, group, _was, is) => {
      const fur = 0x15131a;
      group.add(ball(0.2, fur, 0, 0.24, -0.1, 1.3), ball(0.14, fur, 0, 0.6, 0.02), mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.07, 18), lit(0xc0504a), 0.02, 0.035, 0.38));
      for (const side of [-1, 1]) {
        group.add(mesh(new THREE.ConeGeometry(0.05, 0.11, 4), lit(fur), side * 0.08, 0.74, 0.01));
        group.add(mesh(new THREE.SphereGeometry(0.026, 10, 8), new THREE.MeshBasicMaterial({ color: 0xd8e84a }), side * 0.055, 0.62, 0.13));
        group.add(mesh(new THREE.SphereGeometry(0.011, 6, 5), new THREE.MeshBasicMaterial({ color: 0x000000 }), side * 0.055, 0.62, 0.15));
      }
      const tail = mesh(new THREE.TorusGeometry(0.2, 0.03, 7, 16, 3), lit(fur), 0.2, 0.12, -0.12);
      tail.rotation.x = Math.PI / 2;
      group.add(tail);
      is.add(ball(0.11, 0x8a5a34, 0.02, 0.07, 0.38, 0.45));
    }),
  // Do the washing.
  () =>
    chore(0xffd36a, (add, before, _after, _group, was, is) => {
      add(0xd8dce0, 0.8, 1, 0.7, 0, 0, 0);
      add(0x8f9aa0, 0.8, 0.14, 0.02, 0, 0.84, 0.36);
      const glass = (color: number): THREE.Mesh => mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 22).rotateX(Math.PI / 2), lit(color), 0, 0.45, 0.36);
      was.add(glass(0x14181c));
      is.add(glass(0x4f9fd8), ball(0.03, 0x5ee08a, 0.28, 0.91, 0.37));
      before(0x8a4a5a, 0.34, 0.16, 0.3, 0.25, 0, 0.55).rotation.y = 0.5;
      before(0x4a6a8a, 0.26, 0.2, 0.26, -0.15, 0, 0.6).rotation.y = 1;
    }),
  // Tie up the rubbish.
  () =>
    chore(0xffd36a, (add, before, after, _group, was, is) => {
      add(0x3f4650, 0.55, 0.8, 0.55, 0, 0, 0);
      was.add(ball(0.27, 0x1a1c22, 0, 0.88, 0), ball(0.2, 0x1a1c22, 0.45, 0.18, 0.1));
      before(0xc9b48a, 0.2, 0.03, 0.3, -0.42, 0, 0.2);
      after(0x565e6a, 0.6, 0.07, 0.6, 0, 0.8, 0);
      is.add(ball(0.05, 0x8f9aa0, 0, 0.9, 0));
    }),
];

/** A lever under a sign with its shape on. */
function lever(kind: number): Job {
  const group = new THREE.Group();
  const add = boxes(group);
  const colour = Number.parseInt(SYMBOLS[kind]!.slice(1), 16);
  add(0x3a3440, 0.5, 0.95, 0.5, 0, 0, 0);
  add(0x17141c, 0.54, 0.06, 0.54, 0, 0.95, 0);
  add(0x3a3440, 0.07, 0.75, 0.07, 0, 0.95, -0.18);
  const sign = glowing(texture(paintSign(kind)));
  for (let side = 0; side < 4; side++) {
    const face = mesh(new THREE.PlaneGeometry(0.5, 0.5), sign);
    face.position.set(0, 1.95, 0.26).applyAxisAngle(new THREE.Vector3(0, 1, 0), (side * Math.PI) / 2);
    face.position.z -= 0.18;
    face.rotation.y = (side * Math.PI) / 2;
    group.add(face);
  }
  const arm = new THREE.Group();
  arm.position.set(0, 1, 0.08);
  arm.add(mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.5, 9), lit(0xb0b4ba), 0, 0.25, 0), mesh(new THREE.SphereGeometry(0.075, 14, 10), new THREE.MeshPhongMaterial({ color: colour, shininess: 80 }), 0, 0.52, 0));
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

export function makeJob(id: StoryId, { kind, when }: Item): Job {
  if (id === 'watching') return lever(kind);
  return id === 'unknown' && when === 'danger' ? machine() : CHORES[kind]!();
}
