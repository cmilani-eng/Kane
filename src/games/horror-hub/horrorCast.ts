/**
 * Horror Hub — how three of the monsters and the party guests move. Each stands on y = 0 and faces
 * +z. Their bodies were sculpted by scripts/sculptPeople.py; until those have loaded they are
 * plain shapes. The last story's creature is in horrorUnknown.ts.
 *
 * Called by: ./horrorCorridor.ts, ./horrorWorld.ts
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { paintBalloon, paintCostume, paintSignal } from './horrorArt';
import { eyeball, hand, hide, limb, lit, mesh, moving, neck, screenHead, skullHead, snow, texture } from './horrorHeads';
import { downwards, pieces, real, type Kit } from './horrorKit';
import { television } from './horrorProps';
import type { Grip } from './horrorCaught';
import type { Brain, StoryId } from './horrorRules';
import insideBodyUrl from './inside/body.glb?url';
import insideFaceUrl from './inside/face.webp';
import insideFaceBumpsUrl from './inside/face-bumps.webp';
import insideSuitUrl from './inside/suit.webp';
import insideSuitBumpsUrl from './inside/suit-bumps.webp';
import staticBodyUrl from './static/body.glb?url';
import staticSuitUrl from './static/suit.webp';
import staticSuitBumpsUrl from './static/suit-bumps.webp';
import clownBodyUrl from './watching/body.glb?url';
import clownFaceUrl from './watching/face.webp';
import clownFaceBumpsUrl from './watching/face-bumps.webp';
import guestUrl from './watching/guest.glb?url';
import guestSkinUrl from './watching/guest.webp';
import guestBumpsUrl from './watching/guest-bumps.webp';
import clownSuitUrl from './watching/suit.webp';
import clownSuitBumpsUrl from './watching/suit-bumps.webp';

export interface Mood {
  readonly walking: boolean;
  readonly brain: Brain;
  /** 0..1: how worked up he is. 1 is caught. */
  readonly rage: number;
  /** Where the player's eyes are, for a monster who follows them. */
  readonly to?: THREE.Vector3;
  /** Whether there is nothing to see him by but his eyes. */
  readonly dark?: boolean;
  /** 0..1: how far his mouth is open, when he does not decide that for himself. */
  readonly open?: number | undefined;
  /** The clown: whether he has stopped pretending to be one. */
  readonly bare?: boolean;
  /** How far below the floor he stands: only his front half is out of it. */
  readonly sunk?: number;
  /** 0..1, the man in the house: how far he bends down to look in at the doors of your closet. */
  readonly peers?: number;
  /** What he does with his claws, or with his picture, when he has you. */
  readonly strike?: Grip['strike'];
  /** 0..1: how far apart he can hold them and still be seen: less on a tall screen. */
  readonly apart?: number;
  readonly picture?: Grip['picture'];
}

export interface Monster {
  readonly group: THREE.Group;
  /** The head that looks at you, for the camera to look back at when he catches you. */
  face(brain: Brain): THREE.Object3D;
  animate(time: number, mood: Mood): void;
}

const { clamp, lerp } = THREE.MathUtils;
const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
/** Moves in jerks, like a film with frames missing. */
const jerky = (time: number): number => Math.floor(time * 9) / 9;

type Who = Exclude<StoryId, 'unknown'>;

/** What the movements turn: groups of painted shapes, or the bones of a sculpted body. */
interface Rig {
  readonly group: THREE.Group;
  readonly spine: THREE.Object3D;
  readonly head: THREE.Object3D;
  readonly arms: readonly { top: THREE.Object3D; mid: THREE.Object3D; end: THREE.Object3D }[];
  readonly legs: readonly { top: THREE.Object3D; mid: THREE.Object3D }[];
  /** What moves on its own: his face, and anything loose. */
  live(time: number, rage: number, mood: Mood): void;
}

function moveStaticMan({ group, spine, head, arms, legs, live }: Rig): Monster {
  // How he was standing when you last looked round: worse each time, because he is closer each time.
  let hold = 0;
  let lean = 1;
  let moved = true;
  return {
    group,
    face: () => head,
    animate(time, mood) {
      const { walking, rage } = mood;
      if (walking) moved = true;
      else if (moved) {
        moved = false;
        lean = -lean;
        hold = rage;
      }
      if (rage >= 1) hold = 1;
      live(time, mood.picture ?? hold, mood);
      const step = walking ? Math.sin(jerky(time) * 9) : 0.12;
      legs.forEach((leg, i) => {
        leg.top.rotation.x = (i ? 1 : -1) * step * 0.55;
        leg.mid.rotation.x = Math.max(0, (i ? 1 : -1) * step) * 0.9;
      });
      const up = THREE.MathUtils.smoothstep(hold, 0.3, 0.8);
      const shiver = rage >= 1 ? Math.sin(time * 41) * 0.03 : 0;
      spine.rotation.x = 0.06 + up * 0.26;
      arms.forEach((arm, i) => {
        const side = i ? 1 : -1;
        // One hand comes up before the other.
        const mine = side === lean ? Math.min(1, up * 1.7) : up;
        arm.top.rotation.x = lerp(0.05, -1.5, mine) + shiver;
        arm.top.rotation.z = side * lerp(0.07, 0.34, mine);
        arm.mid.rotation.x = lerp(-0.12, -0.42, mine);
        arm.end.rotation.x = lerp(0, -0.35, mine);
      });
      head.rotation.set(up * -0.2, 0, lean * lerp(0.42, 0.16, up) + shiver);
    },
  };
}

/** Which way the upper half of his left arm, the lower half and the fingers go, as seen from his chest: as he holds up his claws, as he draws them back, and as they go in, the first hand low and the second high. */
const CLAWS = {
  up: [at(0.98, -0.19, 0.17), at(-0.83, 0.19, 0.54), at(-0.35, 0.7, 0.6)],
  back: [at(0.5, 0.36, -0.78), at(-0.02, 0.3, 0.95), at(0.05, 0.75, 0.62)],
  into: [
    [at(0.47, 0.49, 0.23), at(-0.84, -0.65, 0.6), at(-0.1, -0.1, 1)],
    [at(0.56, 0.45, 0.16), at(-0.92, -0.07, 0.68), at(-0.05, 0.05, 1)],
  ],
};
/** They look bigger from so near. */
const CLAWS_GROW = 0.35;
const DOWN = at(0, -1, 0);

function moveManInside({ group, spine, head, arms, legs, live }: Rig): Monster {
  const [way, turn, before] = [at(0, 0, 0), new THREE.Quaternion(), new THREE.Quaternion()];
  return {
    group,
    face: () => head,
    animate(time, mood) {
      const { walking, rage } = mood;
      const pace = time * lerp(4.4, 11, rage);
      const step = walking ? Math.sin(pace) : 0;
      // Upright and slow until he sees you. Then he drops forward and comes with his hands first.
      const caught = rage >= 1 && !walking;
      const { strike, apart = 1, peers = 0 } = mood;
      const struck = strike ? Math.max(...strike.hits) : 0;
      const lean = lerp(caught ? lerp(0.3, lerp(-0.12, 0.1, struck), strike?.back ?? 0) : lerp(0.2, 0.78, rage), 0.72, peers);
      spine.rotation.x = lean;
      spine.rotation.z = step * lerp(0.03, 0.09, rage);
      spine.position.y = 0.98 - rage * 0.1 + Math.abs(step) * 0.05;
      head.rotation.set(-lean, 0, Math.sin(time * 0.8) * 0.3 * (1 - rage) + (rage > 0.5 ? Math.sin(jerky(time) * 23) * 0.12 : 0));
      arms.forEach((arm, i) => {
        const side = i ? 1 : -1;
        const swing = Math.sin(pace + i * Math.PI);
        arm.top.rotation.x = -lean + lerp(-0.12 + swing * 0.12, -1.05 + swing * 0.35, rage);
        arm.top.rotation.z = side * lerp(0.14, caught ? 0.5 : 0.3, rage);
        arm.mid.rotation.x = lerp(-0.35, -0.4 - swing * 0.25, rage);
        arm.end.rotation.x = lerp(0, -0.3, rage);
        if (!strike) return;
        before.identity();
        arm.end.scale.setScalar(1 + CLAWS_GROW * strike.up);
        [arm.top, arm.mid, arm.end].forEach((bone, n) => {
          way.lerpVectors(CLAWS.up[n]!, CLAWS.back[n]!, strike.back).lerp(CLAWS.into[i]![n]!, strike.hits[i]!);
          turn.setFromUnitVectors(DOWN, way.setX(way.x * side * lerp(apart, 1, strike.hits[i]!)).normalize());
          // Each bone turns on from the one it hangs on.
          bone.quaternion.slerp(before.invert().multiply(turn), strike.up);
          before.copy(turn);
        });
      });
      legs.forEach((leg, i) => {
        const swing = (i ? 1 : -1) * step * lerp(0.35, 0.8, rage);
        leg.top.rotation.x = swing;
        leg.mid.rotation.x = Math.max(0, swing) * 1.2;
      });
      live(time, rage, mood);
    },
  };
}

/** How the clown goes on all fours: how far he bends down, how low he is, and in how many jerks a second he moves. */
const CRAWL = { bend: 1.25, low: 0.72, jerks: 13 };

function moveClown({ group, spine, head, arms, legs, live }: Rig): Monster {
  const hip = legs[0]!.top.position.y;
  /** 0..1: how far down on all fours he is. */
  let down = 0;
  let last = 0;
  return {
    group,
    face: () => head,
    animate(time, mood) {
      const { walking, rage, bare = false } = mood;
      const crawls = bare && walking ? 1 : 0;
      // Down at once when time has jumped: he was out of sight.
      down += (crawls - down) * (Math.abs(time - last) > 0.3 ? 1 : Math.min(1, (time - last) * 7));
      last = time;
      const pace = time * lerp(5, 10.5, rage);
      const step = walking ? Math.sin(pace) : 0;
      const caught = rage >= 1 && !walking;
      // At the party he stands quite still, with his head on one side. Later his neck comes out of the ruff.
      const lean = lerp(lerp(0, caught ? 0.24 : 0.5, rage), CRAWL.bend, down);
      const scuttle = Math.sin((Math.floor(time * CRAWL.jerks) / CRAWL.jerks) * 15) * 0.45;
      spine.rotation.x = lean;
      spine.rotation.z = lerp(step * 0.1, scuttle * 0.2, down);
      spine.position.y = lerp(1.12 + Math.abs(step) * 0.07, CRAWL.low, down);
      head.position.set(0, 1.18 + rage * 0.1, 0.1 + rage * 0.2 * (1 - down));
      // On all fours his face is the wrong way up, and now and then it goes all the way round.
      const round = Math.sin(time * 0.9) > 0.93 ? jerky(time) * 14 : 0;
      const held = mood.open !== undefined;
      const tilt = bare && !walking && !held ? 0.85 * Math.sign(Math.sin(time * 0.37)) * (1 - rage) : 0;
      head.rotation.set(-lean, 0, lerp(held ? 0 : lerp(0.38, 0, rage) * Math.sin(time * 0.45) + tilt + (rage > 0.5 ? Math.sin(jerky(time) * 21) * 0.13 : 0), Math.PI + round + scuttle * 0.3, down));
      arms.forEach((arm, i) => {
        const side = i ? 1 : -1;
        const swing = Math.sin(pace + i * Math.PI);
        arm.top.rotation.x = lerp(-lean + lerp(-0.1, -1.35 + (walking ? swing * 0.35 : 0), rage), -CRAWL.bend - 0.35 + side * scuttle, down);
        arm.top.rotation.z = side * lerp(lerp(0.22, 0.42, rage), 0.55, down);
        arm.mid.rotation.x = lerp(lerp(-0.5, -0.45, rage), -0.25, down);
        arm.mid.rotation.z = -side * 0.45 * down;
        arm.end.rotation.x = lerp(lerp(0.1, -0.35, rage), 0.9, down);
      });
      legs.forEach((leg, i) => {
        const side = i ? 1 : -1;
        const swing = side * step * 0.75;
        leg.top.position.y = lerp(hip, CRAWL.low, down);
        leg.top.rotation.x = lerp(swing, -1 - side * scuttle * 0.8, down);
        leg.top.rotation.z = side * 0.75 * down;
        leg.mid.rotation.x = lerp(Math.max(0, swing) * 1.1, 1.75 + side * scuttle * 0.4, down);
      });
      live(time, rage, mood);
    },
  };
}

const MOVES: Record<Who, (rig: Rig) => Monster> = { static: moveStaticMan, inside: moveManInside, watching: moveClown };

/** Arms and legs of plain shapes, and a spine to put the rest on. */
function painted(material: THREE.Material, skin: THREE.Material, high: number, arm: readonly number[], leg: readonly number[], big: number): Omit<Rig, 'head' | 'live'> & { spine: THREE.Group; legs: ReturnType<typeof limb>[]; arms: ReturnType<typeof limb>[] } {
  const [group, spine] = [new THREE.Group(), new THREE.Group()];
  spine.position.y = high;
  const [upper, lower, thick, out, shoulder] = arm as [number, number, number, number, number];
  const [thigh, shin, girth, apart, hip] = leg as [number, number, number, number, number];
  const arms = [-1, 1].map((side) => {
    const made = limb(material, upper, lower, thick, side * out, shoulder);
    made.end.add(hand(skin, big));
    spine.add(made.top);
    return made;
  });
  const legs = [-1, 1].map((side) => {
    const made = limb(material, thigh, shin, girth, side * apart, hip);
    group.add(made.top);
    return made;
  });
  group.add(spine);
  return { group, spine, arms, legs };
}

/** The three of them in plain shapes, for while the real ones are on their way, or if they cannot be had. */
const PAINTED: Record<Who, () => Rig> = {
  static() {
    // A suit made of a dead channel: no light falls on it, so he is a hole in the room.
    const signal = snow(48, 48);
    signal.map.wrapS = signal.map.wrapT = THREE.RepeatWrapping;
    const cloth = new THREE.MeshBasicMaterial({ map: signal.map, color: 0x333c46 });
    const rig = painted(cloth, hide(0x5f6a72, 0.3), 1.18, [0.62, 0.66, 0.052, 0.24, 0.77], [0.6, 0.58, 0.062, 0.085, 1.18], 1.15);
    const wire = lit(0x0b0c0e);
    const head = screenHead();
    head.group.position.set(0, 1.2, 0.12);
    const chest = mesh(new THREE.CylinderGeometry(0.23, 0.12, 0.82, 14), cloth, 0, 0.4, 0);
    chest.scale.z = 0.62;
    rig.spine.add(chest, head.group);
    // Cables where a neck should be.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const path = new THREE.CatmullRomCurve3([
        at(Math.cos(a) * 0.07, 0.74, Math.sin(a) * 0.05),
        at(Math.cos(a) * 0.17, 0.86, Math.sin(a) * 0.15 + 0.04),
        at(Math.cos(a) * 0.09, 1.0, Math.sin(a) * 0.08 + 0.05),
      ]);
      rig.spine.add(mesh(new THREE.TubeGeometry(path, 10, 0.014, 5), wire));
    }
    return {
      ...rig,
      head: head.group,
      live(time, rage) {
        signal.tick(time);
        head.animate(time, rage);
      },
    };
  },
  inside() {
    const coat = hide(0x191720, 0.12);
    const skin = hide(0x9b9488, 0.22);
    const rig = painted(coat, skin, 0.98, [0.6, 0.62, 0.062, 0.27, 0.72], [0.5, 0.5, 0.07, 0.1, 0.98], 1.3);
    const head = skullHead();
    head.group.position.set(0, 1.02, 0.34);
    // A long coat, torn to strips at the bottom.
    const shape = [[0.05, 0.86], [0.17, 0.84], [0.27, 0.74], [0.27, 0.55], [0.2, 0.25], [0.21, 0], [0.27, -0.35], [0.33, -0.72]];
    const cut = new THREE.LatheGeometry(shape.map(([x, y]) => new THREE.Vector2(x, y)), 44);
    const points = cut.getAttribute('position');
    for (let i = 0; i < points.count; i++) {
      const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)];
      const a = Math.atan2(z, x);
      const low = Math.max(0, -y);
      points.setXYZ(i, x * (1 + Math.sin(a * 9) * low * 0.12), y + (y < -0.7 ? Math.abs(Math.sin(a * 11) + Math.sin(a * 5)) * 0.24 : 0), z * 0.74 * (1 + Math.cos(a * 7) * low * 0.12));
    }
    cut.computeVertexNormals();
    const throat = neck(skin, 0.05);
    throat.reach(at(0, 0.78, 0.02), at(0, 0.92, 0.27));
    rig.spine.add(mesh(cut, coat), mesh(new THREE.SphereGeometry(0.2, 18, 12).scale(1.25, 0.7, 0.9), coat, 0, 0.8, -0.06), head.group, throat.bones);
    return { ...rig, head: head.group, live: (time, rage) => head.animate(time, rage) };
  },
  watching() {
    const costume = texture(paintCostume());
    costume.wrapS = costume.wrapT = THREE.RepeatWrapping;
    costume.repeat.set(3, 2);
    const silk = new THREE.MeshPhongMaterial({ map: costume, specular: 0x2a2420, shininess: 25, side: THREE.DoubleSide });
    const rig = painted(silk, hide(0xc9c3b4, 0.12), 1.12, [0.6, 0.62, 0.095, 0.27, 0.74], [0.55, 0.53, 0.13, 0.13, 1.1], 1.35);
    const frill = hide(0xb8ad94, 0.05);
    const head = skullHead(true);
    head.group.position.set(0, 1.18, 0.1);
    const shape = [[0.05, 0.86], [0.2, 0.82], [0.27, 0.66], [0.25, 0.42], [0.33, 0.14], [0.34, -0.06], [0.22, -0.24]];
    const suit = mesh(new THREE.LatheGeometry(shape.map(([x, y]) => new THREE.Vector2(x, y)), 32), silk);
    suit.scale.z = 0.76;
    // A ruff that hides how long the neck is, until it does not.
    const ruff = new THREE.CylinderGeometry(0.3, 0.09, 0.07, 72, 3, true);
    const edge = ruff.getAttribute('position');
    for (let i = 0; i < edge.count; i++) edge.setY(i, edge.getY(i) + Math.sin(Math.atan2(edge.getZ(i), edge.getX(i)) * 14) * 0.04);
    ruff.computeVertexNormals();
    const throat = neck(hide(0x8d8578, 0.2), 0.05);
    rig.spine.add(suit, head.group, mesh(ruff, frill, 0, 0.88, 0.01), mesh(ruff.clone().scale(0.8, 1, 0.8), frill, 0, 0.92, 0.01), throat.bones);
    for (const leg of rig.legs) leg.end.add(mesh(new THREE.SphereGeometry(0.1, 16, 10).scale(1, 0.6, 2.3), lit(0x4a1016), 0, 0.02, 0.12));
    return {
      ...rig,
      head: head.group,
      live(time, rage) {
        head.animate(time, rage);
        throat.reach(at(0, 0.8, 0), at(0, head.group.position.y - 0.17, head.group.position.z - 0.06));
      },
    };
  },
};

export const paintedMonster = (id: StoryId): Monster => {
  const who = id === 'unknown' ? 'static' : id;
  return MOVES[who](PAINTED[who]());
};

const FILES = {
  static: { body: staticBodyUrl, suit: [staticSuitUrl, staticSuitBumpsUrl] },
  inside: { body: insideBodyUrl, suit: [insideSuitUrl, insideSuitBumpsUrl], face: [insideFaceUrl, insideFaceBumpsUrl] },
  watching: { body: clownBodyUrl, suit: [clownSuitUrl, clownSuitBumpsUrl], face: [clownFaceUrl, clownFaceBumpsUrl] },
} as const;

const bonesOf = (scene: THREE.Object3D): Omit<Rig, 'group' | 'live'> => {
  const bone = (name: string): THREE.Object3D => scene.getObjectByName(name)!;
  return {
    spine: bone('spine'),
    head: bone('head'),
    arms: ['R', 'L'].map((side) => ({ top: bone(`arm${side}`), mid: bone(`fore${side}`), end: bone(`hand${side}`) })),
    legs: ['R', 'L'].map((side) => ({ top: bone(`thigh${side}`), mid: bone(`shin${side}`) })),
  };
};

/** Gives a part of a sculpted body its surface. */
function dress(scene: THREE.Object3D, name: string, material: THREE.Material): void {
  const part = scene.getObjectByName(name) as THREE.SkinnedMesh | undefined;
  if (!part) return;
  (part.material as THREE.Material).dispose();
  Object.assign(part, { material, frustumCulled: false, castShadow: true, receiveShadow: true });
}

/** Wherever his suit has come apart, there is a dead channel inside him. */
function showSnow(suit: THREE.MeshPhysicalMaterial): { value: number } {
  const tick = { value: 0 };
  const before = suit.onBeforeCompile;
  suit.onBeforeCompile = (shader, renderer) => {
    before.call(suit, shader, renderer);
    shader.uniforms.tick = tick;
    shader.fragmentShader = `uniform float tick;\n${shader.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      `float torn = 1.0 - smoothstep(0.02, 0.1, roughnessFactor);
       vec2 dot2 = floor(vMapUv * 640.0);
       totalEmissiveRadiance += torn * vec3(0.5, 0.58, 0.66) * pow(fract(sin(dot(dot2, vec2(12.9898, 78.233)) + tick) * 43758.5453), 3.0);`,
    );
  };
  return tick;
}

/** The sculpted one, made by scripts/sculptPeople.py. */
export async function realMonster(id: Who, kit: Kit): Promise<Monster> {
  const files: { body: string; suit: readonly [string, string]; face?: readonly [string, string] } = FILES[id];
  const [{ scene }, suit, face] = await Promise.all([
    new GLTFLoader().loadAsync(files.body),
    // Old cloth hardly shines.
    real(...files.suit, { specularIntensity: 0.3 }),
    files.face && real(...files.face, { clearcoat: 0.22, clearcoatRoughness: 0.4 }),
  ]);
  const horn = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.36, clearcoat: 0.45, clearcoatRoughness: 0.2 });
  // The torch has to be strong for a dark room, and would wash them out.
  suit.color.setScalar({ static: 0.6, inside: 0.7, watching: 0.72 }[id]);
  face?.color.setScalar(id === 'watching' ? 0.7 : 0.85);
  dress(scene, 'suit', suit);
  dress(scene, 'horn', horn);
  downwards(suit);
  if (face) {
    dress(scene, 'face', face);
    downwards(face);
  }
  const group = new THREE.Group();
  group.add(scene);
  const rig = bonesOf(scene);
  if (id === 'static') {
    // One of the shop's own sets, with somebody in it.
    const tick = showSnow(suit);
    let mood = 0;
    const picture = moving(256, 192, (ctx) => paintSignal(ctx, 256, 192, mood));
    const p = pieces({ ...kit, stuff: { ...kit.stuff, screen: new THREE.MeshBasicMaterial({ map: picture.map, color: new THREE.Color(1.5, 1.6, 1.7) }) } });
    television(p, 0, -0.31, 0.02, 0.62, 0, true);
    rig.head.add(p.done());
    return MOVES.static({
      ...rig,
      group,
      live(time, rage) {
        mood = rage;
        picture.tick(time);
        tick.value = Math.floor(time * 11) % 50;
      },
    });
  }
  const jaw = scene.getObjectByName('jaw')!;
  const iris = id === 'inside' ? eyeball('#8d9488', 13, 0x8d8778) : eyeball('#a8841c', 11, 0xb5ab92);
  iris.emissive.set(id === 'inside' ? 0xd8e4ff : 0xffc860);
  const ball = new THREE.SphereGeometry(1, 28, 20).rotateY(-Math.PI / 2);
  const eyes = [0, 1].map((i) => {
    const eye = mesh(ball, iris);
    scene.getObjectByName(`eye${i}`)!.add(eye);
    return eye;
  });
  const aim = new THREE.Vector3();
  // Deep in the clown's mouth there is somebody else.
  const within = (id === 'watching' ? [-1, 1] : []).map((side) => {
    const eye = mesh(new THREE.SphereGeometry(0.012, 22, 16), new THREE.MeshPhysicalMaterial({ color: 0xa89c86, emissive: 0x3a3226, roughness: 0.15, clearcoat: 1 }), side * 0.022);
    eye.add(mesh(new THREE.SphereGeometry(0.0042, 12, 8).scale(1, 1, 0.6), new THREE.MeshBasicMaterial({ color: 0x000000 }), 0, 0, 0.0095));
    scene.getObjectByName('head')!.add(eye);
    return eye;
  });
  const [skin, cloth, ring] = [(face ?? suit).color.clone(), suit.color.clone(), iris.emissive.clone()];
  const [white, gone] = [iris.color.clone(), { eye: new THREE.Color(0x030303), glow: new THREE.Color(0xffffff), skin: new THREE.Color(0.42, 0.47, 0.46), cloth: new THREE.Color(0.3, 0.28, 0.3) }];
  /** 0..1: how much of the clown has gone out of him. */
  let bared = 0;
  return MOVES[id]({
    ...rig,
    group,
    live(time, rage, { to, dark, open, bare = false }) {
      // Never quite still, even when it is closed.
      const wide = Math.max(open ?? rage, 0.07 + Math.sin(time * 1.7) * 0.04);
      jaw.rotation.x = lerp(-0.33, open === undefined ? 0.2 : 0.35, wide) + (wide > 0.6 ? Math.sin(time * 27) * 0.02 : 0);
      if (id === 'watching') {
        // Far wider than a mouth goes.
        jaw.scale.y = open === undefined ? 1 : 1 + 1.4 * open * open;
        // Whoever it is comes out as it opens further than it should.
        const out = Math.max(0, (open ?? 0) - 1);
        within.forEach((eye) => eye.position.setY(-0.155 + out * 0.12).setZ(lerp(0.075, 0.1, THREE.MathUtils.smoothstep(open ?? 0, 0.82, 1)) + out * 0.17));
        bared += ((bare ? 1 : 0) - bared) * 0.08;
        face!.color.lerpColors(skin, gone.skin, bared);
        suit.color.lerpColors(cloth, gone.cloth, bared);
        iris.color.lerpColors(white, gone.eye, bared);
        iris.emissive.lerpColors(ring, gone.glow, bared);
      }
      iris.emissiveIntensity = dark ? 6 : id === 'inside' ? 1.1 + rage * 1.4 : lerp(0.08 + rage * 0.3, 1.1, bared);
      if (!to) return;
      group.updateMatrixWorld(true);
      for (const eye of eyes) {
        eye.parent!.worldToLocal(aim.copy(to));
        eye.rotation.set(clamp(Math.atan2(-aim.y, Math.hypot(aim.x, aim.z)), -0.45, 0.45), clamp(Math.atan2(aim.x, aim.z), -0.55, 0.55), 0);
      }
    },
  });
}

export interface Guest {
  readonly group: THREE.Group;
  /** `stares`: the music has stopped, and they stand quite still. `sprints`: running with their arms at their sides. */
  animate(time: number, running: boolean, caught: boolean, stares: boolean, sprints?: boolean): void;
}

/** Someone in plain shapes, for while the real ones are on their way. */
function paintedGuest(n: number): Omit<Rig, 'head' | 'live'> {
  const [group, spine] = [new THREE.Group(), new THREE.Group()];
  const dress_ = lit([0x3f8f7a, 0xc77a2f, 0x5a5fa8, 0xa84a72][n % 4]!);
  const skin = lit([0xd9b08c, 0x8a5a3c, 0xe8c9a8, 0x5f3c28][n % 4]!);
  spine.add(mesh(new THREE.CylinderGeometry(0.15, 0.27, 0.85, 14), dress_, 0, 1.02, 0), mesh(new THREE.SphereGeometry(0.14, 18, 14), skin, 0, 1.58, 0));
  const arms = [-1, 1].map((side) => limb(skin, 0.3, 0.3, 0.04, side * 0.18, 1.38));
  const legs = [-1, 1].map((side) => limb(skin, 0.32, 0.3, 0.05, side * 0.08, 0.64));
  group.add(spine, ...[...arms, ...legs].map((one) => one.top));
  return { group, spine, arms, legs };
}

/** Someone at the party, and the balloon they turn into when they are caught. */
function moveGuest(n: number, { group: person, arms, legs }: Omit<Rig, 'head' | 'live'>): Guest {
  const group = new THREE.Group();
  const balloon = new THREE.Group();
  const skin = new THREE.SphereGeometry(0.24, 32, 24);
  const points = skin.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    const low = Math.max(0, -points.getY(i) / 0.24);
    points.setXYZ(i, points.getX(i) * (1 - 0.3 * low ** 2.2), points.getY(i) * (1.15 + 0.14 * low), points.getZ(i) * (1 - 0.3 * low ** 2.2));
  }
  skin.computeVertexNormals();
  const face = mesh(skin.rotateY(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ map: texture(paintBalloon()), color: 0xb0b0b0, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06 }), 0, 1.75, 0);
  face.castShadow = true;
  balloon.add(face, mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 1.43, 4), lit(0x8a8474), 0, 0.72, 0));
  group.add(person, balloon);
  return {
    group,
    animate(time, running, caught, stares, sprints = false) {
      person.visible = !caught;
      balloon.visible = caught;
      balloon.position.y = Math.sin(time * 1.3 + n) * 0.06;
      balloon.rotation.y = Math.sin(time * 0.4 + n) * 0.12;
      // Dancing, or running with their hands in the air.
      const beat = stares ? 0 : Math.sin(time * (running ? 12 : 5) + n * 2);
      person.position.y = Math.abs(beat) * (running ? 0.05 : 0.07);
      person.rotation.y = running || stares ? 0 : Math.sin(time * 1.2 + n) * 0.7;
      arms.forEach((arm, i) => {
        arm.top.rotation.z = (i ? 1 : -1) * (running ? 2.6 : stares ? 0.12 : 1.1 + beat * 0.5);
        arm.mid.rotation.z = (i ? 1 : -1) * (running ? 0.2 : stares ? 0 : 0.5 - beat * 0.4);
        if (!sprints) return;
        arm.top.rotation.set((i ? -1 : 1) * beat * 0.9, 0, (i ? 1 : -1) * 0.2);
        arm.mid.rotation.set(-1.3, 0, 0);
      });
      legs.forEach((leg, i) => (leg.top.rotation.x = (i ? 1 : -1) * beat * (running ? 0.9 : 0.15)));
    },
  };
}

export const paintedGuests = (count: number): Guest[] => Array.from({ length: count }, (_, n) => moveGuest(n, paintedGuest(n)));

/** The same body for each of them, in clothes that were washed too often. */
export async function realGuests(count: number): Promise<Guest[]> {
  const [{ scene }, cloth] = await Promise.all([new GLTFLoader().loadAsync(guestUrl), real(guestSkinUrl, guestBumpsUrl, { clearcoat: 0.1, clearcoatRoughness: 0.5 })]);
  downwards(cloth);
  dress(scene, 'guest', cloth);
  return Array.from({ length: count }, (_, n) => {
    const one = clone(scene);
    const own = cloth.clone();
    own.onBeforeCompile = cloth.onBeforeCompile;
    own.color.set([0xffffff, 0xffd9b0, 0xb8d0ff, 0xc8f0c0][n % 4]!);
    (one.getObjectByName('guest') as THREE.SkinnedMesh).material = own;
    one.scale.setScalar(0.94 + ((n * 7) % 5) * 0.03);
    const group = new THREE.Group();
    group.add(one);
    return moveGuest(n, { ...bonesOf(one), group });
  });
}
