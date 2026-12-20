/**
 * Movie Animator — Three.js stage for 3D mode: body-type characters, props and scenes.
 *
 * Called by: MovieAnimatorScene.ts
 */
import * as THREE from 'three';
import type { ActorSample, BodyType, ObjectKind, PoseId, SceneId } from './movieRules';
import { sceneColors } from './movieArt';
import { paintGroundTile, paintSkyWall } from './movieStageArt';

export interface MovieWorld3d {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  setSize(width: number, height: number): void;
  /** Put the 3D view inside the stage frame, in CSS pixels of the game canvas. */
  setViewport(box: { x: number; y: number; w: number; h: number }): void;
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
  const mat = new THREE.MeshStandardMaterial({ color: BODY_COLOR[type], roughness: 0.5, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a3344, roughness: 0.7 });

  // A capsule torso reads as a body rather than a crate, and takes the light more softly.
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, s.torsoH * 0.62, 6, 16), mat);
  torso.scale.set(s.torsoW / 0.75, 1, s.torsoD / 0.45);
  torso.position.y = 1.15;
  torso.castShadow = true;
  group.add(torso);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.16, 10), mat);
  neck.position.y = 1.15 + s.torsoH * 0.52;
  group.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 16), mat);
  head.position.y = 1.15 + s.torsoH * 0.5 + 0.34;
  head.castShadow = true;
  group.add(head);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x15202f, roughness: 0.3 });
  const shineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x9fd3ff, emissiveIntensity: 0.4 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), eyeMat);
    eye.position.set(side * 0.11, head.position.y + 0.03, 0.25);
    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), shineMat);
    shine.position.set(side * 0.13, head.position.y + 0.07, 0.29);
    group.add(eye, shine);
  }

  const armGeo = new THREE.CapsuleGeometry(0.095 * s.limb, 0.5 * s.limb, 4, 10);
  const legGeo = new THREE.CapsuleGeometry(0.115 * s.limb, 0.52 * s.limb, 4, 10);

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

  const shoeGeo = new THREE.BoxGeometry(0.26, 0.12, 0.36);
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x18202e, roughness: 0.6 });
  for (const side of [-1, 1]) {
    const shoe = new THREE.Mesh(shoeGeo, shoeMat);
    shoe.name = side < 0 ? 'shoeL' : 'shoeR';
    shoe.position.set(side * 0.2, 0.06, 0.05);
    shoe.castShadow = true;
    group.add(shoe);
  }

  group.userData.bodyType = type;
  return group;
}

function applyPose(group: THREE.Group, pose: PoseId, phase: number): void {
  const armL = group.getObjectByName('armL');
  const armR = group.getObjectByName('armR');
  const legL = group.getObjectByName('legL');
  const legR = group.getObjectByName('legR');
  const shoeL = group.getObjectByName('shoeL');
  const shoeR = group.getObjectByName('shoeR');
  const swing = Math.sin(phase * Math.PI * 2) * 0.55;

  for (const shoe of [shoeL, shoeR]) {
    if (shoe) shoe.visible = pose !== 'sit';
  }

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
  } else if (pose === 'cheer') {
    const bounce = Math.abs(Math.sin(phase * Math.PI * 2));
    group.position.y = 0.06 + bounce * 0.14;
    if (armL) armL.rotation.z = 2.5;
    if (armR) armR.rotation.z = -2.5;
  } else if (pose === 'clap') {
    const open = 0.35 + Math.abs(Math.sin(phase * Math.PI * 2)) * 0.5;
    if (armL) {
      armL.rotation.z = -open;
      armL.rotation.x = -1.1;
    }
    if (armR) {
      armR.rotation.z = open;
      armR.rotation.x = -1.1;
    }
  } else if (pose === 'point') {
    if (armR) armR.rotation.z = -1.5;
  } else if (pose === 'kick') {
    const swing = (Math.sin(phase * Math.PI * 2) + 1) / 2;
    if (legR) legR.rotation.x = -0.3 - swing * 1.1;
    if (legL) legL.rotation.x = 0.15;
    if (armL) armL.rotation.x = -0.6;
    if (armR) armR.rotation.x = 0.5;
  } else if (pose === 'punch') {
    const jab = (Math.sin(phase * Math.PI * 2) + 1) / 2;
    if (armR) {
      armR.rotation.x = -1.3 - jab * 0.3;
      armR.rotation.z = -0.25;
    }
    if (armL) {
      armL.rotation.x = -0.5 - (1 - jab) * 0.6;
      armL.rotation.z = 0.3;
    }
  } else if (pose === 'think') {
    if (armR) {
      armR.rotation.x = -2.1;
      armR.rotation.z = -0.5;
    }
    if (armL) armL.rotation.x = -0.4;
  } else if (pose === 'sneak') {
    // Crouched and tipped forward, creeping one slow step at a time.
    group.position.y = -0.18;
    group.rotation.x = 0.22;
    if (legL) legL.rotation.x = -swing * 0.45;
    if (legR) legR.rotation.x = swing * 0.45;
    if (armL) armL.rotation.x = -0.35;
    if (armR) armR.rotation.x = -0.35;
  } else if (pose === 'bow') {
    group.rotation.x = 0.55;
    if (armL) armL.rotation.x = 0.4;
    if (armR) armR.rotation.x = 0.4;
  }
  if (pose !== 'look') group.rotation.y = 0;
  if (pose !== 'sneak' && pose !== 'bow') group.rotation.x = 0;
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

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch (err) {
    // No WebGL: take the empty canvas back out of the page before telling the caller.
    canvas.remove();
    throw err;
  }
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

  // The floor stops where the painted wall stands, so the wall's own horizon is never hidden.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 23),
    new THREE.MeshStandardMaterial({ color: 0x4caf6a, roughness: 0.95 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -0.5;
  floor.receiveShadow = true;
  scene.add(floor);

  // A painted wall far enough back that its edges never show, and out of the fog so the
  // picture stays crisp while the fog hides where the floor meets it.
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 11),
    new THREE.MeshBasicMaterial({ color: 0x87c8ff, fog: false }),
  );
  backdrop.position.set(0, 5, -12);
  scene.add(backdrop);

  // The same painters the 2D stage uses, so both modes look like one studio.
  const painted = new Map<SceneId, { sky: THREE.CanvasTexture; ground: THREE.CanvasTexture }>();
  const paintFor = (sceneId: SceneId) => {
    const cached = painted.get(sceneId);
    if (cached) return cached;
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 1280;
    skyCanvas.height = 320;
    const skyCtx = skyCanvas.getContext('2d');
    const groundCanvas = document.createElement('canvas');
    groundCanvas.width = 256;
    groundCanvas.height = 256;
    const groundCtx = groundCanvas.getContext('2d');
    if (skyCtx) paintSkyWall(skyCtx, skyCanvas.width, skyCanvas.height, sceneId, 0.85);
    if (groundCtx) paintGroundTile(groundCtx, groundCanvas.width, sceneId);
    const sky = new THREE.CanvasTexture(skyCanvas);
    sky.colorSpace = THREE.SRGBColorSpace;
    const ground = new THREE.CanvasTexture(groundCanvas);
    ground.colorSpace = THREE.SRGBColorSpace;
    ground.wrapS = THREE.RepeatWrapping;
    ground.wrapT = THREE.RepeatWrapping;
    ground.repeat.set(15, 9);
    const made = { sky, ground };
    painted.set(sceneId, made);
    return made;
  };

  const actorsRoot = new THREE.Group();
  scene.add(actorsRoot);
  const byId = new Map<string, PropGroup>();
  let sizedW = 0;
  let sizedH = 0;

  const world: MovieWorld3d = {
    canvas,
    renderer,
    scene,
    camera,
    setSize(width, height) {
      const w = Math.max(1, Math.floor(width));
      const h = Math.max(1, Math.floor(height));
      if (w !== sizedW || h !== sizedH) {
        // renderer.setSize reallocates the drawing buffer, so only when the size really changed.
        sizedW = w;
        sizedH = h;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    },
    setViewport(box) {
      const w = Math.max(1, Math.floor(box.w));
      const h = Math.max(1, Math.floor(box.h));
      if (w !== sizedW || h !== sizedH) {
        sizedW = w;
        sizedH = h;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      canvas.style.inset = 'auto';
      canvas.style.left = `${Math.round(box.x)}px`;
      canvas.style.top = `${Math.round(box.y)}px`;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.style.borderRadius = '14px';
    },
    setBackdrop(sceneId) {
      const colors = sceneColors(sceneId);
      const art = paintFor(sceneId);
      if (scene.background instanceof THREE.Color) scene.background.setHex(colors.sky);
      else scene.background = new THREE.Color(colors.sky);
      if (scene.fog instanceof THREE.Fog) scene.fog.color.setHex(colors.sky);
      else scene.fog = new THREE.Fog(colors.sky, 13, 22);
      const floorMat = floor.material as THREE.MeshStandardMaterial;
      floorMat.color.setHex(0xffffff);
      floorMat.map = art.ground;
      floorMat.needsUpdate = true;
      const wallMat = backdrop.material as THREE.MeshBasicMaterial;
      wallMat.color.setHex(0xffffff);
      wallMat.map = art.sky;
      wallMat.needsUpdate = true;
      sun.color.setHex(sceneId === 'castle' ? 0xaebfe8 : 0xffffff);
      sun.intensity = sceneId === 'castle' ? 0.6 : 1.05;
      hemi.intensity = sceneId === 'castle' ? 0.55 : 0.85;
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
      for (const art of painted.values()) {
        art.sky.dispose();
        art.ground.dispose();
      }
      painted.clear();
      renderer.dispose();
      // dispose() frees the GPU objects but keeps the context until the page collects it; browsers
      // only allow about 16 live contexts, and every 3D movie opens a new one.
      renderer.forceContextLoss();
      canvas.remove();
    },
  };

  world.setBackdrop('park');
  return world;
}
