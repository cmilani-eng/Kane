/**
 * Horror Hub — what real things are built from: surfaces that were painted by
 * scripts/paintRooms.py, boxes with worn edges, rods, rings and turned shapes. Everything of one
 * stuff becomes one mesh, so a room full of furniture is only a few things to draw.
 *
 * Called by: ./horrorRooms.ts, ./horrorProps.ts, ./horrorCast.ts, ./horrorFactory.ts, ./horrorUnknown.ts, ./horrorCorridor.ts, ./horrorWorld.ts
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CELL } from './horrorRules';
import clothUrl from './things/cloth.webp';
import clothBumpsUrl from './things/cloth-bumps.webp';
import enamelUrl from './things/enamel.webp';
import enamelBumpsUrl from './things/enamel-bumps.webp';
import plasterUrl from './things/plaster.webp';
import plasterBumpsUrl from './things/plaster-bumps.webp';
import woodUrl from './things/wood.webp';
import woodBumpsUrl from './things/wood-bumps.webp';

/** A surface from two pictures: its colours, and its bumps with how rough it is in their blue. Until they are here it is only dark. */
export function surface(colours: string, bumps: string, more: THREE.MeshPhysicalMaterialParameters = {}): { material: THREE.MeshPhysicalMaterial; ready: Promise<void> } {
  const material = new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 0, ...more });
  const color = material.color.clone();
  material.color.multiplyScalar(0.12);
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness;
         #ifdef USE_NORMALMAP_TANGENTSPACE
           roughnessFactor *= texture2D(normalMap, vNormalMapUv).b;
         #endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
           vec3 mapN = vec3(texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0, 0.0);
           mapN.z = sqrt(max(0.0, 1.0 - dot(mapN.xy, mapN.xy)));
           mapN.xy *= normalScale;
           normal = normalize(tbn * mapN);
         #endif`,
      );
  };
  const load = new THREE.TextureLoader();
  const ready = Promise.all([load.loadAsync(colours), load.loadAsync(bumps)]).then(([map, normalMap]) => {
    map.colorSpace = THREE.SRGBColorSpace;
    for (const one of [map, normalMap]) {
      one.wrapS = one.wrapT = THREE.RepeatWrapping;
      one.anisotropy = 8;
    }
    material.color.copy(color);
    Object.assign(material, { map, normalMap, needsUpdate: true });
  });
  return { material, ready };
}

export async function real(...surfaceOf: Parameters<typeof surface>): Promise<THREE.MeshPhysicalMaterial> {
  const { material, ready } = surface(...surfaceOf);
  await ready;
  return material;
}

/** The pictures of a sculpted body are the other way up. */
export function downwards({ map, normalMap }: THREE.MeshPhysicalMaterial): void {
  for (const one of [map!, normalMap!]) {
    one.flipY = false;
    one.needsUpdate = true;
  }
}

/** How much of a thing one picture covers, in m, and how much paler than a thing's own colour the picture is. */
const PICTURED = { wood: [1, 2.6], cloth: [0.6, 2.1], enamel: [1, 1.9], plaster: [3, 2.4] } as const;
const isPictured = (stuff: Stuff): stuff is keyof typeof PICTURED => stuff in PICTURED;

export type Stuff = keyof typeof PICTURED | 'metal' | 'dull' | 'gloss' | 'glass' | 'glow' | 'screen';

export interface Kit {
  readonly stuff: Readonly<Record<Stuff, THREE.Material>>;
  readonly ready: Promise<unknown>;
}

/** `clean` leaves out the pictures, and with them the years: everything is as bright as a toy. */
export function makeKit(clean = false): Kit {
  const toy = (): ReturnType<typeof surface> => ({ material: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(2.4, 2.4, 2.4), vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }), ready: Promise.resolve() });
  const pictured = clean ? { wood: toy(), cloth: toy(), enamel: toy(), plaster: toy() } : {
    wood: surface(woodUrl, woodBumpsUrl, { vertexColors: true }),
    cloth: surface(clothUrl, clothBumpsUrl, { vertexColors: true, side: THREE.DoubleSide }),
    enamel: surface(enamelUrl, enamelBumpsUrl, { vertexColors: true, clearcoat: 0.25, clearcoatRoughness: 0.3 }),
    plaster: surface(plasterUrl, plasterBumpsUrl, { vertexColors: true }),
  };
  return {
    stuff: {
      wood: pictured.wood.material,
      cloth: pictured.cloth.material,
      enamel: pictured.enamel.material,
      plaster: pictured.plaster.material,
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.9, roughness: 0.36 }),
      dull: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide }),
      gloss: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }),
      glass: new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: true, opacity: 0.2, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide, depthWrite: false }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
      // Whoever has a picture to show puts it on this one.
      screen: new THREE.MeshBasicMaterial({ color: 0x05070a }),
    },
    ready: Promise.all(Object.values(pictured).map((one) => one.ready)),
  };
}

const scaled = (geometry: THREE.BufferGeometry, across: number, up: number): THREE.BufferGeometry => {
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * across, uv.getY(i) * up);
  return geometry;
};

/** A box whose edges are worn round, with its picture's grain along each side's longer way. */
export function chunk(w: number, h: number, d: number, edge = 0.009): THREE.BufferGeometry {
  const size = [w, h, d];
  const r = Math.min(edge, Math.min(w, h, d) * 0.3);
  const [position, normal, uv, index]: number[][] = [[], [], [], []];
  // Each of the 8 corners is three points, one on every side that meets there.
  const at = (signs: readonly number[], axis: number): number => signs.reduce((sum, sign, i) => sum + (sign > 0 ? 1 << i : 0), 0) * 3 + axis;
  for (let corner = 0; corner < 8; corner++) {
    const signs = [0, 1, 2].map((i) => (corner & (1 << i) ? 1 : -1));
    for (let axis = 0; axis < 3; axis++) {
      const p = signs.map((sign, i) => sign * (size[i]! / 2 - (i === axis ? 0 : r)));
      const [b, c] = [0, 1, 2].filter((i) => i !== axis).sort((i, j) => size[i]! - size[j]!) as [number, number];
      position!.push(...p);
      normal!.push(...signs.map((sign, i) => (i === axis ? sign : 0)));
      uv!.push(p[b]!, p[c]!);
    }
  }
  const [a, b, c, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const face = (...points: number[]): void => {
    for (let i = 2; i < points.length; i++) {
      const [x, y, z] = [points[0]!, points[i - 1]!, points[i]!];
      a.fromArray(position!, x * 3);
      const turned = b.fromArray(position!, y * 3).sub(a).cross(c.fromArray(position!, z * 3).sub(a)).dot(n.fromArray(position!, x * 3).add(c.fromArray(position!, y * 3)).add(c.fromArray(position!, z * 3)));
      index!.push(...(turned > 0 ? [x, y, z] : [x, z, y]));
    }
  };
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3;
    const corner = (s: number, su: number, sv: number): number[] => [0, 1, 2].map((i) => (i === axis ? s : i === u ? su : sv));
    for (const s of [-1, 1]) {
      face(at(corner(s, -1, -1), axis), at(corner(s, 1, -1), axis), at(corner(s, 1, 1), axis), at(corner(s, -1, 1), axis));
      for (const t of [-1, 1]) face(at(corner(s, t, -1), axis), at(corner(s, t, 1), axis), at(corner(s, t, 1), u), at(corner(s, t, -1), u));
    }
  }
  for (let corner = 0; corner < 8; corner++) face(corner * 3, corner * 3 + 1, corner * 3 + 2);
  const made = new THREE.BufferGeometry();
  made.setAttribute('position', new THREE.Float32BufferAttribute(position!, 3));
  made.setAttribute('normal', new THREE.Float32BufferAttribute(normal!, 3));
  made.setAttribute('uv', new THREE.Float32BufferAttribute(uv!, 2));
  return made.setIndex(index!);
}

/** A rod along y, as thick as `r` below and `top` above. */
export const rod = (r: number, long: number, sides = 14, top = r, open = false): THREE.BufferGeometry =>
  scaled(new THREE.CylinderGeometry(top, r, long, sides, 1, open), 6.28 * Math.max(r, top), long);
export const orb = (r: number, across = 18, up = 12): THREE.BufferGeometry => scaled(new THREE.SphereGeometry(r, across, up), 6.28 * r, 3.14 * r);
export const ring = (r: number, thick: number, around = 24, sides = 8, arc = Math.PI * 2): THREE.BufferGeometry => scaled(new THREE.TorusGeometry(r, thick, sides, around, arc), arc * r, 6.28 * thick);
/** Turned on a lathe: [how wide, how high] from the bottom up. */
export function spun(outline: readonly (readonly [number, number])[], sides = 24, smooth = 0): THREE.BufferGeometry {
  let points = outline.map(([r, y]) => new THREE.Vector2(r, y));
  if (smooth) points = new THREE.SplineCurve(points).getPoints(smooth);
  const [low, high] = [points[0]!.y, points.at(-1)!.y];
  return scaled(new THREE.LatheGeometry(points, sides), 6.28 * Math.max(...points.map((p) => p.x)), Math.abs(high - low) + 0.1);
}
/** A wire or a pipe through these points. */
export function wire(points: readonly (readonly [number, number, number])[], r: number, steps = 16, sides = 6): THREE.BufferGeometry {
  const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return scaled(new THREE.TubeGeometry(path, steps, r, sides), path.getLength(), 6.28 * r);
}
/** A sheet that hangs or lies as `lie` says, for each place 0..1 across and up it. */
export function sheet(across: number, up: number, lie: (u: number, v: number) => readonly [number, number, number], wide = 1, high = 1): THREE.BufferGeometry {
  const made = new THREE.PlaneGeometry(1, 1, across, up);
  const at = made.getAttribute('position');
  for (let i = 0; i < at.count; i++) at.setXYZ(i, ...lie(at.getX(i) + 0.5, at.getY(i) + 0.5));
  made.computeVertexNormals();
  return scaled(made, wide, high);
}

/** Many flat squares in one: each has a middle, the two ways along it, its part of the picture, and half its size. */
export function quads(): { put(middle: number[], right: number[], up: number[], uv: [number, number, number, number], turn?: number, wide?: number, tall?: number): void; done(): THREE.BufferGeometry } {
  const [position, normal, uvs, index]: number[][] = [[], [], [], []];
  return {
    put([x, y, z], [rx, ry, rz], [ux, uy, uz], [u0, v0, u1, v1], turn = 0, wide = CELL / 2, tall = CELL / 2) {
      const first = position!.length / 3;
      const corners = [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]] as const;
      corners.forEach(([a, b], i) => {
        const [, , u, v] = corners[(i + turn) % 4]!;
        position!.push(x! + rx! * a * wide + ux! * b * tall, y! + ry! * a * wide + uy! * b * tall, z! + rz! * a * wide + uz! * b * tall);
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
}

export interface Pieces {
  /** Everything after this is placed from here. */
  from(x: number, y: number, z: number, turn?: number, size?: number): void;
  /** Adds a shape with its middle at x, y, z, turned about x, y and z. */
  put(stuff: Stuff, color: number, geometry: THREE.BufferGeometry, x?: number, y?: number, z?: number, rx?: number, ry?: number, rz?: number): void;
  /** Adds a box that stands on `y`. */
  box(stuff: Stuff, color: number, w: number, h: number, d: number, x: number, y: number, z: number, turn?: number): void;
  /** One mesh for each stuff there is, in each part of the building. */
  done(): THREE.Group;
}

/** Things this far apart, in m, are not one mesh: what is out of sight need not be drawn. */
const REGION = 12;

/** `seed` picks which part of the pictures each piece shows. */
export function pieces({ stuff }: Kit, seed = 7): Pieces {
  const lists = new Map<string, { kind: Stuff; list: THREE.BufferGeometry[] }>();
  const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const base = new THREE.Matrix4();
  const spot = new THREE.Object3D();
  const tone = new THREE.Color();
  const made: Pieces = {
    from(x, y, z, turn = 0, size = 1) {
      base.makeRotationY(turn).scale(spot.scale.setScalar(size)).setPosition(x, y, z);
      spot.scale.setScalar(1);
    },
    put(kind, color, geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
      const count = geometry.getAttribute('position').count;
      tone.set(color);
      if (isPictured(kind)) {
        const [covers, pale] = PICTURED[kind];
        const uv = geometry.getAttribute('uv');
        const [u, v] = [random(), random()];
        for (let i = 0; i < count; i++) uv.setXY(i, uv.getX(i) / covers + u, uv.getY(i) / covers + v);
        // No two boards are quite the same colour.
        tone.multiplyScalar(pale * (0.88 + 0.24 * random()));
      }
      const colours = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) tone.toArray(colours, i * 3);
      geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
      spot.position.set(x, y, z);
      spot.rotation.set(rx, ry, rz);
      spot.updateMatrix();
      if (!geometry.index) geometry.setIndex(Array.from({ length: count }, (_, i) => i));
      const at = geometry.applyMatrix4(spot.matrix).applyMatrix4(base).getAttribute('position');
      const key = `${kind} ${Math.round(at.getX(0) / REGION)} ${Math.round(at.getZ(0) / REGION)}`;
      if (!lists.has(key)) lists.set(key, { kind, list: [] });
      lists.get(key)!.list.push(geometry);
    },
    box(kind, color, w, h, d, x, y, z, turn = 0) {
      made.put(kind, color, chunk(w, h, d), x, y + h / 2, z, 0, turn);
    },
    done() {
      const group = new THREE.Group();
      for (const { kind, list } of lists.values()) {
        const one = new THREE.Mesh(mergeGeometries(list), stuff[kind]);
        for (const part of list) part.dispose();
        one.castShadow = one.receiveShadow = !['glass', 'glow', 'screen'].includes(kind);
        group.add(one);
      }
      return group;
    },
  };
  return made;
}
