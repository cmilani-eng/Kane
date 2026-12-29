/**
 * Horror Hub — the Three.js view: builds a story's rooms from its map and draws them through the
 * player's eyes. It only reads the game; horrorRules.ts decides everything that happens.
 *
 * Called by: ./HorrorHubScene.ts
 */
import * as THREE from 'three';
import { paintFloor, paintGlow, paintPicture, paintSignal, paintStatic, paintWall, PICTURES_EACH, POSTER_EYES, type Room } from './horrorArt';
import { makeGuest, MONSTERS, type Monster } from './horrorCast';
import { lit, mesh, moving, texture } from './horrorHeads';
import { furniture, makeCloset, makeJob, makeWindows, paintDoor, type Closet, type Job, type Windows } from './horrorProps';
import {
  bearing,
  brainOf,
  canSee,
  CELL,
  cellsWith,
  closetFront,
  distance,
  doorOpen,
  hidden,
  isWall,
  jobs,
  middleOf,
  rage,
  tileAt,
  type Brain,
  type Cell,
  type Game,
  type Point,
  type StoryId,
} from './horrorRules';

const WALL_H = 3;
const EYE_H = 1.6;
const EYE_CROUCHED = 0.85;
/** Under the floor, where a piece of wall waits while a closet stands in its place. */
const AWAY = -50;
/** How far up the view goes; a phone held upright gets more, or it would be a slot. */
const FOV = 70;
const FOV_UPRIGHT = 84;
const PICTURE = { w: 0.86, h: 1.08, y: 1.68 };
const SIDES = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** The fog and the dark, the light from everywhere, and how strong the torch is. */
interface Light {
  readonly fog: number;
  readonly thick: number;
  readonly ambient: number;
  readonly strength: number;
  readonly torch: number;
}

/** Once it has started. The torch falls away slowly, so a wall in your face is not white and the end of a room is not black. */
const DANGER: Record<StoryId, Light> = {
  static: { fog: 0x04080d, thick: 0.075, ambient: 0x7fa4c8, strength: 0.5, torch: 24 },
  // Every light is off, the torch as well: there is only the moon.
  inside: { fog: 0x010204, thick: 0.06, ambient: 0x4f74c0, strength: 0.3, torch: 0 },
  watching: { fog: 0x1a0408, thick: 0.045, ambient: 0xc85a58, strength: 1.5, torch: 34 },
  unknown: { fog: 0x0d0302, thick: 0.08, ambient: 0xa8402c, strength: 0.5, torch: 24 },
};
/** While everything is still all right. */
const CALM: Record<StoryId, Light> = {
  static: DANGER.static,
  inside: { fog: 0x2a1d12, thick: 0.03, ambient: 0xffdca8, strength: 2.6, torch: 3 },
  watching: { fog: 0x2a1420, thick: 0.03, ambient: 0xffd0b0, strength: 2, torch: 3 },
  unknown: { fog: 0xcdeeff, thick: 0.02, ambient: 0xffffff, strength: 3.1, torch: 0 },
};
/** The torch's colour, the light on him, and how many of the places for a picture have none. */
const TORCH: Record<StoryId, number> = { static: 0xe8f0ff, inside: 0xffe6b8, watching: 0xffeccb, unknown: 0xffe0c0 };
const ON_HIM: Record<StoryId, number> = { static: 0x9fc8ff, inside: 0x7a6a94, watching: 0xffa060, unknown: 0xff5030 };
const PICTURES_EVERY: Record<StoryId, number> = { static: 4, inside: 4, watching: 2, unknown: 4 };
/** The last creature's light says which rule it is using. */
const BRAIN_LIGHT: Record<Brain, number> = { statue: 0x9fc8ff, hunter: 0xff3a20, chaser: 0xff3a20, watcher: 0xffd23f };
/** From this near, his being there makes the torch fail. */
const TORCH_FAILS_AT = 8;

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
  /** One for each of the game's items, in the same order. */
  readonly jobs: { job: Job; glow: THREE.Sprite }[];
  readonly guests: ReturnType<typeof makeGuest>[];
  readonly closets: { closet: Closet; doors: Point }[];
  /** Sets the closets into the walls where the game has them now, and `arranged` is where they were last set. */
  readonly arrange: (closets: readonly Cell[]) => void;
  arranged: readonly Cell[] | null;
  readonly windows: Windows | null;
  /** What is on the televisions. */
  readonly screen: ReturnType<typeof moving> | null;
  /** Walls that look one way while all is well, and another way after. */
  readonly skins: { material: THREE.MeshLambertMaterial; calm: THREE.Texture; danger: THREE.Texture }[];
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
  private readonly last = { x: 0, z: 0, time: 0 };
  private ceiling: THREE.MeshLambertMaterial | null = null;
  /** 0..1: how far the player leans over in a closet, to see past the frame of the doors. */
  private lean = 0;
  /** How high the player's eyes are, on the way between standing and crouching. */
  private eye = EYE_H;
  /** When the windows broke. */
  private brokeAt = 0;
  /** How worked up he looks: it follows the rules' number, but never jumps. */
  private mood = 0;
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
    const root = new THREE.Group();
    const skins: Building['skins'] = [];
    this.scene.background = new THREE.Color();
    this.scene.fog = new THREE.FogExp2(0, 0);
    this.torch.color.set(TORCH[story.id]);
    this.mood = this.lean = 0;
    this.eye = EYE_H;
    /** A material with this story's picture on it. The last building has a second, for before. */
    const painted = (draw: (room: Room) => HTMLCanvasElement, set?: (map: THREE.Texture) => void): THREE.MeshLambertMaterial => {
      const make = (room: Room): THREE.Texture => {
        const map = texture(draw(room));
        set?.(map);
        return map;
      };
      const material = new THREE.MeshLambertMaterial({ map: make(story.id) });
      if (story.id === 'unknown') skins.push({ material, calm: make('fine'), danger: material.map! });
      return material;
    };

    const place = (target: THREE.InstancedMesh, i: number, x: number, y: number, z: number, turn = 0): void => {
      this.spot.position.set(x, y, z);
      this.spot.rotation.set(0, turn, 0);
      this.spot.updateMatrix();
      target.setMatrixAt(i, this.spot.matrix);
    };

    // Walls, floor and ceiling.
    const walls = cellsWith(story, '#DW');
    const block = new THREE.InstancedMesh(
      new THREE.BoxGeometry(CELL, WALL_H, CELL),
      painted(paintWall),
      walls.length,
    );
    const [cols, rows] = [story.map[0]!.length, story.map.length];
    const tiled = painted(paintFloor, (map) => {
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(cols, rows);
      map.anisotropy = 4;
    });
    const ground = mesh(new THREE.PlaneGeometry(cols * CELL, rows * CELL), tiled);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((cols * CELL) / 2, 0, (rows * CELL) / 2);
    const ceiling = mesh(new THREE.PlaneGeometry(cols * CELL, rows * CELL), lit(0x24222a));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(ground.position.x, WALL_H, ground.position.z);
    root.add(block, ground, ceiling);
    this.ceiling = ceiling.material as THREE.MeshLambertMaterial;

    // Every so often, he looks out of the televisions.
    let hiding = 0;
    const screen =
      story.id === 'static'
        ? moving(96, 72, (ctx) => ((hiding += 0.09) % 7 < 1.5 ? paintSignal(ctx, 96, 72, 0.4) : paintStatic(ctx, 96, 72)))
        : null;
    cellsWith(story, 'o').forEach((cell, i) => {
      const piece = furniture(story.id, i, screen?.map ?? null);
      const { x, z } = middleOf(cell);
      piece.position.set(x, 0, z);
      root.add(piece);
    });

    const closets = game.closets.map(() => ({ closet: makeCloset(), doors: { x: 0, z: 0 } }));
    for (const { closet } of closets) root.add(closet.group);
    const { portraits, hang } = this.hangPictures(root, game, painted, screen?.map ?? null, place);
    const arrange = (now: readonly Cell[]): void => {
      const gone = ({ col, row }: Cell): boolean => now.some((cell) => cell.col === col && cell.row === row);
      walls.forEach((cell, i) => {
        const { x, z } = middleOf(cell);
        place(block, i, x, gone(cell) ? AWAY : WALL_H / 2, z);
      });
      block.instanceMatrix.needsUpdate = true;
      hang(gone);
      closets.forEach(({ closet, doors }, i) => {
        const cell = now[i];
        closet.group.visible = !!cell;
        if (!cell) return;
        const { x, z } = middleOf(cell);
        const way = middleOf(closetFront(story, cell));
        closet.group.position.set(x, 0, z);
        closet.group.rotation.y = Math.atan2(way.x - x, way.z - z);
        Object.assign(doors, { x: (x + way.x) / 2, z: (z + way.z) / 2 });
      });
    };
    const panes = cellsWith(story, 'W').map((cell) => {
      const { x, z } = middleOf(cell);
      const way = middleOf(closetFront(story, cell));
      const [dx, dz] = [(way.x - x) / CELL, (way.z - z) / CELL];
      return { x: x + (dx * CELL) / 2, z: z + (dz * CELL) / 2, dx, dz };
    });
    const windows = panes.length ? makeWindows(panes) : null;
    if (windows) root.add(windows.group);
    const pupils =
      story.id === 'watching'
        ? new THREE.InstancedMesh(new THREE.CircleGeometry(0.019, 12), new THREE.MeshBasicMaterial({ color: 0x0a0806 }), portraits.length * 2)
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

    // The jobs, each with a glow that shows across a dark room.
    const glowMap = texture(paintGlow());
    const todo = game.items.map((item) => {
      const job = makeJob(story.id, item);
      job.group.position.set(item.x, 0, item.z);
      // Its back to the wall it stands against.
      const { x, z } = middleOf({ col: Math.floor(item.x / CELL), row: Math.floor(item.z / CELL) });
      job.group.rotation.y = Math.atan2(x - item.x, z - item.z);
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glowMap, color: job.glow, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      glow.position.set(item.x, 1.1, item.z);
      glow.scale.setScalar(2.4);
      root.add(job.group, glow);
      return { job, glow };
    });
    const guests = game.guests.map((_, i) => makeGuest(i));
    for (const guest of guests) root.add(guest.group);

    const him = MONSTERS[story.id]();
    const himLight = new THREE.PointLight(ON_HIM[story.id], 0, 7, 1.6);
    root.add(him.group, himLight);

    this.scene.add(root);
    this.building = { root, him, himLight, jobs: todo, guests, closets, arrange, arranged: null, windows, screen, skins, doorLight, doorLamp, portraits, pupils };
  }

  private hangPictures(
    root: THREE.Group,
    { story, order }: Game,
    painted: (draw: (room: Room) => HTMLCanvasElement) => THREE.MeshLambertMaterial,
    screen: THREE.Texture | null,
    place: (target: THREE.InstancedMesh, i: number, x: number, y: number, z: number, turn: number) => void,
  ): { portraits: Building['portraits']; hang: (gone: (wall: Cell) => boolean) => void } {
    const spots = cellsWith(story, '.SMI').flatMap((cell: Cell) => {
      const { x, z } = middleOf(cell);
      return SIDES.flatMap(([c, r], side) => {
        const near = { col: cell.col + c, row: cell.row + r };
        if (tileAt(story, near) !== '#' || (cell.col * 3 + cell.row * 5 + side * 2) % PICTURES_EVERY[story.id]) return [];
        return [{ x: x + c * (CELL / 2 - 0.04), z: z + r * (CELL / 2 - 0.04), dx: -c, dz: -r, wall: near }];
      });
    });
    const frame = new THREE.InstancedMesh(
      new THREE.BoxGeometry(PICTURE.w + 0.14, PICTURE.h + 0.14, 0.06),
      lit(story.id === 'watching' ? 0xa07a30 : 0x2f221a),
      spots.length,
    );
    root.add(frame);
    const canvases = Array.from({ length: PICTURES_EACH }, (_, n) => {
      const mine = spots.filter((_, i) => i % PICTURES_EACH === n);
      const canvas = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(PICTURE.w, PICTURE.h),
        // In the shop, some of the posters are screens.
        screen && n === 0 ? new THREE.MeshBasicMaterial({ map: screen }) : painted((room) => paintPicture(room, n, order)),
        mine.length,
      );
      root.add(canvas);
      return { canvas, mine };
    });
    return {
      portraits: spots.filter((_, i) => i % PICTURES_EACH),
      // A picture goes with its piece of wall.
      hang: (gone) => {
        const put = (target: THREE.InstancedMesh, list: typeof spots, out: number): void => {
          list.forEach((p, i) => place(target, i, p.x + p.dx * out, gone(p.wall) ? AWAY : PICTURE.y, p.z + p.dz * out, Math.atan2(p.dx, p.dz)));
          target.instanceMatrix.needsUpdate = true;
          target.frustumCulled = false;
        };
        put(frame, spots, 0);
        for (const { canvas, mine } of canvases) put(canvas, mine, 0.035);
      },
    };
  }

  /** Every painted eye on the clown posters turns to the player. */
  private turnPupils({ portraits, pupils }: Building, { player }: Game): void {
    if (!pupils) return;
    portraits.forEach((p, i) => {
      // Along the wall, seen from in front of it.
      const [rx, rz] = [p.dz, -p.dx];
      const [tx, tz] = [player.x - p.x, player.z - p.z];
      const aside = (tx * rx + tz * rz) / Math.max(0.5, Math.hypot(tx, tz));
      [-1, 1].forEach((side, eye) => {
        const at = side * POSTER_EYES.apart * PICTURE.w + aside * 0.024;
        this.spot.position.set(p.x + rx * at + p.dx * 0.04, PICTURE.y + (0.5 - POSTER_EYES.y) * PICTURE.h, p.z + rz * at + p.dz * 0.04);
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
    const dt = Math.min(0.1, Math.max(0, time - this.last.time));

    this.stride += Math.hypot(player.x - this.last.x, player.z - this.last.z);
    Object.assign(this.last, { x: player.x, z: player.z, time });
    const bob = calm ? 0 : Math.sin(this.stride * 3.6) * 0.035;
    this.eye += ((player.crouched ? EYE_CROUCHED : EYE_H) - this.eye) * Math.min(1, dt * 9);
    this.camera.position.set(player.x, this.eye + bob, player.z);
    this.camera.rotation.set(player.pitch, player.yaw, 0);
    this.lean += ((hidden(game) && caught === null ? 1 : 0) - this.lean) * Math.min(1, dt * 4);
    this.camera.translateX(-0.3 * this.lean);
    this.light(b, game, time, caught !== null, calm);

    // A statue changes only while he is walking, so he can jump straight to how he looks now.
    const target = rage(game);
    this.mood = brain === 'statue' || caught !== null ? target : this.mood + (target - this.mood) * Math.min(1, dt * 3.5);
    b.him.group.visible = him.here || caught !== null;
    b.him.group.position.set(him.x, 0, him.z);
    b.him.group.rotation.y = him.yaw;
    b.him.animate(time, { walking: him.walking && caught === null, brain, rage: this.mood });
    if (caught !== null) this.comeClose(b, game, time, caught, calm);
    // From low down in front of him, so the shadows on his face run the wrong way.
    const front = b.him.group.rotation.y;
    b.himLight.position.set(b.him.group.position.x + Math.sin(front) * 0.85, 0.75, b.him.group.position.z + Math.cos(front) * 0.85);
    b.himLight.intensity = !b.him.group.visible || game.stage === 'calm' ? 0 : caught === null ? 2.6 : 3.4;
    if (story.id === 'unknown') b.himLight.color.set(BRAIN_LIGHT[brain]);

    if (b.arranged !== game.closets) {
      b.arrange(game.closets);
      b.arranged = game.closets;
    }
    const broken = story.goal === 'chores' && game.stage === 'danger';
    if (!broken) this.brokeAt = time;
    b.windows?.animate(broken, calm ? Infinity : time - this.brokeAt);
    b.screen?.tick(time);
    const now = jobs(game);
    b.jobs.forEach(({ job, glow }, i) => {
      const item = game.items[i]!;
      job.group.visible = now.includes(item);
      glow.visible = job.group.visible && !item.got && (game.stage === 'danger' ? story.goal !== 'chores' : story.goal !== 'party');
      job.set(item.got);
      job.animate(time);
    });
    b.guests.forEach((guest, i) => {
      const { x, z, yaw, caught: gone } = game.guests[i]!;
      guest.group.position.set(x, 0, z);
      guest.group.rotation.y = gone ? 0 : yaw;
      // One who runs right through you would fill the view with the inside of his head.
      guest.group.visible = distance(guest.group.position, player) > 0.6;
      guest.animate(time, game.stage === 'danger', gone);
    });
    for (const { closet, doors } of b.closets) closet.animate(distance(doors, player), game.stage === 'danger');
    const open = doorOpen(game);
    b.doorLamp.color.set(broken ? 0x140806 : open ? 0x33ff77 : 0xff3322);
    b.doorLight.color.set(open ? 0x33ff77 : 0xff3322);
    b.doorLight.intensity = broken ? 0 : open ? 7 : 3;
    this.turnPupils(b, game);
    this.renderer.render(this.scene, this.camera);
  }

  /** The lights: on or off for the whole building, and a torch that fails as he comes near. */
  private light(b: Building, game: Game, time: number, caught: boolean, calm: boolean): void {
    const { story, him, player, stage } = game;
    const well = stage === 'calm';
    const now = (well ? CALM : DANGER)[story.id];
    (this.scene.background as THREE.Color).set(now.fog);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.set(now.fog);
    fog.density = now.thick;
    this.ambient.color.set(now.ambient);
    this.ambient.groundColor.set(well ? now.ambient : 0x1a1410);
    this.ceiling?.color.set(well ? (story.id === 'unknown' ? 0xffffff : 0x9a9284) : 0x24222a);
    if (story.goal === 'party' && well) this.ambient.color.setHSL((time * 0.04) % 1, 0.55, 0.72);
    this.ambient.intensity = now.strength;
    for (const skin of b.skins) skin.material.map = well ? skin.calm : skin.danger;

    const near = him.here && !well ? Math.max(0, 1 - distance(him, player) / TORCH_FAILS_AT) : 0;
    const flicker = calm ? 0.4 : 0.35 + 0.35 * Math.sin(time * 6.1) * Math.sin(time * 2.3);
    // In a closet the torch would only light up the back of the doors.
    this.torch.intensity = caught ? 5 : hidden(game) ? 0.6 : now.torch * (1 - near * flicker);
  }

  /** Caught: he comes out of the dark in front of the player, wherever there is room, until his face is all there is. */
  private comeClose(b: Building, game: Game, time: number, caught: number, calm: boolean): void {
    const { player, him, story } = game;
    const lunge = Math.min(1, caught * 2.6) ** 2;
    const face = b.him.face(brainOf(game));
    const head = new THREE.Vector3();
    const turned = b.him.group.rotation.y;
    b.him.group.position.set(0, 0, 0);
    b.him.group.rotation.y = 0;
    b.him.group.updateMatrixWorld(true);
    face.getWorldPosition(head);
    b.him.group.rotation.y = turned;
    // How far he stands from the player, so that his head and not his feet ends up this near.
    const far = head.z + 1.9 - lunge * (story.id === 'static' ? 1.05 : 1.2);
    // The free way nearest to where he really was.
    const towards = player.yaw - bearing(player, him);
    const ahead = (yaw: number, d: number) => ({ x: player.x - Math.sin(yaw) * d, z: player.z - Math.cos(yaw) * d });
    const turns = [0, 1, -1, 2, -2, 3, -3, 4].map((n) => towards + (n * Math.PI) / 4);
    const yaw = turns.find((turn) => canSee(story, player, ahead(turn, far + 0.4))) ?? towards;
    const at = ahead(yaw, far);
    b.him.group.position.set(at.x, 0, at.z);
    b.him.group.rotation.y = yaw;
    this.camera.position.y += (head.y - 0.06 - this.camera.position.y) * Math.min(1, caught * 4);
    const to = ahead(yaw, far - head.z);
    this.camera.lookAt(to.x, head.y - 0.06, to.z);
    if (!calm) this.camera.rotation.z = Math.sin(time * 38) * 0.045 * Math.max(0, 1 - caught * 0.8);
  }

  private clear(): void {
    if (!this.building) return;
    this.scene.remove(this.building.root);
    freeAll(this.building.root);
    for (const skin of this.building.skins) {
      skin.calm.dispose();
      skin.danger.dispose();
    }
    this.building = null;
  }

  dispose(): void {
    this.clear();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
