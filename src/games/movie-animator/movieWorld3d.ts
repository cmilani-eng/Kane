/**
 * Movie Animator — Three.js stage for 3D mode: body-type characters, props and scenes.
 *
 * Called by: MovieAnimatorScene.ts
 */
import * as THREE from 'three';
import type { ActorSample, BodyType, ObjectKind, PoseId, SceneId } from './movieRules';
import { sceneColors } from './movieArt';

export interface MovieWorld3d {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  setSize(width: number, height: number): void;
  setBackdrop(sceneId: SceneId): void;
  syncActors(samples: readonly ActorSample[], selectedId: string | null): void;
  /** Pick the nearest actor under a normalised stage point (0..1), or null. */
  pickAt(nx: number, ny: number): string | null;
  render(): void;
  dispose(): void;
}

type PropGroup = THREE.Group & { userData: { actorId: string; kind: string; variant: string } };

function bodyScale(type: BodyType): { torsoW: number; torsoH: number; torsoD: number; limb: number } {
  switch (type) {
    case 'strong':
      return { torsoW: 0.95, torsoH: 1.05, torsoD: 0.55, limb: 1.05 };
    case 'fat':
      return { torsoW: 1.25, torsoH: 0.9, torsoD: 0.85, limb: 0.95 };
    case 'skinny':
      return { torsoW: 0.55, torsoH: 1.15, torsoD: 0.35, limb: 0.85 };
    case 'normal':
    default:
      return { torsoW: 0.75, torsoH: 1, torsoD: 0.45, limb: 1 };
  }
}

const BODY_COLOR: Record<BodyType, number> = {
  strong: 0xe07a3a,
  fat: 0xf0ac1c,
  normal: 0x6cc9ff,
  skinny: 0xc59bff,
};

function makeCharacter(type: BodyType): THREE.Group {
  const group = new THREE.Group();
  const s = bodyScale(type);
  const mat = new THREE.MeshStandardMaterial({ color: BODY_COLOR[type], roughness: 0.55, metalness: 0.08 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a3344, roughness: 0.7 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(s.torsoW, s.torsoH, s.torsoD), mat);
  torso.position.y = 1.15;
  torso.castShadow = true;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), mat);
  head.position.y = 1.15 + s.torsoH * 0.5 + 0.32;
  head.castShadow = true;
  group.add(head);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1a2233 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), eyeMat);
    eye.position.set(side * 0.1, head.position.y + 0.02, 0.24);
    group.add(eye);
  }

  const armGeo = new THREE.BoxGeometry(0.18 * s.limb, 0.7 * s.limb, 0.18 * s.limb);
  const legGeo = new THREE.BoxGeometry(0.22 * s.limb, 0.75 * s.limb, 0.22 * s.limb);

  const armL = new THREE.Mesh(armGeo, mat);
  armL.name = 'armL';
  armL.position.set(-s.torsoW * 0.55, 1.25, 0);
  armL.castShadow = true;
  group.add(armL);

  const armR = new THREE.Mesh(armGeo, mat);
  armR.name = 'armR';
  armR.position.set(s.torsoW * 0.55, 1.25, 0);
  armR.castShadow = true;
  group.add(armR);

  const legL = new THREE.Mesh(legGeo, dark);
  legL.name = 'legL';
  legL.position.set(-0.2, 0.4, 0);
  legL.castShadow = true;
  group.add(legL);

  const legR = new THREE.Mesh(legGeo, dark);
  legR.name = 'legR';
  legR.position.set(0.2, 0.4, 0);
  legR.castShadow = true;
  group.add(legR);

  group.userData.bodyType = type;
  return group;
}

function applyPose(group: THREE.Group, pose: PoseId, phase: number): void {
  const armL = group.getObjectByName('armL');
  const armR = group.getObjectByName('armR');
  const legL = group.getObjectByName('legL');
  const legR = group.getObjectByName('legR');
  const swing = Math.sin(phase * Math.PI * 2) * 0.55;

  for (const limb of [armL, armR, legL, legR]) {
    if (!limb) continue;
    limb.rotation.x = 0;
    limb.rotation.y = 0;
    limb.rotation.z = 0;
  }
  group.position.y = 0;

  if (pose === 'walk') {
    if (armL) armL.rotation.x = swing;
    if (armR) armR.rotation.x = -swing;
    if (legL) legL.rotation.x = -swing;
    if (legR) legR.rotation.x = swing;
  } else if (pose === 'run') {
    const hard = swing * 1.35;
    if (armL) armL.rotation.x = hard;
    if (armR) armR.rotation.x = -hard;
    if (legL) legL.rotation.x = -hard;
    if (legR) legR.rotation.x = hard;
    group.position.y = 0.08;
  } else if (pose === 'wave') {
    if (armR) {
      armR.rotation.z = -1.2;
      armR.rotation.x = -0.4 + Math.sin(phase * Math.PI * 2) * 0.35;
    }
  } else if (pose === 'jump') {
    group.position.y = 0.35 + Math.sin(phase * Math.PI) * 0.25;
    if (armL) armL.rotation.z = 0.8;
    if (armR) armR.rotation.z = -0.8;
    if (legL) legL.rotation.x = 0.35;
    if (legR) legR.rotation.x = 0.35;
  } else if (pose === 'sit') {
    group.position.y = -0.35;
    if (legL) legL.rotation.x = -1.1;
    if (legR) legR.rotation.x = -1.1;
    if (armL) armL.rotation.x = 0.35;
    if (armR) armR.rotation.x = 0.35;
  } else if (pose === 'dance') {
    const bounce = Math.abs(Math.sin(phase * Math.PI * 2));
    group.position.y = 0.12 + bounce * 0.18;
    if (armL) {
      armL.rotation.z = 1.1;
      armL.rotation.x = swing * 0.5;
    }
    if (armR) {
      armR.rotation.z = -1.1;
      armR.rotation.x = -swing * 0.5;
    }
    if (legL) legL.rotation.x = -swing * 0.4;
    if (legR) legR.rotation.x = swing * 0.4;
  } else if (pose === 'look') {
    if (armR) {
      armR.rotation.z = -0.6;
      armR.rotation.x = -0.5;
    }
    group.rotation.y = 0.35;
  }
  if (pose !== 'look') group.rotation.y = 0;
}

function makeObject(kind: ObjectKind): THREE.Group {
  const group = new THREE.Group();
  switch (kind) {
    case 'ball': {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.35, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0xff5d73, roughness: 0.45 }),
      );
      mesh.position.y = 0.35;
      mesh.castShadow = true;
      group.add(mesh);
      break;
    }
    case 'crate': {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.7, 0.7),
        new THREE.MeshStandardMaterial({ color: 0xd99a4e, roughness: 0.75 }),
      );
      mesh.position.y = 0.35;
      mesh.castShadow = true;
      group.add(mesh);
      break;
    }
    case 'tree': {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.14, 0.7, 8),
        new THREE.MeshStandardMaterial({ color: 0x6b4226 }),
      );
      trunk.position.y = 0.35;
      const leaves = new THREE.Mesh(
        new THREE.SphereGeometry(0.45, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0x2fbf6e }),
      );
      leaves.position.y = 0.95;
      leaves.castShadow = true;
      group.add(trunk, leaves);
      break;
    }
    case 'car': {
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 0.35, 0.55),
        new THREE.MeshStandardMaterial({ color: 0x4fb8ff }),
      );
      body.position.y = 0.35;
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.28, 0.5),
        new THREE.MeshStandardMaterial({ color: 0x2a6fa8 }),
      );
      cabin.position.set(-0.05, 0.58, 0);
      group.add(body, cabin);
      break;
    }
    case 'star': {
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.4),
        new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0x886600, emissiveIntensity: 0.25 }),
      );
      mesh.position.y = 0.55;
      mesh.castShadow = true;
      group.add(mesh);
      break;
    }
    case 'bench': {
      const seat = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.12, 0.4),
        new THREE.MeshStandardMaterial({ color: 0x8b5a2b }),
      );
      seat.position.y = 0.35;
      group.add(seat);
      break;
    }
  }
  return group;
}

function disposeObject(root: THREE.Object3D): void {
  const freed = new Set<THREE.BufferGeometry | THREE.Material>();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.geometry && !freed.has(obj.geometry)) {
      freed.add(obj.geometry);
      obj.geometry.dispose();
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || freed.has(mat)) continue;
      freed.add(mat);
      mat.dispose();
    }
  });
}

function clearGroup(group: THREE.Group): void {
  while (group.children.length) {
    const child = group.children[0]!;
    group.remove(child);
    disposeObject(child);
  }
}

export function createMovieWorld3d(parent: HTMLElement): MovieWorld3d {
  const canvas = document.createElement('canvas');
  canvas.style.position = 'absolute';
  canvas.style.inset = '0';
  canvas.style.zIndex = '0';
  canvas.style.pointerEvents = 'none';
  parent.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
  camera.position.set(0, 4.2, 8.5);
  camera.lookAt(0, 1.2, 0);

  const hemi = new THREE.HemisphereLight(0xddeeff, 0x445566, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.05);
  sun.position.set(4, 8, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 10),
    new THREE.MeshStandardMaterial({ color: 0x4caf6a, roughness: 0.9 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 9),
    new THREE.MeshStandardMaterial({ color: 0x87c8ff, roughness: 1, metalness: 0 }),
  );
  backdrop.position.set(0, 3.2, -4.5);
  scene.add(backdrop);

  const actorsRoot = new THREE.Group();
  scene.add(actorsRoot);
  const byId = new Map<string, PropGroup>();

  const world: MovieWorld3d = {
    canvas,
    renderer,
    scene,
    camera,
    setSize(width, height) {
      const w = Math.max(1, Math.floor(width));
      const h = Math.max(1, Math.floor(height));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    },
    setBackdrop(sceneId) {
      const colors = sceneColors(sceneId);
      scene.background = new THREE.Color(colors.sky);
      (floor.material as THREE.MeshStandardMaterial).color.setHex(colors.ground);
      (backdrop.material as THREE.MeshStandardMaterial).color.setHex(colors.sky);
    },
    syncActors(samples, selectedId) {
      const seen = new Set<string>();
      for (const sample of samples) {
        seen.add(sample.id);
        let group = byId.get(sample.id);
        if (!group || group.userData.kind !== sample.kind || group.userData.variant !== sample.variant) {
          if (group) {
            actorsRoot.remove(group);
            clearGroup(group);
          }
          group = (sample.kind === 'character'
            ? makeCharacter(sample.variant as BodyType)
            : makeObject(sample.variant as ObjectKind)) as PropGroup;
          group.userData = { actorId: sample.id, kind: sample.kind, variant: sample.variant };
          byId.set(sample.id, group);
          actorsRoot.add(group);
        }
        // Map normalised stage coords onto the floor plane.
        const x = (sample.x - 0.5) * 8;
        const z = (sample.y - 0.55) * 6;
        group.position.x = x;
        group.position.z = z;
        if (sample.kind === 'character') applyPose(group, sample.pose, sample.phase);
        else group.position.y = 0;

        let ring = group.getObjectByName('selectRing') as THREE.Mesh | undefined;
        if (sample.id === selectedId) {
          if (!ring) {
            ring = new THREE.Mesh(
              new THREE.RingGeometry(0.55, 0.7, 24),
              new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
            );
            ring.name = 'selectRing';
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.05;
            group.add(ring);
          }
          ring.visible = true;
        } else if (ring) {
          ring.visible = false;
        }
      }
      for (const [id, group] of byId) {
        if (seen.has(id)) continue;
        actorsRoot.remove(group);
        clearGroup(group);
        byId.delete(id);
      }
    },
    pickAt(nx, ny) {
      // Map normalised stage coords onto the same floor plane used by syncActors.
      const x = (nx - 0.5) * 8;
      const z = (ny - 0.55) * 6;
      let bestId: string | null = null;
      let bestDist = 0.95;
      for (const [id, group] of byId) {
        const dx = group.position.x - x;
        const dz = group.position.z - z;
        const d = Math.hypot(dx, dz);
        if (d < bestDist) {
          bestDist = d;
          bestId = id;
        }
      }
      return bestId;
    },
    render() {
      renderer.render(scene, camera);
    },
    dispose() {
      for (const group of byId.values()) {
        actorsRoot.remove(group);
        clearGroup(group);
      }
      byId.clear();
      for (const child of [...scene.children]) {
        scene.remove(child);
        disposeObject(child);
      }
      renderer.dispose();
      canvas.remove();
    },
  };

  world.setBackdrop('park');
  return world;
}
