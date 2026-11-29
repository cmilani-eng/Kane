import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CHASE_BLOB_RADIUS, CHASE_RIVALS, DEVIL_RADIUS, HIDEOUT_COUNT, createChase, openCount } from './blobChaseRules';
import { makeDevilBlob, makeHideoutModel } from './blobChaseArt';
import { CUTSCENE } from './blobCutscene';
import { disposeModel } from './blobObstacleArt';
import { type ChaseCue, SpeedChase, edgeArrow } from './blobSpeedChase';

// The real blobs paint their skins on a canvas, which tests do not have.
vi.mock('./blobArt', async (importOriginal) => {
  const three = await import('three');
  return {
    ...(await importOriginal<typeof import('./blobArt')>()),
    makeBlob: (stage: number) => {
      const group = new three.Group();
      group.add(new three.Mesh(new three.SphereGeometry(1, 4, 3), new three.MeshBasicMaterial()));
      group.userData = { stage };
      return group;
    },
  };
});

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STILL = { x: 0, z: 0 };

function setUp(seed = 1) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x071321);
  scene.fog = new THREE.Fog(0x071321, 30, 90);
  const camera = new THREE.PerspectiveCamera(52, 4 / 3, 0.1, 180);
  const game = new SpeedChase(scene, camera, seeded(seed));
  return { scene, camera, game };
}

/** Run frames, drawing each one, until `done` says so. Returns every cue heard. */
function play(game: SpeedChase, done: () => boolean, input = STILL, seconds = 200): ChaseCue[] {
  const cues: ChaseCue[] = [];
  for (let i = 0; i < seconds * 30 && !done(); i++) {
    cues.push(...game.update(1 / 30, input));
    game.render(i / 30, 1 / 30);
  }
  expect(done()).toBe(true);
  return cues;
}

const visible = (object: THREE.Object3D) => {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
};

describe('the chase models', () => {
  it('make a devil blob far bigger than the blobs it hunts', () => {
    const devil = makeDevilBlob(DEVIL_RADIUS);
    devil.pose({ x: 0, z: 0, vx: 0, vz: 0 }, 'rest', 0);
    devil.group.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(devil.group).getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(DEVIL_RADIUS * 2);
    expect(size.y).toBeGreaterThan(DEVIL_RADIUS * 1.5);
    expect(size.x).toBeGreaterThan(CHASE_BLOB_RADIUS * 2 * 4);
  });

  it('lift the devil off the ground for its fall', () => {
    const devil = makeDevilBlob(DEVIL_RADIUS);
    const top = (height: number) => {
      devil.pose({ x: 0, z: 0, vx: 0, vz: 0 }, 'rest', 0, height);
      devil.group.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(devil.body).min.y;
    };
    expect(top(20) - top(0)).toBeCloseTo(20, 0);
  });

  it('show whether a hiding spot is shut, open or taken', () => {
    const den = makeHideoutModel(1.7);
    const state = { x: 3, z: -4, open: false, since: 5, owner: null as null | { id: number } };
    den.pose(state, 1);
    expect(visible(den.lid)).toBe(true);
    expect(visible(den.beacon)).toBe(false);
    Object.assign(state, { open: true });
    den.pose(state, 1);
    expect(visible(den.lid)).toBe(false);
    expect(visible(den.beacon)).toBe(true);
    state.owner = { id: 3 };
    den.pose(state, 1);
    expect(visible(den.beacon)).toBe(false);
    expect(den.group.position.x).toBe(3);
    expect(den.group.position.z).toBe(-4);
  });

  it('start every hiding spot shut under its boulder, before anything has happened', () => {
    const model = makeHideoutModel(1.7);
    for (const den of createChase(seeded(2)).hideouts) {
      model.pose(den, 0);
      expect(visible(model.lid)).toBe(true);
      expect(model.lid.scale.y).toBeGreaterThan(0.4);
    }
  });

  it('can be freed completely, and add nothing as they animate', () => {
    for (const model of [makeDevilBlob(DEVIL_RADIUS), makeHideoutModel(1.7)]) {
      const owned = new Set<THREE.BufferGeometry | THREE.Material>();
      let objects = 0;
      model.group.traverse((obj) => {
        objects++;
        const mesh = obj as Partial<THREE.Mesh>;
        if (mesh.geometry) owned.add(mesh.geometry);
        if (mesh.material) for (const m of [mesh.material].flat()) owned.add(m);
      });
      if ('body' in model) for (let i = 0; i < 60; i++) model.pose({ x: i, z: 0, vx: 3, vz: 1 }, 'hunt', i / 10);
      else for (let i = 0; i < 60; i++) model.pose({ x: 0, z: 0, open: i % 2 === 0, since: i / 60, owner: null }, i / 10);
      let after = 0;
      model.group.traverse(() => after++);
      expect(after).toBe(objects);
      let freed = 0;
      for (const item of owned) (item as THREE.EventDispatcher<{ dispose: object }>).addEventListener('dispose', () => freed++);
      disposeModel(model.group);
      expect(freed).toBe(owned.size);
    }
  });
});

describe('a game of Speed Chase', () => {
  it('opens with the cutscene while the game waits', () => {
    const { game } = setUp();
    expect(game.stage).toBe('cutscene');
    const before = JSON.stringify(game.state.blobs.map((b) => [b.x, b.z]));
    const cues: ChaseCue[] = [];
    for (let i = 0; i < (CUTSCENE.end - 0.5) * 60; i++) cues.push(...game.update(1 / 60, { x: 1, z: 0 }));
    expect(game.stage).toBe('cutscene');
    expect(JSON.stringify(game.state.blobs.map((b) => [b.x, b.z]))).toBe(before);
    expect(cues).toEqual(['omen', 'land', 'devilRoar']);
    for (let i = 0; i < 60; i++) cues.push(...game.update(1 / 60, STILL));
    expect(game.stage).toBe('chase');
    expect(cues).toContain('go');
  });

  it('can have its cutscene skipped, straight to the play view', () => {
    const { game, camera } = setUp();
    game.update(0.5, STILL);
    game.skip();
    expect(game.stage).toBe('chase');
    game.render(1, 1 / 60);
    const player = game.state.blobs[0];
    const seen = new THREE.Vector3(player.x, 0.5, player.z);
    camera.updateMatrixWorld(true);
    seen.project(camera);
    expect(Math.abs(seen.x)).toBeLessThan(0.2);
    expect(Math.abs(seen.y)).toBeLessThan(0.4);
    // Skipping again changes nothing.
    game.skip();
    expect(game.stage).toBe('chase');
  });

  it('tells the HUD how things stand', () => {
    const { game } = setUp();
    game.skip();
    const total = 1 + CHASE_RIVALS;
    expect(game.view()).toMatchObject({ stage: 'chase', phase: 'rest', hidden: false, left: total, total, freeSpots: 0 });
    play(game, () => game.state.devil.phase === 'roar');
    expect(game.view().freeSpots).toBeGreaterThan(0);
    expect(game.view().freeSpots).toBeLessThanOrEqual(openCount(total));
  });

  it('ends once, a moment after the player is caught', () => {
    const { game } = setUp(3);
    game.skip();
    const cues = play(game, () => game.stage === 'done');
    expect(cues.filter((c) => c === 'done')).toHaveLength(1);
    expect(cues.indexOf(game.state.outcome?.won ? 'won' : 'lost')).toBeGreaterThan(-1);
    expect(cues).toContain('roar');
    expect(cues).toContain('caught');
    expect(game.update(1, STILL)).toEqual([]);
  });

  it('plays a winning finale when every rival is gone', () => {
    const { game } = setUp(4);
    game.skip();
    for (let i = 2; i < game.state.blobs.length; i++) game.state.blobs[i].alive = false;
    const rival = game.state.blobs[1];
    Object.assign(game.state.devil, { x: rival.x, z: rival.z, phase: 'hunt', timeLeft: 5, target: null });
    Object.assign(game.state.blobs[0], { x: -rival.x || 20, z: -rival.z || 20 });
    const cues = play(game, () => game.stage === 'done');
    expect(game.state.outcome).toEqual({ won: true, place: 1 });
    expect(cues).toContain('won');
    expect(cues.filter((c) => c === 'done')).toHaveLength(1);
  });

  it('turns the sky red, and puts it all back when it is taken down', () => {
    const { scene, game } = setUp();
    const night = (scene.background as THREE.Color).getHex();
    for (let i = 0; i < CUTSCENE.land * 30 + 5; i++) {
      game.update(1 / 30, STILL);
      game.render(i / 30, 1 / 30);
    }
    const dread = scene.background as THREE.Color;
    expect(dread.getHex()).not.toBe(night);
    expect(dread.r).toBeGreaterThan(dread.b);
    game.dispose();
    expect((scene.background as THREE.Color).getHex()).toBe(night);
    expect((scene.fog as THREE.Fog).color.getHex()).toBe(night);
    expect(scene.children).toHaveLength(0);
  });

  it('adds nothing to the scene as it draws, and frees what it made', () => {
    const { scene, game } = setUp(5);
    game.skip();
    game.render(0, 1 / 60);
    const count = () => {
      let n = 0;
      scene.traverse(() => n++);
      return n;
    };
    const before = count();
    for (let i = 1; i < 120; i++) {
      game.update(1 / 60, STILL);
      game.render(i / 60, 1 / 60);
    }
    expect(count()).toBeLessThanOrEqual(before);
    expect(game.state.hideouts).toHaveLength(HIDEOUT_COUNT);
    game.dispose();
    game.dispose();
    expect(scene.children).toHaveLength(0);
  });
});

describe('the arrows to what is off screen', () => {
  const view = { width: 800, height: 600, margin: 40 };

  it('are not needed for something in view', () => {
    expect(edgeArrow({ x: 0.2, y: -0.5, z: 0.9 }, view)).toBeNull();
  });

  it('sit on the screen edge, pointing the way', () => {
    const right = edgeArrow({ x: 2, y: 0, z: 0.9 }, view);
    expect(right).toMatchObject({ x: 760, y: 300 });
    expect(right?.angle).toBeCloseTo(0);
    const up = edgeArrow({ x: 0, y: 3, z: 0.9 }, view);
    expect(up).toMatchObject({ x: 400, y: 40 });
    expect(up?.angle).toBeCloseTo(-Math.PI / 2);
  });

  it('point the right way for something behind the camera', () => {
    // Behind the camera the projection comes out mirrored.
    const behind = edgeArrow({ x: -0.5, y: 0, z: 1.2 }, view);
    expect(behind?.x).toBe(760);
  });
});
