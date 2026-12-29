/**
 * Horror Hub — the four monsters and the things to find, built from simple shapes. Each monster
 * stands on y = 0 and faces +z. The last one is stitched together from the heads of the other
 * three, and holds up the head whose rule it is using, so the player can tell what to do.
 *
 * Called by: ./horrorWorld.ts
 */
import * as THREE from 'three';
import { paint, paintEye, paintGrin, paintStatic } from './horrorArt';
import type { Brain, StoryId } from './horrorRules';

export interface Monster {
  readonly group: THREE.Group;
  /** Head height, for the camera to look at when he catches you. */
  readonly eyes: number;
  animate(time: number, walking: boolean, brain: Brain): void;
}

export const lit = (color: number): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color });
const glowing = (map: THREE.Texture): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ map });

export function texture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const made = new THREE.CanvasTexture(canvas);
  made.colorSpace = THREE.SRGBColorSpace;
  return made;
}

export function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const made = new THREE.Mesh(geometry, material);
  made.position.set(x, y, z);
  return made;
}

/** A straight limb hanging from a joint, so turning the joint swings the limb. */
function limb(material: THREE.Material, length: number, radius: number, x: number, y: number): THREE.Group {
  const joint = new THREE.Group();
  joint.position.set(x, y, 0);
  joint.add(mesh(new THREE.CylinderGeometry(radius, radius * 0.7, length, 8), material, 0, -length / 2, 0));
  return joint;
}

/** Television snow that keeps moving. Slow and grey on purpose: a fast bright flicker is not safe for everyone. */
interface Snow {
  readonly map: THREE.CanvasTexture;
  tick(time: number): void;
}

function snow(w: number, h: number, face = false): Snow {
  const canvas = paint(w, h, (ctx) => paintStatic(ctx, w, h, face));
  const map = texture(canvas);
  map.magFilter = THREE.NearestFilter;
  let last = 0;
  return {
    map,
    tick(time) {
      if (time - last < 0.09) return;
      last = time;
      paintStatic(canvas.getContext('2d')!, w, h, face);
      map.needsUpdate = true;
    },
  };
}

function tvHead(screen: Snow): THREE.Group {
  const head = new THREE.Group();
  const shell = lit(0x5a3a26);
  const metal = lit(0xb9bec4);
  head.add(
    mesh(new THREE.BoxGeometry(0.72, 0.56, 0.42), shell),
    mesh(new THREE.BoxGeometry(0.62, 0.46, 0.02), lit(0x15181d), 0, 0, 0.215),
    mesh(new THREE.PlaneGeometry(0.56, 0.4), glowing(screen.map), 0, 0, 0.23),
  );
  for (const side of [-1, 1]) {
    const aerial = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 5), metal, side * 0.12, 0.45, 0);
    aerial.rotation.z = -side * 0.5;
    head.add(aerial, mesh(new THREE.SphereGeometry(0.025, 8, 8), metal, side * 0.22, 0.63, 0));
  }
  return head;
}

function grinHead(): THREE.Group {
  const head = new THREE.Group();
  const cloth = lit(0x17141b);
  // The painted face covers the front of the sphere: a quarter turn of the ball's own picture.
  const face = mesh(
    new THREE.SphereGeometry(0.21, 24, 18, 0, Math.PI, 0.1, Math.PI - 0.2),
    new THREE.MeshBasicMaterial({ map: texture(paintGrin()), color: 0xb8b4c0 }),
  );
  face.scale.y = 1.3;
  const skull = mesh(new THREE.SphereGeometry(0.2, 18, 14), cloth, 0, 0, -0.02);
  skull.scale.y = 1.3;
  head.add(
    face,
    skull,
    mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.03, 24), cloth, 0, 0.17, 0),
    mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.36, 20), cloth, 0, 0.35, 0),
    mesh(new THREE.CylinderGeometry(0.232, 0.236, 0.05, 20), lit(0x6a1f2a), 0, 0.21, 0),
  );
  return head;
}

function eyeHead(iris: string): { head: THREE.Group; blink(time: number): void } {
  const head = new THREE.Group();
  const ball = mesh(
    new THREE.SphereGeometry(0.36, 32, 24),
    new THREE.MeshLambertMaterial({ map: texture(paintEye(iris)), emissive: 0x3a3730 }),
  );
  // A sphere's picture is centred on +x: turn it to the front.
  ball.rotation.y = -Math.PI / 2;
  const skin = lit(0x6f6570);
  const lids = [1, -1].map((side) => {
    const lid = mesh(new THREE.SphereGeometry(0.375, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), skin);
    lid.userData.side = side;
    head.add(lid);
    return lid;
  });
  head.add(ball);
  return {
    head,
    blink(time) {
      const shut = Math.max(0, 1 - Math.abs((time % 5.3) - 5) / 0.12);
      for (const lid of lids) {
        const open = lid.userData.side > 0 ? -0.75 : Math.PI + 0.85;
        const closed = lid.userData.side > 0 ? 0.1 : Math.PI - 0.1;
        lid.rotation.x = open + (closed - open) * shut;
      }
    },
  };
}

function staticMan(): Monster {
  const group = new THREE.Group();
  const [face, suit] = [snow(56, 40, true), snow(24, 24)];
  const cloth = new THREE.MeshBasicMaterial({ map: suit.map, color: 0x9aa4b4 });
  const head = tvHead(face);
  head.position.y = 1.82;
  const arms = [limb(cloth, 0.85, 0.06, -0.3, 1.42), limb(cloth, 0.85, 0.06, 0.3, 1.42)];
  const legs = [limb(cloth, 0.8, 0.08, -0.12, 0.8), limb(cloth, 0.8, 0.08, 0.12, 0.8)];
  const tie = mesh(new THREE.ConeGeometry(0.06, 0.42, 4), lit(0xd8433f), 0, 1.24, 0.24);
  group.add(mesh(new THREE.CylinderGeometry(0.27, 0.2, 0.72, 12), cloth, 0, 1.14, 0), tie, head, ...arms, ...legs);
  return {
    group,
    eyes: 1.8,
    animate(time, walking) {
      face.tick(time);
      suit.tick(time);
      const swing = walking ? Math.sin(time * 6) * 0.5 : 0;
      legs[0]!.rotation.x = arms[1]!.rotation.x = swing;
      legs[1]!.rotation.x = arms[0]!.rotation.x = -swing;
      // Caught still, he holds a pose like a paused film.
      arms[0]!.rotation.z = walking ? -0.1 : -0.35;
      arms[1]!.rotation.z = walking ? 0.1 : 0.35;
      head.rotation.z = walking ? Math.sin(time * 3) * 0.12 : 0.1;
    },
  };
}

function manInside(): Monster {
  const group = new THREE.Group();
  const coat = lit(0x1b1820);
  const skin = lit(0xb4ada4);
  const head = grinHead();
  head.position.y = 1.98;
  const arms = [-1, 1].map((side) => {
    const arm = limb(coat, 0.98, 0.085, side * 0.31, 1.66);
    for (let i = 0; i < 4; i++) {
      const finger = mesh(new THREE.ConeGeometry(0.014, 0.26, 5), skin, (i - 1.5) * 0.034, -1.08, 0);
      finger.rotation.x = Math.PI;
      arm.add(finger);
    }
    group.add(arm);
    return arm;
  });
  group.add(
    mesh(new THREE.CylinderGeometry(0.3, 0.46, 1.62, 16), coat, 0, 0.84, 0),
    mesh(new THREE.SphereGeometry(0.31, 16, 12), coat, 0, 1.6, 0),
    mesh(new THREE.TorusGeometry(0.17, 0.06, 8, 16).rotateX(Math.PI / 2), coat, 0, 1.76, 0),
    head,
  );
  return {
    group,
    eyes: 1.95,
    animate(time, walking) {
      group.position.y = walking ? Math.abs(Math.sin(time * 5)) * 0.05 : 0;
      head.rotation.z = Math.sin(time * 0.9) * 0.16;
      arms.forEach((arm, i) => {
        arm.rotation.x = walking ? -1.15 + Math.sin(time * 5 + i * 2) * 0.12 : -0.15;
        arm.rotation.z = (i ? 1 : -1) * 0.12;
      });
    },
  };
}

function watchingMan(): Monster {
  const group = new THREE.Group();
  const suit = lit(0x3d4250);
  const { head, blink } = eyeHead('#c98a1c');
  head.position.y = 2.24;
  const bow = [-1, 1].map((side) => {
    const wing = mesh(new THREE.ConeGeometry(0.07, 0.13, 4), lit(0x9c2f3a), side * 0.07, 1.78, 0.15);
    wing.rotation.z = (side * Math.PI) / 2;
    return wing;
  });
  group.add(
    mesh(new THREE.CylinderGeometry(0.21, 0.15, 0.85, 12), suit, 0, 1.4, 0),
    mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.2, 10), lit(0xe6e2d6), 0, 1.86, 0),
    mesh(new THREE.PlaneGeometry(0.12, 0.5), lit(0xe6e2d6), 0, 1.52, 0.205),
    ...bow,
    ...[-1, 1].flatMap((side) => {
      const arm = limb(suit, 1.05, 0.05, side * 0.24, 1.76);
      arm.rotation.z = side * 0.06;
      return [arm, limb(suit, 1, 0.065, side * 0.09, 1)];
    }),
    head,
  );
  return {
    group,
    eyes: 2.24,
    animate(time) {
      blink(time);
      head.position.y = 2.24 + Math.sin(time * 1.3) * 0.02;
    },
  };
}

function theUnknown(): Monster {
  const group = new THREE.Group();
  const flesh = lit(0x3a2b46);
  const body = mesh(new THREE.SphereGeometry(0.55, 32, 24), flesh, 0, 1.2, 0);
  const points = body.geometry.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)];
    const bump = 1 + Math.sin(x * 9) * Math.sin(y * 8 + 1) * Math.sin(z * 9 + 2) * 0.35;
    points.setXYZ(i, x * bump, y * bump * 1.15, z * bump);
  }
  body.geometry.computeVertexNormals();
  group.add(body);

  // Little eyes all over the front of it.
  const eyeMap = texture(paintEye('#b8d430'));
  const eyeMaterial = new THREE.MeshBasicMaterial({ map: eyeMap });
  const littleEyes = Array.from({ length: 11 }, (_, i) => {
    const [across, up] = [Math.sin(i * 2.4) * 1.1, Math.cos(i * 1.7) * 0.8];
    const eye = mesh(new THREE.SphereGeometry(0.05 + (i % 3) * 0.025, 14, 10), eyeMaterial);
    eye.position.set(Math.sin(across) * Math.cos(up) * 0.55, 1.2 + Math.sin(up) * 0.6, Math.cos(across) * Math.cos(up) * 0.55);
    eye.rotation.y = -Math.PI / 2;
    group.add(eye);
    return eye;
  });

  const legs = Array.from({ length: 8 }, (_, i) => {
    const hip = new THREE.Group();
    hip.position.y = 1.15;
    hip.rotation.y = ((i + 0.5) / 8) * Math.PI * 2;
    const thigh = mesh(new THREE.CylinderGeometry(0.035, 0.05, 1, 7), flesh, 0, 0.25, 0.75);
    thigh.rotation.x = 1.05;
    const shin = mesh(new THREE.CylinderGeometry(0.045, 0.008, 1.72, 7), flesh, 0, -0.33, 1.28);
    shin.rotation.x = -0.1;
    hip.add(thigh, shin);
    group.add(hip);
    return hip;
  });

  const face = snow(56, 40, true);
  const { head: eye, blink } = eyeHead('#c62f2f');
  const heads: Record<Brain, THREE.Group> = { statue: tvHead(face), hunter: grinHead(), watcher: eye };
  const order: Brain[] = ['statue', 'hunter', 'watcher'];
  const necks = order.map(() => mesh(new THREE.CylinderGeometry(0.05, 0.09, 1, 8), flesh));
  group.add(...order.map((brain) => heads[brain]), ...necks);
  const places = order.map(() => new THREE.Vector4(0, 1.6, 0, 0.6));
  const root = new THREE.Vector3(0, 1.5, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const reach = new THREE.Vector3();

  return {
    group,
    eyes: 2.3,
    animate(time, walking, brain) {
      face.tick(time);
      blink(time);
      body.scale.setScalar(1 + Math.sin(time * 2.2) * 0.03);
      littleEyes.forEach((one, i) => (one.rotation.z = Math.sin(time * 0.8 + i) * 0.4));
      legs.forEach((leg, i) => (leg.rotation.x = Math.sin(time * (walking ? 11 : 1.5) + i * 2.1) * (walking ? 0.13 : 0.03)));
      order.forEach((id, i) => {
        const up1 = id === brain;
        const side = up1 ? 0 : (i - order.indexOf(brain) + 3) % 3 === 1 ? 1 : -1;
        const sway = Math.sin(time * 1.4 + i * 2) * 0.05;
        const place = places[i]!;
        // The one in charge rises to the middle; the other two droop at its sides.
        place.lerp(new THREE.Vector4(side * 0.72 + sway, up1 ? 2.3 : 1.62, up1 ? 0.25 : 0.12, up1 ? 1.15 : 0.55), 0.06);
        heads[id].position.set(place.x, place.y, place.z);
        heads[id].scale.setScalar(place.w);
        heads[id].rotation.z = -side * 0.5 + sway * 2;
        reach.set(place.x, place.y, place.z - 0.1).sub(root);
        const neck = necks[i]!;
        neck.scale.y = reach.length();
        neck.position.copy(root).addScaledVector(reach, 0.5);
        neck.quaternion.setFromUnitVectors(up, reach.normalize());
      });
    },
  };
}

export const MONSTERS: Record<StoryId, () => Monster> = {
  static: staticMan,
  inside: manInside,
  watching: watchingMan,
  unknown: theUnknown,
};

export interface Thing {
  readonly group: THREE.Group;
  readonly glow: number;
  animate(time: number): void;
  /** What it does when it is found: go dark, or go. */
  found(): void;
}

/** A television to switch off, a key, a piece of a portrait, or a machine to shut down. */
export function makeThing(id: StoryId): Thing {
  const group = new THREE.Group();
  if (id === 'static' || id === 'unknown') {
    const screen = id === 'static' ? snow(28, 20) : null;
    const face = screen ? glowing(screen.map) : new THREE.MeshBasicMaterial({ color: 0xff5a2a });
    const shell = lit(id === 'static' ? 0x8a4b2f : 0x6d747a);
    const size = id === 'static' ? ([0.9, 0.7, 0.6] as const) : ([0.8, 1.3, 0.6] as const);
    const y = id === 'static' ? 0.95 : 0.65;
    group.add(mesh(new THREE.BoxGeometry(...size), shell, 0, y, 0));
    if (id === 'static') group.add(mesh(new THREE.BoxGeometry(0.7, 0.6, 0.5), lit(0x3c2a20), 0, 0.3, 0));
    // A face on each side, so it can be seen from any way in.
    for (let side = 0; side < 4; side++) {
      const wide = side % 2 ? size[2] : size[0];
      const deep = side % 2 ? size[0] : size[2];
      const panel = mesh(new THREE.PlaneGeometry(wide * 0.78, size[1] * (screen ? 0.7 : 0.28)), face);
      panel.position.set(0, screen ? y : 1, deep / 2 + 0.01).applyAxisAngle(new THREE.Vector3(0, 1, 0), (side * Math.PI) / 2);
      panel.rotation.y = (side * Math.PI) / 2;
      group.add(panel);
    }
    return {
      group,
      glow: screen ? 0x9fd0ff : 0xff6a30,
      animate: (time) => screen?.tick(time),
      found: () => face.color.set(0x0c0f12),
    };
  }
  const thing = new THREE.Group();
  thing.position.y = 1.15;
  if (id === 'inside') {
    const gold = new THREE.MeshLambertMaterial({ color: 0xffc93c, emissive: 0x8a5a00 });
    thing.add(
      mesh(new THREE.TorusGeometry(0.11, 0.032, 10, 22), gold, 0, 0.17, 0),
      mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.36, 10), gold, 0, -0.11, 0),
      mesh(new THREE.BoxGeometry(0.11, 0.035, 0.035), gold, 0.06, -0.2, 0),
      mesh(new THREE.BoxGeometry(0.08, 0.035, 0.035), gold, 0.05, -0.27, 0),
    );
  } else {
    const eye = texture(
      paint(96, 96, (ctx) => {
        ctx.fillStyle = '#e8d9b0';
        ctx.beginPath();
        for (const [x, y] of [[6, 10], [40, 4], [90, 14], [84, 50], [92, 88], [44, 80], [10, 92], [16, 48]] as const) ctx.lineTo(x, y);
        ctx.fill();
        ctx.drawImage(paintEye('#c98a1c'), 170, 50, 172, 156, 20, 22, 56, 50);
      }),
    );
    thing.add(mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: eye, alphaTest: 0.5, side: THREE.DoubleSide })));
  }
  group.add(thing);
  return {
    group,
    glow: 0xffd36a,
    animate(time) {
      thing.rotation.y = time * 1.6;
      thing.position.y = 1.15 + Math.sin(time * 2) * 0.07;
    },
    found: () => (group.visible = false),
  };
}
