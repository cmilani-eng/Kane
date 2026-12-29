/**
 * Horror Hub — the Three.js view: builds a story's rooms from its map and draws them through the
 * player's eyes. It only reads the game; horrorRules.ts decides everything that happens.
 *
 * Called by: ./HorrorHubScene.ts
 */
import * as THREE from 'three';
import { paint, paintFloor, paintGlow, paintPicture, paintWall, PICTURES_EACH, PORTRAIT_EYES } from './horrorArt';
import { lit, makeThing, mesh, MONSTERS, texture, type Monster, type Thing } from './horrorCast';
import {
  bearing,
  brainOf,
  canSee,
  CELL,
  cellsWith,
  isWall,
  itemsLeft,
  middleOf,
  tileAt,
  type Brain,
  type Cell,
  type Game,
  type StoryId,
} from './horrorRules';

const WALL_H = 3;
const EYE_H = 1.6;
/** How far up the view goes; a phone held upright gets more, or it would be a slot. */
const FOV = 70;
const FOV_UPRIGHT = 84;
/** Falls away slowly, so a wall in your face is not white and the far end of a room is not black. */
const TORCH = 26;
const PICTURE = { w: 0.86, h: 1.08, y: 1.68 };
const SIDES = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** Each building's light: the fog and the dark, the light from everywhere, and the torch. */
const MOOD: Record<StoryId, { fog: number; thick: number; ambient: number; strength: number; torch: number; him: number; every: number }> = {
  static: { fog: 0x0b1420, thick: 0.045, ambient: 0x9fc4e8, strength: 1.1, torch: 0xfff2d8, him: 0x9fc8ff, every: 4 },
  inside: { fog: 0x05060d, thick: 0.085, ambient: 0x5a6a9c, strength: 0.42, torch: 0xffe6b8, him: 0x6a5a80, every: 4 },
  watching: { fog: 0x060a08, thick: 0.05, ambient: 0x9a8f6a, strength: 0.6, torch: 0xffeccb, him: 0xffd890, every: 2 },
  unknown: { fog: 0x0d0503, thick: 0.08, ambient: 0xa8502c, strength: 0.5, torch: 0xffe0c0, him: 0xff5030, every: 4 },
};
/** The last creature's light says which rule it is using. */
const BRAIN_LIGHT: Record<Brain, number> = { statue: 0x9fc8ff, hunter: 0xff3a20, watcher: 0xffd23f };

function furniture(id: StoryId, n: number): THREE.Group {
  const group = new THREE.Group();
  const add = (color: number, w: number, h: number, d: number, x: number, y: number, z: number): void => {
    group.add(mesh(new THREE.BoxGeometry(w, h, d), lit(color), x, y + h / 2, z));
  };
  if (id === 'static') {
    add(0x6b4a30, 2.6, 0.6, 2.6, 0, 0, 0);
    [[-0.7, -0.7, 0.75], [0.7, -0.6, 0.6], [-0.6, 0.7, 0.55], [0.65, 0.7, 0.7]].forEach(([x, z, size], i) => {
      const shell = [0x8c5a3a, 0x3f4650, 0xb44d3c, 0xc9bfa2][(i + n) % 4]!;
      add(shell, size! * 1.25, size!, size! * 0.8, x!, 0.6, z!);
      for (const side of [-1, 1]) add(0x101418, size! * 0.95, size! * 0.7, 0.02, x!, 0.6 + size! * 0.15, z! + side * size! * 0.4);
    });
  } else if (id === 'inside') {
    add(0x4a2f20, 2.2, 0.09, 1.6, 0, 0.74, 0);
    for (const x of [-1, 1]) for (const z of [-0.7, 0.7]) add(0x3a2418, 0.1, 0.74, 0.1, x, 0, z);
    for (const side of [-1, 1]) {
      for (const x of [-0.55, 0.55]) {
        add(0x5b3a28, 0.5, 0.07, 0.46, x, 0.44, side * 1.05);
        add(0x5b3a28, 0.5, 0.62, 0.06, x, 0.5, side * 1.28);
        add(0x3a2418, 0.42, 0.44, 0.36, x, 0, side * 1.05);
      }
    }
    group.add(mesh(new THREE.SphereGeometry(0.13, 14, 10), lit(0x8fa8b8), 0, 0.95, 0));
    group.rotation.y = (n % 2) * (Math.PI / 2);
  } else if (id === 'watching') {
    add(0x5a1f28, 2.6, 0.12, 2.6, 0, 0, 0);
    add(0xb7ab92, 0.8, 0.85, 0.8, 0, 0.12, 0);
    const vase = [[0, 0], [0.16, 0], [0.24, 0.2], [0.2, 0.36], [0.08, 0.46], [0.13, 0.56]].map(([x, y]) => new THREE.Vector2(x, y));
    group.add(mesh(new THREE.LatheGeometry(vase, 20), lit([0x3f6f8f, 0x9c5a3c, 0x7f8f4f][n % 3]!), 0, 0.97, 0));
    for (const x of [-1.2, 1.2]) {
      for (const z of [-1.2, 1.2]) group.add(mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.9, 8), lit(0xb08a3e), x, 0.5, z));
      add(0x7c1f2c, 0.04, 0.05, 2.4, x, 0.78, 0);
      add(0x7c1f2c, 2.4, 0.05, 0.04, 0, 0.78, x);
    }
  } else {
    add(0x7a5a34, 1.3, 1.2, 1.3, -0.62, 0, -0.55);
    add(0x5c4426, 1.36, 0.1, 1.36, -0.62, 0.55, -0.55);
    add(0x4a5a5c, 1.1, 0.8, 1.2, 0.7, 0, 0.65);
    for (const [x, z] of [[0.75, -0.65], [-0.7, 0.8]] as const) {
      group.add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.15, 18), lit(0x8a3b22), x, 0.575, z));
      for (const y of [0.35, 0.8]) group.add(mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.05, 18), lit(0x3a2a22), x, y, z));
    }
  }
  return group;
}

function paintDoor(): HTMLCanvasElement {
  return paint(128, 192, (ctx) => {
    ctx.fillStyle = '#3a2a20';
    ctx.fillRect(0, 0, 128, 192);
    ctx.fillStyle = '#7b4b2c';
    ctx.fillRect(10, 8, 108, 184);
    ctx.fillStyle = '#5a351d';
    for (const [x, y, w, h] of [[22, 22, 36, 62], [70, 22, 36, 62], [22, 104, 36, 70], [70, 104, 36, 70]] as const) ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#e8c35a';
    ctx.beginPath();
    ctx.arc(108, 98, 5, 0, Math.PI * 2);
    ctx.fill();
  });
}

function freeAll(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh || obj instanceof THREE.Sprite)) return;
    obj.geometry.dispose();
    for (const material of [obj.material].flat() as (THREE.Material & { map?: THREE.Texture | null })[]) {
      material.map?.dispose();
      material.dispose();
    }
    if (obj instanceof THREE.InstancedMesh) obj.dispose();
  });
}

/** What is standing for the current story. */
interface Building {
  readonly root: THREE.Group;
  readonly him: Monster;
  readonly himLight: THREE.PointLight;
  readonly things: { thing: Thing; glow: THREE.Sprite; found: boolean }[];
  readonly doorLight: THREE.PointLight;
  readonly doorLamp: THREE.MeshBasicMaterial;
  readonly portraits: { x: number; z: number; dx: number; dz: number }[];
  readonly pupils: THREE.InstancedMesh | null;
}

export class HorrorWorld {
  private readonly canvas = document.createElement('canvas');
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 60);
  private readonly ambient = new THREE.HemisphereLight(0xffffff, 0x1a1410, 1);
  private readonly torch = new THREE.SpotLight(0xffffff, 0, 26, 0.62, 0.7, 1.1);
  private building: Building | null = null;
  private stride = 0;
  private readonly last = { x: 0, z: 0 };
  private readonly spot = new THREE.Object3D();

  /** Throws when the browser has no WebGL; nothing is left in the page then. */
  constructor(parent: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2));
    // Behind Phaser's own (see-through) canvas, which draws the words and panels.
    Object.assign(this.canvas.style, { position: 'absolute', top: '0', left: '0', zIndex: '0', display: 'block' });
    parent.appendChild(this.canvas);
    this.camera.rotation.order = 'YXZ';
    this.torch.position.set(0.22, -0.18, 0.1);
    this.torch.target.position.set(0, -0.06, -1);
    this.camera.add(this.torch, this.torch.target);
    this.scene.add(this.camera, this.ambient);
  }

  /** Fits the picture to the screen. Returns half the width of the view, as an angle. */
  resize(width: number, height: number): number {
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.fov = width < height ? FOV_UPRIGHT : FOV;
    this.camera.updateProjectionMatrix();
    // A little over, because he is wider than the point he stands on.
    return Math.atan(Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect) + 0.08;
  }

  /** Builds the rooms for a new game and takes the old ones down. */
  show(game: Game): void {
    this.clear();
    const { story } = game;
    const mood = MOOD[story.id];
    const root = new THREE.Group();
    this.scene.fog = new THREE.FogExp2(mood.fog, mood.thick);
    this.scene.background = new THREE.Color(mood.fog);
    this.ambient.color.set(mood.ambient);
    this.ambient.intensity = mood.strength;
    this.torch.color.set(mood.torch);

    const place = (target: THREE.InstancedMesh, i: number, x: number, y: number, z: number, turn = 0): void => {
      this.spot.position.set(x, y, z);
      this.spot.rotation.set(0, turn, 0);
      this.spot.updateMatrix();
      target.setMatrixAt(i, this.spot.matrix);
    };

    // Walls, floor and ceiling.
    const walls = cellsWith(story, '#D');
    const block = new THREE.InstancedMesh(
      new THREE.BoxGeometry(CELL, WALL_H, CELL),
      new THREE.MeshLambertMaterial({ map: texture(paintWall(story.id)) }),
      walls.length,
    );
    walls.map(middleOf).forEach((p, i) => place(block, i, p.x, WALL_H / 2, p.z));
    const [cols, rows] = [story.map[0]!.length, story.map.length];
    const floorMap = texture(paintFloor(story.id));
    floorMap.wrapS = floorMap.wrapT = THREE.RepeatWrapping;
    floorMap.repeat.set(cols, rows);
    floorMap.anisotropy = 4;
    const ground = mesh(new THREE.PlaneGeometry(cols * CELL, rows * CELL), new THREE.MeshLambertMaterial({ map: floorMap }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((cols * CELL) / 2, 0, (rows * CELL) / 2);
    const ceiling = mesh(new THREE.PlaneGeometry(cols * CELL, rows * CELL), lit(0x24222a));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(ground.position.x, WALL_H, ground.position.z);
    root.add(block, ground, ceiling);

    cellsWith(story, 'o').forEach((cell, i) => {
      const piece = furniture(story.id, i);
      const { x, z } = middleOf(cell);
      piece.position.set(x, 0, z);
      root.add(piece);
    });

    const portraits = this.hangPictures(root, game, mood.every, place);
    const pupils =
      story.id === 'watching'
        ? new THREE.InstancedMesh(new THREE.CircleGeometry(0.02, 12), new THREE.MeshBasicMaterial({ color: 0x0a0806 }), portraits.length * 2)
        : null;
    if (pupils) {
      pupils.frustumCulled = false;
      root.add(pupils);
    }

    // The way out.
    const door = cellsWith(story, 'D')[0]!;
    const [dx, dz] = SIDES.find(([c, r]) => !isWall(story, { col: door.col + c, row: door.row + r }))!;
    const front = { x: game.door.x + dx * (CELL / 2 + 0.03), z: game.door.z + dz * (CELL / 2 + 0.03) };
    const panel = mesh(new THREE.PlaneGeometry(1.6, 2.4), new THREE.MeshLambertMaterial({ map: texture(paintDoor()) }), front.x, 1.2, front.z);
    panel.rotation.y = Math.atan2(dx, dz);
    const doorLamp = new THREE.MeshBasicMaterial({ color: 0xff3322 });
    const lamp = mesh(new THREE.BoxGeometry(0.5, 0.16, 0.12), doorLamp, front.x, 2.62, front.z);
    lamp.rotation.y = panel.rotation.y;
    const doorLight = new THREE.PointLight(0xff3322, 3, 9, 1.6);
    doorLight.position.set(front.x + dx * 0.7, 2.3, front.z + dz * 0.7);
    root.add(panel, lamp, doorLight);

    // The things to find, each with a glow that shows across a dark room.
    const glowMap = texture(paintGlow());
    const things = game.items.map((item) => {
      const thing = makeThing(story.id);
      thing.group.position.set(item.x, 0, item.z);
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glowMap, color: thing.glow, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      glow.position.set(item.x, 1.1, item.z);
      glow.scale.setScalar(2.4);
      root.add(thing.group, glow);
      return { thing, glow, found: false };
    });

    const him = MONSTERS[story.id]();
    const himLight = new THREE.PointLight(mood.him, 4, 7, 1.6);
    root.add(him.group, himLight);

    this.scene.add(root);
    this.building = { root, him, himLight, things, doorLight, doorLamp, portraits, pupils };
  }

  private hangPictures(
    root: THREE.Group,
    { story }: Game,
    every: number,
    place: (target: THREE.InstancedMesh, i: number, x: number, y: number, z: number, turn: number) => void,
  ): Building['portraits'] {
    const spots = cellsWith(story, '.SMI').flatMap((cell: Cell) => {
      const { x, z } = middleOf(cell);
      return SIDES.flatMap(([c, r], side) => {
        const near = { col: cell.col + c, row: cell.row + r };
        if (tileAt(story, near) !== '#' || (cell.col * 3 + cell.row * 5 + side * 2) % every) return [];
        return [{ x: x + c * (CELL / 2 - 0.04), z: z + r * (CELL / 2 - 0.04), dx: -c, dz: -r }];
      });
    });
    const frame = new THREE.InstancedMesh(
      new THREE.BoxGeometry(PICTURE.w + 0.14, PICTURE.h + 0.14, 0.06),
      lit(story.id === 'watching' ? 0xa07a30 : 0x2f221a),
      spots.length,
    );
    spots.forEach((p, i) => place(frame, i, p.x, PICTURE.y, p.z, Math.atan2(p.dx, p.dz)));
    root.add(frame);
    for (let n = 0; n < PICTURES_EACH; n++) {
      const mine = spots.filter((_, i) => i % PICTURES_EACH === n);
      const canvas = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(PICTURE.w, PICTURE.h),
        new THREE.MeshLambertMaterial({ map: texture(paintPicture(story.id, n)) }),
        mine.length,
      );
      mine.forEach((p, i) => place(canvas, i, p.x + p.dx * 0.035, PICTURE.y, p.z + p.dz * 0.035, Math.atan2(p.dx, p.dz)));
      root.add(canvas);
    }
    return spots;
  }

  /** Every painted eye in the gallery turns to the player. */
  private turnPupils({ portraits, pupils }: Building, { player }: Game): void {
    if (!pupils) return;
    portraits.forEach((p, i) => {
      // Along the wall, seen from in front of it.
      const [rx, rz] = [p.dz, -p.dx];
      const [tx, tz] = [player.x - p.x, player.z - p.z];
      const aside = (tx * rx + tz * rz) / Math.max(0.5, Math.hypot(tx, tz));
      [-1, 1].forEach((side, eye) => {
        const at = side * PORTRAIT_EYES.apart * PICTURE.w + aside * 0.03;
        this.spot.position.set(p.x + rx * at + p.dx * 0.04, PICTURE.y + (0.5 - PORTRAIT_EYES.y) * PICTURE.h, p.z + rz * at + p.dz * 0.04);
        this.spot.rotation.set(0, Math.atan2(p.dx, p.dz), 0);
        this.spot.updateMatrix();
        pupils.setMatrixAt(i * 2 + eye, this.spot.matrix);
      });
    });
    pupils.instanceMatrix.needsUpdate = true;
  }

  /**
   * Draws one frame. `caught` is how long ago he caught the player, in seconds, or null;
   * `calm` leaves out the head bob and the shaking.
   */
  render(game: Game, time: number, caught: number | null, calm: boolean): void {
    const b = this.building;
    if (!b) return;
    const { player, him, story } = game;
    const brain = brainOf(game);

    this.stride += Math.hypot(player.x - this.last.x, player.z - this.last.z);
    Object.assign(this.last, { x: player.x, z: player.z });
    const bob = calm ? 0 : Math.sin(this.stride * 3.6) * 0.035;
    this.camera.position.set(player.x, EYE_H + bob, player.z);
    this.camera.rotation.set(player.pitch, player.yaw, 0);
    b.him.group.position.set(him.x, 0, him.z);
    b.him.group.rotation.y = him.yaw;
    this.torch.intensity = caught === null ? TORCH : TORCH / 4;
    if (caught !== null) this.comeClose(b, game, time, caught, calm);

    b.him.animate(time, him.walking, brain);
    b.himLight.position.set(b.him.group.position.x + Math.sin(b.him.group.rotation.y) * 0.9, 1.7, b.him.group.position.z + Math.cos(b.him.group.rotation.y) * 0.9);
    if (story.id === 'unknown') b.himLight.color.set(BRAIN_LIGHT[brain]);

    b.things.forEach((it, i) => {
      if (game.items[i]!.got && !it.found) {
        it.found = true;
        it.thing.found();
        it.glow.visible = false;
      }
      if (!it.found) it.thing.animate(time + i);
    });
    const open = itemsLeft(game) === 0;
    b.doorLamp.color.set(open ? 0x33ff77 : 0xff3322);
    b.doorLight.color.set(open ? 0x33ff77 : 0xff3322);
    b.doorLight.intensity = open ? 7 : 3;
    this.turnPupils(b, game);
    this.renderer.render(this.scene, this.camera);
  }

  /** Caught: he stands in front of the player, wherever there is room, eye to eye. */
  private comeClose(b: Building, game: Game, time: number, caught: number, calm: boolean): void {
    const { player, him, story } = game;
    const far = story.jump ? 1.25 - Math.min(0.4, caught * 1.4) : 2.3;
    // The free way nearest to where he really was.
    const towards = player.yaw - bearing(player, him);
    const ahead = (yaw: number, d: number) => ({ x: player.x - Math.sin(yaw) * d, z: player.z - Math.cos(yaw) * d });
    const turns = [0, 1, -1, 2, -2, 3, -3, 4].map((n) => towards + (n * Math.PI) / 4);
    const yaw = turns.find((turn) => canSee(story, player, ahead(turn, far + 0.4))) ?? towards;
    const at = ahead(yaw, far);
    b.him.group.position.set(at.x, 0, at.z);
    b.him.group.rotation.y = yaw;
    if (story.jump) this.camera.position.y += (b.him.eyes - EYE_H) * Math.min(1, caught * 4);
    this.camera.lookAt(at.x, b.him.eyes, at.z);
    if (story.jump && !calm) this.camera.rotation.z = Math.sin(time * 38) * 0.035 * Math.max(0, 1 - caught);
  }

  private clear(): void {
    if (!this.building) return;
    this.scene.remove(this.building.root);
    freeAll(this.building.root);
    this.building = null;
  }

  dispose(): void {
    this.clear();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
