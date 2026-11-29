/**
 * Blob Evolution — the 3D look of Speed Chase: the massive devil blob, the hiding spots, and
 * the small effects (its shadow and landing, the puff of a catch, the marker over the player).
 *
 * Geometry and materials only, each model owning all of its own, so `disposeModel` frees it
 * completely. `pose` runs every frame and allocates nothing.
 *
 * Called by: src/games/blob-evolution/blobSpeedChase.ts
 * Tested by: blobSpeedChase.test.ts
 */
import * as THREE from 'three';
import type { DevilPhase } from './blobChaseRules';
import { glossy, lay, mesh, solid, tint } from './blobObstacleArt';

// ---------------------------------------------------------------- the devil blob

export interface DevilModel {
  group: THREE.Group;
  /** Everything but the ring on the ground: this is what falls out of the sky. */
  body: THREE.Group;
  /**
   * Place and animate it. `height` lifts it off the ground; `mouth` (0 to 1) sets its jaws,
   * which otherwise move as its mood has them.
   */
  pose(at: { x: number; z: number; vx: number; vz: number }, mood: DevilPhase, t: number, height?: number, mouth?: number): void;
}

/** The ring under it says whether it can eat: red while hunting, grey while it cannot. */
const RING: Record<DevilPhase, number> = { rest: 0x7f93ad, roar: 0xffd23f, hunt: 0xff2424, chomp: 0xff7a24 };

/** A horn of three tapering pieces, each bent further than the last. */
function makeHorn(side: number, material: THREE.Material): THREE.Group {
  const horn = new THREE.Group();
  let joint: THREE.Object3D = horn;
  const pieces: [number, number, number][] = [
    [0.15, 0.22, 0.34],
    [0.095, 0.15, 0.32],
    [0.005, 0.095, 0.34],
  ];
  let below = 0;
  for (const [top, bottom, length] of pieces) {
    const knuckle = new THREE.Group();
    knuckle.position.y = below;
    knuckle.rotation.z = joint === horn ? 0 : side * 0.42;
    knuckle.add(solid(new THREE.CylinderGeometry(top, bottom, length, 12), material, 0, length / 2, 0));
    joint.add(knuckle);
    joint = knuckle;
    below = length * 0.94;
  }
  return horn;
}

/** A scalloped bat wing, drawn spreading toward +x. */
function wingShape(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.05);
  shape.quadraticCurveTo(0.35, 0.75, 1.05, 0.82);
  shape.quadraticCurveTo(0.86, 0.55, 0.98, 0.18);
  shape.quadraticCurveTo(0.72, 0.3, 0.68, -0.08);
  shape.quadraticCurveTo(0.46, 0.14, 0.36, -0.16);
  shape.quadraticCurveTo(0.2, 0.02, 0, -0.2);
  return new THREE.ShapeGeometry(shape, 8);
}

export function makeDevilBlob(radius: number): DevilModel {
  const group = new THREE.Group();
  const body = new THREE.Group();
  /** Unit-sized, scaled to the radius and squashed as it breathes. */
  const core = new THREE.Group();
  body.add(core);
  group.add(body);

  const skin = glossy(0x9a0c16, { roughness: 0.24, metalness: 0.12, emissive: 0x4c0008, emissiveIntensity: 0.65 });
  const ball = solid(new THREE.SphereGeometry(1, 44, 32), skin);
  ball.scale.set(1.04, 0.86, 1);
  core.add(ball);

  const black = glossy(0x14020a, { roughness: 0.45 });
  const bone = glossy(0x1d0b10, { roughness: 0.35, emissive: 0x20060a, emissiveIntensity: 0.4 });
  for (const side of [-1, 1]) {
    const horn = makeHorn(side, bone);
    horn.position.set(side * 0.5, 0.62, 0.12);
    horn.rotation.z = side * -0.85;
    core.add(horn);
  }

  // Burning eyes with slit pupils under slanting brows.
  const glow = glossy(0xffe126, { emissive: 0xffb700, emissiveIntensity: 1.4, roughness: 0.3 });
  const eyes = new THREE.Group();
  eyes.position.set(0, 0.2, 0.9);
  const eyeShape = new THREE.SphereGeometry(0.17, 20, 14);
  const slitShape = new THREE.SphereGeometry(1, 10, 10);
  const browShape = new THREE.BoxGeometry(0.46, 0.1, 0.12);
  for (const side of [-1, 1]) {
    const eye = mesh(eyeShape, glow, side * 0.33, 0, 0);
    eye.scale.set(1.15, 0.78, 0.55);
    eye.rotation.z = side * 0.3;
    const slit = mesh(slitShape, black, side * 0.31, -0.01, 0.1);
    slit.scale.set(0.028, 0.11, 0.02);
    eyes.add(eye, slit);
    const brow = mesh(browShape, black, side * 0.33, 0.43, 0.9);
    brow.rotation.z = side * 0.5;
    core.add(brow);
  }
  core.add(eyes);

  const maw = mesh(new THREE.SphereGeometry(1, 24, 16), glossy(0x1a0004, { emissive: 0x3a0000, emissiveIntensity: 0.6 }), 0, -0.24, 0.84);
  core.add(maw);
  const tooth = glossy(0xfff4dd, { emissive: 0x8a7a5a, emissiveIntensity: 0.35 });
  const toothShape = new THREE.ConeGeometry(0.065, 0.2, 10);
  const upperTeeth = new THREE.Group();
  const lowerTeeth = new THREE.Group();
  for (const x of [-0.3, -0.11, 0.11, 0.3]) {
    const long = Math.abs(x) > 0.2 ? 1.35 : 1;
    const upper = mesh(toothShape, tooth, x, 0, 0);
    upper.rotation.x = Math.PI;
    upper.scale.y = long;
    upperTeeth.add(upper);
    const lower = mesh(toothShape, tooth, x * 0.85, 0, 0);
    lower.scale.setScalar(0.8);
    lowerTeeth.add(lower);
  }
  upperTeeth.position.z = 0.98;
  lowerTeeth.position.z = 0.97;
  core.add(upperTeeth, lowerTeeth);

  const membrane = new THREE.MeshStandardMaterial({ color: 0x3a040c, emissive: 0x2a0006, roughness: 0.6, side: THREE.DoubleSide });
  const wing = wingShape();
  const wings: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const flap = solid(wing, membrane, side * 0.86, 0.12, -0.2);
    flap.scale.set(side * 1.05, 1.05, 1);
    flap.userData.side = side;
    wings.push(flap);
    core.add(flap);
  }

  const tail = new THREE.Group();
  tail.position.set(0, -0.3, -0.9);
  const link = new THREE.SphereGeometry(1, 12, 10);
  for (let i = 0; i < 7; i++) {
    const bead = solid(link, skin, 0, i * i * 0.017, -i * 0.17);
    bead.scale.setScalar(0.17 - i * 0.017);
    tail.add(bead);
  }
  const barb = solid(new THREE.ConeGeometry(0.17, 0.32, 4), bone, 0, 0.72, -1.13);
  barb.rotation.x = -0.6;
  tail.add(barb);
  core.add(tail);

  const aura = tint(0xff1e1e, 0.12);
  const haze = mesh(new THREE.SphereGeometry(1.24, 24, 18), aura);
  core.add(haze);
  const light = new THREE.PointLight(0xff3020, 60, radius * 7);
  light.position.y = radius * 1.7;
  body.add(light);

  const ringPaint = tint(RING.rest, 0.55);
  const ring = lay(mesh(new THREE.RingGeometry(radius * 0.95, radius + 0.4, 64), ringPaint), 0.06);
  ring.renderOrder = 3;
  group.add(ring);

  return {
    group,
    body,
    pose(at, mood, t, height = 0, mouth) {
      group.position.set(at.x, 0, at.z);
      body.position.y = height;
      const squash =
        mood === 'hunt'
          ? 1 + Math.sin(t * 15) * 0.065
          : mood === 'roar'
            ? 1.05 + Math.sin(t * 34) * 0.028
            : mood === 'chomp'
              ? 1 + Math.sin(t * 19) * 0.05
              : 1 + Math.sin(t * 2.3) * 0.045;
      core.scale.set(radius * squash, radius / squash, radius * squash);
      core.position.y = radius * 0.82 + (mood === 'hunt' ? Math.abs(Math.sin(t * 9)) * 0.4 : 0);
      // Leans toward where it is going, but keeps its face where it can be seen.
      const speed = Math.hypot(at.vx, at.vz);
      core.rotation.y = speed > 0.5 ? (at.vx / speed) * 0.8 : 0;
      core.rotation.x = mood === 'hunt' ? 0.12 : mood === 'roar' ? -0.12 : 0;

      // Eyes shut while it catches its breath.
      eyes.scale.y = mood === 'rest' ? 0.16 : 1;
      const open =
        mouth ?? (mood === 'roar' ? 1 : mood === 'chomp' ? 0.5 + 0.5 * Math.sin(t * 22) : mood === 'hunt' ? 0.45 : 0.08);
      maw.scale.set(0.46, 0.035 + open * 0.27, 0.16);
      upperTeeth.position.y = -0.24 + open * 0.2 - 0.02;
      lowerTeeth.position.y = -0.24 - open * 0.2 - 0.01;
      lowerTeeth.visible = open > 0.15;

      const beat = Math.sin(t * (mood === 'hunt' ? 13 : mood === 'rest' ? 2.3 : 7));
      for (let i = 0; i < wings.length; i++) wings[i].rotation.y = (wings[i].userData.side as number) * (0.35 + beat * 0.3);
      tail.rotation.y = Math.sin(t * 3.2) * 0.35;
      aura.opacity = mood === 'rest' ? 0.06 : 0.12 + 0.07 * Math.abs(Math.sin(t * 6));

      ringPaint.color.setHex(RING[mood]);
      ringPaint.opacity = mood === 'hunt' ? 0.75 + 0.2 * Math.sin(t * 9) : 0.5;
      ring.visible = height <= 0.01;
    },
  };
}

// ---------------------------------------------------------------- hiding spots

export interface HideoutLook {
  x: number;
  z: number;
  open: boolean;
  owner: { id: number } | null;
  /** Seconds since it opened or closed. */
  since: number;
}

export interface HideoutModel {
  group: THREE.Group;
  /** The boulder over a shut spot. */
  lid: THREE.Object3D;
  /** The light that marks a spot anyone can still get into. */
  beacon: THREE.Group;
  pose(den: HideoutLook, t: number): void;
}

const DEN_SHUT = 0x51657c;
const DEN_FREE = 0x58ff9a;
const DEN_RIVAL = 0xffa53a;
const DEN_YOURS = 0x7be0ff;
const LID_SECONDS = 0.3;

/** A burrow in a ring of rocks, backed by bushes. */
export function makeHideoutModel(radius: number): HideoutModel {
  const group = new THREE.Group();

  const stone = glossy(0x6d6256, { roughness: 0.85, flatShading: true });
  const pebble = new THREE.DodecahedronGeometry(1, 0);
  for (let i = 0; i < 11; i++) {
    const angle = (i / 11) * Math.PI * 2;
    const rock = solid(pebble, stone, Math.cos(angle) * radius, 0.16, Math.sin(angle) * radius);
    // Lower at the front (+z), where the camera looks in.
    const size = 0.4 + (i % 3) * 0.07;
    rock.scale.set(size, size * (Math.sin(angle) > 0.4 ? 0.55 : 0.9), size);
    rock.rotation.set(i, i * 2.3, 0);
    group.add(rock);
  }
  const leaf = glossy(0x1f6b45, { roughness: 0.7, emissive: 0x0c2e1d, emissiveIntensity: 0.5 });
  const tuft = new THREE.SphereGeometry(1, 14, 10);
  for (const [x, z, size] of [[-0.75, -0.85, 0.62], [0.05, -1.12, 0.76], [0.8, -0.82, 0.58]]) {
    const bush = solid(tuft, leaf, x * radius, size * 0.62, z * radius);
    bush.scale.setScalar(size);
    group.add(bush);
  }
  group.add(lay(mesh(new THREE.CircleGeometry(radius * 0.86, 32), new THREE.MeshBasicMaterial({ color: 0x03060b })), 0.04));

  const lid = solid(pebble, glossy(0x857868, { roughness: 0.8, flatShading: true }), 0, 0.28, 0);
  group.add(lid);

  const ringPaint = tint(DEN_SHUT, 0.3);
  const ring = lay(mesh(new THREE.RingGeometry(radius * 1.2, radius * 1.52, 44), ringPaint), 0.07);
  ring.renderOrder = 2;
  group.add(ring);

  const beacon = new THREE.Group();
  const shaft = mesh(new THREE.CylinderGeometry(radius * 0.5, radius * 0.78, 6, 24, 1, true), tint(DEN_FREE, 0.17), 0, 3, 0);
  const arrow = mesh(new THREE.ConeGeometry(0.55, 0.95, 4), tint(DEN_FREE, 0.92), 0, 4.4, 0);
  arrow.rotation.x = Math.PI;
  beacon.add(shaft, arrow);
  group.add(beacon);

  return {
    group,
    lid,
    beacon,
    pose(den, t) {
      group.position.set(den.x, 0, den.z);
      const moved = Math.min(1, den.since / LID_SECONDS);
      const cover = den.open ? 1 - moved : moved;
      lid.visible = cover > 0.02;
      lid.scale.set(radius * 0.82 * cover, 0.42 * cover, radius * 0.82 * cover);

      const free = den.open && !den.owner;
      beacon.visible = free;
      arrow.position.y = 4.4 + Math.sin(t * 6) * 0.35;
      arrow.rotation.y = t * 2.4;
      ringPaint.color.setHex(!den.open ? DEN_SHUT : !den.owner ? DEN_FREE : den.owner.id === 0 ? DEN_YOURS : DEN_RIVAL);
      ringPaint.opacity = !den.open ? 0.3 : free ? 0.72 + 0.2 * Math.sin(t * 7) : 0.9;
    },
  };
}

// ---------------------------------------------------------------- effects

/** The shadow that grows under the devil before it lands. */
export function makeShadow(radius: number): { group: THREE.Group; pose(size: number): void } {
  const group = new THREE.Group();
  const disc = lay(mesh(new THREE.CircleGeometry(radius, 48), tint(0x000000, 0.6)), 0.08);
  group.add(disc);
  return {
    group,
    pose(size) {
      group.visible = size > 0;
      disc.scale.setScalar(0.2 + size * 1.05);
    },
  };
}

const BURST_SECONDS = 1.1;

/** A ring and clods flying out: the devil's landing, or the puff where a blob was caught. */
export function makeBurst(radius: number, color: number): { group: THREE.Group; pose(since: number): void } {
  const group = new THREE.Group();
  const wavePaint = tint(color, 0.9);
  const wave = lay(mesh(new THREE.RingGeometry(0.84, 1, 56), wavePaint), 0.1);
  group.add(wave);
  const clodPaint = tint(color, 0.85);
  const clod = new THREE.SphereGeometry(radius * 0.17, 8, 6);
  const clods: THREE.Mesh[] = [];
  for (let i = 0; i < 14; i++) {
    const bit = mesh(clod, clodPaint);
    clods.push(bit);
    group.add(bit);
  }
  group.visible = false;
  return {
    group,
    pose(since) {
      group.visible = since >= 0 && since < BURST_SECONDS;
      if (!group.visible) return;
      const u = since / BURST_SECONDS;
      const spread = radius * (0.6 + (1 - (1 - u) * (1 - u)) * 3.6);
      wave.scale.setScalar(spread);
      wavePaint.opacity = 0.9 * (1 - u);
      clodPaint.opacity = 0.85 * (1 - u);
      for (let i = 0; i < clods.length; i++) {
        const angle = (i / clods.length) * Math.PI * 2;
        const reach = spread * (0.55 + (i % 3) * 0.14);
        clods[i].position.set(Math.cos(angle) * reach, radius * Math.sin(u * Math.PI) * (0.5 + (i % 4) * 0.2), Math.sin(angle) * reach);
      }
    },
  };
}

/** Everyone is the same size here, so the player gets a ring and an arrow overhead. */
export function makeYouMarker(): { group: THREE.Group; pose(x: number, z: number, t: number): void } {
  const group = new THREE.Group();
  const ring = lay(mesh(new THREE.RingGeometry(0.9, 1.15, 32), tint(0x7be0ff, 0.95)), 0.12);
  ring.renderOrder = 4;
  const arrow = mesh(new THREE.ConeGeometry(0.32, 0.55, 4), tint(0x7be0ff, 0.95));
  arrow.rotation.x = Math.PI;
  group.add(ring, arrow);
  return {
    group,
    pose(x, z, t) {
      group.position.set(x, 0, z);
      arrow.position.y = 2.3 + Math.sin(t * 5) * 0.16;
    },
  };
}
