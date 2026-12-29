/**
 * Horror Hub — the Three.js view: builds a story's rooms from its map and draws them through the
 * player's eyes. It only reads the game; horrorRules.ts decides everything that happens.
 *
 * Called by: ./HorrorHubScene.ts
 */
import * as THREE from 'three';
import { paint, paintFloor, paintGlow, paintPicture, paintSignal, paintStatic, paintWall, PICTURES_EACH, POSTER_EYES, type Room } from './horrorArt';
import { makeGuest, MONSTERS, type Monster } from './horrorCast';
import { makeFactory, type Factory } from './horrorFactory';
import { lit, mesh, moving, texture } from './horrorHeads';
import { furniture, makeCloset, makeJob, makeWindows, paintDoor, type Closet, type Job, type Windows } from './horrorProps';
import {
  ahead,
  bearing,
  brainOf,
  canSee,
  CELL,
  cellsWith,
  closetFront,
  distance,
  doorOpen,
  dread,
  FRIGHTS,
  hidden,
  jobs,
  lightsOut,
  lunge,
  middleOf,
  rage,
  seemsFine,
  SWALLOW,
  tileAt,
  type Brain,
  type Cell,
  type Game,
  type Point,
  type StoryId,
} from './horrorRules';
import { theUnknown } from './horrorUnknown';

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
/** The real factory: hardly any light but the torch, which has to be stronger for real surfaces. */
const REAL: Light = { fog: 0x030302, thick: 0.058, ambient: 0x8b98a2, strength: 1.35, torch: 68 };
/** How a lamp's light reaches, and how strong it is on a good day. */
const LAMP_AT = 10;
const LAMP = 17;
/** The light on the inside of his mouth. */
const LUNGE_LIGHT = 1.6;

/** A jump at your face: how near he is, 0 where he stood and 1 when there is nothing else to see, and how far his mouth has closed round you. */
interface Leap {
  readonly near: number;
  readonly shut: number;
  /** Seconds he has had you. */
  readonly since: number;
}
/** From this far his mouth fills the screen, in m, and from this far for someone who has asked for less movement. */
const FACE_TO_FACE = 0.3;
const FACE_TO_FACE_CALM = 0.95;

function freeAll(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh || obj instanceof THREE.Sprite || obj instanceof THREE.Points)) return;
    obj.geometry.dispose();
    for (const material of [obj.material].flat() as THREE.Material[]) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    }
    if (obj instanceof THREE.InstancedMesh) obj.dispose();
    if (obj instanceof THREE.SkinnedMesh) obj.skeleton.dispose();
  });
}

/** What the glass of a torch does to its light: a bright middle, a ring, and dirt. */
function paintBeam(): HTMLCanvasElement {
  return paint(256, 256, (ctx) => {
    const beam = ctx.createRadialGradient(128, 128, 0, 128, 128, 126);
    [[0, '#fff'], [0.28, '#ececec'], [0.45, '#b4b4b4'], [0.52, '#c6c6c6'], [0.6, '#939393'], [0.86, '#646464'], [1, '#000']].forEach(([at, tone]) => beam.addColorStop(at as number, tone as string));
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = beam;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 46; i++) {
      ctx.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.13})`;
      ctx.beginPath();
      ctx.arc(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 13, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** What is standing for the current story. */
interface Building {
  readonly root: THREE.Group;
  /** The painted rooms. The last story has real ones behind them. */
  readonly plain: THREE.Group;
  factory: Factory | null;
  him: Monster;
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
  /** The door with its lamp, and where it was last put. */
  readonly doorParts: THREE.Group;
  readonly doorPanel: THREE.Mesh;
  readonly doorLight: THREE.PointLight;
  readonly doorLamp: THREE.MeshBasicMaterial;
  readonly portraits: { x: number; z: number; dx: number; dz: number }[];
  readonly pupils: THREE.InstancedMesh | null;
}

export class HorrorWorld {
  private readonly canvas = document.createElement('canvas');
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 60);
  private readonly ambient = new THREE.HemisphereLight(0xffffff, 0x1a1410, 1);
  private readonly torch = new THREE.SpotLight(0xffffff, 0, 26, 0.62, 0.7, 1.1);
  private building: Building | null = null;
  private stride = 0;
  private readonly last = { x: 0, z: 0, time: 0 };
  private ceiling: THREE.MeshLambertMaterial | null = null;
  /** 0..1: how far the player leans over in a closet, to see past the frame of the doors. */
  private lean = 0;
  /** 0..1: how much of the picture is gone, inside his mouth. */
  private shut = 0;
  /** How far up the view goes, with nobody at your throat. */
  private fov = FOV;
  /** How high the player's eyes are, on the way between standing and crouching. */
  private eye = EYE_H;
  /** When the windows broke. */
  private brokeAt = 0;
  /** How worked up he looks: it follows the rules' number, but never jumps. */
  private mood = 0;
  private readonly spot = new THREE.Object3D();
  private readonly eyes = new THREE.Vector3();
  private readonly lamp = new THREE.PointLight(0xffb870, 0, LAMP_AT, 1.7);
  /** The grain of a film and the dark at its edges, over the whole picture. */
  private readonly film = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, dark: { value: 1 }, shut: { value: 0 } },
      vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 at; uniform float time; uniform float dark; uniform float shut;
        float speck(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + time * 43.7) * 43758.5453); }
        void main() {
          float edge = smoothstep(0.45, 1.5, length(at)) * 0.82 * dark;
          float grain = speck(floor(gl_FragCoord.xy / 1.5)) * 0.05;
          gl_FragColor = vec4(vec3(grain) * dark * (1.0 - shut), mix(edge + grain * 0.5, 1.0, shut));
        }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );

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
    this.torch.shadow.mapSize.setScalar(coarse ? 512 : 1024);
    this.torch.shadow.camera.near = 0.2;
    Object.assign(this.torch.shadow, { bias: -0.0006, normalBias: 0.012 });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.film.frustumCulled = false;
    this.film.renderOrder = 99;
    this.camera.add(this.torch, this.torch.target);
    this.scene.add(this.camera, this.ambient, this.lamp, this.film);
  }

  /** Fits the picture to the screen. Returns half the width of the view, as an angle. */
  resize(width: number, height: number): number {
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.fov = this.fov = width < height ? FOV_UPRIGHT : FOV;
    this.camera.updateProjectionMatrix();
    // A little over, because he is wider than the point he stands on.
    return Math.atan(Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect) + 0.08;
  }

  /** Builds the rooms for a new game and takes the old ones down. */
  show(game: Game): void {
    this.clear();
    const { story } = game;
    const root = new THREE.Group();
    const plain = new THREE.Group();
    root.add(plain);
    const skins: Building['skins'] = [];
    this.scene.background = new THREE.Color();
    this.scene.fog = new THREE.FogExp2(0, 0);
    this.torch.color.set(TORCH[story.id]);
    this.mood = this.lean = this.shut = 0;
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
    const walls = cellsWith(story, '#DWE');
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
    plain.add(block, ground, ceiling);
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
      plain.add(piece);
    });

    const closets = game.closets.map(() => ({ closet: makeCloset(), doors: { x: 0, z: 0 } }));
    for (const { closet } of closets) root.add(closet.group);
    const { portraits, hang } = this.hangPictures(plain, game, painted, screen?.map ?? null, place);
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

    // The way out, which the last story moves.
    const panel = mesh(new THREE.PlaneGeometry(1.6, 2.4), new THREE.MeshLambertMaterial({ map: texture(paintDoor()) }), 0, 1.2, 0.03);
    const doorLamp = new THREE.MeshBasicMaterial({ color: 0xff3322 });
    const doorLight = new THREE.PointLight(0xff3322, 3, 9, 1.6);
    doorLight.position.set(0, 2.3, 0.73);
    const doorParts = new THREE.Group();
    doorParts.add(panel, mesh(new THREE.BoxGeometry(0.5, 0.16, 0.12), doorLamp, 0, 2.62, 0.03), doorLight);
    root.add(doorParts);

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
    this.building = { root, plain, factory: null, him, himLight, jobs: todo, guests, closets, arrange, arranged: null, windows, screen, skins, doorLight, doorLamp, doorParts, doorPanel: panel, portraits, pupils };
    const real = story.id === 'unknown';
    // The same number of lights from the start: another one later would mean a wait in the middle of a fright.
    this.lamp.visible = this.torch.castShadow = this.film.visible = real;
    this.torch.map?.dispose();
    this.torch.map = real ? texture(paintBeam()) : null;
    if (real && !this.scene.environment) this.scene.environment = this.reflections();
    this.renderer.toneMapping = real ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    if (real) void this.makeReal(this.building, game);
  }

  /** What wet floors and wet skin have to reflect: a dark room with a few dim lamps and doorways in it. */
  private reflections(): THREE.Texture {
    const room = new THREE.Scene();
    room.add(new THREE.Mesh(new THREE.BoxGeometry(12, 6, 12), new THREE.MeshBasicMaterial({ color: 0x07080a, side: THREE.BackSide })));
    for (const [x, y, z, w, d, color, power] of [[0, 2.7, 0, 1.2, 1.2, 0xffc890, 5], [-4, 2.8, 3, 0.8, 2.4, 0xffb070, 2.5], [4, 2.8, -4, 2.4, 0.8, 0x9fc0d8, 2.5], [5.6, 0, 1, 0.1, 1.6, 0x88a0a8, 1.1], [-2, 0, -5.6, 1.6, 0.1, 0xb07850, 1]] as const) {
      const glow = new THREE.MeshBasicMaterial({ color });
      glow.color.multiplyScalar(power);
      room.add(mesh(new THREE.BoxGeometry(w, y > 1 ? 0.1 : 2.4, d), glow, x, y, z));
    }
    const maker = new THREE.PMREMGenerator(this.renderer);
    const made = maker.fromScene(room, 0.03).texture;
    maker.dispose();
    freeAll(room);
    return made;
  }

  /** Fetches the creature and the factory it lives in. Until then, or if they cannot be had, the painted ones do. */
  private async makeReal(b: Building, game: Game): Promise<void> {
    try {
      const [him, factory] = await Promise.all([theUnknown(), makeFactory(game.story)]);
      if (this.building !== b) {
        freeAll(him.group);
        freeAll(factory.root);
        return;
      }
      b.root.remove(b.him.group);
      freeAll(b.him.group);
      for (const { job } of b.jobs) {
        job.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.userData.metal) Object.assign(obj, { material: factory.metal, castShadow: true, receiveShadow: true });
        });
      }
      b.root.add(him.group, factory.root);
      b.doorParts.add(factory.door);
      Object.assign(b, { him, factory });
      // Everything is made ready now, not at the moment the lights go out.
      this.renderer.compile(this.scene, this.camera);
      b.root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        for (const value of Object.values(obj.material as object)) if (value instanceof THREE.Texture) this.renderer.initTexture(value);
      });
    } catch (error) {
      console.warn('Horror Hub: the real factory did not load', error);
    }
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
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    this.lean += ((hidden(game) && caught === null ? 1 : 0) - this.lean) * Math.min(1, dt * 4);
    this.camera.translateX(-0.3 * this.lean);
    const leap = b.factory ? this.leap(game, caught, calm) : null;
    // Before he jumps, and when it is all over, there is nothing to see of him but his eyes.
    const black = lightsOut(game) || (!!leap && caught !== null && leap.near === 0);
    this.light(b, game, time, caught !== null, calm, black);
    this.shut = Math.max(leap?.shut ?? 0, this.shut - dt * 3.5);
    (this.film.material as THREE.ShaderMaterial).uniforms.shut!.value = this.shut;

    if (caught === null) this.stage(b, game, time, calm);
    // A statue changes only while he is walking, so he can jump straight to how he looks now.
    const target = rage(game);
    const { fright } = game;
    this.mood = brain === 'statue' || fright?.shown || caught !== null ? target : this.mood + (target - this.mood) * Math.min(1, dt * 3.5);
    b.him.group.visible = him.here || caught !== null;
    b.him.group.position.set(him.x, 0, him.z);
    b.him.group.rotation.set(0, him.yaw, 0);
    const sunk = caught === null ? this.showHim(b, game, calm) : 0;
    if (caught !== null && leap) this.comeClose(b, game, time, 0, true);
    if (leap) this.jumpAt(b, player.yaw, leap, time, calm);
    const mouth = leap ? leap.near * (1 - leap.shut) : undefined;
    b.him.animate(time, { walking: him.walking && caught === null, brain, rage: this.mood, dark: black, to: this.camera.getWorldPosition(this.eyes), sunk, open: mouth });
    if (leap) this.bring(b, leap, calm);
    if (caught !== null && !leap) this.comeClose(b, game, time, caught, calm);
    // From low down in front of him, so the shadows on his face run the wrong way.
    const front = b.him.group.rotation.y;
    b.himLight.position.set(b.him.group.position.x + Math.sin(front) * 0.85, 0.75, b.him.group.position.z + Math.cos(front) * 0.85);
    b.himLight.intensity = !b.him.group.visible || (seemsFine(game) && !leap) || black ? 0 : b.factory ? 0.45 : caught !== null ? 3.4 : 2.6;
    if (leap && leap.near > 0) {
      // In his mouth: a light from where you are, or it would be lost in his own shadow.
      b.himLight.position.copy(this.eyes).y -= 0.12;
      b.himLight.intensity = LUNGE_LIGHT * leap.near * (1 - leap.shut);
      this.torch.intensity *= 1 - 0.88 * leap.near;
    }
    // A pale light in his mouth: in his own red it would look like blood.
    if (story.id === 'unknown') b.himLight.color.set(leap?.near ? 0xd8dcc8 : BRAIN_LIGHT[brain]);

    if (b.arranged !== game.closets) {
      b.arrange(game.closets);
      b.arranged = game.closets;
    }
    const doorAt = middleOf(closetFront(story, { col: Math.floor(game.door.x / CELL), row: Math.floor(game.door.z / CELL) }));
    b.doorParts.position.set((game.door.x + doorAt.x) / 2, 0, (game.door.z + doorAt.z) / 2);
    b.doorParts.rotation.y = Math.atan2(doorAt.x - game.door.x, doorAt.z - game.door.z);
    const broken = story.goal === 'chores' && game.stage === 'danger';
    if (!broken) this.brokeAt = time;
    b.windows?.animate(broken, calm ? Infinity : time - this.brokeAt);
    b.screen?.tick(time);
    const now = jobs(game);
    b.jobs.forEach(({ job, glow }, i) => {
      const item = game.items[i]!;
      job.group.visible = now.includes(item);
      glow.visible = job.group.visible && !item.got && !black && (game.stage === 'danger' ? story.goal !== 'chores' : story.goal !== 'party');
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
    b.doorLight.intensity = broken || black ? 0 : open ? 7 : 3;
    this.turnPupils(b, game);
    this.renderer.render(this.scene, this.camera);
  }

  /** The lights: on or off for the whole building, and a torch that fails as he comes near. */
  private light(b: Building, game: Game, time: number, caught: boolean, calm: boolean, black: boolean): void {
    const { story, him, player } = game;
    const well = seemsFine(game);
    const real = b.factory && !well;
    const now = real ? REAL : (well ? CALM : DANGER)[story.id];
    this.scene.environmentIntensity = black ? 0 : 0.5;
    b.plain.visible = !real;
    b.doorPanel.visible = !real;
    if (b.factory) b.factory.root.visible = b.factory.door.visible = !!real;
    (this.scene.background as THREE.Color).set(now.fog);
    const fog = this.scene.fog as THREE.FogExp2;
    if (black) (this.scene.background as THREE.Color).set(0);
    fog.color.copy(this.scene.background as THREE.Color);
    fog.density = now.thick;
    this.ambient.color.set(now.ambient);
    this.ambient.groundColor.set(well ? now.ambient : 0x1a1410);
    this.ceiling?.color.set(well ? (story.id === 'unknown' ? 0xffffff : 0x9a9284) : 0x24222a);
    if (story.goal === 'party' && well) this.ambient.color.setHSL((time * 0.04) % 1, 0.55, 0.72);
    // While all seems well, a little less well with every job.
    this.ambient.intensity = black ? 0 : now.strength * (1 - 0.5 * dread(game));
    for (const skin of b.skins) skin.material.map = well ? skin.calm : skin.danger;

    const near = him.here && !well ? Math.max(0, 1 - distance(him, player) / TORCH_FAILS_AT) : 0;
    const flicker = calm ? 0.4 : 0.35 + 0.35 * Math.sin(time * 6.1) * Math.sin(time * 2.3);
    // In a closet the torch would only light up the back of the doors.
    this.torch.intensity = black ? 0 : caught ? (real ? 34 : 5) : hidden(game) ? 0.6 : now.torch * (1 - near * flicker * (game.fright ? 0 : 1));
    (this.film.material as THREE.ShaderMaterial).uniforms.time!.value = calm ? 0 : Math.floor(time * 24) % 97;
    (this.film.material as THREE.ShaderMaterial).uniforms.dark!.value = well ? 0.35 : 1;
    this.lamp.intensity = 0;
    if (!b.factory || !real) return;
    // The lamp overhead sags and comes back, and now and then it gives up for a while.
    const over = b.factory.lamps.filter((lamp) => canSee(story, player, lamp)).sort((p, q) => distance(p, player) - distance(q, player))[0];
    const out = Math.sin(time * 0.53) + Math.sin(time * 0.31 + 2) > 1.25;
    const power = black || caught || game.fright ? 0 : out ? 0.03 : 0.62 + (calm ? 0 : 0.2 * Math.sin(time * 5.3) * Math.sin(time * 1.9) + 0.08 * Math.sin(time * 11));
    if (over) {
      this.lamp.position.set(over.x, WALL_H - 0.55, over.z);
      this.lamp.intensity = LAMP * power * (1 - near * 0.7) * THREE.MathUtils.smoothstep(LAMP_AT - distance(over, player), 0, 3);
    }
    b.factory.animate(time, this.camera.position, power, this.torch.intensity / now.torch);
  }

  /** What a fright does to the building and to the player's footing. */
  private stage(b: Building, { fright, him }: Game, time: number, calm: boolean): void {
    if (!fright) return;
    const since = fright.for - FRIGHTS[fright.kind][0];
    if (fright.kind === 'burst' && fright.shown) b.factory?.breakFloor(him);
    const rumble = (fright.kind === 'rumble' || fright.kind === 'burst') && !fright.shown ? Math.sin(Math.min(1, fright.for) * Math.PI * 0.5) : 0;
    const hit = fright.shown && fright.kind !== 'blink' ? Math.exp(-since * 3) : 0;
    if (calm) return;
    this.camera.position.x += Math.sin(time * 33) * (0.008 * rumble + 0.03 * hit);
    this.camera.position.y += Math.sin(time * 41) * (0.014 * rumble + 0.04 * hit);
    this.camera.rotation.z += Math.sin(time * 27) * (0.006 * rumble + 0.03 * hit);
  }

  /** Where he is in his jump at your face, if he is about to or in the middle of one. */
  private leap(game: Game, caught: number | null, calm: boolean): Leap | null {
    const now = lunge(game, caught);
    if (!now) return null;
    const { since, hold } = now;
    // He has let go of you: only his eyes are left.
    if (caught !== null && since > hold + SWALLOW + 0.1) return { near: 0, shut: 0, since };
    return {
      near: Math.max(0, Math.min(1, since / (calm ? 0.6 : 0.13))) ** 2,
      shut: THREE.MathUtils.smoothstep(since, hold, hold + SWALLOW),
      since,
    };
  }

  /** Turns him to you and throws the camera about as he hits you. */
  private jumpAt(b: Building, yaw: number, { near, shut, since }: Leap, time: number, calm: boolean): void {
    if (near > 0) b.him.group.rotation.y = yaw;
    const hit = calm ? 0 : near * (1 - shut) * (0.45 + Math.exp(-since * 5));
    this.camera.position.x += Math.sin(time * 37) * 0.028 * hit;
    this.camera.position.y += Math.sin(time * 43 + 1) * 0.034 * hit;
    this.camera.rotation.z += Math.sin(time * 29) * 0.085 * hit;
    this.camera.fov = this.fov + (calm ? 0 : 15 * near);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
    this.bring(b, { near, shut, since }, calm);
  }

  /** Moves him so that his mouth, and not his feet, is in front of your eyes. */
  private bring(b: Building, { near, shut, since }: Leap, calm: boolean): void {
    if (near <= 0) return;
    b.him.group.updateMatrixWorld(true);
    const mouth = b.him.face('hunter').getWorldPosition(this.spot.position);
    const far = calm ? FACE_TO_FACE_CALM : FACE_TO_FACE - Math.min(0.1, since * 0.09) - shut * 0.42;
    const to = this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(far).add(this.camera.position);
    b.him.group.position.addScaledVector(to.sub(mouth), near);
  }

  /** Where a fright puts him: up through the floor, down from the ceiling, or straight at you. Returns how deep he stands. */
  private showHim(b: Building, game: Game, calm: boolean): number {
    const { fright, him, player } = game;
    if (!fright?.shown || !b.factory || fright.kind === 'blink') return 0;
    const since = fright.for - FRIGHTS[fright.kind][0];
    const quick = Math.min(1, since / (calm ? 0.5 : 0.2));
    const out = 1 - (1 - quick) ** 3;
    const { group } = b.him;
    const nearer = Math.min(0.75, distance(him, player) - 1.5) * out;
    group.position.x += Math.sin(him.yaw) * nearer;
    group.position.z += Math.cos(him.yaw) * nearer;
    if (fright.kind === 'burst') {
      group.position.y = -2.4 + out * 2.2;
      return 0.2;
    }
    if (fright.kind === 'drop') {
      group.position.y = WALL_H + 2.2 - out * 1.9;
      group.rotation.z = Math.PI;
      return 0.3;
    }
    return 0;
  }

  /** Caught: he comes out of the dark in front of the player, wherever there is room, until his face is all there is. */
  private comeClose(b: Building, game: Game, time: number, caught: number, calm: boolean): void {
    const { player, him, story } = game;
    const lunge = Math.min(1, caught * 2.6) ** 2;
    const face = b.him.face(brainOf(game));
    const head = new THREE.Vector3();
    const turned = b.him.group.rotation.y;
    b.him.group.position.set(0, 0, 0);
    b.him.group.rotation.set(0, 0, 0);
    b.him.group.updateMatrixWorld(true);
    face.getWorldPosition(head);
    b.him.group.rotation.y = turned;
    // How far he stands from the player, so that his head and not his feet ends up this near.
    const far = head.z + 1.9 - lunge * (story.id === 'static' ? 1.05 : 1.2);
    // The free way nearest to where he really was.
    const towards = player.yaw - bearing(player, him);
    const turns = [0, 1, -1, 2, -2, 3, -3, 4].map((n) => towards + (n * Math.PI) / 4);
    const yaw = turns.find((turn) => canSee(story, player, ahead(player, turn, far + 0.4))) ?? towards;
    const at = ahead(player, yaw, far);
    b.him.group.position.set(at.x, 0, at.z);
    b.him.group.rotation.y = yaw;
    this.camera.position.y += (head.y - 0.06 - this.camera.position.y) * Math.min(1, caught * 4);
    const to = ahead(player, yaw, far - head.z);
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
    this.scene.environment?.dispose();
    this.torch.map?.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
