/**
 * Horror Hub — the last story's creature: four legs, the neck of a worm, twelve eyes and a round
 * mouth full of teeth. The body was sculpted by scripts/sculptUnknown.py; this file brings it to
 * life. Its feet stay where they are put until the leg has to step, the eyes follow the player,
 * and their glow says which rule it is using.
 *
 * Called by: ./horrorWorld.ts
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { paint, paintEye } from './horrorArt';
import type { Monster } from './horrorCast';
import { mesh, texture } from './horrorHeads';
import type { Brain } from './horrorRules';
import bodyUrl from './unknown/body.glb?url';
import skinUrl from './unknown/skin.webp';
import skinBumpsUrl from './unknown/skin-bumps.webp';

/** Which rule it is using: the glow in its eyes. */
const EYES: Record<Brain, number> = { statue: 0x7fc4ff, hunter: 0xff2a12, chaser: 0xff2a12, watcher: 0xffc21a };
const LIPS = 8;
/** A foot this far from where it belongs has to step, and more so at a run. */
const STRIDE = 0.2;
const STRIDE_AT_SPEED = 0.11;
/** Further than this is not a walk: it is somewhere else now. */
const JUMP = 1.2;

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;

/** A surface from two pictures: its colours, and its bumps with how rough it is in their blue. */
export async function real(colours: string, bumps: string, more: THREE.MeshPhysicalMaterialParameters = {}): Promise<THREE.MeshPhysicalMaterial> {
  const load = new THREE.TextureLoader();
  const [map, normalMap] = await Promise.all([load.loadAsync(colours), load.loadAsync(bumps)]);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const one of [map, normalMap]) {
    one.wrapS = one.wrapT = THREE.RepeatWrapping;
    one.anisotropy = 8;
  }
  const material = new THREE.MeshPhysicalMaterial({ map, normalMap, roughness: 1, metalness: 0, ...more });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * texture2D(normalMap, vNormalMapUv).b;')
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 mapN = vec3(texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0, 0.0);
         mapN.z = sqrt(max(0.0, 1.0 - dot(mapN.xy, mapN.xy)));
         mapN.xy *= normalScale;
         normal = normalize(tbn * mapN);`,
      );
  };
  return material;
}

/** Turns the first of two joined bones, and then the second, so that the end of them is at `to`. */
interface Leg {
  readonly upper: THREE.Object3D;
  readonly lower: THREE.Object3D;
  readonly end: THREE.Object3D;
  readonly long: readonly [number, number];
  readonly rest: readonly [THREE.Vector3, THREE.Vector3];
  /** Which way the knee points. */
  readonly pole: THREE.Vector3;
  /** Where the foot belongs under the body, and the ankle above it. */
  readonly home: THREE.Vector3;
  readonly ankle: number;
  /** Where it stands in the room, and the step it is taking. */
  readonly at: THREE.Vector3;
  readonly from: THREE.Vector3;
  yaw: number;
  fromYaw: number;
  step: number;
  readonly pair: number;
}

export async function theUnknown(): Promise<Monster> {
  const [{ scene }, skin] = await Promise.all([
    new GLTFLoader().loadAsync(bodyUrl),
    // The wet film on it catches the light apart from the skin underneath.
    real(skinUrl, skinBumpsUrl, { clearcoat: 0.4, clearcoatRoughness: 0.3, normalScale: new THREE.Vector2(1.25, 1.25) }),
  ]);
  for (const map of [skin.map!, skin.normalMap!]) {
    map.flipY = false;
    map.needsUpdate = true;
  }
  const bone = (name: string): THREE.Object3D => scene.getObjectByName(name)!;
  const horn = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.18 });
  for (const [name, material] of [['skin', skin], ['horn', horn]] as const) {
    const part = bone(name) as THREE.SkinnedMesh;
    (part.material as THREE.Material).dispose();
    Object.assign(part, { material, frustumCulled: false, castShadow: true, receiveShadow: true });
  }
  const group = new THREE.Group();
  group.add(scene);

  // Eyes like an animal's, that throw the torch back at you.
  const iris = new THREE.MeshPhysicalMaterial({
    color: 0x9d9184,
    map: texture(paintEye('#7d5a1e', 21)),
    emissiveMap: texture(
      paint(512, 256, (ctx) => {
        const glow = ctx.createRadialGradient(256, 128, 0, 256, 128, 58);
        [[0, '#0a0a0a'], [0.33, '#141414'], [0.4, '#fff'], [0.62, '#b0b0b0'], [0.95, '#4a4a4a'], [1, '#000']].forEach(([at, tone]) => glow.addColorStop(at as number, tone as string));
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, 512, 256);
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 512, 256);
      }),
    ),
    emissive: 0xffffff,
    roughness: 0.24,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  });
  const lidSkin = new THREE.MeshPhysicalMaterial({ color: 0x4a3f3a, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const eyes = Array.from({ length: 12 }, (_, i) => {
    const socket = bone(`eye${i}`);
    // A sphere's picture is centred on +x: turn it to the front.
    const ball = mesh(new THREE.SphereGeometry(1, 28, 20).rotateY(-Math.PI / 2), iris);
    const lids = [1, -1].map((side) => {
      const lid = mesh(new THREE.SphereGeometry(1.07, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), lidSkin);
      lid.scale.y = side;
      return lid;
    });
    // A lid turned over would show its inside.
    lidSkin.side = THREE.DoubleSide;
    socket.add(ball, ...lids);
    return { socket, ball, lids, dart: new THREE.Vector2(), next: 0 };
  });

  const [body, chest, head, throat] = ['body', 'chest', 'head', 'throat'].map(bone) as [THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D];
  const necks = ['neck1', 'neck2', 'neck3'].map(bone);
  const lips = Array.from({ length: LIPS }, (_, i) => {
    const a = (i / LIPS) * Math.PI * 2;
    return { bone: bone(`lip${i}`), axis: new THREE.Vector3(Math.cos(a), -Math.sin(a), 0) };
  });
  // Where the mouth is, for the camera to look into.
  const mouth = new THREE.Object3D();
  mouth.position.z = 0.36;
  head.add(mouth);

  scene.updateMatrixWorld(true);
  const place = (one: THREE.Object3D): THREE.Vector3 => one.getWorldPosition(new THREE.Vector3());
  const legs = (
    [
      ['armL', 'foreL', 'handL', 0],
      ['thighR', 'shinR', 'heelR', 0],
      ['armR', 'foreR', 'handR', 1],
      ['thighL', 'shinL', 'heelL', 1],
    ] as const
  ).map(([one, two, three, pair]): Leg => {
    const [upper, lower, end] = [bone(one), bone(two), bone(three)];
    const [a, b, c] = [place(upper), place(lower), place(end)];
    const [ab, bc, ac] = [b.clone().sub(a), c.clone().sub(b), c.clone().sub(a).normalize()];
    return {
      upper,
      lower,
      end,
      long: [ab.length(), bc.length()],
      rest: [ab.clone().normalize(), bc.clone().normalize()],
      pole: ab.clone().addScaledVector(ac, -ab.dot(ac)).normalize(),
      home: new THREE.Vector3(c.x, 0, c.z),
      ankle: c.y,
      at: new THREE.Vector3(NaN, 0, 0),
      from: new THREE.Vector3(),
      yaw: 0,
      fromYaw: 0,
      step: 1,
      pair,
    };
  });
  const bodyHome = body.position.clone();

  const [v1, v2, v3, v4] = [0, 1, 2, 3].map(() => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const [q1, q2, q3, q4] = [0, 1, 2, 3].map(() => new THREE.Quaternion()) as [THREE.Quaternion, THREE.Quaternion, THREE.Quaternion, THREE.Quaternion];
  const turn = (one: THREE.Object3D, x: number, y: number, z: number): void => void one.rotation.set(x, y, z);

  /** Bends a leg so that its foot is on its mark. */
  const reach = (leg: Leg, groupTurn: THREE.Quaternion, yaw: number): void => {
    const lift = Math.sin(Math.min(1, leg.step) * Math.PI) * 0.17 * Number(leg.step < 1);
    // Everything in the body's own space.
    const hip = group.worldToLocal(leg.upper.getWorldPosition(v1));
    const foot = group.worldToLocal(v2.copy(leg.at));
    foot.y += leg.ankle + lift;
    const [a, b] = leg.long;
    const way = v3.copy(foot).sub(hip);
    const far = clamp(way.length(), Math.abs(a - b) + 0.02, a + b - 0.004);
    way.normalize();
    const along = (a * a + far * far - b * b) / (2 * a * far);
    const bend = v4.copy(leg.pole).addScaledVector(way, -leg.pole.dot(way)).normalize();
    const knee = bend.multiplyScalar(a * Math.sqrt(Math.max(0, 1 - along * along))).addScaledVector(way, a * along);
    const shin = way.multiplyScalar(far).sub(knee).normalize();
    q1.setFromUnitVectors(leg.rest[0], knee.normalize());
    q2.setFromUnitVectors(leg.rest[1], shin);
    leg.upper.parent!.getWorldQuaternion(q3).premultiply(q4.copy(groupTurn).invert()).invert();
    leg.upper.quaternion.copy(q3).multiply(q1);
    leg.lower.quaternion.copy(q1).invert().multiply(q2);
    // The foot lies flat, the way it was put down, and hangs while it is in the air.
    q3.setFromEuler(new THREE.Euler(lift * 3.4, leg.yaw - yaw, 0, 'YXZ'));
    leg.end.quaternion.copy(q2).invert().multiply(q3);
  };

  const last = { time: 0, x: NaN, z: NaN, y: 0 };
  const now = { open: 0, low: 0, stretch: 0, tilt: 0, clock: 0, speed: 0, vx: 0, vz: 0, sway: 0 };

  return {
    group,
    face: () => mouth,
    animate(time, { walking, brain, rage, to, dark, open, sunk = 0 }) {
      const dt = clamp(time - last.time, 0, 0.1);
      last.time = time;
      // While it cannot move, not a hair of it does. Only the eyes.
      const still = brain === 'statue' && !walking && rage < 0.95;
      if (!still) now.clock += dt;
      const t = now.clock;
      const ease = (from: number, target: number, rate: number): number => (still ? from : damp(from, target, rate, dt));

      const hunts = brain === 'hunter' || brain === 'chaser';
      now.low = ease(now.low, hunts ? 0.3 : brain === 'watcher' ? -0.05 : 0.07, 3);
      now.stretch = ease(now.stretch, hunts ? 0.34 : brain === 'watcher' ? -0.1 : 0.02, 3);
      now.tilt = ease(now.tilt, brain === 'watcher' ? 0.42 : 0, 1.5);
      const gape = Math.max(rage, hunts ? 0.45 + 0.2 * Math.sin(t * 2.3) : 0.2 + 0.12 * Math.sin(t * 1.1));
      now.open = damp(now.open, open ?? gape, open === undefined ? 14 : 34, dt);

      // The body hangs between the legs, breathes, and leans into the way it is going.
      const moved = Math.hypot(group.position.x - last.x, group.position.z - last.z);
      const jumped = !(moved < JUMP) || Math.abs(group.position.y - last.y) > 0.6;
      const pace = jumped || dt <= 0 ? 0 : moved / dt;
      now.vx = damp(now.vx, jumped || dt <= 0 ? 0 : (group.position.x - last.x) / dt, 10, dt);
      now.vz = damp(now.vz, jumped || dt <= 0 ? 0 : (group.position.z - last.z) / dt, 10, dt);
      now.speed = damp(now.speed, pace, 8, dt);
      Object.assign(last, { x: group.position.x, z: group.position.z, y: group.position.y });
      const breath = Math.sin(t * 2.1);
      const airborne = legs.reduce((sum, leg) => sum + (leg.step < 1 ? (leg.pair ? 1 : -1) * Math.sin(leg.step * Math.PI) : 0), 0);
      now.sway = ease(now.sway, airborne * 0.035, 12);
      body.position.set(bodyHome.x + now.sway, bodyHome.y - now.low + breath * 0.006 - Math.abs(now.sway) * 0.5, bodyHome.z);
      turn(body, 0.05 * Math.sin(t * 0.7) * 0.3, now.sway * 0.8, -now.sway * 1.4);
      chest.scale.setScalar(1 + breath * 0.012);
      turn(chest, now.low * 0.35, -now.sway * 1.2, now.sway);

      // The neck: never quite straight, and it always ends up with the mouth on you.
      necks.forEach((neck, i) =>
        turn(
          neck,
          now.stretch * [0.9, 0.55, 0.1][i]! + Math.sin(t * 1.3 - i * 0.9) * 0.05,
          Math.sin(t * 0.9 - i * 0.8) * 0.09,
          Math.sin(t * 0.63 - i) * 0.05 + now.tilt * 0.12,
        ),
      );
      turn(head, 0, 0, 0);
      group.updateMatrixWorld(true);
      if (to) {
        const aim = head.worldToLocal(v1.copy(to));
        const jitter = rage > 0.6 && !still ? 0.035 * Math.sin(time * 31) : 0;
        turn(head, clamp(Math.atan2(-aim.y, Math.hypot(aim.x, aim.z)), -1, 1) + jitter, clamp(Math.atan2(aim.x, aim.z), -0.8, 0.8), now.tilt + jitter);
      }

      // The lips open like a shutter, not all at once, and the rings of teeth inside work against each other.
      lips.forEach(({ bone: lip, axis }, i) => {
        const wave = Math.sin(t * 3.1 + i * 1.7) * 0.07 + Math.sin(t * 7.3 + i * 2.6) * 0.03 * rage;
        lip.quaternion.setFromAxisAngle(axis, -(lerp(-0.62, 0.36, now.open) + wave));
      });
      const swallow = Math.max(0, Math.sin(t * 1.9)) ** 6;
      throat.scale.set(1 + now.open * 0.16 - swallow * 0.2, 1 + now.open * 0.16 - swallow * 0.2, 1);
      throat.rotation.z = Math.sin(t * 1.7) * (0.12 + rage * 0.3);

      // The eyes: each looks at you, darts about on its own, and blinks when it likes. None blinks once it is angry.
      iris.emissive.set(EYES[brain]);
      iris.emissiveIntensity = dark ? 9 : 0.5 + rage * 0.6;
      group.updateMatrixWorld(true);
      eyes.forEach((eye, i) => {
        if (time > eye.next) {
          eye.next = time + 0.25 + Math.random() * 1.8;
          eye.dart.set(Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.5 * (1 - rage));
        }
        if (to) {
          const aim = eye.socket.worldToLocal(v1.copy(to)).normalize();
          const [yaw, pitch] = [Math.atan2(aim.x, aim.z), Math.atan2(-aim.y, Math.hypot(aim.x, aim.z))];
          eye.ball.rotation.set(damp(eye.ball.rotation.x, clamp(pitch + eye.dart.y, -0.6, 0.6), 22, dt), damp(eye.ball.rotation.y, clamp(yaw + eye.dart.x, -0.7, 0.7), 22, dt), 0);
        }
        const every = 2.6 + ((i * 37) % 17) * 0.23;
        const blink = Math.max(0, 1 - Math.abs(((time + i * 1.31) % every) - 0.15) / 0.13);
        const shut = rage > 0.5 ? 0 : blink;
        eye.lids[0]!.rotation.x = lerp(-0.95 - rage * 0.35, 0.12, smoothstep(shut, 0, 1));
        eye.lids[1]!.rotation.x = lerp(1.05 + rage * 0.3, 0.1, smoothstep(shut, 0, 1));
      });

      // The feet.
      const yaw = group.rotation.y;
      const stride = STRIDE + now.speed * STRIDE_AT_SPEED;
      const quick = 1 / clamp(0.3 - now.speed * 0.05, 0.1, 0.3);
      const groupTurn = group.getWorldQuaternion(new THREE.Quaternion());
      for (const leg of legs) {
        const home = group.localToWorld(v1.copy(leg.home).setY(sunk));
        if (jumped || Number.isNaN(leg.at.x)) {
          leg.at.copy(home);
          Object.assign(leg, { yaw, step: 1 });
        }
        const others = legs.some((one) => one.pair !== leg.pair && one.step < 0.75);
        if (leg.step >= 1 && !others && leg.at.distanceTo(home) + Math.abs(Math.sin((leg.yaw - yaw) / 2)) * 0.4 > stride) {
          leg.from.copy(leg.at);
          Object.assign(leg, { step: 0, fromYaw: leg.yaw });
        }
        if (leg.step < 1) {
          leg.step = Math.min(1, leg.step + dt * quick);
          const k = smoothstep(leg.step, 0, 1);
          // Ahead of the body, so that it is in the right place when the body gets there.
          home.x += now.vx * 0.09;
          home.z += now.vz * 0.09;
          leg.at.lerpVectors(leg.from, home, k);
          leg.yaw = leg.fromYaw + Math.atan2(Math.sin(yaw - leg.fromYaw), Math.cos(yaw - leg.fromYaw)) * k;
        }
        reach(leg, groupTurn, yaw);
      }
    },
  };
}
