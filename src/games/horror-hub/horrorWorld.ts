/**
 * Horror Hub — the Three.js view: builds a story's rooms from its map and draws them through the
 * player's eyes. It only reads the game; horrorRules.ts decides everything that happens.
 *
 * Called by: ./HorrorHubScene.ts
 */
import * as THREE from 'three';
import { paint, paintFloor, paintGlow, paintPicture, paintSignal, paintStatic, paintWall, PICTURES_EACH, POSTER_EYES, PRINT, type Room } from './horrorArt';
import { paintedGuests, paintedMonster, realGuests, realMonster, type Guest, type Monster } from './horrorCast';
import { hasMirror, mirrorAt, type Chase } from './horrorChase';
import { castChase, makeCorridor, type Cast, type Corridor } from './horrorCorridor';
import { makeFactory, type Factory } from './horrorFactory';
import { hand, lit, mesh, moving, texture } from './horrorHeads';
import { makeKit, pieces, type Kit } from './horrorKit';
import { crates, makeCloset, makeDoor, makeJob, makeWindows, paintDoor, television, type Closet, type Job, type Windows } from './horrorProps';
import { makeLocked, makeLockedJob } from './horrorLocked';
import { hasPicture, HATCH, makeRooms, PICTURE, SIDES, WALL_H, type Rooms } from './horrorRooms';
import {
  ahead,
  bearing,
  brainOf,
  canSee,
  cellOf,
  CELL,
  cellsWith,
  closetFront,
  CLOWN,
  distance,
  doorOpen,
  dread,
  FRIGHTS,
  heightAt,
  hidden,
  jobs,
  lightsOut,
  lunge,
  middleOf,
  rage,
  seemsFine,
  STAB,
  SWALLOW,
  tileAt,
  type Cell,
  type Game,
  type Point,
  type StoryId,
} from './horrorRules';
import { theUnknown } from './horrorUnknown';

const EYE_H = 1.6;
const EYE_CROUCHED = 0.85;
/** Under the floor, where a piece of wall waits while a closet stands in its place. */
const AWAY = -50;
/** How far up the view goes; a phone held upright gets more, or it would be a slot. */
const FOV = 70;
const FOV_UPRIGHT = 84;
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
  static: { fog: 0x030507, thick: 0.05, ambient: 0x8fa8bc, strength: 1.9, torch: 66 },
  // Every light is off, the torch as well: there is only the moon.
  inside: { fog: 0x010204, thick: 0.045, ambient: 0x5a78b0, strength: 7.5, torch: 0 },
  watching: { fog: 0x0a0405, thick: 0.045, ambient: 0xb08478, strength: 2.2, torch: 66 },
  unknown: { fog: 0x0d0302, thick: 0.08, ambient: 0xa8402c, strength: 0.5, torch: 24 },
};
/** While everything is still all right. */
const CALM: Record<StoryId, Light> = {
  static: DANGER.static,
  inside: { fog: 0x120b06, thick: 0.028, ambient: 0xffdcb0, strength: 2.6, torch: 9 },
  watching: { fog: 0x140a0c, thick: 0.028, ambient: 0xffd8c4, strength: 9, torch: 14 },
  unknown: { fog: 0xcdeeff, thick: 0.02, ambient: 0xffffff, strength: 3.1, torch: 0 },
};
/** The torch's colour, and the light on him. */
const TORCH: Record<StoryId, number> = { static: 0xe8f0ff, inside: 0xffe6b8, watching: 0xffeccb, unknown: 0xffe0c0 };
const ON_HIM: Record<StoryId, number> = { static: 0x9fc8ff, inside: 0x8ea6d8, watching: 0xffb080, unknown: 0xff5030 };
/** The layers of what is upstairs and downstairs. */
const FLOORS = { up: 1, down: 2 };
/** The light that shines down from the nearest lamp: its colour, and how strong it is on a good day and after. */
const OVERHEAD: Record<Exclude<StoryId, 'unknown'>, { color: number; calm: number; danger: number }> = {
  static: { color: 0xc4e2ff, calm: 170, danger: 170 },
  inside: { color: 0xffc888, calm: 125, danger: 0 },
  watching: { color: 0xffc890, calm: 230, danger: 100 },
};
/** The light on him from below, so that he is never only a hole in the dark. */
const ON_HIM_STRENGTH: Record<StoryId, readonly [far: number, caught: number]> = { static: [0.5, 0.9], inside: [1.7, 8], watching: [0.4, 0.5], unknown: [2.6, 3.4] };
/** The moon, through the nearest window: how strong it is, how far out it is and how high. */
const MOON = { color: 0xa9c4ff, strength: 420, out: 4.6, up: 5.2 };
/** From this near, his being there makes the torch fail. */
const TORCH_FAILS_AT = 8;
/** The real factory: hardly any light but the torch, which has to be stronger for real surfaces. */
const REAL: Light = { fog: 0x030302, thick: 0.058, ambient: 0x8b98a2, strength: 1.35, torch: 68 };
/** How a lamp's light reaches, and how strong it is on a good day. */
const LAMP_AT = 10;
const LAMP = 17;
/** A little of a lamp's light goes everywhere. */
const LAMP_AROUND = 5;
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
/** The clown's whole face is meant to be seen. */
const CLOWN_TO_FACE = 0.42;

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
  /** The painted rooms of the last story, which has real ones behind them. */
  readonly plain: THREE.Group;
  factory: Factory | null;
  /** The real rooms of the other three. */
  readonly rooms: Rooms | null;
  him: Monster;
  readonly himLight: THREE.PointLight;
  /** One for each of the game's items, in the same order. */
  readonly jobs: { job: Job; glow: THREE.Sprite }[];
  guests: Guest[];
  readonly closets: { closet: Closet }[];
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
  readonly doorPanel: THREE.Object3D;
  readonly doorLight: THREE.PointLight;
  readonly doorLamp: THREE.MeshBasicMaterial;
  readonly portraits: Rooms['portraits'];
  readonly pupils: THREE.InstancedMesh | null;
}

/** One of his hands as he has you: the long fingers of a monster's hand, hanging down from its wrist, each with a nail like a knife, and his arm behind it. */
function claw(): THREE.Group {
  const skin = new THREE.MeshStandardMaterial({ color: 0x5c5747, roughness: 0.8 });
  const nail = new THREE.MeshStandardMaterial({ color: 0xe3d6b0, roughness: 0.3 });
  // His sleeve is as dark as the rest of him.
  const made = new THREE.Group().add(hand(skin, 1), mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.9, 10).translate(0, 0.42, 0), lit(0x0b0b0d)));
  // Where horrorHeads' hand() ends its four fingers and its thumb.
  const tips = [0, 1, 2, 3].map((i) => [(i - 1.5) * 0.06, -0.09 - 0.38 * (1 - Math.abs(i - 1.3) * 0.13)] as const);
  for (const [x, y] of [...tips, [0.1, -0.24] as const]) {
    const one = mesh(new THREE.ConeGeometry(0.015, 0.24, 8).translate(0, 0.1, 0), nail, x, y, -0.05);
    one.rotation.x = Math.PI - 0.3;
    made.add(one);
  }
  made.traverse((part) => (part.castShadow = true));
  made.scale.setScalar(0.5);
  return made;
}

export class HorrorWorld {
  private readonly canvas = document.createElement('canvas');
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 60);
  private readonly ambient = new THREE.HemisphereLight(0xffffff, 0x1a1410, 1);
  private readonly torch = new THREE.SpotLight(0xffffff, 0, 26, 0.62, 0.7, 1.1);
  private building: Building | null = null;
  /** Who is in the chase after the last story, and the corridor it is in once that is there. */
  private cast: Promise<Cast> | null = null;
  private corridor: Corridor | null = null;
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
  /** Whether the player was in the locked room a frame ago. */
  private locked = false;
  /** How worked up he looks: it follows the rules' number, but never jumps. */
  private mood = 0;
  /** His two hands, in front of your eyes, when the man in the house has you. */
  private readonly claws = [claw(), claw()];
  private readonly spot = new THREE.Object3D();
  private readonly eyes = new THREE.Vector3();
  private readonly lamp = new THREE.PointLight(0xffb870, 0, LAMP_AT, 1.7);
  /** The nearest lamp shining down, or the moon through the nearest window. It throws shadows. */
  private readonly over = new THREE.SpotLight(0xffffff, 0, 14, 1.15, 0.75, 1.5);
  private readonly overWas = new THREE.Vector3();
  private frames = 0;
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
    for (const light of [this.torch, this.over]) {
      light.shadow.mapSize.setScalar(coarse ? 512 : 1024);
      light.shadow.camera.near = 0.2;
      light.castShadow = true;
      Object.assign(light.shadow, { bias: -0.0006, normalBias: 0.012 });
    }
    // As on film: what is very bright goes pale, not white.
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.film.frustumCulled = false;
    this.film.renderOrder = 99;
    this.camera.add(this.torch, this.torch.target, ...this.claws);
    this.over.shadow.autoUpdate = false;
    this.scene.add(this.camera, this.ambient, this.lamp, this.over, this.over.target, this.film);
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
    const { story, order } = game;
    const root = new THREE.Group();
    const plain = new THREE.Group();
    root.add(plain);
    const skins: Building['skins'] = [];
    this.scene.background = new THREE.Color();
    this.scene.fog = new THREE.FogExp2(0, 0);
    this.torch.color.set(TORCH[story.id]);
    this.mood = this.lean = this.shut = 0;
    this.eye = EYE_H;
    /** A material with the last building's picture on it, and a second for before. */
    const painted = (draw: (room: Room) => HTMLCanvasElement, set?: (map: THREE.Texture) => void): THREE.MeshLambertMaterial => {
      const make = (room: Room): THREE.Texture => {
        const map = texture(draw(room));
        set?.(map);
        return map;
      };
      const [danger, calm] = [make('unknown'), make('fine')];
      const material = new THREE.MeshLambertMaterial({ map: danger });
      skins.push({ material, calm, danger });
      return material;
    };

    const kit = makeKit(story.id === 'unknown');
    // Every so often, he looks out of the televisions.
    let hiding = 0;
    const screen =
      story.id === 'static'
        ? moving(128, 96, (ctx) => ((hiding += 0.09) % 7 < 1.5 ? paintSignal(ctx, 128, 96, 0.4) : paintStatic(ctx, 128, 96)))
        : null;
    if (screen) Object.assign(kit.stuff.screen, { map: screen.map, color: new THREE.Color(1.1, 1.15, 1.2) });
    const rooms = story.id === 'unknown' ? null : makeRooms(story, order, kit);
    if (rooms) root.add(rooms.root);
    const paper = rooms ? null : this.paintRooms(plain, game, painted);

    const closets = game.closets.map((_, i) => ({ closet: makeCloset(kit, i) }));
    for (const { closet } of closets) root.add(closet.group);
    const arrange = (now: readonly Cell[]): void => {
      const gone = ({ col, row }: Cell): boolean => now.some((cell) => cell.col === col && cell.row === row);
      rooms?.arrange(gone);
      paper?.arrange(gone);
      closets.forEach(({ closet }, i) => {
        const cell = now[i];
        closet.group.visible = !!cell;
        if (!cell) return;
        const { x, z } = middleOf(cell);
        const way = middleOf(closetFront(story, cell));
        closet.group.position.set(x, heightAt(story, way), z);
        closet.group.rotation.y = Math.atan2(way.x - x, way.z - z);
      });
    };
    const windows = rooms?.windows.length ? makeWindows(kit, rooms.windows) : null;
    if (windows) root.add(windows.group);
    const portraits = rooms?.portraits ?? [];
    const pupils =
      story.id === 'watching'
        ? new THREE.InstancedMesh(new THREE.CircleGeometry(0.019, 12), new THREE.MeshBasicMaterial({ color: 0x0a0806 }), portraits.length * 2)
        : null;
    if (pupils) {
      pupils.frustumCulled = false;
      root.add(pupils);
    }

    // The way out, which the last story moves.
    const panel = rooms ? makeDoor(kit) : mesh(new THREE.PlaneGeometry(1.6, 2.4), new THREE.MeshLambertMaterial({ map: texture(paintDoor()) }), 0, 1.2, 0.03);
    const doorLamp = new THREE.MeshBasicMaterial({ color: 0xff3322 });
    const doorLight = new THREE.PointLight(0xff3322, 3, 9, 1.6);
    doorLight.position.set(0, 2.3, 0.73);
    const doorParts = new THREE.Group();
    doorParts.add(panel, mesh(new THREE.BoxGeometry(0.5, 0.16, 0.12), doorLamp, 0, rooms ? 2.68 : 2.62, 0.03), doorLight);
    root.add(doorParts);
    if (story.goal === 'party') root.add(makeLocked(kit, story));

    // The jobs, each with a glow that shows across a dark room.
    const glowMap = texture(paintGlow());
    const todo = game.items.map((item) => {
      const job = item.when === 'locked' ? makeLockedJob(kit, game, item) : makeJob(kit, story.id, item);
      job.group.position.set(item.x, heightAt(story, item), item.z);
      // Its back to the wall it stands against.
      const { x, z } = middleOf({ col: Math.floor(item.x / CELL), row: Math.floor(item.z / CELL) });
      job.group.rotation.y = Math.atan2(x - item.x, z - item.z);
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glowMap, color: job.glow, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      glow.position.set(item.x, heightAt(story, item) + 1.1, item.z);
      glow.scale.setScalar(2.4);
      root.add(job.group, glow);
      return { job, glow };
    });
    const guests = paintedGuests(game.guests.length);
    for (const guest of guests) root.add(guest.group);

    const him = paintedMonster(story.id);
    const himLight = new THREE.PointLight(ON_HIM[story.id], 0, 7, 1.6);
    root.add(him.group, himLight);

    this.scene.add(root);
    const b: Building = { root, plain, rooms, factory: null, him, himLight, jobs: todo, guests, closets, arrange, arranged: null, windows, screen, skins, doorLight, doorLamp, doorParts, doorPanel: panel, portraits, pupils };
    this.building = b;
    this.over.visible = !!rooms;
    this.torch.map?.dispose();
    this.torch.map = texture(paintBeam());
    this.scene.environment ??= this.reflections();
    void this.makeReal(b, game, kit);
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

  /** The last story's rooms while they are still a game: painted, with pictures of the sun. */
  private paintRooms(
    plain: THREE.Group,
    { story, order }: Game,
    painted: (draw: (room: Room) => HTMLCanvasElement, set?: (map: THREE.Texture) => void) => THREE.MeshLambertMaterial,
  ): { arrange(gone: (wall: Cell) => boolean): void } {
    const spot = new THREE.Object3D();
    const place = (target: THREE.InstancedMesh, i: number, x: number, y: number, z: number, turn = 0): void => {
      spot.position.set(x, y, z);
      spot.rotation.set(0, turn, 0);
      spot.updateMatrix();
      target.setMatrixAt(i, spot.matrix);
    };
    const walls = cellsWith(story, '#DWE');
    const block = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL, WALL_H, CELL), painted(paintWall), walls.length);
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
    for (const cell of cellsWith(story, 'o')) {
      const { x, z } = middleOf(cell);
      const piece = crates();
      piece.position.set(x, 0, z);
      plain.add(piece);
    }
    const spots = cellsWith(story, '.SMI').flatMap((cell: Cell) => {
      const { x, z } = middleOf(cell);
      return SIDES.flatMap(([c, r], side) => (hasPicture(story, cell, side) ? [{ x: x + c * (CELL / 2 - 0.04), z: z + r * (CELL / 2 - 0.04), dx: -c, dz: -r }] : []));
    });
    const hang = (geometry: THREE.BufferGeometry, material: THREE.Material, list: typeof spots, out: number): void => {
      const made = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((p, i) => place(made, i, p.x + p.dx * out, PICTURE.y, p.z + p.dz * out, Math.atan2(p.dx, p.dz)));
      made.frustumCulled = false;
      plain.add(made);
    };
    hang(new THREE.BoxGeometry(PICTURE.w + 0.14, PICTURE.h + 0.14, 0.06), lit(0x2f221a), spots, 0);
    for (let n = 0; n < PICTURES_EACH; n++) {
      hang(new THREE.PlaneGeometry(PICTURE.w, PICTURE.h), painted((room) => paintPicture(room, n, order)), spots.filter((_, i) => i % PICTURES_EACH === n), 0.035);
    }
    return {
      arrange(gone) {
        walls.forEach((cell, i) => {
          const { x, z } = middleOf(cell);
          place(block, i, x, gone(cell) ? AWAY : WALL_H / 2, z);
        });
        block.instanceMatrix.needsUpdate = true;
      },
    };
  }

  /** Fetches what was sculpted and photographed for this story. Until then, or if it cannot be had, painted shapes do. */
  private async makeReal(b: Building, game: Game, kit: Kit): Promise<void> {
    const { id } = game.story;
    try {
      const [him, factory, guests] = await Promise.all([
        id === 'unknown' ? theUnknown() : realMonster(id, kit),
        id === 'unknown' ? makeFactory(game.story) : null,
        game.guests.length ? realGuests(game.guests.length) : [],
        b.rooms?.ready,
      ]);
      if (this.building !== b) {
        for (const one of [him.group, factory?.root, ...guests.map((guest) => guest.group)]) if (one) freeAll(one);
        return;
      }
      for (const old of [b.him.group, ...b.guests.map((guest) => guest.group)]) {
        b.root.remove(old);
        freeAll(old);
      }
      b.root.add(him.group, ...guests.map((guest) => guest.group));
      if (factory) {
        for (const { job } of b.jobs) {
          job.group.traverse((obj) => {
            if (obj instanceof THREE.Mesh && obj.userData.metal) Object.assign(obj, { material: factory.metal, castShadow: true, receiveShadow: true });
          });
        }
        b.root.add(factory.root);
        b.doorParts.add(factory.door);
      }
      Object.assign(b, { him, factory, guests });
      // Everything is made ready now, not at the moment the lights go out.
      this.renderer.compile(this.scene, this.camera);
      b.root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        for (const value of Object.values(obj.material as object)) if (value instanceof THREE.Texture) this.renderer.initTexture(value);
      });
      if (!b.rooms) return;
      const view = this.renderer.getViewport(new THREE.Vector4());
      try {
        this.takePictures(b, b.rooms, game, kit);
      } finally {
        // Back from the size of a photograph to the whole screen.
        this.renderer.setViewport(view);
        this.film.visible = true;
      }
    } catch (error) {
      console.warn('Horror Hub: some of the real things did not load', error);
    }
  }

  /** What hangs on the walls: photographs of this very house, and he is in every one of them. */
  private takePictures(b: Building, rooms: Rooms, game: Game, kit: Kit): void {
    const { story } = game;
    const { him } = b;
    const camera = new THREE.PerspectiveCamera(40, PRINT.w / PRINT.h, 0.05, 60);
    camera.layers.enableAll();
    const snap = (scene: THREE.Scene): HTMLCanvasElement => {
      const ratio = this.renderer.getPixelRatio();
      this.renderer.setViewport(0, 0, PRINT.w / ratio, PRINT.h / ratio);
      this.renderer.render(scene, camera);
      return paint(PRINT.w, PRINT.h, (ctx) => ctx.drawImage(this.canvas, 0, this.canvas.height - PRINT.h, PRINT.w, PRINT.h, 0, 0, PRINT.w, PRINT.h));
    };
    if (story.id === 'inside') {
      const calm: Game = { ...game, stage: 'calm', closets: [] };
      b.arrange([]);
      b.arranged = null;
      this.film.visible = false;
      him.group.visible = true;
      // The longest ways to look along, each from its own end.
      const views = cellsWith(story, '.')
        .flatMap((cell) =>
          SIDES.flatMap(([c, r]) => {
            let far = 1;
            while (far < 4 && '.SMI'.includes(tileAt(story, { col: cell.col + c * far, row: cell.row + r * far }))) far++;
            return far > 3 ? [{ from: middleOf(cell), c, r }] : [];
          }),
        );
      for (let n = 0; n < PICTURES_EACH; n++) {
        const view = views[Math.floor(((n + 0.5) / PICTURES_EACH) * views.length)];
        if (!view) break;
        const { from, c, r } = view;
        this.light(b, { ...calm, player: { ...calm.player, x: from.x + c * 3, z: from.z + r * 3 } }, 0, false, true, false);
        this.torch.intensity = 0;
        const [aside, far] = [(n - 1) * 0.55, [6.6, 4.4, 7.6][n]!];
        const up = heightAt(story, from);
        camera.position.set(from.x - c * 0.9, up + 1.5, from.z - r * 0.9);
        camera.lookAt(from.x + c * 5, up + 1.25, from.z + r * 5);
        him.group.position.set(from.x + c * far + r * aside, up, from.z + r * far + c * aside);
        him.group.rotation.y = Math.atan2(-c, -r);
        him.animate(1 + n, { walking: false, brain: 'statue', rage: 0.02, to: camera.position });
        this.over.shadow.needsUpdate = true;
        rooms.develop(n, snap(this.scene));
      }
      return;
    }
    // The others are in front of a curtain, in a light that was meant to be kind.
    const studio = new THREE.Scene();
    studio.environment = this.scene.environment;
    studio.environmentIntensity = 0.3;
    const key = new THREE.SpotLight(0xfff0dc, 60, 12, 0.7, 0.8, 1.6);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(1024);
    Object.assign(key.shadow, { bias: -0.0006, normalBias: 0.012 });
    studio.add(key, key.target, new THREE.HemisphereLight(0xffffff, 0x302418, 0.7));
    for (const n of [1, 2]) {
      const p = pieces(kit, 100 + n);
      const middle = story.id === 'static' ? 0.5 : 2.33;
      const colour = (story.id === 'static' ? [0xb06a1c, 0x1f6a70] : [0x1f4a5c, 0x6a1c34])[n - 1]!;
      p.put('cloth', colour, new THREE.PlaneGeometry(6, 5, 160, 1), 0, middle, -0.75);
      if (story.id === 'static') {
        p.box('wood', 0x3a2413, 3, 0.05, 1.4, 0, -0.05, 0);
        television(p, 0, 0, 0, 0.78, n * 2 - 2, true, n === 1 ? 0.3 : -0.35);
      }
      const set = p.done();
      // Folds, so that it hangs.
      const curtain = (set.children[0] as THREE.Mesh).geometry;
      const cloth = curtain.getAttribute('position');
      for (let i = 0; i < cloth.count; i++) cloth.setZ(i, -0.75 + 0.07 * Math.sin(cloth.getX(i) * 13) + 0.03 * Math.sin(cloth.getX(i) * 31));
      curtain.computeVertexNormals();
      studio.add(set);
      key.position.set(n === 1 ? -1.4 : 1.6, middle + 1.4, 2.6);
      key.target.position.set(0, middle, 0);
      if (story.id === 'static') {
        camera.position.set(0, 0.75, 2.7);
        camera.lookAt(0, 0.46, 0);
        rooms.develop(n, snap(studio));
      } else {
        const smile = n === 1 ? 0.12 : 0.5;
        camera.position.set(0, middle - 0.02, 1.62);
        camera.lookAt(0, middle - 0.09, 0);
        camera.fov = 30;
        camera.updateProjectionMatrix();
        studio.add(him.group);
        him.group.visible = true;
        him.group.position.set(0, 0, 0);
        him.group.rotation.set(0, 0, 0);
        him.animate(0, { walking: false, brain: 'statue', rage: smile, to: camera.position });
        const head = him.face('statue');
        head.rotation.set(-0.02, 0, 0);
        head.position.set(0, 1.18, 0.1);
        // However he smiles, he sits up for it.
        head.parent!.rotation.set(0, 0, 0);
        him.group.updateMatrixWorld(true);
        rooms.develop(n, this.blindEyes(snap(studio), head, camera));
        b.root.add(him.group);
      }
      studio.remove(set);
      // The shapes only: what they are made of is still in use.
      set.traverse((obj) => obj instanceof THREE.Mesh && obj.geometry.dispose());
    }
    key.dispose();
  }

  /** Puts the eyes of a portrait where the pupils will be, and takes away the pupils it has. */
  private blindEyes(photo: HTMLCanvasElement, head: THREE.Object3D, camera: THREE.Camera): HTMLCanvasElement {
    const [left, right] = ['eye0', 'eye1'].map((name) => {
      const at = head.getObjectByName(name)!.getWorldPosition(new THREE.Vector3()).project(camera);
      return new THREE.Vector2(((at.x + 1) / 2) * PRINT.w, ((1 - at.y) / 2) * PRINT.h);
    }) as [THREE.Vector2, THREE.Vector2];
    const size = (POSTER_EYES.apart * 2 * PRINT.w) / Math.abs(right.x - left.x);
    return paint(PRINT.w, PRINT.h, (ctx) => {
      ctx.setTransform(size, 0, 0, size, PRINT.w / 2 - ((left.x + right.x) / 2) * size, POSTER_EYES.y * PRINT.h - ((left.y + right.y) / 2) * size);
      ctx.drawImage(photo, 0, 0);
      for (const { x, y } of [left, right]) {
        const white = ctx.createRadialGradient(x, y, 0, x, y, 11 / size);
        white.addColorStop(0, '#d8ceb4');
        white.addColorStop(0.75, 'rgba(206,194,166,0.96)');
        white.addColorStop(1, 'rgba(196,184,156,0)');
        ctx.fillStyle = white;
        ctx.fillRect(x - 12, y - 12, 24, 24);
      }
    });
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
  /** Puts all that is on one floor of the house on a layer of its own: away from the stairs, the other floor cannot be seen. */
  private sortFloors(b: Building, cut: number): void {
    const box = new THREE.Box3();
    b.root.updateMatrixWorld(true);
    for (const part of b.root.children) {
      if (part === b.him.group) continue;
      part.traverse((one) => {
        // One mesh with copies all over the house is on both.
        if (!(one instanceof THREE.Mesh) || one instanceof THREE.InstancedMesh) return;
        one.geometry.computeBoundingBox();
        box.copy(one.geometry.boundingBox!).applyMatrix4(one.matrixWorld);
        one.layers.set(box.min.z > cut - 0.3 ? FLOORS.up : box.max.z < cut + 0.3 ? FLOORS.down : 0);
      });
    }
  }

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
    // A millimetre off: from the very middle of a room, at 45 degrees, the ends of the walls are neither
    // before nor behind the eye, and a computer without a graphics card draws them over everything.
    this.camera.position.set(player.x + 0.001, heightAt(story, player) + this.eye + bob, player.z);
    this.camera.rotation.set(player.pitch, player.yaw, 0);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    this.lean += ((hidden(game) && caught === null ? 1 : 0) - this.lean) * Math.min(1, dt * 4);
    this.camera.translateX(-0.3 * this.lean);
    const party = story.goal === 'party';
    const clown = party && caught !== null;
    const leap = !clown && (b.factory || party) ? this.leap(game, caught, calm) : null;
    // Before he jumps, and when it is all over, there is nothing to see of him but his eyes.
    const black = clown || lightsOut(game) || (!!leap && caught !== null && leap.near === 0);
    this.light(b, game, time, caught !== null, calm, black);
    // The door of the locked room shuts behind you: a moment of nothing at all.
    const locked = party && game.stage === 'locked';
    // And his nails going in: nothing at all, at once and for good.
    const stabbed = this.stab(story.goal === 'chores' ? caught : null, time, calm);
    this.shut = stabbed || (locked && !this.locked) ? 1 : Math.max(leap?.shut ?? 0, this.shut - dt * 3.5);
    this.locked = locked;
    (this.film.material as THREE.ShaderMaterial).uniforms.shut!.value = this.shut;

    if (caught === null) this.stage(b, game, time, calm);
    // A statue changes only while he is walking, so he can jump straight to how he looks now.
    const target = rage(game);
    const { fright } = game;
    this.mood = brain === 'statue' || fright?.shown || caught !== null ? target : this.mood + (target - this.mood) * Math.min(1, dt * 3.5);
    b.him.group.visible = him.here || caught !== null;
    b.him.group.position.set(him.x, heightAt(story, him), him.z);
    b.him.group.rotation.set(0, him.yaw, 0);
    const sunk = caught === null ? this.showHim(b, game, calm) : 0;
    if (caught !== null && (leap || clown)) this.comeClose(b, game, time, 0, true);
    if (leap) this.jumpAt(b, player.yaw, leap, time, calm);
    const has = clown ? this.clownHas(caught, time, calm) : null;
    const mouth = has?.open ?? (leap ? leap.near * (1 - leap.shut) : undefined);
    // At the party he is a clown until he is after you.
    const bare = clown || locked || (party && him.after > 0);
    const walking = caught === null && him.walking && !fright;
    b.him.animate(time, { walking, brain, rage: has ? 0.1 : this.mood, dark: has ? has.light === 0 : black, to: this.camera.getWorldPosition(this.eyes), sunk, open: mouth, bare });
    if (leap) this.bring(b, leap, calm);
    if (caught !== null && !leap && !clown) this.comeClose(b, game, time, caught, calm);
    if (has) this.holdFace(b, has.away, has.aside, has.roll);
    const looksIn = locked && caught === null && !fright;
    if (looksIn) this.lookIn(b, game);
    // From low down in front of him, so the shadows on his face run the wrong way.
    const front = b.him.group.rotation.y;
    b.himLight.position.set(b.him.group.position.x + Math.sin(front) * 0.85, heightAt(story, b.him.group.position) + 0.75, b.him.group.position.z + Math.cos(front) * 0.85);
    b.himLight.intensity = !b.him.group.visible || (seemsFine(game) && !leap) || black ? 0 : b.factory ? 0.45 : ON_HIM_STRENGTH[story.id][caught !== null ? 1 : 0];
    if (leap && leap.near > 0) {
      // In his mouth: a light from where you are, or it would be lost in his own shadow.
      b.himLight.position.copy(this.eyes).y -= 0.12;
      b.himLight.intensity = LUNGE_LIGHT * leap.near * (1 - leap.shut);
      this.torch.intensity *= 1 - 0.88 * leap.near;
    }
    if (has) {
      b.him.group.visible = has.away > 0;
      b.himLight.position.copy(this.eyes).addScaledVector(this.camera.getWorldDirection(this.spot.position), 0.12).y -= 0.34;
      b.himLight.intensity = has.light;
    }
    if (looksIn) b.himLight.position.set(him.x + CELL / 2 + 0.25, HATCH.y - 0.35, him.z);
    // A pale light in his mouth: in his own red it would look like blood.
    if (story.id === 'unknown') b.himLight.color.set(leap?.near ? 0xd8dcc8 : ON_HIM.unknown);

    if (b.arranged !== game.closets) {
      b.arrange(game.closets);
      b.arranged = game.closets;
      if (story.upstairs) this.sortFloors(b, story.upstairs * CELL);
    }
    this.camera.layers.enableAll();
    if (story.upstairs && Math.abs(player.x - middleOf(cellsWith(story, '^')[0]!).x) > 5) this.camera.layers.disable(player.z < story.upstairs * CELL ? FLOORS.up : FLOORS.down);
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
      glow.visible = job.group.visible && !item.got && !black && (game.stage === 'calm' ? story.goal !== 'party' : story.goal !== 'chores');
      job.set(item.got);
      job.animate(time);
    });
    const stares = fright?.kind === 'stare';
    b.guests.forEach((guest, i) => {
      const { x, z, yaw, caught: gone } = game.guests[i]!;
      guest.group.position.set(x, 0, z);
      guest.group.rotation.y = stares ? Math.atan2(player.x - x, player.z - z) : yaw;
      // One who runs right through you would fill the view with the inside of his head.
      guest.group.visible = distance(guest.group.position, player) > 0.6;
      guest.animate(time, game.stage === 'danger', gone, stares);
    });
    const own = hidden(game) ? cellOf(player) : null;
    b.closets.forEach(({ closet }, i) => {
      const cell = game.closets[i];
      const inside = !!own && !!cell && own.col === cell.col && own.row === cell.row;
      closet.animate(inside, inside && caught !== null);
    });
    const open = doorOpen(game);
    b.doorLamp.color.set(broken ? 0x140806 : open ? 0x33ff77 : 0xff3322);
    b.doorLight.color.set(open ? 0x33ff77 : 0xff3322);
    b.doorLight.intensity = broken || black ? 0 : open ? 7 : 3;
    this.turnPupils(b, game);
    // The lamp hangs still: its shadows can be a frame or two behind whoever throws them.
    if (!this.over.position.equals(this.overWas) || this.frames++ % 3 === 0) this.over.shadow.needsUpdate = this.over.intensity > 0;
    this.overWas.copy(this.over.position);
    this.renderer.render(this.scene, this.camera);
  }

  /** The lights: on or off for the whole building, and a torch that fails as he comes near. */
  private light(b: Building, game: Game, time: number, caught: boolean, calm: boolean, black: boolean): void {
    const { story, him, player } = game;
    const well = seemsFine(game);
    const { rooms } = b;
    const real = rooms || (b.factory && !well);
    const now = b.factory && real ? REAL : (well ? CALM : DANGER)[story.id];
    this.scene.environmentIntensity = black ? 0 : rooms ? (well ? 0.75 : 0.25) : 0.5;
    b.plain.visible = !real;
    b.doorPanel.visible = !!rooms || !real;
    if (b.factory) b.factory.root.visible = b.factory.door.visible = !!real;
    (this.scene.background as THREE.Color).set(now.fog);
    const fog = this.scene.fog as THREE.FogExp2;
    if (black) (this.scene.background as THREE.Color).set(0);
    fog.color.copy(this.scene.background as THREE.Color);
    fog.density = now.thick;
    this.ambient.color.set(now.ambient);
    this.ambient.groundColor.set(well && !rooms ? now.ambient : 0x1a1410);
    this.ceiling?.color.set(well ? 0xffffff : 0x24222a);
    // While all seems well, a little less well with every job.
    this.ambient.intensity = black ? 0 : now.strength * (1 - 0.5 * dread(game));
    for (const skin of b.skins) skin.material.map = well ? skin.calm : skin.danger;

    const near = him.here && !well ? Math.max(0, 1 - distance(him, player) / TORCH_FAILS_AT) : 0;
    const flicker = calm ? 0.4 : 0.35 + 0.35 * Math.sin(time * 6.1) * Math.sin(time * 2.3);
    // In a closet the torch would only light up the back of the doors.
    this.torch.intensity = black || !now.torch ? 0 : caught ? (rooms ? 18 : real ? 34 : 5) : hidden(game) ? 0.6 : now.torch * (1 - near * flicker * (game.fright ? 0 : 1));
    this.torch.shadow.autoUpdate = this.torch.intensity > 0;
    (this.film.material as THREE.ShaderMaterial).uniforms.time!.value = calm ? 0 : Math.floor(time * 24) % 97;
    (this.film.material as THREE.ShaderMaterial).uniforms.dark!.value = well ? (rooms ? 0.6 : 0.35) : 1;
    this.lamp.intensity = this.over.intensity = 0;
    const lamps = rooms?.lamps ?? b.factory?.lamps;
    if (!lamps || !real) return;
    // The lamp overhead sags and comes back, and now and then it gives up for a while.
    const nearest = <T extends Point>(list: readonly T[]): T | undefined => list.filter((one) => canSee(story, player, one)).sort((p, q) => distance(p, player) - distance(q, player))[0];
    const over = nearest(lamps);
    const out = Math.sin(time * 0.53) + Math.sin(time * 0.31 + 2) > 1.25;
    const steady = well || story.id === 'watching';
    const power = black || caught || game.fright ? 0 : steady ? 0.94 + (calm ? 0 : 0.06 * Math.sin(time * 7.1) * Math.sin(time * 1.3)) : out ? 0.03 : 0.62 + (calm ? 0 : 0.2 * Math.sin(time * 5.3) * Math.sin(time * 1.9) + 0.08 * Math.sin(time * 11));
    if (over) {
      this.lamp.position.set(over.x, heightAt(story, over) + WALL_H - 0.55, over.z);
      this.lamp.intensity = LAMP * power * (1 - near * 0.7) * THREE.MathUtils.smoothstep(LAMP_AT - distance(over, player), 0, 3);
    }
    b.factory?.animate(time, this.camera.position, power, this.torch.intensity / now.torch);
    if (!rooms || story.id === 'unknown') return;
    const { color, calm: good, danger } = OVERHEAD[story.id];
    const on = story.id === 'inside' && !well ? 0 : power;
    rooms.animate(on * (story.id === 'watching' && !well ? 0.45 : 1));
    this.over.color.set(color);
    if (story.id === 'watching' && well) this.over.color.setHSL((time * 0.04) % 1, 0.45, 0.68);
    this.lamp.color.copy(this.over.color);
    this.lamp.intensity *= (LAMP_AROUND / LAMP) * Number(on > 0);
    if (story.id === 'inside' && !well) {
      const pane = nearest(rooms.windows.map((one) => ({ ...one, x: one.x + one.dx * 0.6, z: one.z + one.dz * 0.6 })));
      if (!pane || caught) return;
      const { x, z, dx, dz, up } = pane;
      this.over.color.set(MOON.color);
      this.over.position.set(x - dx * MOON.out - dz * 1.1, up + MOON.up, z - dz * MOON.out + dx * 1.1);
      this.over.target.position.set(x + dx * 1.1, up + 0.5, z + dz * 1.1);
      this.over.angle = 0.34;
      this.over.intensity = MOON.strength * THREE.MathUtils.smoothstep(14 - distance(pane, player), 0, 4);
      return;
    }
    if (!over) return;
    this.over.angle = 1.15;
    const floor = heightAt(story, over);
    this.over.position.set(over.x, floor + WALL_H - (story.id === 'static' ? 0.24 : 0.5), over.z);
    this.over.target.position.set(over.x, floor, over.z);
    this.over.intensity = this.lamp.intensity > 0 ? ((well ? good : danger) * this.lamp.intensity) / LAMP_AROUND : 0;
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

  /**
   * The man in the house has you: his hands come up at each side of his face with their nails out,
   * draw back, and go into you. Returns whether they are in, and all is black.
   */
  private stab(caught: number | null, time: number, calm: boolean): boolean {
    const { smoothstep, lerp } = THREE.MathUtils;
    const on = caught !== null && caught >= STAB.claws && caught < STAB.black;
    this.claws.forEach((one, i) => {
      one.visible = on;
      if (!on) return;
      const side = i ? 1 : -1;
      const up = smoothstep(caught, STAB.claws, STAB.claws + 0.3);
      const back = smoothstep(caught, STAB.back - 0.3, STAB.back);
      const into = Math.max(0, (caught - STAB.back) / (STAB.black - STAB.back)) ** 2;
      const shake = calm ? 0 : Math.sin(time * 31 + i * 2) * 0.012 * (1 - into);
      one.position.set(side * lerp(0.2 + back * 0.03, 0.04, into) + shake, lerp(lerp(-0.6, -0.14, up) + back * 0.04, -0.02, into), lerp(-0.45 - back * 0.08, -0.06, into));
      // Fingers up beside his face, then tipped over until the nails point at your eyes.
      one.rotation.set(lerp(-Math.PI + 0.35, -Math.PI / 2 - 0.2, Math.max(back * 0.8, into)), 0, side * (0.3 - 0.2 * into) + shake * 3);
    });
    return caught !== null && caught >= STAB.black;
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

  /**
   * The clown has you. First it is only dark. Then his face comes out of it, the wrong way up, and
   * comes round to yours without a sound; his mouth opens, and goes on opening, until you can see
   * who is in there. Then he screams. `away` is how far his face is, `aside` where on the screen,
   * and `light` how much there is to see him by.
   */
  private clownHas(caught: number, time: number, calm: boolean): { away: number; aside: number; roll: number; open: number; light: number } {
    const { smoothstep, lerp } = THREE.MathUtils;
    const { dark, looks, has } = CLOWN;
    if (caught < dark) return { away: 0, aside: 0, roll: 0, open: 0, light: 0 };
    // Nothing is left but eyes, going back into the dark.
    if (caught >= has) return { away: 0.55 + (caught - has) * 1.6, aside: 0, roll: 0, open: 0.1, light: 0 };
    const u = (caught - dark) / (looks - dark);
    if (u < 1) {
      // His head comes round in three clicks.
      const clicks = [0.36, 0.46, 0.56].reduce((sum, at) => sum + smoothstep(u, at, at + 0.035), 0) / 3;
      return { away: lerp(0.72, 0.55, smoothstep(u, 0.1, 0.9)), aside: lerp(0.07, 0, clicks), roll: 2.3 * (1 - clicks) + 0.03 * Math.sin(time * 1.9), open: smoothstep(u, 0.6, 0.94), light: 0.8 * smoothstep(u, 0, 0.3) };
    }
    const since = caught - looks;
    const near = Math.min(1, since / (calm ? 0.6 : 0.06)) ** 2;
    const hit = calm ? 0 : 0.5 + Math.exp(-since * 4);
    this.camera.position.x += Math.sin(time * 37) * 0.03 * hit;
    this.camera.position.y += Math.sin(time * 43 + 1) * 0.036 * hit;
    this.camera.fov = this.fov + (calm ? 0 : 24 * near);
    this.camera.updateProjectionMatrix();
    return { away: lerp(0.55, calm ? 0.5 : 0.29 - since * 0.04, near), aside: 0, roll: Math.sin(time * 31) * 0.2 * hit, open: 1, light: lerp(0.8, 2, near) };
  }

  /** Sends for everybody in the chase, long before they are needed. */
  castChase(): void {
    this.cast ??= castChase();
  }

  /** Builds the corridor. Until it is there, renderChase() shows the dark. */
  async openCorridor(): Promise<void> {
    this.castChase();
    const { cast } = this;
    const corridor = await makeCorridor(await cast!, this.scene.environment, this.torch.map);
    // Somebody left for another story in the meantime.
    if (this.cast !== cast) return freeAll(corridor.scene);
    this.renderer.compile(corridor.scene, this.camera);
    corridor.scene.add(this.film);
    this.corridor = corridor;
  }

  get hasCorridor(): boolean {
    return !!this.corridor;
  }

  renderChase(chase: Chase, time: number, caught: number, calm: boolean): void {
    const { corridor, renderer } = this;
    const film = (this.film.material as THREE.ShaderMaterial).uniforms;
    if (!corridor) {
      film.shut!.value = 1;
      renderer.render(this.scene, this.camera);
      return;
    }
    const { scene, camera, mirror, you } = corridor;
    const { width, height } = renderer.getSize(new THREE.Vector2());
    Object.assign(camera, { fov: this.fov, aspect: this.camera.aspect });
    camera.updateProjectionMatrix();
    film.time!.value = calm ? 0 : Math.floor(time * 24) % 97;
    film.dark!.value = 1;
    film.shut!.value = corridor.pose(chase, time, caught, calm, width < height);
    renderer.render(scene, camera);
    if (!hasMirror(chase)) return;
    const { x, y, w, h } = mirrorAt(width, height);
    you.visible = false;
    // The torch has thrown its shadows already.
    renderer.shadowMap.autoUpdate = false;
    renderer.setViewport(x, height - y - h, w, h);
    renderer.setScissor(x, height - y - h, w, h);
    renderer.setScissorTest(true);
    renderer.render(scene, mirror);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);
    renderer.shadowMap.autoUpdate = true;
  }

  /** Puts his face straight in front of your eyes, `away` m from them, and as crooked as `roll` says. */
  private holdFace(b: Building, away: number, aside: number, roll: number): void {
    const { group } = b.him;
    this.camera.updateMatrixWorld(true);
    const { x, z } = this.camera.getWorldDirection(this.spot.position);
    group.rotation.set(0, Math.atan2(-x, -z), 0);
    group.rotateZ(roll);
    group.updateMatrixWorld(true);
    const head = b.him.face('hunter').getWorldPosition(new THREE.Vector3());
    // The middle of his face, with his mouth as well as his eyes in the picture.
    const to = this.camera.localToWorld(new THREE.Vector3(aside, 0.045 * Math.cos(roll), -away));
    group.position.add(to.sub(head));
    group.updateMatrixWorld(true);
  }

  /** His face at the little window in the door of the locked room, until it sinks out of sight. */
  private lookIn(b: Building, { him }: Game): void {
    const { group } = b.him;
    group.updateMatrixWorld(true);
    const head = b.him.face('hunter').getWorldPosition(new THREE.Vector3());
    const sinks = THREE.MathUtils.smoothstep(0.8 - him.wait, 0, 0.8) * 0.6;
    group.position.add(new THREE.Vector3(him.x + CELL / 2 - 0.13, HATCH.y - sinks, him.z).sub(head));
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
    const clown = !b.factory;
    b.him.group.updateMatrixWorld(true);
    const mouth = b.him.face('hunter').getWorldPosition(this.spot.position);
    const far = calm ? FACE_TO_FACE_CALM : clown ? CLOWN_TO_FACE - Math.min(0.08, since * 0.07) : FACE_TO_FACE - Math.min(0.1, since * 0.09) - shut * 0.42;
    const to = this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(far).add(this.camera.position);
    if (clown) to.y += 0.045 * Math.cos(b.him.group.rotation.z);
    b.him.group.position.addScaledVector(to.sub(mouth), near);
  }

  /** Where a fright puts him: up through the floor, down from the ceiling, or straight at you. Returns how deep he stands. */
  private showHim(b: Building, game: Game, calm: boolean): number {
    const { fright, him, player } = game;
    if (!fright?.shown || fright.kind === 'blink' || fright.kind === 'stare') return 0;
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
      // Out of the roof as far as his face, and the clown is taller.
      group.position.y = WALL_H + (b.factory ? 2.2 : 2.75) - out * 1.9;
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
    // In a closet there is only the way in: the rest is walls and coats.
    const towards = player.yaw - bearing(player, hidden(game) ? middleOf(closetFront(story, cellOf(player))) : him);
    const turns = Array.from({ length: 16 }, (_, n) => towards + ((n % 2 ? 1 : -1) * Math.ceil(n / 2) * Math.PI) / 8);
    // Wide enough for all of his head, or at least for the middle of it.
    const free = (turn: number, wide: number): boolean => [-wide, 0, wide].every((aside) => canSee(story, player, ahead(player, turn + aside, far + 0.4)));
    const yaw = turns.find((turn) => free(turn, 0.25)) ?? turns.find((turn) => free(turn, 0)) ?? towards;
    const at = ahead(player, yaw, far);
    const up = heightAt(story, at);
    b.him.group.position.set(at.x, up, at.z);
    b.him.group.rotation.y = yaw;
    this.camera.position.y += (up + head.y - 0.06 - this.camera.position.y) * Math.min(1, caught * 4);
    const to = ahead(player, yaw, far - head.z);
    this.camera.lookAt(to.x, up + head.y - 0.06, to.z);
    if (!calm) this.camera.rotation.z = Math.sin(time * 38) * 0.045 * Math.max(0, 1 - caught * 0.8);
  }

  private clear(): void {
    this.cast = null;
    if (this.corridor) {
      this.scene.add(this.film);
      freeAll(this.corridor.scene);
      this.corridor = null;
    }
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
