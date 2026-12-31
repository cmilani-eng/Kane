/**
 * Movie Animator — Three.js stage for 3D mode: the set, its lights and camera, and where the
 * cast stands on it. The characters and props themselves are built in movieCast3d.ts.
 *
 * Called by: MovieAnimatorScene.ts
 */
import * as THREE from 'three';
import type { ActorSample, BodyType, ObjectKind, SceneId, StarId } from './movieRules';
import { nightScene, sceneColors } from './movieArt';
import { animateProp, applyPose, makeCharacter, makeObject } from './movieCast3d';
import { figureTall } from './movieFigure';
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
  /** Jolts the picture by a few pixels, for effects that rock the stage. */
  setShake(dx: number, dy: number): void;
  syncActors(samples: readonly ActorSample[], selectedId: string | null): void;
  /** Pick the actor drawn nearest a normalised stage point (0..1), or null. */
  pickAt(nx: number, ny: number): string | null;
  /** The spot on the floor under a normalised stage point, as the movie's own 0..1 coordinates. */
  floorAt(nx: number, ny: number): { x: number; y: number };
  /** Where the top of an actor's head is drawn, as a normalised stage point; null if it is not on the set. */
  headAt(actorId: string): { x: number; y: number } | null;
  render(): void;
  dispose(): void;
}

type PropGroup = THREE.Group & { userData: { actorId: string; kind: string; variant: string } };

/** How much floor the movie's 0..1 coordinates cover, in world units, and where their middle sits. */
const SPAN_X = 15;
const SPAN_Z = 6;
const MID_Y = 0.55;
/** The lens on a wide stage, the stage shape below which it starts to widen, and how far it may. */
const BASE_FOV = 42;
const WIDE_ENOUGH = 1.9;
const MAX_FOV = 60;
const CAMERA_Y = 4.2;
const CAMERA_Z = 8.5;
const LOOK_AT_Y = 1.2;
/** The same limits the 2D stage keeps the cast inside. */
const EDGE = { x0: 0.05, x1: 0.95, y0: 0.15, y1: 0.92 };
const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));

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
      // A prop's painted picture goes with it (the shared shading bands stay).
      (mat as THREE.MeshToonMaterial).map?.dispose();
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
  const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 80);
  camera.position.set(0, CAMERA_Y, CAMERA_Z);
  camera.lookAt(0, LOOK_AT_Y, 0);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x8892b0, 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(4, 8, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -8;
  sun.shadow.camera.right = 8;
  sun.shadow.camera.top = 8;
  sun.shadow.camera.bottom = -8;
  scene.add(sun);
  // Two coloured lights from the wings, pink and cyan, so the cast has a stage glow on its edges.
  const pink = new THREE.DirectionalLight(0xff5d9e, 0.7);
  pink.position.set(-7, 3, 2);
  const cyan = new THREE.DirectionalLight(0x35e0ff, 0.7);
  cyan.position.set(7, 3, 1);
  scene.add(pink, cyan);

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

  /**
   * Fits the camera to the stage's shape. On a wide stage the lens stays as it is; on a tall one
   * (a phone held upright) it widens and then steps back, so the cast at the sides of the set is
   * still in the picture. The fog moves back with it, or the whole set would grey out.
   */
  let pulledBack = 1;
  const frame = (aspect: number): void => {
    const half = Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2));
    const wanted = half * Math.max(1, WIDE_ENOUGH / aspect);
    const widest = Math.tan(THREE.MathUtils.degToRad(MAX_FOV / 2));
    pulledBack = Math.max(1, wanted / widest);
    camera.fov = THREE.MathUtils.radToDeg(Math.atan(Math.min(wanted, widest)) * 2);
    camera.aspect = aspect;
    camera.position.set(0, LOOK_AT_Y + (CAMERA_Y - LOOK_AT_Y) * pulledBack, CAMERA_Z * pulledBack);
    camera.lookAt(0, LOOK_AT_Y, 0);
    camera.updateProjectionMatrix();
    placeFog();
  };
  const placeFog = (): void => {
    if (!(scene.fog instanceof THREE.Fog)) return;
    const extra = CAMERA_Z * (pulledBack - 1);
    scene.fog.near = 13 + extra;
    scene.fog.far = 22 + extra;
  };

  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const probe = new THREE.Vector3();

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
        frame(w / h);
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
        frame(w / h);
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
      placeFog();
      const floorMat = floor.material as THREE.MeshStandardMaterial;
      floorMat.color.setHex(0xffffff);
      floorMat.map = art.ground;
      floorMat.needsUpdate = true;
      const wallMat = backdrop.material as THREE.MeshBasicMaterial;
      wallMat.color.setHex(0xffffff);
      wallMat.map = art.sky;
      wallMat.needsUpdate = true;
      // Night sets keep the cast bright and lean harder on the coloured wing lights.
      const night = nightScene(sceneId);
      sun.color.setHex(night ? 0xdfe6ff : 0xffffff);
      sun.intensity = night ? 1.15 : 1.5;
      hemi.intensity = night ? 1.0 : 1.25;
      pink.intensity = night ? 1.3 : 0.6;
      cyan.intensity = night ? 1.3 : 0.6;
    },
    setShake(dx, dy) {
      canvas.style.transform = dx || dy ? `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)` : '';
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
            ? makeCharacter(sample.variant as BodyType | StarId)
            : makeObject(sample.variant as ObjectKind)) as PropGroup;
          group.userData = { actorId: sample.id, kind: sample.kind, variant: sample.variant };
          byId.set(sample.id, group);
          actorsRoot.add(group);
        }
        // Map the movie's coordinates onto the floor plane.
        group.position.x = (sample.x - 0.5) * SPAN_X;
        group.position.z = (sample.y - MID_Y) * SPAN_Z;
        const own = sample.kind === 'character' ? 1 : animateProp(group, sample.variant as ObjectKind, sample.phase);
        if (sample.kind === 'character') applyPose(group, sample);
        // Squash and stretch from the floor up.
        const stretch = (sample.stretch ?? 1) * own;
        const squeeze = 1 / Math.sqrt(Math.max(0.4, stretch));
        group.scale.set(squeeze, stretch, squeeze);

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
      // Whoever is drawn closest to the point, judged on the screen and not on the floor, so a
      // tap lands on the figure the player sees.
      const aspect = sizedH > 0 ? sizedW / sizedH : 1;
      let bestId: string | null = null;
      let best = 0.17;
      for (const [id, group] of byId) {
        const tall = group.userData.kind === 'character' ? 1.1 * figureTall(group.userData.variant) : 0.45;
        probe.set(group.position.x, tall, group.position.z).project(camera);
        const dx = ((probe.x + 1) / 2 - nx) * aspect;
        const dy = (1 - probe.y) / 2 - ny;
        // A figure is taller than it is wide, so a miss up or down counts for less.
        const d = Math.hypot(dx, dy * 0.6);
        if (d < best) {
          best = d;
          bestId = id;
        }
      }
      return bestId;
    },
    floorAt(nx, ny) {
      ray.setFromCamera(pointer.set(nx * 2 - 1, 1 - ny * 2), camera);
      const { origin, direction } = ray.ray;
      // Where the line of sight meets the floor; above the horizon it never does, so the point
      // is taken on the back edge of the set instead.
      const far = (EDGE.y0 - MID_Y) * SPAN_Z;
      let t = direction.y < -1e-4 ? -origin.y / direction.y : Infinity;
      if (origin.z + direction.z * t < far) t = (far - origin.z) / direction.z;
      const x = origin.x + direction.x * t;
      const z = origin.z + direction.z * t;
      return { x: clamp(x / SPAN_X + 0.5, EDGE.x0, EDGE.x1), y: clamp(z / SPAN_Z + MID_Y, EDGE.y0, EDGE.y1) };
    },
    headAt(actorId) {
      const group = byId.get(actorId);
      const head = group?.getObjectByName('head');
      if (!group || !head) return null;
      head.getWorldPosition(probe);
      probe.y += 0.78;
      probe.project(camera);
      return { x: (probe.x + 1) / 2, y: (1 - probe.y) / 2 };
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
