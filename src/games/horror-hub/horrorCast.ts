/**
 * Horror Hub — three of the monsters and the party guests, built from simple shapes. Each stands on
 * y = 0 and faces +z. The last story's creature is in horrorUnknown.ts.
 *
 * Called by: ./horrorWorld.ts
 */
import * as THREE from 'three';
import { paintBalloon, paintCostume } from './horrorArt';
import { hand, hide, limb, lit, mesh, neck, screenHead, skullHead, snow, texture } from './horrorHeads';
import type { Brain, StoryId } from './horrorRules';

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
  readonly open?: number;
  /** How far below the floor he stands: only his front half is out of it. */
  readonly sunk?: number;
}

export interface Monster {
  readonly group: THREE.Group;
  /** The head that looks at you, for the camera to look back at when he catches you. */
  face(brain: Brain): THREE.Object3D;
  animate(time: number, mood: Mood): void;
}

const { lerp } = THREE.MathUtils;
const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
/** Moves in jerks, like a film with frames missing. */
const jerky = (time: number): number => Math.floor(time * 9) / 9;

function staticMan(): Monster {
  const group = new THREE.Group();
  const spine = new THREE.Group();
  spine.position.y = 1.18;
  // A suit made of a dead channel: no light falls on it, so he is a hole in the room.
  const signal = snow(48, 48);
  signal.map.wrapS = signal.map.wrapT = THREE.RepeatWrapping;
  const cloth = new THREE.MeshBasicMaterial({ map: signal.map, color: 0x333c46 });
  const skin = hide(0x5f6a72, 0.3);
  const wire = lit(0x0b0c0e);
  const head = screenHead();
  head.group.position.set(0, 1.2, 0.12);
  const chest = mesh(new THREE.CylinderGeometry(0.23, 0.12, 0.82, 14), cloth, 0, 0.4, 0);
  chest.scale.z = 0.62;
  spine.add(chest, head.group);
  // Cables where a neck should be.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const path = new THREE.CatmullRomCurve3([
      at(Math.cos(a) * 0.07, 0.74, Math.sin(a) * 0.05),
      at(Math.cos(a) * 0.17, 0.86, Math.sin(a) * 0.15 + 0.04),
      at(Math.cos(a) * 0.09, 1.0, Math.sin(a) * 0.08 + 0.05),
    ]);
    spine.add(mesh(new THREE.TubeGeometry(path, 10, 0.014, 5), wire));
  }
  const arms = [-1, 1].map((side) => {
    const arm = limb(cloth, 0.62, 0.66, 0.052, side * 0.24, 0.77);
    arm.end.add(hand(skin, 1.15));
    spine.add(arm.top);
    return arm;
  });
  const legs = [-1, 1].map((side) => {
    const leg = limb(cloth, 0.6, 0.58, 0.062, side * 0.085, 1.18);
    group.add(leg.top);
    return leg;
  });
  group.add(spine);

  // How he was standing when you last looked round: worse each time, because he is closer each time.
  let hold = 0;
  let lean = 1;
  let moved = true;
  return {
    group,
    face: () => head.group,
    animate(time, { walking, rage }) {
      signal.tick(time);
      if (walking) moved = true;
      else if (moved) {
        moved = false;
        lean = -lean;
        hold = rage;
      }
      if (rage >= 1) hold = 1;
      head.animate(time, hold);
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
      head.group.rotation.set(up * -0.2, 0, lean * lerp(0.42, 0.16, up) + shiver);
    },
  };
}

function manInside(): Monster {
  const group = new THREE.Group();
  const spine = new THREE.Group();
  spine.position.y = 0.98;
  const coat = hide(0x191720, 0.12);
  const skin = hide(0x9b9488, 0.22);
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
  spine.add(mesh(cut, coat), mesh(new THREE.SphereGeometry(0.2, 18, 12).scale(1.25, 0.7, 0.9), coat, 0, 0.8, -0.06), head.group);
  const throat = neck(skin, 0.05);
  throat.reach(at(0, 0.78, 0.02), at(0, 0.92, 0.27));
  spine.add(throat.bones);
  const arms = [-1, 1].map((side) => {
    const arm = limb(coat, 0.6, 0.62, 0.062, side * 0.27, 0.72);
    arm.end.add(hand(skin, 1.3));
    spine.add(arm.top);
    return arm;
  });
  const legs = [-1, 1].map((side) => {
    const leg = limb(coat, 0.5, 0.5, 0.07, side * 0.1, 0.98);
    group.add(leg.top);
    return leg;
  });
  group.add(spine);
  return {
    group,
    face: () => head.group,
    animate(time, { walking, rage }) {
      head.animate(time, rage);
      const pace = time * lerp(4.4, 11, rage);
      const step = walking ? Math.sin(pace) : 0;
      // Upright and slow until he sees you. Then he drops forward and comes with his hands first.
      const caught = rage >= 1 && !walking;
      const lean = caught ? 0.3 : lerp(0.2, 0.78, rage);
      spine.rotation.x = lean;
      spine.rotation.z = step * lerp(0.03, 0.09, rage);
      spine.position.y = 0.98 - rage * 0.1 + Math.abs(step) * 0.05;
      head.group.rotation.set(-lean, 0, Math.sin(time * 0.8) * 0.3 * (1 - rage) + (rage > 0.5 ? Math.sin(jerky(time) * 23) * 0.12 : 0));
      arms.forEach((arm, i) => {
        const side = i ? 1 : -1;
        const swing = Math.sin(pace + i * Math.PI);
        arm.top.rotation.x = -lean + lerp(-0.12 + swing * 0.12, -1.05 + swing * 0.35, rage);
        arm.top.rotation.z = side * lerp(0.14, caught ? 0.5 : 0.3, rage);
        arm.mid.rotation.x = lerp(-0.35, -0.4 - swing * 0.25, rage);
        arm.end.rotation.x = lerp(0, -0.3, rage);
      });
      legs.forEach((leg, i) => {
        const swing = (i ? 1 : -1) * step * lerp(0.35, 0.8, rage);
        leg.top.rotation.x = swing;
        leg.mid.rotation.x = Math.max(0, swing) * 1.2;
      });
    },
  };
}

function clown(): Monster {
  const group = new THREE.Group();
  const spine = new THREE.Group();
  spine.position.y = 1.12;
  const costume = texture(paintCostume());
  costume.wrapS = costume.wrapT = THREE.RepeatWrapping;
  costume.repeat.set(3, 2);
  const silk = new THREE.MeshPhongMaterial({ map: costume, specular: 0x2a2420, shininess: 25, side: THREE.DoubleSide });
  const frill = hide(0xb8ad94, 0.05);
  const glove = hide(0xc9c3b4, 0.12);
  const head = skullHead(true);
  head.group.position.set(0, 1.18, 0.1);
  const shape = [[0.05, 0.86], [0.2, 0.82], [0.27, 0.66], [0.25, 0.42], [0.33, 0.14], [0.34, -0.06], [0.22, -0.24]];
  const suit = mesh(new THREE.LatheGeometry(shape.map(([x, y]) => new THREE.Vector2(x, y)), 32), silk);
  suit.scale.z = 0.76;
  spine.add(suit, head.group);
  // A ruff that hides how long the neck is, until it does not.
  const ruff = new THREE.CylinderGeometry(0.3, 0.09, 0.07, 72, 3, true);
  const edge = ruff.getAttribute('position');
  for (let i = 0; i < edge.count; i++) edge.setY(i, edge.getY(i) + Math.sin(Math.atan2(edge.getZ(i), edge.getX(i)) * 14) * 0.04);
  ruff.computeVertexNormals();
  spine.add(mesh(ruff, frill, 0, 0.88, 0.01), mesh(ruff.clone().scale(0.8, 1, 0.8), frill, 0, 0.92, 0.01));
  const throat = neck(hide(0x8d8578, 0.2), 0.05);
  spine.add(throat.bones);
  for (const y of [0.62, 0.36, 0.1]) spine.add(mesh(new THREE.SphereGeometry(0.05, 12, 9), lit(0x7a1a22), 0, y, 0.25));
  const arms = [-1, 1].map((side) => {
    const arm = limb(silk, 0.6, 0.62, 0.095, side * 0.27, 0.74);
    arm.end.add(hand(glove, 1.35), mesh(new THREE.TorusGeometry(0.055, 0.025, 7, 16).rotateX(Math.PI / 2), frill));
    spine.add(arm.top);
    return arm;
  });
  const legs = [-1, 1].map((side) => {
    const leg = limb(silk, 0.55, 0.53, 0.13, side * 0.13, 1.1);
    const shoe = mesh(new THREE.SphereGeometry(0.1, 16, 10).scale(1, 0.6, 2.3), lit(0x4a1016), 0, 0.02, 0.12);
    leg.end.add(shoe);
    group.add(leg.top);
    return leg;
  });
  group.add(spine);
  return {
    group,
    face: () => head.group,
    animate(time, { walking, rage }) {
      head.animate(time, rage);
      const pace = time * lerp(5, 10.5, rage);
      const step = walking ? Math.sin(pace) : 0;
      const caught = rage >= 1 && !walking;
      // At the party he stands quite still, with his head on one side. Later his neck comes out of the ruff.
      const lean = lerp(0, caught ? 0.24 : 0.5, rage);
      spine.rotation.x = lean;
      spine.rotation.z = step * 0.1;
      spine.position.y = 1.12 + Math.abs(step) * 0.07;
      head.group.position.set(0, 1.18 + rage * 0.1, 0.1 + rage * 0.2);
      head.group.rotation.set(-lean, 0, lerp(0.38, 0, rage) * Math.sin(time * 0.45) + (rage > 0.5 ? Math.sin(jerky(time) * 21) * 0.13 : 0));
      throat.reach(at(0, 0.8, 0), at(0, head.group.position.y - 0.17, head.group.position.z - 0.06));
      arms.forEach((arm, i) => {
        const side = i ? 1 : -1;
        const swing = Math.sin(pace + i * Math.PI);
        arm.top.rotation.x = -lean + lerp(-0.1, -1.35 + (walking ? swing * 0.35 : 0), rage);
        arm.top.rotation.z = side * lerp(0.22, 0.42, rage);
        arm.mid.rotation.x = lerp(-0.5, -0.45, rage);
        arm.end.rotation.x = lerp(0.1, -0.35, rage);
      });
      legs.forEach((leg, i) => {
        const swing = (i ? 1 : -1) * step * 0.75;
        leg.top.rotation.x = swing;
        leg.mid.rotation.x = Math.max(0, swing) * 1.1;
      });
    },
  };
}

export const MONSTERS: Record<StoryId, () => Monster> = {
  static: staticMan,
  inside: manInside,
  watching: clown,
  // Until the real one has loaded, or if it cannot be.
  unknown: staticMan,
};

/** Someone at the party, and the balloon he turns into when he is caught. */
export function makeGuest(n: number): { group: THREE.Group; animate(time: number, running: boolean, caught: boolean): void } {
  const group = new THREE.Group();
  const dress = lit([0x3f8f7a, 0xc77a2f, 0x5a5fa8, 0xa84a72][n % 4]!);
  const skin = lit([0xd9b08c, 0x8a5a3c, 0xe8c9a8, 0x5f3c28][n % 4]!);
  const person = new THREE.Group();
  const hat = mesh(new THREE.ConeGeometry(0.09, 0.24, 14), lit([0xf2c14e, 0x4f9fd8, 0xe8504a, 0x6fbf73][n % 4]!), 0, 1.82, 0);
  const hair = mesh(new THREE.SphereGeometry(0.15, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), lit([0x2b1a12, 0x14100e, 0x6b4a22, 0x1c1412][n % 4]!), 0, 1.59, -0.02);
  hair.rotation.x = -0.55;
  person.add(mesh(new THREE.CylinderGeometry(0.15, 0.27, 0.85, 14), dress, 0, 1.02, 0), mesh(new THREE.SphereGeometry(0.14, 18, 14), skin, 0, 1.58, 0), hair, hat);
  for (const side of [-1, 1]) person.add(mesh(new THREE.SphereGeometry(0.017, 8, 6), lit(0x120c0a), side * 0.05, 1.6, 0.13));
  person.add(mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 14, Math.PI).rotateZ(Math.PI), lit(0x5a1a1a), 0, 1.55, 0.132));
  const arms = [-1, 1].map((side) => limb(skin, 0.3, 0.3, 0.04, side * 0.18, 1.38));
  const legs = [-1, 1].map((side) => limb(skin, 0.32, 0.3, 0.05, side * 0.08, 0.64));
  person.add(...[...arms, ...legs].map((one) => one.top));
  const balloon = new THREE.Group();
  const face = mesh(new THREE.SphereGeometry(0.26, 24, 18).scale(1, 1.2, 1).rotateY(-Math.PI / 2), new THREE.MeshPhongMaterial({ map: texture(paintBalloon()), specular: 0xffffff, shininess: 80 }), 0, 1.75, 0);
  balloon.add(face, mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.4, 4), lit(0xd8d0c0), 0, 0.78, 0));
  group.add(person, balloon);
  return {
    group,
    animate(time, running, caught) {
      person.visible = !caught;
      balloon.visible = caught;
      balloon.position.y = Math.sin(time * 1.3 + n) * 0.06;
      balloon.rotation.y = Math.sin(time * 0.4 + n) * 0.8;
      // Dancing, or running with their hands in the air.
      const beat = Math.sin(time * (running ? 12 : 5) + n * 2);
      person.position.y = Math.abs(beat) * (running ? 0.05 : 0.07);
      person.rotation.y = running ? 0 : Math.sin(time * 1.2 + n) * 0.7;
      arms.forEach((arm, i) => (arm.top.rotation.z = (i ? 1 : -1) * (running ? 2.6 : 1.1 + beat * 0.5)));
      legs.forEach((leg, i) => (leg.top.rotation.x = (i ? 1 : -1) * beat * (running ? 0.9 : 0.15)));
    },
  };
}
