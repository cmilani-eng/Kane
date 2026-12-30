/**
 * Movie Animator — the 3D cast and props. A character is a cel-shaded cartoon person with skin,
 * a face, a hairdo, an outfit, hands and trainers; its arms swing from the shoulder and bend at
 * the elbow, its legs from the hip and the knee. Each of the four builds has a look of its own.
 * A pose is a small table of joint angles, applied fresh every frame.
 *
 * Called by: movieWorld3d.ts, ../fighter-heroes/fightCast.ts (the figure and its joints)
 */
import * as THREE from 'three';
import { objectShapes } from './movieFigure';
import { propMotion } from './moviePose';
import type { ActorSample, BodyType, ObjectKind, PoseId } from './movieRules';
import { paintShapes } from './movieShapes';

/** The height of a character's middle; flips and spins turn about it. */
const CORE = 1.05;
const HIP = 0.86;
const SHOULDER = 1.5;
const UPPER_ARM = 0.34;
const FOREARM = 0.3;
const THIGH = 0.38;
const SHIN = 0.36;
/** How much bigger than life the head is. */
const HEAD_SIZE = 1.3;
/** The head's radius before `HEAD_SIZE`: hair is built to fit it. */
export const HEAD_R = 0.33;

export interface Outfit {
  readonly skin: number;
  readonly shirt: number;
  readonly trim: number;
  readonly pants: number;
  readonly shoes: number;
  readonly hair: number;
  /** Shoulder width and body depth against a normal build, and limb thickness. */
  readonly wide: number;
  readonly deep: number;
  readonly limb: number;
  readonly tall: number;
  /** The whole figure against a grown-up's size. */
  readonly size?: number;
}

const OUTFITS: Record<BodyType, Outfit> = {
  strong: { skin: 0xc98a5a, shirt: 0xff5a3c, trim: 0xffd23f, pants: 0x2a3a78, shoes: 0xf4f6fb, hair: 0x2b1a12, wide: 1.3, deep: 1.15, limb: 1.3, tall: 1.02 },
  fat: { skin: 0xf2c9a0, shirt: 0xffc21f, trim: 0xff5d9e, pants: 0x2f9e5b, shoes: 0xe23d4a, hair: 0x8e44d6, wide: 1.55, deep: 1.7, limb: 1.15, tall: 0.92 },
  normal: { skin: 0xe8b48c, shirt: 0x3aa0ff, trim: 0xffffff, pants: 0x33415c, shoes: 0xffd23f, hair: 0x6b3d1e, wide: 1, deep: 1, limb: 1, tall: 1 },
  kid: { skin: 0xf0c39a, shirt: 0x35d07f, trim: 0xffffff, pants: 0x3a6fd0, shoes: 0xff5d5d, hair: 0xe2a13a, wide: 0.95, deep: 1, limb: 1, tall: 0.92, size: 0.72 },
  robot: { skin: 0xb8c4d6, shirt: 0x7f8da6, trim: 0x35e0ff, pants: 0x5a667d, shoes: 0x33415c, hair: 0xff5d5d, wide: 1.25, deep: 1.2, limb: 1.2, tall: 1 },
  ninja: { skin: 0xe8b48c, shirt: 0x232a3d, trim: 0xe23d4a, pants: 0x1a2030, shoes: 0x10141f, hair: 0x232a3d, wide: 0.95, deep: 0.95, limb: 0.95, tall: 1 },
  royal: { skin: 0xd9a070, shirt: 0x8e44d6, trim: 0xffd23f, pants: 0x4a2a80, shoes: 0xffd23f, hair: 0x3a2412, wide: 1.1, deep: 1.1, limb: 1.05, tall: 1.02 },
  skinny: { skin: 0x8d5a3b, shirt: 0xc77dff, trim: 0x7be0ff, pants: 0x1f2a44, shoes: 0x35e0d0, hair: 0x1a1210, wide: 0.72, deep: 0.8, limb: 0.78, tall: 1.06 },
};

/** Three flat bands of light, so the cast is shaded like a cartoon. */
let bands: THREE.DataTexture | null = null;
function toonBands(): THREE.DataTexture {
  if (!bands) {
    bands = new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat);
    bands.minFilter = THREE.NearestFilter;
    bands.magFilter = THREE.NearestFilter;
    bands.needsUpdate = true;
  }
  return bands;
}

export function toon(color: number, extra: Partial<THREE.MeshToonMaterialParameters> = {}): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonBands(), ...extra });
}

export function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const made = new THREE.Mesh(geometry, material);
  made.position.set(x, y, z);
  made.castShadow = true;
  return made;
}

/** One dark material, drawn inside-out and a little fatter than the part it wraps: an ink outline. */
let inkLine: THREE.MeshBasicMaterial | null = null;
function ink(): THREE.MeshBasicMaterial {
  if (!inkLine) {
    inkLine = new THREE.MeshBasicMaterial({ color: 0x0a1422, side: THREE.BackSide });
    inkLine.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n\ttransformed += normalize( normal ) * 0.02;',
      );
    };
  }
  return inkLine;
}

/** Gives a body part its outline. Only the big parts get one, to keep the phone's work down. */
export function lined<T extends THREE.Mesh>(part: T): T {
  part.add(new THREE.Mesh(part.geometry, ink()));
  return part;
}

/** A capsule hanging down from its pivot: the top sits at the pivot, the bottom `length` below. */
function limbMesh(radius: number, length: number, material: THREE.Material): THREE.Mesh {
  const geometry = new THREE.CapsuleGeometry(radius, Math.max(0.01, length - radius * 2), 6, 16);
  geometry.translate(0, -length / 2, 0);
  return lined(mesh(geometry, material));
}

function pivot(name: string, x: number, y: number, z = 0): THREE.Group {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, y, z);
  return group;
}

function hairFor(type: BodyType, look: Outfit, r: number): THREE.Object3D[] {
  const hair = toon(look.hair);
  switch (type) {
    case 'strong': {
      // A mohawk, a headband and shades.
      const out: THREE.Object3D[] = [];
      for (let i = 0; i < 5; i++) {
        const a = -0.9 + i * 0.45;
        const spike = mesh(new THREE.ConeGeometry(0.075, 0.26, 8), hair, 0, Math.cos(a) * (r + 0.07), -Math.sin(a) * (r + 0.07));
        spike.rotation.x = -a;
        out.push(spike);
      }
      const band = mesh(new THREE.TorusGeometry(r * 0.99, 0.035, 8, 24), toon(look.trim), 0, r * 0.32, 0);
      band.rotation.x = Math.PI / 2;
      out.push(band);
      const dark = toon(0x10141f);
      out.push(mesh(new THREE.BoxGeometry(0.24, 0.16, 0.05), dark, -0.135, 0.04, r * 1.06));
      out.push(mesh(new THREE.BoxGeometry(0.24, 0.16, 0.05), dark, 0.135, 0.04, r * 1.06));
      out.push(mesh(new THREE.BoxGeometry(0.08, 0.03, 0.05), dark, 0, 0.08, r * 1.06));
      return out;
    }
    case 'fat': {
      // A cap worn backwards.
      const dome = mesh(new THREE.SphereGeometry(r * 1.06, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, 0, r * 0.08, 0);
      const peak = mesh(new THREE.BoxGeometry(r * 1.1, 0.04, r * 0.8), hair, 0, r * 0.14, -r * 1.2);
      peak.rotation.x = 0.15;
      const button = mesh(new THREE.SphereGeometry(0.045, 8, 8), toon(look.trim), 0, r * 1.13, 0);
      return [dome, peak, button];
    }
    case 'skinny': {
      // A big afro with a comb's worth of bounce.
      const out: THREE.Object3D[] = [mesh(new THREE.SphereGeometry(r * 1.32, 18, 14), hair, 0, r * 0.42, -r * 0.18)];
      for (const [x, y, z] of [
        [-0.3, 0.32, 0.05],
        [0.3, 0.32, 0.05],
        [0, 0.52, 0.12],
        [-0.2, 0.5, -0.2],
        [0.2, 0.5, -0.2],
      ] as const) {
        out.push(mesh(new THREE.SphereGeometry(r * 0.62, 12, 10), hair, x, y, z));
      }
      return out;
    }
    case 'kid': {
      // A propeller cap.
      const dome = mesh(new THREE.SphereGeometry(r * 1.06, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), toon(0x3aa0ff), 0, r * 0.08, 0);
      const peak = mesh(new THREE.BoxGeometry(r * 1.0, 0.04, r * 0.7), toon(0xff5d5d), 0, r * 0.45, r * 1.0);
      const stalk = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 6), toon(0xffd23f), 0, r * 1.25, 0);
      const blade = mesh(new THREE.BoxGeometry(0.4, 0.02, 0.07), toon(0xffd23f), 0, r * 1.42, 0);
      blade.rotation.y = 0.6;
      const fringe = mesh(new THREE.SphereGeometry(r * 0.3, 10, 8), hair, 0, r * 0.5, r * 0.82);
      fringe.scale.set(2, 0.6, 0.6);
      return [dome, peak, stalk, blade, fringe];
    }
    case 'robot': {
      // An aerial with a light on top, bolts for ears and a visor across the eyes.
      const out: THREE.Object3D[] = [
        mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 6), toon(0x5a667d), 0, r + 0.12, 0),
        mesh(new THREE.SphereGeometry(0.07, 10, 8), toon(look.hair, { emissive: look.hair, emissiveIntensity: 0.7 }), 0, r + 0.28, 0),
      ];
      for (const side of [-1, 1]) {
        const bolt = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.1, 10), toon(0x5a667d), side * (r + 0.03), 0, 0);
        bolt.rotation.z = Math.PI / 2;
        out.push(bolt);
      }
      const visor = mesh(new THREE.BoxGeometry(r * 1.5, 0.05, 0.05), toon(look.trim, { emissive: look.trim, emissiveIntensity: 0.6 }), 0, 0.2, r * 0.9);
      out.push(visor);
      return out;
    }
    case 'ninja': {
      // A hood over the head, a mask over the mouth and a red headband with trailing ties.
      const cloth = toon(look.hair);
      const hood = mesh(new THREE.SphereGeometry(r * 1.07, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), cloth, 0, r * 0.1, -r * 0.02);
      const mask = mesh(new THREE.SphereGeometry(r * 1.05, 20, 10, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48), cloth);
      const band = mesh(new THREE.TorusGeometry(r * 1.03, 0.04, 8, 24), toon(look.trim), 0, r * 0.36, 0);
      band.rotation.x = Math.PI / 2;
      const out: THREE.Object3D[] = [hood, mask, band];
      for (const side of [-1, 1]) {
        const tie = mesh(new THREE.BoxGeometry(0.07, 0.34, 0.02), toon(look.trim), side * 0.06, r * 0.2, -r * 1.08);
        tie.rotation.set(-0.5, 0, side * 0.25);
        out.push(tie);
      }
      return out;
    }
    case 'royal': {
      // A gold crown with jewels, on neat dark hair.
      const gold = toon(look.trim, { emissive: 0x8a6400, emissiveIntensity: 0.3 });
      const cap = mesh(new THREE.SphereGeometry(r * 1.05, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.46), hair, 0, r * 0.05, -r * 0.05);
      const band = mesh(new THREE.CylinderGeometry(r * 0.78, r * 0.72, 0.14, 16, 1, true), gold, 0, r * 0.95, 0);
      (band.material as THREE.Material).side = THREE.DoubleSide;
      const out: THREE.Object3D[] = [cap, band];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        out.push(mesh(new THREE.ConeGeometry(0.06, 0.16, 6), gold, Math.sin(a) * r * 0.76, r * 0.95 + 0.14, Math.cos(a) * r * 0.76));
        out.push(mesh(new THREE.SphereGeometry(0.035, 8, 6), toon(i % 2 ? 0xe23d4a : 0x35e0ff), Math.sin(a) * r * 0.8, r * 0.95, Math.cos(a) * r * 0.8));
      }
      return out;
    }
    case 'normal':
    default: {
      // A swept-up quiff.
      const cap = mesh(new THREE.SphereGeometry(r * 1.05, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.46), hair, 0, r * 0.06, -r * 0.04);
      const quiff = mesh(new THREE.SphereGeometry(r * 0.5, 12, 10), hair, 0.04, r * 0.92, r * 0.5);
      quiff.scale.set(1.3, 0.8, 1.1);
      const tuft = mesh(new THREE.ConeGeometry(0.1, 0.24, 8), hair, 0.06, r * 1.2, r * 0.42);
      tuft.rotation.x = 0.7;
      return [cap, quiff, tuft];
    }
  }
}

function faceParts(look: Outfit, r: number): THREE.Object3D[] {
  const white = toon(0xffffff);
  const ink = toon(0x16202f);
  const out: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const eye = mesh(new THREE.SphereGeometry(0.1, 16, 12), white, side * 0.135, 0.04, r * 0.86);
    eye.scale.set(1, 1.2, 0.6);
    const pupil = mesh(new THREE.SphereGeometry(0.055, 12, 10), ink, side * 0.13, 0.03, r * 0.86 + 0.05);
    pupil.scale.set(1, 1.15, 0.5);
    // A glint, so the eyes look alive.
    const glint = mesh(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), side * 0.13 + 0.02, 0.055, r * 0.86 + 0.078);
    const brow = mesh(new THREE.BoxGeometry(0.13, 0.03, 0.03), toon(look.hair), side * 0.135, 0.21, r * 0.88);
    brow.rotation.z = side * -0.2;
    brow.name = 'brow';
    const cheek = mesh(new THREE.SphereGeometry(0.06, 8, 8), toon(0xff8fa3), side * 0.21, -0.07, r * 0.84);
    cheek.scale.set(1, 0.7, 0.4);
    out.push(eye, pupil, glint, brow, cheek);
  }
  // A smile: the lower half of a ring.
  const smile = mesh(new THREE.TorusGeometry(0.1, 0.022, 8, 16, Math.PI), toon(0x7a1f2b), 0, -0.1, r * 0.9);
  smile.rotation.z = Math.PI;
  out.push(smile);
  const nose = mesh(new THREE.SphereGeometry(0.04, 8, 8), toon(look.skin), 0, -0.03, r * 0.98);
  out.push(nose);
  for (const side of [-1, 1]) out.push(mesh(new THREE.SphereGeometry(0.07, 8, 8), toon(look.skin), side * r * 0.98, 0, 0));
  return out;
}

export function makeCharacter(type: BodyType): THREE.Group {
  const look = OUTFITS[type] ?? OUTFITS.normal;
  const group = makeFigure(look, hairFor(type, look, HEAD_R));
  group.userData.bodyType = type;
  return group;
}

/** A cartoon person in this outfit, with `hair` on the head. `setJoints` moves it. */
export function makeFigure(look: Outfit, hair: THREE.Object3D[]): THREE.Group {
  const group = new THREE.Group();
  const skin = toon(look.skin);
  const shirt = toon(look.shirt);
  const pants = toon(look.pants);
  const shoes = toon(look.shoes);
  const trim = toon(look.trim);

  // Spins and flips turn the rig about the body's middle; everything inside is set back down.
  const rig = pivot('rig', 0, CORE, 0);
  const inner = pivot('inner', 0, -CORE, 0);
  rig.add(inner);
  // A smaller figure shrinks towards its feet, inside the group the stage squashes and stretches.
  const body = new THREE.Group();
  body.scale.setScalar(look.size ?? 1);
  body.add(rig);
  group.add(body);

  // The upper body tips from the hips, so a bow keeps both feet planted.
  const upper = pivot('upper', 0, HIP, 0);
  inner.add(upper);
  const torsoH = (SHOULDER - HIP + 0.16) * look.tall;
  const chest = lined(mesh(new THREE.CapsuleGeometry(0.3, Math.max(0.02, torsoH - 0.5), 8, 24), shirt, 0, torsoH / 2 - 0.02, 0));
  chest.scale.set(look.wide, 1, look.deep);
  upper.add(chest);
  // A belt where the shirt meets the trousers.
  const belt = mesh(new THREE.TorusGeometry(0.275, 0.03, 8, 24), trim, 0, 0.15, 0);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(look.wide, look.deep, 1);
  upper.add(belt);
  const waist = lined(mesh(new THREE.SphereGeometry(0.29, 24, 14), pants, 0, 0.06, 0));
  waist.scale.y = 0.62;
  waist.scale.set(look.wide, 1, look.deep);
  upper.add(waist);

  const shoulderY = (SHOULDER - HIP) * look.tall;
  upper.add(mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.14, 12), skin, 0, shoulderY + 0.13, 0));
  // A big cartoon head: everything on it is built at one size and grown together.
  const head = pivot('head', 0, shoulderY + 0.56, 0);
  head.scale.setScalar(HEAD_SIZE);
  const r = HEAD_R;
  const skull = lined(mesh(new THREE.SphereGeometry(r, 32, 24), skin));
  skull.scale.set(1.04, 0.96, 1);
  head.add(skull);
  head.add(...faceParts(look, r), ...hair);
  upper.add(head);

  const armR = 0.085 * look.limb;
  for (const side of [-1, 1] as const) {
    const name = side < 0 ? 'L' : 'R';
    const arm = pivot(`arm${name}`, side * (0.3 * look.wide + armR * 0.7), shoulderY, 0);
    // The sleeve runs a little past the shoulder so it joins the body with no gap.
    const sleeve = limbMesh(armR * 1.2, UPPER_ARM + armR, shirt);
    sleeve.position.y = armR;
    arm.add(sleeve);
    const elbow = pivot(`elbow${name}`, 0, -UPPER_ARM, 0);
    elbow.add(limbMesh(armR, FOREARM, skin));
    // A mitten hand with a thumb.
    const hand = lined(mesh(new THREE.SphereGeometry(armR * 1.5, 16, 12), skin, 0, -FOREARM - armR * 0.6, 0));
    hand.scale.set(0.8, 1.15, 1);
    elbow.add(hand, mesh(new THREE.SphereGeometry(armR * 0.6, 10, 8), skin, 0, -FOREARM - armR * 0.3, armR * 1.25));
    arm.add(elbow);
    upper.add(arm);

    const legR = 0.11 * look.limb;
    const leg = pivot(`leg${name}`, side * (0.13 * look.wide + 0.02), HIP, 0);
    leg.add(limbMesh(legR * 1.1, THIGH, pants));
    const knee = pivot(`knee${name}`, 0, -THIGH, 0);
    knee.add(limbMesh(legR, SHIN, pants));
    // A rounded trainer on a flat sole, with a toe cap.
    const shoe = lined(mesh(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), shoes, 0, -SHIN - 0.09, 0.09));
    shoe.scale.set(legR * 1.35, 0.2, 0.27);
    const sole = mesh(new THREE.CylinderGeometry(1, 1, 0.05, 20), trim, 0, -SHIN - 0.105, 0.09);
    sole.scale.set(legR * 1.42, 1, 0.285);
    const toe = mesh(new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), trim, 0, -SHIN - 0.085, 0.3);
    toe.scale.set(legR * 0.85, 0.07, 0.07);
    knee.add(shoe, sole, toe);
    leg.add(knee);
    inner.add(leg);
  }

  return group;
}

interface Arm {
  /** Swing forward (towards the face), out from the side, and the bend at the elbow. */
  fwd?: number;
  out?: number;
  bend?: number;
}
interface Leg {
  fwd?: number;
  out?: number;
  /** The bend at the knee; the shin folds back. */
  bend?: number;
}
export interface Pose3d {
  armL?: Arm;
  armR?: Arm;
  legL?: Leg;
  legR?: Leg;
  /** Up off the floor (or down into a crouch). */
  lift?: number;
  /** The upper body tipping forward and to the side. */
  pitch?: number;
  roll?: number;
  /** The whole body turning about its middle: head over heels, and sideways. */
  spinX?: number;
  spinZ?: number;
  /** Turning to the side. */
  yaw?: number;
  headTilt?: number;
  headNod?: number;
  /** Turns to face the way the actor last travelled. */
  directional?: boolean;
}

function pose3d(pose: PoseId, phase: number): Pose3d {
  const c = Math.sin(phase * Math.PI * 2);
  const step = Math.cos(phase * Math.PI * 2);
  const beat = Math.abs(c);
  switch (pose) {
    case 'walk': {
      const s = c * 0.6;
      return {
        armL: { fwd: s, out: 0.1, bend: 0.35 },
        armR: { fwd: -s, out: 0.1, bend: 0.35 },
        legL: { fwd: -s, bend: 0.15 + Math.max(0, -step) * 0.8 },
        legR: { fwd: s, bend: 0.15 + Math.max(0, step) * 0.8 },
        lift: beat * 0.04,
        directional: true,
      };
    }
    case 'run': {
      const s = c * 0.95;
      return {
        armL: { fwd: s * 1.1, out: 0.15, bend: 1.5 },
        armR: { fwd: -s * 1.1, out: 0.15, bend: 1.5 },
        legL: { fwd: -s, bend: 0.4 + Math.max(0, -step) * 1.3 },
        legR: { fwd: s, bend: 0.4 + Math.max(0, step) * 1.3 },
        lift: 0.05 + beat * 0.1,
        pitch: 0.28,
        directional: true,
      };
    }
    case 'wave':
      return { armL: { out: 0.12, bend: 0.2 }, armR: { out: 2.5 + c * 0.25, bend: 0.5 }, headTilt: -0.12 };
    case 'jump':
      return {
        armL: { out: 2.5 },
        armR: { out: 2.5 },
        legL: { out: 0.35, fwd: 0.2, bend: 0.7 },
        legR: { out: 0.35, fwd: 0.2, bend: 0.7 },
        lift: 0.45 + Math.sin(phase * Math.PI) * 0.35,
      };
    case 'sit':
      return {
        armL: { fwd: 0.7, out: 0.15, bend: 0.4 },
        armR: { fwd: 0.7, out: 0.15, bend: 0.4 },
        legL: { fwd: 1.45, out: 0.12, bend: 0.25 },
        legR: { fwd: 1.45, out: 0.12, bend: 0.25 },
        lift: -0.68,
        pitch: -0.12,
      };
    case 'dance':
      return {
        armL: { out: 1.7 + c * 0.7, bend: 0.7 },
        armR: { out: 1.7 - c * 0.7, bend: 0.7 },
        legL: { out: 0.22, fwd: c * 0.3, bend: 0.3 + Math.max(0, c) * 0.5 },
        legR: { out: 0.22, fwd: -c * 0.3, bend: 0.3 + Math.max(0, -c) * 0.5 },
        lift: beat * 0.16,
        roll: c * 0.14,
        yaw: c * 0.45,
        headTilt: -c * 0.15,
      };
    case 'look':
      return { armL: { out: 0.12 }, armR: { out: 2.15, bend: 2.1 }, pitch: 0.1, directional: true };
    case 'cheer':
      return { armL: { out: 2.75 + c * 0.12 }, armR: { out: 2.75 - c * 0.12 }, lift: beat * 0.16, headNod: -0.2 };
    case 'clap': {
      const open = 0.05 + beat * 0.42;
      return { armL: { fwd: 1.2, out: -open + 0.3, bend: 0.5 }, armR: { fwd: 1.2, out: -open + 0.3, bend: 0.5 } };
    }
    case 'point':
      return { armL: { out: 0.15, bend: 0.2 }, armR: { fwd: 1.55, out: 0.05 }, directional: true };
    case 'kick': {
      const k = (c + 1) / 2;
      return {
        armL: { fwd: 0.8, out: 0.3, bend: 0.6 },
        armR: { fwd: -0.5, out: 0.5, bend: 0.4 },
        legL: { fwd: -0.15, bend: 0.2 },
        legR: { fwd: 0.4 + k * 1.2, bend: (1 - k) * 1.1 },
        pitch: -0.18,
        directional: true,
      };
    }
    case 'punch': {
      const jab = (c + 1) / 2;
      return {
        armL: { fwd: 1, out: -0.2, bend: 1.9 },
        armR: { fwd: 1.5, bend: (1 - jab) * 1.9 },
        legL: { fwd: 0.4, bend: 0.3 },
        legR: { fwd: -0.35, bend: 0.2 },
        pitch: 0.12,
        directional: true,
      };
    }
    case 'think':
      return { armL: { fwd: 0.6, out: -0.45, bend: 1.5 }, armR: { fwd: 1.05, out: -0.1, bend: 2.3 }, headTilt: 0.18, headNod: 0.1 };
    case 'sneak': {
      const s = c * 0.45;
      return {
        armL: { fwd: 0.9, out: 0.2, bend: 1.5 },
        armR: { fwd: 0.9, out: 0.2, bend: 1.5 },
        legL: { fwd: 0.55 - s, bend: 1 },
        legR: { fwd: 0.55 + s, bend: 1 },
        lift: -0.12,
        pitch: 0.45,
        directional: true,
      };
    }
    case 'bow':
      return { armL: { out: 0.25, fwd: -0.2 }, armR: { fwd: 1.2, out: -0.5, bend: 1.4 }, pitch: 1.05, headNod: 0.2 };
    case 'moonwalk': {
      const s = c * 0.5;
      return {
        armL: { fwd: -0.3, out: 0.3, bend: 0.5 },
        armR: { out: 2.3, bend: 2.2 },
        legL: { fwd: -s, bend: 0.1 + Math.max(0, step) * 0.6 },
        legR: { fwd: s, bend: 0.1 + Math.max(0, -step) * 0.6 },
        pitch: -0.14,
        headNod: 0.25,
        directional: true,
      };
    }
    case 'breakdance':
      // On the head, spinning, legs scissoring in the air.
      return {
        armL: { out: 2.6, bend: 0.4 },
        armR: { out: 2.6, bend: 0.4 },
        legL: { out: 0.7 + c * 0.4, bend: 0.4 },
        legR: { out: 0.7 - c * 0.4, bend: 0.4 },
        lift: 0.2,
        spinX: Math.PI,
        yaw: phase * Math.PI * 2,
      };
    case 'floss': {
      const side = Math.sin(phase * Math.PI * 4);
      return {
        armL: { out: -side * 0.75, fwd: side * 0.35, bend: 0.1 },
        armR: { out: side * 0.75, fwd: -side * 0.35, bend: 0.1 },
        legL: { out: 0.15, bend: 0.2 },
        legR: { out: 0.15, bend: 0.2 },
        roll: -side * 0.16,
        headTilt: side * 0.1,
      };
    }
    case 'dab':
      return {
        armL: { fwd: 1.5, out: -1, bend: 1.3 },
        armR: { out: 2.35 },
        legL: { out: 0.3, bend: 0.2 },
        legR: { out: 0.2, bend: 0.1 },
        lift: beat * 0.03,
        roll: -0.3,
        headNod: 0.45,
        headTilt: 0.3,
      };
    case 'flip':
      return {
        armL: { fwd: 1.2, bend: 1.2 },
        armR: { fwd: 1.2, bend: 1.2 },
        legL: { fwd: 1.2, bend: 1.7 },
        legR: { fwd: 1.2, bend: 1.7 },
        lift: 0.5 + Math.sin(phase * Math.PI) * 0.75,
        spinX: -phase * Math.PI * 2,
      };
    case 'faint':
      return {
        armL: { out: 1.3, bend: 0.4 },
        armR: { out: 1.9, bend: 0.3 },
        legL: { out: 0.2, bend: 0.1 },
        legR: { out: 0.25, fwd: Math.max(0, c) * 0.25, bend: 0.3 },
        lift: 0.3 - CORE,
        spinZ: Math.PI / 2,
      };
    case 'fly':
      return {
        armL: { out: 0.15, fwd: -0.2 },
        armR: { out: 3.05 },
        legL: { out: 0.05, bend: 0.1 },
        legR: { out: 0.05, bend: 0.25 },
        lift: 1.2 + c * 0.08,
        spinZ: -1.25,
        headTilt: 0.5,
      };
    case 'zombie': {
      const s = c * 0.3;
      return {
        armL: { fwd: 1.5 + c * 0.06, out: 0.05, bend: 0.15 },
        armR: { fwd: 1.4 - c * 0.06, out: 0.05, bend: 0.15 },
        legL: { fwd: -s, bend: 0.2 },
        legR: { fwd: s, bend: 0.25 },
        pitch: 0.14,
        roll: c * 0.09,
        headTilt: 0.35,
        directional: true,
      };
    }
    case 'idle':
    default:
      return {
        armL: { out: 0.14, bend: 0.2 },
        armR: { out: 0.14, bend: 0.2 },
        lift: 0,
        headTilt: c * 0.04,
      };
  }
}

/** Sets every joint of a character for this moment. */
export function applyPose(group: THREE.Group, sample: ActorSample): void {
  const p = pose3d(sample.pose, sample.phase);
  const facing = sample.facing ?? 1;
  // A moonwalker faces away from the way they slide; a flier's head leads.
  const turn = sample.pose === 'moonwalk' ? -facing : facing;
  const yaw = (p.yaw ?? 0) + (p.directional || sample.turned ? turn * 0.7 : 0);
  setJoints(group, { ...p, yaw, spinZ: (p.spinZ ?? 0) * facing });
}

/** Bends a figure into a pose. `directional` is the caller's to turn into a `yaw`. */
export function setJoints(group: THREE.Group, p: Pose3d): void {
  const part = (name: string): THREE.Object3D | undefined => group.getObjectByName(name);

  for (const side of ['L', 'R'] as const) {
    const sign = side === 'L' ? -1 : 1;
    const arm = p[`arm${side}`] ?? {};
    const leg = p[`leg${side}`] ?? {};
    part(`arm${side}`)?.rotation.set(-(arm.fwd ?? 0), 0, sign * (arm.out ?? 0.12));
    part(`elbow${side}`)?.rotation.set(-(arm.bend ?? 0), 0, 0);
    part(`leg${side}`)?.rotation.set(-(leg.fwd ?? 0), 0, sign * (leg.out ?? 0.04));
    part(`knee${side}`)?.rotation.set(leg.bend ?? 0, 0, 0);
  }
  part('upper')?.rotation.set(p.pitch ?? 0, 0, p.roll ?? 0);
  part('head')?.rotation.set(p.headNod ?? 0, 0, p.headTilt ?? 0);

  const rig = part('rig');
  if (!rig) return;
  rig.rotation.set(p.spinX ?? 0, p.yaw ?? 0, p.spinZ ?? 0);
  rig.position.y = CORE + (p.lift ?? 0);
}

/** A picture painted on a canvas, as a texture for a prop. */
function painted(size: number, paint: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  paint(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function makeObject(kind: ObjectKind): THREE.Group {
  const group = new THREE.Group();
  switch (kind) {
    case 'ball': {
      // A beach ball: six coloured panels round the middle.
      const map = painted(256, (ctx) => {
        const colors = ['#ff4d6d', '#ffffff', '#ffd23f', '#ffffff', '#3aa0ff', '#ffffff'];
        colors.forEach((color, i) => {
          ctx.fillStyle = color;
          ctx.fillRect((i * 256) / 6, 0, 256 / 6 + 1, 256);
        });
      });
      group.add(mesh(new THREE.SphereGeometry(0.4, 24, 16), toon(0xffffff, map ? { map } : {}), 0, 0.4, 0));
      break;
    }
    case 'crate': {
      // The same crate the 2D stage draws, on every face.
      const map = painted(256, (ctx) => {
        ctx.fillStyle = '#c98a45';
        ctx.fillRect(0, 0, 256, 256);
        paintShapes(ctx, objectShapes('crate', 128, 128, 440, 1, true));
      });
      group.add(mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), toon(0xffffff, map ? { map } : {}), 0, 0.4, 0));
      break;
    }
    case 'tree': {
      group.add(mesh(new THREE.CylinderGeometry(0.1, 0.17, 0.9, 10), toon(0x6b4226), 0, 0.45, 0));
      const leaves: [number, number, number, number, number][] = [
        [0, 1.2, 0, 0.55, 0x1f9e58],
        [-0.36, 1.02, 0.1, 0.38, 0x24b368],
        [0.36, 1.05, -0.05, 0.4, 0x1f9e58],
        [0.05, 1.5, 0.05, 0.36, 0x38d57d],
        [0, 1.08, 0.34, 0.34, 0x2fc874],
      ];
      for (const [x, y, z, r, color] of leaves) group.add(mesh(new THREE.SphereGeometry(r, 14, 12), toon(color), x, y, z));
      for (const [x, y, z] of [
        [-0.3, 1.0, 0.42],
        [0.28, 1.2, 0.36],
        [0.02, 0.92, 0.6],
      ] as const) {
        group.add(mesh(new THREE.SphereGeometry(0.075, 10, 8), toon(0xff4d5e), x, y, z));
      }
      break;
    }
    case 'car': {
      const paint = toon(0xff5d5d);
      const body = mesh(new THREE.CapsuleGeometry(0.26, 1.0, 6, 14), paint, 0, 0.42, 0);
      body.rotation.z = Math.PI / 2;
      body.scale.set(1, 1, 1.25);
      group.add(body);
      const cabin = mesh(new THREE.CapsuleGeometry(0.22, 0.36, 6, 14), toon(0xbfe9ff), -0.05, 0.7, 0);
      cabin.rotation.z = Math.PI / 2;
      cabin.scale.set(1, 1, 1.2);
      group.add(cabin);
      const roof = mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), paint, -0.05, 0.92, 0);
      group.add(roof);
      const tyre = toon(0x141b29);
      const hub = toon(0xcfd8e6);
      for (const x of [-0.46, 0.46]) {
        for (const z of [-0.32, 0.32]) {
          const wheel = mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.14, 16), tyre, x, 0.19, z);
          wheel.rotation.x = Math.PI / 2;
          const cap = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 12), hub, x, 0.19, z);
          cap.rotation.x = Math.PI / 2;
          group.add(wheel, cap);
        }
      }
      for (const z of [-0.2, 0.2]) {
        group.add(mesh(new THREE.SphereGeometry(0.07, 10, 8), toon(0xffe98a, { emissive: 0xffd23f, emissiveIntensity: 0.6 }), 0.76, 0.44, z));
        group.add(mesh(new THREE.SphereGeometry(0.055, 10, 8), toon(0xb3202e), -0.76, 0.44, z));
      }
      group.add(mesh(new THREE.BoxGeometry(1.66, 0.08, 0.7), toon(0xd9e2ef), 0, 0.24, 0));
      break;
    }
    case 'star': {
      const shape = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? 0.5 : 0.23;
        if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      shape.closePath();
      const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
      geometry.translate(0, 0, -0.08);
      group.add(mesh(geometry, toon(0xffc61a, { emissive: 0xffa200, emissiveIntensity: 0.35 }), 0, 0.62, 0));
      const ink = toon(0x3a2a05);
      for (const x of [-0.09, 0.09]) group.add(mesh(new THREE.SphereGeometry(0.035, 8, 8), ink, x, 0.64, 0.13));
      const smile = mesh(new THREE.TorusGeometry(0.07, 0.016, 6, 12, Math.PI), ink, 0, 0.58, 0.13);
      smile.rotation.z = Math.PI;
      group.add(smile);
      break;
    }
    case 'bench': {
      const wood = toon(0xc98a45);
      const iron = toon(0x2a3344);
      for (const z of [-0.14, 0, 0.14]) group.add(mesh(new THREE.BoxGeometry(1.4, 0.06, 0.12), wood, 0, 0.44, z));
      for (const y of [0.66, 0.84]) {
        const slat = mesh(new THREE.BoxGeometry(1.4, 0.12, 0.05), wood, 0, y, -0.24);
        slat.rotation.x = -0.12;
        group.add(slat);
      }
      for (const x of [-0.58, 0.58]) {
        group.add(mesh(new THREE.BoxGeometry(0.07, 0.44, 0.07), iron, x, 0.22, 0.16));
        group.add(mesh(new THREE.BoxGeometry(0.07, 0.94, 0.07), iron, x, 0.47, -0.22));
        group.add(mesh(new THREE.BoxGeometry(0.07, 0.06, 0.46), iron, x, 0.6, -0.02));
      }
      break;
    }
    case 'house': {
      group.add(mesh(new THREE.BoxGeometry(1.3, 0.9, 1.0), toon(0xffe9c4), 0, 0.45, 0));
      const roof = mesh(new THREE.ConeGeometry(1.05, 0.65, 4), toon(0xe2504a), 0, 1.22, 0);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1, 1, 0.82);
      group.add(roof);
      group.add(mesh(new THREE.BoxGeometry(0.16, 0.4, 0.16), toon(0x9a4a3a), 0.36, 1.3, -0.1));
      group.add(mesh(new THREE.BoxGeometry(0.26, 0.5, 0.04), toon(0x8a5a2b), 0, 0.25, 0.51));
      group.add(mesh(new THREE.SphereGeometry(0.025, 8, 6), toon(0xffd23f), 0.08, 0.26, 0.54));
      for (const x of [-0.4, 0.4]) {
        group.add(mesh(new THREE.BoxGeometry(0.26, 0.26, 0.04), toon(0x9fdcff, { emissive: 0x9fdcff, emissiveIntensity: 0.25 }), x, 0.52, 0.51));
        group.add(mesh(new THREE.BoxGeometry(0.3, 0.03, 0.05), toon(0xffffff), x, 0.52, 0.52));
        group.add(mesh(new THREE.BoxGeometry(0.03, 0.3, 0.05), toon(0xffffff), x, 0.52, 0.52));
      }
      break;
    }
    case 'rocket': {
      group.add(mesh(new THREE.CapsuleGeometry(0.28, 0.75, 6, 16), toon(0xf4f6fb), 0, 0.9, 0));
      group.add(mesh(new THREE.ConeGeometry(0.24, 0.5, 16), toon(0xe23d4a), 0, 1.72, 0));
      const stripe = mesh(new THREE.TorusGeometry(0.285, 0.03, 8, 24), toon(0x3aa0ff), 0, 0.62, 0);
      stripe.rotation.x = Math.PI / 2;
      group.add(stripe);
      group.add(mesh(new THREE.SphereGeometry(0.12, 14, 10), toon(0x7be0ff, { emissive: 0x35a0ff, emissiveIntensity: 0.3 }), 0, 1.1, 0.22));
      const rim = mesh(new THREE.TorusGeometry(0.12, 0.025, 8, 18), toon(0x33415c), 0, 1.1, 0.25);
      group.add(rim);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
        const fin = mesh(new THREE.BoxGeometry(0.05, 0.4, 0.26), toon(0xe23d4a), Math.sin(a) * 0.34, 0.22, Math.cos(a) * 0.34);
        fin.rotation.y = a;
        group.add(fin);
      }
      group.add(mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.14, 12), toon(0x7a8598), 0, 0.3, 0));
      const flame = mesh(new THREE.ConeGeometry(0.13, 0.26, 10), toon(0xff9d3c, { emissive: 0xff7a1a, emissiveIntensity: 0.8 }), 0, 0.11, 0);
      flame.rotation.x = Math.PI;
      flame.name = 'flame';
      group.add(flame);
      break;
    }
    case 'cake': {
      group.add(mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.04, 24), toon(0xe6ecf5), 0, 0.02, 0));
      group.add(mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.32, 24), toon(0xff9ec4), 0, 0.2, 0));
      group.add(mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.06, 24), toon(0xffffff), 0, 0.37, 0));
      group.add(mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.26, 24), toon(0xfff1d6), 0, 0.52, 0));
      group.add(mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.05, 24), toon(0xffffff), 0, 0.66, 0));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        group.add(mesh(new THREE.SphereGeometry(0.05, 8, 6), toon(0xe23d4a), Math.sin(a) * 0.43, 0.43, Math.cos(a) * 0.43));
      }
      [0x3aa0ff, 0xffd23f, 0x35d07f].forEach((color, i) => {
        const a = (i / 3) * Math.PI * 2;
        const x = Math.sin(a) * 0.15;
        const z = Math.cos(a) * 0.15;
        group.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 6), toon(color), x, 0.79, z));
        group.add(mesh(new THREE.SphereGeometry(0.035, 8, 6), toon(0xffe98a, { emissive: 0xffb300, emissiveIntensity: 0.9 }), x, 0.93, z));
      });
      break;
    }
    case 'balloon': {
      const ball = mesh(new THREE.SphereGeometry(0.38, 20, 16), toon(0xe23d4a), 0, 1.55, 0);
      ball.scale.set(1, 1.15, 1);
      group.add(ball);
      const knot = mesh(new THREE.ConeGeometry(0.06, 0.1, 8), toon(0xc22a38), 0, 1.08, 0);
      group.add(knot);
      group.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.05, 4), toon(0xe6ecf5), 0, 0.53, 0));
      break;
    }
    case 'guitar': {
      // Stood upright and leant back a little, face to the camera.
      const lean = new THREE.Group();
      const wood = toon(0xd98a3a);
      for (const [y, r] of [[0.36, 0.32], [0.72, 0.24]] as const) {
        const part = mesh(new THREE.CylinderGeometry(r, r, 0.12, 20), wood, 0, y, 0);
        part.rotation.x = Math.PI / 2;
        lean.add(part);
      }
      const hole = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.13, 14), toon(0x2a1a0c), 0, 0.56, 0);
      hole.rotation.x = Math.PI / 2;
      lean.add(hole);
      lean.add(mesh(new THREE.BoxGeometry(0.09, 0.75, 0.05), toon(0x5a3a20), 0, 1.25, 0.03));
      lean.add(mesh(new THREE.BoxGeometry(0.15, 0.18, 0.05), toon(0x3a2412), 0, 1.7, 0.03));
      lean.add(mesh(new THREE.BoxGeometry(0.2, 0.05, 0.03), toon(0x3a2412), 0, 0.28, 0.07));
      for (const x of [-0.025, 0, 0.025]) lean.add(mesh(new THREE.BoxGeometry(0.006, 1.4, 0.006), toon(0xf4f6fb), x, 0.98, 0.07));
      lean.rotation.x = -0.14;
      group.add(lean);
      break;
    }
    case 'dog': {
      const fur = toon(0xc98a52);
      const dark = toon(0x8a5a30);
      const body = mesh(new THREE.CapsuleGeometry(0.2, 0.5, 6, 14), fur, 0, 0.42, 0);
      body.rotation.z = Math.PI / 2;
      group.add(body);
      group.add(mesh(new THREE.SphereGeometry(0.21, 16, 12), fur, 0.46, 0.68, 0));
      const snout = mesh(new THREE.SphereGeometry(0.11, 12, 10), toon(0xfff1d6), 0.64, 0.63, 0);
      snout.scale.set(1.3, 0.8, 0.9);
      group.add(snout);
      group.add(mesh(new THREE.SphereGeometry(0.04, 8, 6), toon(0x16202f), 0.78, 0.66, 0));
      for (const z of [-0.14, 0.14]) {
        const ear = mesh(new THREE.BoxGeometry(0.1, 0.22, 0.05), dark, 0.38, 0.72, z * 1.35);
        ear.rotation.x = z > 0 ? 0.35 : -0.35;
        group.add(ear);
        group.add(mesh(new THREE.SphereGeometry(0.03, 8, 6), toon(0x16202f), 0.6, 0.74, z * 0.6));
        for (const x of [-0.26, 0.24]) group.add(mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.3, 8), x < 0 ? dark : fur, x, 0.15, z));
      }
      const tail = mesh(new THREE.ConeGeometry(0.05, 0.3, 8), fur, -0.52, 0.62, 0);
      tail.rotation.z = 0.7;
      tail.name = 'tail';
      group.add(tail);
      const collar = mesh(new THREE.TorusGeometry(0.16, 0.03, 8, 16), toon(0xe23d4a), 0.32, 0.56, 0);
      collar.rotation.y = Math.PI / 2;
      collar.rotation.z = 0.5;
      group.add(collar);
      break;
    }
  }
  return group;
}

/** Moves a prop through its own little cycle; returns how much it stretches, for the stage to apply. */
export function animateProp(group: THREE.Group, kind: ObjectKind, phase: number): number {
  const motion = propMotion(kind, phase);
  group.position.y = motion.lift * 0.9;
  group.rotation.set(0, motion.spin * Math.PI * 2, -motion.sway);
  const tail = group.getObjectByName('tail');
  if (tail) tail.rotation.x = motion.wiggle * 0.6;
  group.getObjectByName('flame')?.scale.setScalar(1 + motion.wiggle * 0.2);
  return motion.stretch;
}
