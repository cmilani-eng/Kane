/**
 * Horror Hub — the shapes the monsters are made of, and their three heads: the screen, the
 * hunter's skull and the eye. The last monster wears all three, so each is made to stand alone.
 * A head sits on its own middle and faces +z.
 *
 * Called by: ./horrorCast.ts, ./horrorWorld.ts
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint, paintEye, paintGlow, paintHide, paintSignal, paintStatic } from './horrorArt';

export interface Head {
  readonly group: THREE.Group;
  /** `rage` 0..1 opens whatever there is to open. */
  animate(time: number, rage: number): void;
}

export const lit = (color: number): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color });
export const glowing = (map: THREE.Texture): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ map });
const BLACK = 0x020103;
const UP = new THREE.Vector3(0, 1, 0);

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

/** Skin or old cloth: creased, and `wet` 0..1 enough to shine where the torch catches it. */
export function hide(color: number, wet: number): THREE.MeshPhongMaterial {
  const map = texture(paintHide());
  return new THREE.MeshPhongMaterial({
    color,
    map,
    bumpMap: map,
    bumpScale: 1.4,
    specular: new THREE.Color(wet, wet, wet).multiplyScalar(0.4),
    shininess: 12 + wet * 60,
    side: THREE.DoubleSide,
  });
}

/** A light in the dark that fog does not hide, so his eyes are the first thing you see of him. */
export function shine(color: number, size: number, x: number, y: number, z: number): THREE.Sprite {
  const made = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture(paintGlow()), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  made.position.set(x, y, z);
  made.scale.setScalar(size);
  return made;
}

const point = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** A tapering bone between two points. */
function bone(from: THREE.Vector3, to: THREE.Vector3, thick: number, thin: number): THREE.BufferGeometry {
  const along = to.clone().sub(from);
  const made = new THREE.CylinderGeometry(thin, thick, along.length(), 6);
  made.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, along.normalize()));
  return made.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
}

/** A hand hanging from its wrist, palm to the back, with fingers far too long. */
export function hand(material: THREE.Material, size: number): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [new THREE.SphereGeometry(0.05, 10, 8).scale(1, 1.35, 0.5).translate(0, -0.05, 0)];
  for (let i = 0; i < 4; i++) {
    const out = i - 1.5;
    const long = 1 - Math.abs(i - 1.3) * 0.13;
    const root = point(out * 0.026, -0.09, 0);
    const knuckle = point(out * 0.05, -0.09 - 0.13 * long, 0.045);
    const joint = point(out * 0.062, -0.09 - 0.25 * long, 0.03);
    const tip = point(out * 0.06, -0.09 - 0.38 * long, -0.05);
    parts.push(bone(root, knuckle, 0.013, 0.011), bone(knuckle, joint, 0.013, 0.009), bone(joint, tip, 0.01, 0.0015));
  }
  const thumb = [point(0.04, -0.03, 0), point(0.1, -0.11, 0.01), point(0.1, -0.24, -0.05)] as const;
  parts.push(bone(thumb[0], thumb[1], 0.014, 0.011), bone(thumb[1], thumb[2], 0.012, 0.0015));
  const made = mesh(mergeGeometries(parts), material);
  made.scale.setScalar(size);
  return made;
}

export interface Limb {
  readonly top: THREE.Group;
  readonly mid: THREE.Group;
  readonly end: THREE.Group;
}

/** Two bones hanging from a joint: turn `top` for the shoulder or hip, `mid` for the elbow or knee. */
export function limb(material: THREE.Material, upper: number, lower: number, radius: number, x: number, y: number, z = 0): Limb {
  const [top, mid, end] = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
  top.position.set(x, y, z);
  mid.position.y = -upper;
  end.position.y = -lower;
  top.add(
    mesh(new THREE.SphereGeometry(radius * 1.15, 10, 8), material),
    mesh(new THREE.CylinderGeometry(radius, radius * 0.62, upper, 9), material, 0, -upper / 2, 0),
    mid,
  );
  mid.add(
    mesh(new THREE.SphereGeometry(radius * 0.78, 9, 7), material),
    mesh(new THREE.CylinderGeometry(radius * 0.66, radius * 0.42, lower, 9), material, 0, -lower / 2, 0),
    end,
  );
  return { top, mid, end };
}

/** A neck like a string of bones, which can stretch from any point to any other. */
export function neck(material: THREE.Material, thick: number): { bones: THREE.InstancedMesh; reach(from: THREE.Vector3, to: THREE.Vector3): void } {
  const COUNT = 11;
  const bones = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 7), material, COUNT);
  bones.frustumCulled = false;
  const spot = new THREE.Object3D();
  return {
    bones,
    reach(from, to) {
      const long = from.distanceTo(to);
      for (let i = 0; i < COUNT; i++) {
        const k = i / (COUNT - 1);
        spot.position.lerpVectors(from, to, k);
        // It rises before it reaches forward.
        spot.position.y += Math.sin(k * Math.PI) * 0.16 * long;
        spot.scale.set(thick * (1.15 - k * 0.3), Math.max(0.03, (long / COUNT) * 0.62), thick * (1.3 - k * 0.3));
        spot.updateMatrix();
        bones.setMatrixAt(i, spot.matrix);
      }
      bones.instanceMatrix.needsUpdate = true;
    },
  };
}

type Hollow = readonly [x: number, y: number, z: number, size: number, deep: number];
type Paint = (p: THREE.Vector3) => number;

/** Presses hollows into a ball and darkens them, so it becomes a face. Each is a direction, a width and a depth; a depth below 0 is a lump. */
function carve(ball: THREE.BufferGeometry, hollows: readonly Hollow[], colour: Paint = () => 0xffffff): THREE.BufferGeometry {
  const at = ball.getAttribute('position');
  const shade = new Float32Array(at.count * 3);
  const [p, middle, tint] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i);
    let dent = 0;
    for (const [x, y, z, size, deep] of hollows) dent += deep * Math.exp(-p.distanceToSquared(middle.set(x, y, z).normalize()) / (size * size));
    tint.set(colour(p)).multiplyScalar(THREE.MathUtils.clamp(1 - dent * 3.4, 0.03, 1)).toArray(shade, i * 3);
    p.multiplyScalar(1 - dent);
    // Narrower towards the jaw.
    if (p.y < 0) p.x *= 1 + p.y * 0.42;
    at.setXYZ(i, p.x, p.y, p.z);
  }
  ball.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  ball.computeVertexNormals();
  return ball;
}

/** A row of crooked teeth round the front of a mouth, pointing up (1) or down (-1). `smile` lifts the corners. */
function teeth(count: number, spread: number, wide: number, deep: number, long: number, up: 1 | -1, smile: number): THREE.BufferGeometry {
  return mergeGeometries(
    Array.from({ length: count }, (_, i) => {
      const k = (i / (count - 1)) * 2 - 1;
      const tall = long * (0.6 + Math.abs(Math.sin(i * 7.3)) * 0.55) * (1 - k * k * 0.3);
      const tooth = new THREE.ConeGeometry(0.0115, tall, 5);
      if (up < 0) tooth.rotateX(Math.PI);
      tooth.rotateZ(Math.sin(i * 3.1) * 0.16);
      return tooth.translate(Math.sin(k * spread) * wide, (up * tall) / 2 + smile * k * k, Math.cos(k * spread) * deep);
    }),
  );
}

/** A small picture that is painted again and again, slowly enough to be safe to look at. */
export function moving(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): { map: THREE.CanvasTexture; tick(time: number): void } {
  const canvas = paint(w, h, draw);
  const map = texture(canvas);
  let last = 0;
  return {
    map,
    tick(time) {
      if (Math.abs(time - last) < 0.09) return;
      last = time;
      draw(canvas.getContext('2d')!);
      map.needsUpdate = true;
    },
  };
}

/** An old television with a face pressed up against the inside of the glass. */
export function screenHead(): Head {
  const group = new THREE.Group();
  let mood = 0;
  const face = moving(192, 144, (ctx) => paintSignal(ctx, 192, 144, mood));
  const shell = hide(0x2c2622, 0.25);
  const metal = lit(0x4d5156);
  group.add(
    mesh(new THREE.BoxGeometry(0.78, 0.62, 0.34), shell),
    mesh(new THREE.BoxGeometry(0.5, 0.42, 0.3), shell, 0, 0, -0.24),
    mesh(new THREE.BoxGeometry(0.7, 0.54, 0.02), lit(0x060708), 0, 0, 0.172),
    mesh(new THREE.PlaneGeometry(0.64, 0.48), glowing(face.map), 0, 0, 0.186),
  );
  // Aerials snapped and bent like broken horns.
  for (const side of [-1, 1]) {
    const elbow = point(side * 0.2, 0.44, -0.04);
    group.add(
      mesh(bone(point(side * 0.08, 0.3, 0), elbow, 0.011, 0.009), metal),
      mesh(bone(elbow, point(side * (side > 0 ? 0.42 : 0.3), side > 0 ? 0.37 : 0.53, 0.05), 0.009, 0.004), metal),
    );
  }
  return {
    group,
    animate(time, rage) {
      mood = rage;
      face.tick(time);
    },
  };
}

const FACE_HOLLOWS: readonly Hollow[] = [
  [-0.4, 0.13, 0.9, 0.25, 0.3], // eyes
  [0.4, 0.13, 0.9, 0.25, 0.3],
  [0, -0.16, 1, 0.13, 0.17], // where a nose should be
  [-0.75, -0.3, 0.62, 0.27, 0.17], // cheeks
  [0.75, -0.3, 0.62, 0.27, 0.17],
  [-0.95, 0.35, 0.25, 0.3, 0.1], // temples
  [0.95, 0.35, 0.25, 0.3, 0.1],
  [-0.36, 0.42, 0.88, 0.17, -0.07], // brow
  [0.36, 0.42, 0.88, 0.17, -0.07],
];

/** A clown's greasepaint: blue points over the eyes and a red mouth that goes up past the cheekbones. */
const greasepaint: Paint = ({ x, y, z }) => {
  if (z < 0.1) return 0xffffff;
  if (Math.abs(Math.abs(x) - 0.4) / 0.17 + Math.abs(y - 0.24) / 0.52 < 1) return 0x16243f;
  const lip = -0.46 + Math.abs(x) ** 2 * 0.75;
  return y < lip + 0.13 && Math.abs(x) < 0.86 ? 0x8c0f12 : 0xffffff;
};

/** The hunter's hat, pulled out of shape. */
function hat(): THREE.Object3D[] {
  const cloth = hide(0x17151a, 0.1);
  const brim = new THREE.CylinderGeometry(0.33, 0.345, 0.016, 40, 4);
  const edge = brim.getAttribute('position');
  for (let i = 0; i < edge.count; i++) {
    const [x, z] = [edge.getX(i), edge.getZ(i)];
    edge.setY(i, edge.getY(i) - x * x * 0.6 + Math.sin(x * 11 + z * 7) * 0.012);
  }
  brim.computeVertexNormals();
  return [mesh(brim, cloth, 0, 0.17, -0.01), mesh(new THREE.CylinderGeometry(0.165, 0.2, 0.3, 24), cloth, 0.012, 0.32, -0.02)];
}

/** What is left of a clown's hair, his nose, and a party hat. */
function clownHair(): THREE.Object3D[] {
  const curls = [-1, 1].flatMap((side) =>
    Array.from({ length: 24 }, (_, i) => {
      const a = i * 2.4;
      const out = 0.02 + (i / 24) * 0.1;
      return new THREE.SphereGeometry(0.036 + (i % 4) * 0.008, 7, 5).translate(side * (0.2 + (i % 5) * 0.018), 0.06 + Math.sin(a) * out * 1.2, -0.03 + Math.cos(a) * out);
    }),
  );
  const cone = mesh(new THREE.ConeGeometry(0.075, 0.19, 18), lit(0x2f6f8f), 0.06, 0.32, 0.02);
  cone.rotation.z = -0.35;
  const nose = mesh(new THREE.SphereGeometry(0.04, 18, 14), new THREE.MeshPhongMaterial({ color: 0xa3161a, specular: 0xffffff, shininess: 90 }), 0, -0.035, 0.205);
  return [mesh(mergeGeometries(curls), hide(0x7c2412, 0.1)), cone, nose];
}

/** A starved face, a smile that goes too far round, and a jaw that drops too far. The clown is the same man in paint. */
export function skullHead(clown = false): Head {
  const group = new THREE.Group();
  const paintOn: Paint = clown ? greasepaint : () => 0xffffff;
  const skin = hide(clown ? 0xd8d2c6 : 0xa79f92, 0.22);
  skin.vertexColors = true;
  const enamel = new THREE.MeshPhongMaterial({ color: 0xb8a878, specular: 0x777777, shininess: 60 });

  // The seam of the ball goes to the back before the face is pressed in.
  const ball = new THREE.SphereGeometry(1, 96, 64, 0, Math.PI * 2, 0, Math.PI * 0.67).rotateY(-Math.PI / 2);
  const skull = mesh(carve(ball, FACE_HOLLOWS, paintOn), skin);
  skull.scale.set(0.168, 0.255, 0.198);
  const gullet = mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: BLACK }));
  const jaw = new THREE.Group();
  const bowl = new THREE.SphereGeometry(1, 48, 16, 0, Math.PI * 2, Math.PI * 0.68, Math.PI * 0.32).rotateY(-Math.PI / 2);
  const chin = mesh(carve(bowl, [], clown ? ({ y, z }) => (y > -0.8 && z > 0 ? 0x8c0f12 : 0xffffff) : undefined), skin, 0, -0.02, 0);
  chin.scale.set(0.155, 0.285, 0.18);
  jaw.add(chin, mesh(teeth(17, 1.25, 0.121, 0.152, 0.052, 1, 0.03), enamel, 0, -0.185, 0));
  const eyes = [-1, 1].map((side) => shine(clown ? 0xb08a30 : 0x8f8c7c, 0.05, side * 0.063, 0.036, 0.16));
  // A clown's eyes are seen in a good light, so they are whole.
  const [size, white] = clown ? [0.027, 0xcfc49a] : [0.0075, 0xffffff];
  const sparks = [-1, 1].flatMap((side) => [
    mesh(new THREE.SphereGeometry(size, 14, 10), new THREE.MeshBasicMaterial({ color: white, fog: clown }), side * 0.063, 0.036, 0.147),
    ...(clown ? [mesh(new THREE.SphereGeometry(0.0085, 8, 6), new THREE.MeshBasicMaterial({ color: 0x000000 }), side * 0.061, 0.036, 0.171)] : []),
  ]);
  group.add(skull, gullet, jaw, mesh(teeth(19, 1.3, 0.131, 0.163, 0.056, -1, 0.034), enamel, 0, -0.118, 0), ...eyes, ...sparks, ...(clown ? clownHair() : hat()));
  return {
    group,
    animate(time, rage) {
      // Never quite still, even when it is closed.
      const open = Math.max(rage, 0.06 + Math.sin(time * 1.7) * 0.03);
      jaw.position.y = -open * 0.14;
      jaw.rotation.x = open * 0.16;
      gullet.position.set(0, -0.15 - open * 0.085, 0.035);
      gullet.scale.set(0.112, 0.055 + open * 0.1, 0.112);
      for (const eye of eyes) eye.scale.setScalar((clown ? 0 : 0.055) + rage * 0.02);
    },
  };
}

/** One huge sore eye. Stare at it and the pupil opens, and there are teeth round the inside. */
export function eyeHead(iris: string): Head {
  const R = 0.33;
  const group = new THREE.Group();
  const bare = paintEye(iris, 0);
  let wide = 8;
  const eye = moving(512, 256, (ctx) => {
    ctx.drawImage(bare, 0, 0);
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(256, 128, wide, 0, Math.PI * 2);
    ctx.fill();
  });
  const ball = mesh(new THREE.SphereGeometry(R, 48, 32), new THREE.MeshPhongMaterial({ map: eye.map, specular: 0x5a5a5a, shininess: 160, emissive: 0x14110c }));
  // A sphere's picture is centred on +x: turn it to the front.
  ball.rotation.y = -Math.PI / 2;

  const flesh = hide(0x57424a, 0.45);
  const lash = new THREE.MeshBasicMaterial({ color: 0x050305 });
  const lids = ([1, -1] as const).map((side) => {
    const lid = new THREE.Group();
    const skin = new THREE.SphereGeometry(R * 1.06, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2);
    // Folds that run round the lid, heavier at its edge.
    const at = skin.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const k = at.getY(i) / R;
      const fold = 1 + Math.sin(k * 26 + at.getX(i) * 9) * 0.016 + Math.exp(-k * 14) * 0.05;
      at.setXYZ(i, at.getX(i) * fold, at.getY(i) * fold, at.getZ(i) * fold);
    }
    skin.computeVertexNormals();
    const hairs = Array.from({ length: 23 }, (_, i) => {
      const a = (i / 22 - 0.5) * 2.3;
      const from = point(Math.sin(a) * R * 1.1, 0, Math.cos(a) * R * 1.1);
      const to = point(Math.sin(a * 1.12) * R * 1.42, 0.05 + Math.sin(i * 4) * 0.03, Math.cos(a) * R * 1.38);
      return bone(from, to, 0.006, 0.0008);
    });
    lid.add(mesh(skin, flesh), mesh(mergeGeometries(hairs), lash));
    if (side < 0) lid.rotation.z = Math.PI;
    group.add(lid);
    return lid;
  });

  const fangs = mergeGeometries(
    Array.from({ length: 22 }, (_, i) => {
      const a = (i / 22) * Math.PI * 2;
      const [from, to] = [0.62, 0.62 - 0.3 - Math.abs(Math.sin(i * 5.1)) * 0.14];
      const on = (turn: number, r: number) => point(Math.cos(a) * Math.sin(turn) * r, Math.sin(a) * Math.sin(turn) * r, Math.cos(turn) * r);
      return bone(on(from, R * 0.99), on(to, R * 1.1), 0.017, 0.001);
    }),
  );
  const maw = mesh(fangs, new THREE.MeshPhongMaterial({ color: 0xc4b27c, specular: 0x999999, shininess: 70 }));
  group.add(ball, maw);

  return {
    group,
    animate(time, rage) {
      wide = 8 + rage * 46 + (rage > 0.02 ? Math.sin(time * 9) * 1.5 : 0);
      eye.tick(time);
      // The teeth come up out of the edge of the pupil in the second half of a stare.
      const out = THREE.MathUtils.smoothstep(rage, 0.45, 0.95);
      maw.visible = out > 0.01;
      maw.scale.set(1, 1, 0.8 + out * 0.2);
      const shut = Math.max(0, 1 - Math.abs((time % 6.1) - 5.8) / 0.16) * (1 - rage);
      const gape = 0.52 + rage * 0.42 + Math.sin(time * 0.7) * 0.03;
      lids[0]!.rotation.x = THREE.MathUtils.lerp(-gape, 0.05, shut);
      lids[1]!.rotation.x = THREE.MathUtils.lerp(gape + 0.06, 0, shut);
    },
  };
}

/** Plain snow, for a screen with nobody in it. */
export const snow = (w: number, h: number): ReturnType<typeof moving> => moving(w, h, (ctx) => paintStatic(ctx, w, h));
