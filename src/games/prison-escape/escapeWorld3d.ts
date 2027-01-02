/**
 * Prison Escape — the 3D picture, seen through your own eyes: the rooms built from the map, the
 * people in them, day and night, and the way ahead in a dash. It draws on a canvas behind Phaser's
 * and only shows what the rules say (escapeRules.ts, escapeDash.ts); it decides nothing.
 *
 * The map's x is the 3D x and its y is the 3D z; up is the 3D y.
 *
 * Called by: ./PrisonEscapeScene.ts
 */
import * as THREE from 'three';
import { t, type MessageKey } from '../../i18n';
import { DASHES, type Dash, type DashKind } from './escapeDash';
import { CELL, MAPS, metres, PICKUPS, STAFF, THINGS, type AreaId, type ItemId } from './escapeMap';
import { bake, BLOCKS, COCKPITS, DOG, EXTRAS, hand, ITEMS, MODELS, person, SIDES, STARS, TAIL, UNDRESSED, type Body } from './escapeModels';
import { HELI_COMES, sightOf, type Game, type Guard, type Outfit } from './escapeRules';

const EYE = 1.62;
const CEILING = 3.2;
const WALL = 5;
const FOV = 68;
/** A phone held upright gets more, or the view would be a slot. */
const FOV_UPRIGHT = 84;

/** The colours of a zone's walls and floor, and whether it has a ceiling. */
const ZONES: Record<string, readonly [wall: number, floor: number, indoors: boolean]> = {
  c: [0x9db8a8, 0x8d949b, true],
  n: [0x9db8a8, 0x8d949b, true],
  h: [0xe0d4b0, 0xa7adb3, true],
  l: [0xa4cfe6, 0xcfdde4, true],
  s: [0xaee0d8, 0xd7ecea, true],
  w: [0xd3a675, 0x9a8d7c, true],
  e: [0xf0d07c, 0xd9c6a4, true],
  k: [0xeeeae0, 0xb9c3c9, true],
  o: [0xa4573f, 0x7e3434, true],
  g: [0x7d9cc4, 0x77828e, true],
  m: [0xe0b98a, 0xb59f83, true],
  f: [0xc9e0bb, 0xc3cbb9, true],
  a: [0xa5a7aa, 0x73777c, true],
  y: [0xc3b9a8, 0x93a365, false],
  r: [0xa5a7aa, 0x7d848b, false],
  u: [0x7d8f62, 0x4d5f3c, true],
  b: [0xb9ad97, 0xf0dca0, false],
};
/** The doorways: the room behind, its square, and which way its sign looks (quarter turns, south at 0). */
const DOORS: readonly (readonly [string, number, number, number])[] = [
  ['c', 2, 4, 0], ['o', 20, 4, 0], ['g', 26, 4, 0], ['m', 32, 4, 0],
  ['l', 3, 7, 2], ['s', 9, 7, 2], ['w', 17, 7, 2], ['e', 28, 7, 2], ['f', 33, 7, 2],
  ['k', 28, 12, 2], ['a', 24, 17, 3], ['y', 22, 12, 2],
];
/** The other prisoners: square, which way they look, and whether they are only there by day. */
const INMATES: readonly (readonly [number, number, number, boolean])[] = [
  [6, 2.7, 0, false], [10, 2.5, 0.4, false], [14, 2.8, -0.3, false],
  [3, 20, 2.6, true], [6, 18, 0.8, true], [29, 10, 3.1, true], [26, 10.1, 3.1, true], [15, 18, 4.2, true],
];
const DOG_AT = { x: metres(19.6), y: metres(20.1) };

type Paint = (c: CanvasRenderingContext2D, w: number, h: number) => void;
function picture(w: number, h: number, paint: Paint): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d');
  if (context) paint(context, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

/** The same "random" marks every time. */
function dice(seed: number): () => number {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

const grain = (c: CanvasRenderingContext2D, w: number, h: number, specks: number, strength = 0.06): void => {
  const roll = dice(7);
  for (let i = 0; i < specks; i++) {
    c.fillStyle = i % 2 ? `rgba(255,255,255,${strength})` : `rgba(0,0,0,${strength})`;
    c.fillRect(roll() * w, roll() * h, 1 + roll() * 3, 1 + roll() * 3);
  }
};

const PAINTED: Paint = (c, w, h) => {
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(40,60,70,0.28)';
  c.fillRect(0, h * 0.6, w, h * 0.4);
  c.fillStyle = 'rgba(30,40,50,0.55)';
  c.fillRect(0, h * 0.585, w, h * 0.018);
  c.fillRect(0, h * 0.95, w, h * 0.05);
  grain(c, w, h, 900, 0.03);
};
const BRICKS: Paint = (c, w, h) => {
  c.fillStyle = '#8c8880';
  c.fillRect(0, 0, w, h);
  const roll = dice(11);
  for (let row = 0; row < 10; row++) {
    for (let x = row % 2 ? -32 : 0; x < w; x += 64) {
      const light = 205 + roll() * 50;
      c.fillStyle = `rgb(${light},${light},${light - 6})`;
      c.fillRect(x + 2, (row * h) / 10 + 2, 60, h / 10 - 4);
    }
  }
  grain(c, w, h, 1600);
};
const TILES: Paint = (c, w, h) => {
  c.fillStyle = '#b9bcbf';
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 4; i++) {
    c.fillStyle = i % 3 ? '#f2f2f2' : '#ffffff';
    c.fillRect((i % 2) * (w / 2) + 2, Math.floor(i / 2) * (h / 2) + 2, w / 2 - 4, h / 2 - 4);
  }
  grain(c, w, h, 700, 0.035);
};
const GROUND: Paint = (c, w, h) => {
  c.fillStyle = '#f0f0ee';
  c.fillRect(0, 0, w, h);
  grain(c, w, h, 5000, 0.11);
};
const MESH: Paint = (c, w, h) => {
  c.strokeStyle = '#c3ccd4';
  c.lineWidth = 3;
  for (let i = -8; i < 16; i++) {
    c.beginPath();
    c.moveTo((i * w) / 8, 0);
    c.lineTo((i * w) / 8 + h, h);
    c.moveTo((i * w) / 8, 0);
    c.lineTo((i * w) / 8 - h, h);
    c.stroke();
  }
};
const GLOW: Paint = (c, w, h) => {
  const fade = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = fade;
  c.fillRect(0, 0, w, h);
};
/** The poster in the cell: somewhere else. */
const POSTER: Paint = (c, w, h) => {
  const sky = c.createLinearGradient(0, 0, 0, h * 0.6);
  sky.addColorStop(0, '#ff8f5a');
  sky.addColorStop(1, '#ffe08a');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#fff3c4';
  c.beginPath();
  c.arc(w * 0.66, h * 0.42, w * 0.16, 0, 7);
  c.fill();
  c.fillStyle = '#1f8fb0';
  c.fillRect(0, h * 0.55, w, h * 0.25);
  c.fillStyle = '#f4dc9a';
  c.fillRect(0, h * 0.76, w, h * 0.24);
  c.strokeStyle = '#6b4526';
  c.lineWidth = w * 0.05;
  c.beginPath();
  c.moveTo(w * 0.24, h * 0.84);
  c.quadraticCurveTo(w * 0.3, h * 0.5, w * 0.4, h * 0.28);
  c.stroke();
  c.strokeStyle = '#2f7a3c';
  for (let i = 0; i < 7; i++) {
    c.beginPath();
    c.moveTo(w * 0.4, h * 0.28);
    c.quadraticCurveTo(w * (0.4 + Math.cos(i * 0.9) * 0.14), h * (0.2 + Math.sin(i * 0.9) * 0.06), w * (0.4 + Math.cos(i * 0.9) * 0.28), h * (0.3 + Math.sin(i * 0.9) * 0.1));
    c.stroke();
  }
  c.strokeStyle = '#ffffff';
  c.lineWidth = w * 0.06;
  c.strokeRect(0, 0, w, h);
};

const sign = (words: string, back: string, ink = '#ffffff'): Paint => (c, w, h) => {
  c.fillStyle = back;
  c.fillRect(0, 0, w, h);
  c.strokeStyle = ink;
  c.lineWidth = 6;
  c.strokeRect(7, 7, w - 14, h - 14);
  c.fillStyle = ink;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  let size = h * 0.5;
  do c.font = `800 ${size}px system-ui, sans-serif`;
  while (c.measureText(words).width > w - 44 && (size -= 2) > 10);
  c.fillText(words, w / 2, h / 2 + 2);
};

/** Flat pieces of wall, floor and ceiling, collected into one mesh. */
class Sheets {
  private readonly at: number[] = [];
  private readonly up: number[] = [];
  private readonly uv: number[] = [];
  private readonly tint: number[] = [];
  private readonly color = new THREE.Color();

  /** Four corners, anticlockwise from the lower left as you look at it; how light each corner is; how often the picture repeats. */
  add(corners: readonly (readonly [number, number, number])[], normal: readonly [number, number, number], color: number, light: readonly number[], u = 1, v = 1): void {
    this.color.setHex(color);
    const uvs = [[0, 0], [u, 0], [u, v], [0, v]] as const;
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.at.push(...corners[i]!);
      this.up.push(...normal);
      this.uv.push(...uvs[i]!);
      this.tint.push(this.color.r * light[i]!, this.color.g * light[i]!, this.color.b * light[i]!);
    }
  }

  mesh(paint: Paint, size: number): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    for (const [name, data, n] of [['position', this.at, 3], ['normal', this.up, 3], ['uv', this.uv, 2], ['color', this.tint, 3]] as const) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
    }
    return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map: picture(size, size, paint), vertexColors: true }));
  }
}

interface Person extends Body {
  readonly undressed: THREE.Mesh;
  readonly stars: THREE.Mesh;
  readonly beam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly mark: THREE.Sprite;
  stride: number;
  x: number;
  y: number;
}
interface Area {
  readonly group: THREE.Group;
  readonly pickups: Map<number, THREE.Object3D>;
  readonly guards: Map<number, Person>;
  readonly extras: Partial<Record<keyof typeof EXTRAS | 'poster' | 'crack' | 'manhole' | 'tail', THREE.Object3D>>;
  readonly inmates: THREE.Object3D[];
}

/** Gives back the memory of everything under `root`, except the materials that every model shares. */
function free(root: THREE.Object3D): void {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh || part instanceof THREE.Sprite || part instanceof THREE.Points)) return;
    part.geometry.dispose();
    for (const material of [part.material].flat() as THREE.MeshBasicMaterial[]) {
      if (material.userData.shared) continue;
      material.map?.dispose();
      material.dispose();
    }
  });
}

/** How each dash looks: sky, ground colour and picture, how high your eyes are, how far below the ground is, and the light. */
const SCENERY: Record<DashKind, { sky: number; eye: number; drop: number; light: number; ground: Paint; wide: number; side: number }> = {
  drive: {
    sky: 0xf7b267, eye: 1.3, drop: 0, light: 2.2, wide: 44, side: 11,
    ground(c, w, h) {
      c.fillStyle = '#7d9b4e';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#4a4e54';
      c.fillRect(w * 0.33, 0, w * 0.34, h);
      c.fillStyle = '#f5f1e0';
      c.fillRect(w * 0.337, 0, w * 0.008, h);
      c.fillRect(w * 0.655, 0, w * 0.008, h);
      c.fillRect(w * 0.44, 0, w * 0.007, h * 0.45);
      c.fillRect(w * 0.553, 0, w * 0.007, h * 0.45);
      grain(c, w, h, 2500);
    },
  },
  sail: {
    sky: 0x86b9d8, eye: 1.5, drop: 0, light: 2.3, wide: 90, side: 15,
    ground(c, w, h) {
      c.fillStyle = '#1f7fa6';
      c.fillRect(0, 0, w, h);
      const roll = dice(31);
      for (let i = 0; i < 90; i++) {
        c.strokeStyle = i % 3 ? 'rgba(190,232,245,0.35)' : 'rgba(10,60,95,0.4)';
        c.lineWidth = 2 + roll() * 2;
        const [x, y, r] = [roll() * w, roll() * h, 6 + roll() * 14];
        c.beginPath();
        c.arc(x, y + r, r, -2.5, -0.64);
        c.stroke();
      }
    },
  },
  climb: {
    sky: 0x101b3d, eye: 1.7, drop: 0, light: 1.5, wide: 17, side: 7.6,
    ground(c, w, h) {
      c.fillStyle = '#5f4138';
      c.fillRect(0, 0, w, h);
      const roll = dice(41);
      for (let row = 0; row < 32; row++) {
        for (let x = row % 2 ? -16 : 0; x < w; x += 32) {
          const red = 120 + roll() * 45;
          c.fillStyle = `rgb(${red},${red * 0.58},${red * 0.46})`;
          c.fillRect(x + 1, row * 16 + 1, 30, 14);
        }
      }
    },
  },
  balloon: { sky: 0x9ed6f5, eye: 0.4, drop: 34, light: 2.5, wide: 160, side: 13, ground: (c, w, h) => fields(c, w, h) },
  heli: { sky: 0xf3a37c, eye: 0.4, drop: 40, light: 2.1, wide: 160, side: 14, ground: (c, w, h) => fields(c, w, h) },
  run: {
    sky: 0x13233a, eye: 1.6, drop: 0, light: 1.3, wide: 50, side: 9,
    ground(c, w, h) {
      c.fillStyle = '#3c5a35';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#6e5738';
      c.fillRect(w * 0.37, 0, w * 0.26, h);
      grain(c, w, h, 4000, 0.16);
    },
  },
};
/** Farmland from high up. */
function fields(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.fillStyle = '#3f6b38';
  c.fillRect(0, 0, w, h);
  const roll = dice(23);
  for (let x = 0; x < 6; x++) {
    for (let y = 0; y < 6; y++) {
      c.fillStyle = ['#8fb45a', '#b9c46a', '#6f9f4f', '#d6c77a', '#5f8f52'][Math.floor(roll() * 5)]!;
      c.fillRect((x * w) / 6, (y * h) / 6, w / 6 - 3, h / 6 - 3);
    }
  }
  grain(c, w, h, 2500);
}

const SLEEVES: Record<Outfit, number> = { stripes: 0xf07f22, guard: 0x24406e, inspector: 0x4b3f63 };

export class EscapeWorld3d {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 500);
  private readonly scene = new THREE.Scene();
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  private readonly around = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  private readonly lamp = new THREE.PointLight(0xffedc8, 0, 11, 1.6);
  /** One material for every baked model. */
  private readonly skin = new THREE.MeshLambertMaterial({ vertexColors: true });
  private readonly light = new THREE.MeshBasicMaterial({ vertexColors: true });
  /** Your hands are so near the torch that they need a darker one of their own. */
  private readonly handSkin = new THREE.MeshLambertMaterial({ vertexColors: true });
  private readonly glowMap = picture(64, 64, GLOW);
  private readonly marks = { alert: picture(64, 64, sign('!', '#d23c34')), ask: picture(64, 64, sign('?', '#c98a1c')) };
  private readonly stars: THREE.Points;
  private readonly areas = new Map<AreaId, Area>();
  private shown: Area | null = null;
  private readonly hands: THREE.Mesh[];
  private outfit: Outfit = 'stripes';
  private readonly tint = new THREE.Color();
  private clock = 0;
  private bob = 0;
  private fist = 0;

  private readonly course = new THREE.Scene();
  private dash: { kind: DashKind; ground: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>; blocks: THREE.Mesh[]; sides: THREE.Mesh[]; cockpit: THREE.Group; paws: THREE.Mesh[] } | null = null;
  private shake = 0;
  private roll = 0;

  /** Throws when the browser has no WebGL. */
  constructor(parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', zIndex: '0' });
    parent.appendChild(this.canvas);
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    } catch (error) {
      this.canvas.remove();
      throw error;
    }
    // Phones cap lower: the 3D canvas is the costliest thing on screen.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.camera.rotation.order = 'YXZ';
    for (const material of [this.skin, this.light, this.handSkin]) material.userData.shared = true;
    this.sun.position.set(40, 90, 60);
    this.scene.background = new THREE.Color();
    this.scene.fog = new THREE.Fog(0xffffff, 20, 120);
    const roll = dice(97);
    const sky = Array.from({ length: 400 }, () => {
      const [turn, up] = [roll() * Math.PI * 2, 0.08 + roll() * 1.3];
      return [Math.cos(turn) * Math.cos(up) * 300, Math.sin(up) * 300, Math.sin(turn) * Math.cos(up) * 300];
    }).flat();
    this.stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(sky, 3)), new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false }));
    this.hands = [-1, 1].map((side) => {
      const mesh = new THREE.Mesh(bake(hand(SLEEVES.stripes)), this.handSkin);
      mesh.userData.side = side;
      mesh.scale.setScalar(0.72);
      this.camera.add(mesh);
      return mesh;
    });
    this.camera.add(this.lamp);
    this.scene.add(this.camera, this.sun, this.around, this.stars);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
    this.camera.aspect = Math.max(1, width) / Math.max(1, height);
    this.camera.fov = this.camera.aspect < 0.8 ? FOV_UPRIGHT : FOV;
    this.camera.updateProjectionMatrix();
  }

  /** A small picture of everything that can be carried. Call `resize` afterwards. */
  icons(size: number): [ItemId, HTMLCanvasElement][] {
    const stage = new THREE.Scene();
    stage.background = new THREE.Color(0x1d3350);
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(2, 5, 4);
    stage.add(sun, new THREE.HemisphereLight(0xffffff, 0x99a4b4, 2));
    const eye = new THREE.PerspectiveCamera(30, 1, 0.05, 30);
    this.renderer.setSize(size, size, false);
    return (Object.entries(ITEMS) as [ItemId, Parameters<typeof bake>[0]][]).map(([item, parts]) => {
      const mesh = new THREE.Mesh(bake(parts), this.skin);
      mesh.geometry.computeBoundingSphere();
      const { center, radius } = mesh.geometry.boundingSphere!;
      eye.position.set(0.45, 0.65, 1).setLength(radius * 4).add(center);
      eye.lookAt(center);
      stage.add(mesh);
      this.renderer.render(stage, eye);
      stage.remove(mesh);
      mesh.geometry.dispose();
      const icon = document.createElement('canvas');
      icon.width = icon.height = size;
      // Read at once: the picture is gone once the browser has shown it.
      icon.getContext('2d')?.drawImage(this.canvas, 0, 0, size, size);
      return [item, icon];
    });
  }

  // ---------------------------------------------------------------- the prison

  private model(parts: Parameters<typeof bake>[0], x: number, y: number, z: number, quarter = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(bake(parts), this.skin);
    mesh.position.set(x, y, z);
    mesh.rotation.y = (quarter * Math.PI) / 2;
    return mesh;
  }

  /** A soft dark patch under something, or a soft bright one. */
  private patch(x: number, z: number, wide: number, color: number, opacity: number): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(wide, wide),
      new THREE.MeshBasicMaterial({ map: this.glowMap, color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.015, z);
    return mesh;
  }

  private build(area: AreaId): Area {
    const map = MAPS[area];
    const group = new THREE.Group();
    const painted = new Sheets();
    const bricks = new Sheets();
    const tiles = new Sheets();
    const ground = new Sheets();
    const above = new Sheets();
    const lamps: THREE.Vector3[] = [];
    const solid = (c: number, r: number): boolean => (map[r]?.[c] ?? '#') === '#';
    /** A corner of the floor is darker where it touches a wall. */
    const shade = (c: number, r: number): number => (solid(c, r) || solid(c - 1, r) || solid(c, r - 1) || solid(c - 1, r - 1) ? 0.6 : 1);

    for (const [r, row] of map.entries()) {
      for (const [c, letter] of [...row].entries()) {
        // Bars stand on the floor of the cell behind them, a fence on the grass.
        const zone = letter === 'B' ? 'n' : letter === 'X' ? 'y' : letter === 'P' ? 'r' : letter;
        const look = ZONES[zone];
        if (!look) continue;
        const [wall, floor, indoors] = look;
        const [x0, x1, z0, z1] = [c * CELL, (c + 1) * CELL, r * CELL, (r + 1) * CELL];
        const corners = [shade(c, r + 1), shade(c + 1, r + 1), shade(c + 1, r), shade(c, r)];
        const rough = !indoors || zone === 'u';
        (rough ? ground : tiles).add([[x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0]], [0, 1, 0], floor, corners);
        if (indoors) {
          (zone === 'u' ? bricks : above).add([[x0, CEILING, z0], [x1, CEILING, z0], [x1, CEILING, z1], [x0, CEILING, z1]], [0, -1, 0], 0xdfe3e6, [corners[3]!, corners[2]!, corners[1]!, corners[0]!]);
          if (c % 3 === 2 && r % 3 === 2 && zone !== 'u') lamps.push(new THREE.Vector3(metres(c), 0, metres(r)));
        }
        const high = indoors ? CEILING : WALL;
        const light = [0.55, 0.55, 1, 1];
        const sheet = rough ? bricks : painted;
        const side = (dc: number, dr: number, from: readonly [number, number], to: readonly [number, number]): void => {
          const next = ZONES[map[r + dr]?.[c + dc] ?? ''];
          // Outside, the wall goes on above a door. Beyond the parapet and the fence is the open country.
          const foot = solid(c + dc, r + dr) ? 0 : !indoors && next?.[2] ? CEILING : high;
          if (foot === high || letter === 'P' || (letter === 'X' && dr === 1)) return;
          sheet.add([[from[0], foot, from[1]], [to[0], foot, to[1]], [to[0], high, to[1]], [from[0], high, from[1]]], [-dc, 0, -dr], wall, foot ? [1, 1, 1, 1] : light, 1, rough ? (high - foot) / CELL : 1);
        };
        side(0, -1, [x0, z0], [x1, z0]);
        side(0, 1, [x1, z1], [x0, z1]);
        side(-1, 0, [x0, z1], [x0, z0]);
        side(1, 0, [x1, z0], [x1, z1]);
        if (letter === 'B') group.add(this.model(MODELS.bars, metres(c), 0, metres(r)));
        if (letter === 'P') {
          const rim = this.model([['box', 0, 0.5, 0, 2, 1, 2, 0x9a9488], ['box', 0, 1.03, 0, 2.1, 0.1, 2.1, 0xc3bcae]], metres(c), 0, metres(r));
          group.add(rim);
        }
      }
    }
    for (const [sheets, paint] of [[painted, PAINTED], [bricks, BRICKS], [tiles, TILES], [ground, GROUND], [above, TILES]] as const) group.add(sheets.mesh(paint, 256));
    if (lamps.length) {
      const all = new THREE.InstancedMesh(bake(MODELS.lamp), this.light, lamps.length);
      lamps.forEach((at, i) => all.setMatrixAt(i, new THREE.Matrix4().setPosition(at)));
      group.add(all);
    }

    const extras: Area['extras'] = {};
    for (const [id, where, c, r, quarter, radius] of THINGS) {
      if (where !== area) continue;
      const mesh = this.model(MODELS[id], metres(c), 0, metres(r), quarter);
      group.add(mesh);
      if (id === 'crack' || id === 'manhole') extras[id] = mesh;
      if (radius > 0) group.add(this.patch(metres(c), metres(r), radius * 4.4, 0x000000, 0.42));
    }
    const pickups = new Map<number, THREE.Object3D>();
    for (const [i, [item, where, c, r, high]] of PICKUPS.entries()) {
      if (where !== area) continue;
      const holder = new THREE.Group().add(this.model(ITEMS[item], 0, 0, 0));
      holder.position.set(metres(c), high, metres(r));
      // A faint shine, so that what can be taken is not lost among the furniture.
      const shine = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowMap, color: 0xffe9a0, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
      shine.position.y = 0.25;
      shine.scale.setScalar(1.3);
      holder.add(shine);
      group.add(holder);
      pickups.set(i, holder);
    }
    const inmates: THREE.Object3D[] = [];
    if (area === 'prison') this.furnishPrison(group, extras, inmates);
    else if (area === 'roof') this.furnishRoof(group, extras);
    else if (area === 'beach') this.furnishBeach(group);
    return { group, pickups, guards: new Map(), extras, inmates };
  }

  private furnishPrison(group: THREE.Group, extras: Area['extras'], inmates: THREE.Object3D[]): void {
    for (const [zone, c, r, quarter] of DOORS) {
      const staff = STAFF.has(zone);
      const words = staff ? `${t(`escape.zone.${zone}` as MessageKey)} · ${t('escape.staff')}` : t(`escape.zone.${zone}` as MessageKey);
      const wide = zone === 'y' ? 2 : 1;
      const board = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.42), new THREE.MeshBasicMaterial({ map: picture(512, 112, sign(words, staff ? '#a8322b' : '#24506e')) }));
      const beam = this.model([['box', 0, 2.95, 0, CELL * wide, 0.9, 0.3, 0x5b646d], ['box', -CELL * wide * 0.5 + 0.05, 1.5, 0, 0.1, 3, 0.32, 0x5b646d], ['box', CELL * wide * 0.5 - 0.05, 1.5, 0, 0.1, 3, 0.32, 0x5b646d]], 0, 0, 0);
      board.position.set(0, 2.8, 0.17);
      const door = new THREE.Group().add(beam, board);
      const turn = (quarter * Math.PI) / 2;
      door.position.set(metres(c) + (wide - 1) * (CELL / 2) + Math.sin(turn) * 0.84, 0, metres(r) + Math.cos(turn) * 0.84);
      door.rotation.y = turn;
      group.add(door);
    }
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.4), new THREE.MeshLambertMaterial({ map: picture(256, 360, POSTER) }));
    poster.position.set(CELL + 0.03, 1.45, metres(2));
    poster.rotation.y = Math.PI / 2;
    extras.poster = poster;
    extras.tunnel = this.model(EXTRAS.tunnel, CELL + 0.02, 0, metres(2), 1);
    extras.head = this.model(EXTRAS.head, metres(3), 0, metres(1.3));
    extras.hole = this.model(EXTRAS.hole, CELL + 0.02, 0, metres(9.5), 1);
    extras.open = this.model(EXTRAS.open, metres(10.5), 0, metres(9));
    extras.plank = this.model(EXTRAS.plank, metres(9), 0, metres(15));
    extras.dug = this.model(EXTRAS.dug, metres(17), 0, metres(21.4));
    extras.tail = this.model(TAIL, DOG_AT.x, 0.62, DOG_AT.y);
    const dog = this.model(DOG, DOG_AT.x, 0, DOG_AT.y, 3);
    group.add(poster, extras.tunnel, extras.head, extras.hole, extras.open, extras.plank, extras.dug, extras.tail, dog, this.patch(DOG_AT.x, DOG_AT.y, 1.6, 0, 0.4));

    // The fence, and what is behind it: hay to land on, and the woods.
    const wire = picture(128, 128, MESH);
    wire.repeat.set(23, 2);
    const fence = new THREE.Mesh(new THREE.PlaneGeometry(46, 4), new THREE.MeshLambertMaterial({ map: wire, transparent: true, side: THREE.DoubleSide, alphaTest: 0.2 }));
    fence.position.set(25, 2, 44.1);
    group.add(fence);
    for (let x = 2; x <= 48; x += 4.6) group.add(this.model([['cyl', 0, 2.1, 0, 0.12, 4.2, 0.12, 0x6a747e], ['ball', 0, 4.25, 0, 0.2, 0.16, 0.2, 0xf2c14b]], x, 0, 44.1));
    for (const x of [13, 29, 41]) {
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: picture(128, 128, sign('⚡', '#20262e', '#f2c14b')) }));
      plate.position.set(x, 1.7, 44.05);
      plate.rotation.y = Math.PI;
      group.add(plate);
    }
    const land = new THREE.Mesh(new THREE.PlaneGeometry(400, 200), new THREE.MeshLambertMaterial({ color: 0x6f8f4c }));
    land.rotation.x = -Math.PI / 2;
    land.position.set(25, -0.03, 146);
    group.add(land, this.model(EXTRAS.hay, 15, 0, 52));
    this.woods(group, 90, (roll) => [-60 + roll() * 170, 0, 62 + roll() * 60]);
    for (const [c, r, turn, daily] of INMATES) {
      const { group: body } = person('prisoner', this.skin);
      body.position.set(metres(c), 0, metres(r));
      body.rotation.y = turn;
      body.userData.daily = daily;
      group.add(body);
      inmates.push(body);
    }
  }

  private furnishRoof(group: THREE.Group, extras: Area['extras']): void {
    // The country round the prison, far below.
    const land = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshLambertMaterial({ color: 0x6f8f4c }));
    land.rotation.x = -Math.PI / 2;
    land.position.set(18, -14, 8);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(260, 600), new THREE.MeshLambertMaterial({ color: 0x2a86ac }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(-160, -13.9, 8);
    group.add(land, sea);
    this.woods(group, 120, (roll) => {
      const [turn, away] = [roll() * Math.PI * 1.1 - 1.7, 45 + roll() * 70];
      return [18 + Math.cos(turn) * away, -14, 8 + Math.sin(turn) * away];
    });
    const heli = new THREE.Group();
    const rotor = this.model(EXTRAS.rotor, 0, 2.85, 0.2);
    rotor.name = 'rotor';
    heli.add(this.model(EXTRAS.heli, 0, 0, 0), rotor, this.model(EXTRAS.ropeLadder, 0.9, 0, 0.6));
    extras.heli = heli;
    group.add(heli);
  }

  private furnishBeach(group: THREE.Group): void {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(300, 400), new THREE.MeshLambertMaterial({ color: 0x2a93b8 }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(10.4 - 150, 0.02, 9);
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 400), new THREE.MeshBasicMaterial({ color: 0xf4fbff, transparent: true, opacity: 0.8 }));
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(10.3, 0.03, 9);
    group.add(sea, foam, this.model(EXTRAS.hole, metres(14.48), 0, metres(4), 3));
    for (const [x, z] of [[-30, -14], [-44, 20], [-60, 3]]) group.add(this.model([['cone', 0, 0.9, 0, 0.3, 2, 1.6, 0x55687a]], x!, 0, z!));
  }

  private woods(group: THREE.Group, n: number, place: (roll: () => number) => [number, number, number]): void {
    const trees = new THREE.InstancedMesh(bake(SIDES.run!), this.skin, n);
    const roll = dice(53);
    const one = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      one.position.set(...place(roll));
      one.scale.setScalar(0.8 + roll() * 0.9);
      one.updateMatrix();
      trees.setMatrixAt(i, one.matrix);
    }
    group.add(trees);
  }

  private guard(area: Area, i: number, one: Guard): Person {
    const known = area.guards.get(i);
    if (known) return known;
    const body = person(one.boss ? 'boss' : 'guard', this.skin);
    const undressed = new THREE.Mesh(bake(UNDRESSED), this.skin);
    const stars = new THREE.Mesh(bake(STARS), this.light);
    stars.position.y = 2;
    // The beam of his torch: how far it reaches is how far he sees.
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(0.62, 1, 20, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.5),
      new THREE.MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    beam.position.y = 1.2;
    const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.marks.ask, depthTest: false }));
    mark.position.y = 2.35;
    mark.scale.setScalar(0.42);
    body.group.add(undressed, stars, beam, mark, this.patch(0, 0, 1.5, 0x000000, 0.45));
    area.group.add(body.group);
    const made: Person = { ...body, undressed, stars, beam, mark, stride: 0, x: one.x, y: one.y };
    area.guards.set(i, made);
    return made;
  }

  /** One picture of the prison. `pitch`: how far up you look. */
  draw(g: Game, pitch: number, dt: number): void {
    this.endDash();
    this.clock += dt;
    const { me } = g;
    let area = this.areas.get(me.area);
    if (!area) {
      area = this.build(me.area);
      this.areas.set(me.area, area);
      this.scene.add(area.group);
    }
    if (this.shown !== area) {
      if (this.shown) this.shown.group.visible = false;
      area.group.visible = true;
      this.shown = area;
    }
    this.weather(g);
    this.drawThings(g, area);
    for (const [i, one] of g.guards.entries()) if (one.area === me.area) this.drawGuard(g, area, i, one, dt);

    this.bob += me.moving * dt * 2.1;
    const sway = Math.min(1, me.moving / 4);
    this.camera.position.set(me.x, (g.hidden ? 0.8 : EYE) + Math.sin(this.bob * 2) * 0.035 * sway, me.y);
    this.camera.rotation.set(pitch, -me.turn - Math.PI / 2, 0);
    this.drawHands(g, sway, dt);
    this.renderer.render(this.scene, this.camera);
  }

  /** Sky, sun, lamps and torch for the time and the place. */
  private weather(g: Game): void {
    const { area } = g.me;
    const sewer = area === 'sewer';
    const dark = g.dark > 0;
    const ringing = g.alarm > 0 ? 0.5 + 0.5 * Math.sin(this.clock * 9) : 0;
    const sky = sewer ? 0x0a1009 : g.night ? 0x0c1737 : 0x9fd4f5;
    (this.scene.background as THREE.Color).setHex(sky);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.setHex(sky);
    [fog.near, fog.far] = sewer ? [3, 17] : [30, 230];
    this.stars.visible = g.night && !sewer;
    this.around.color.setHex(g.night || sewer ? 0x9db4ea : 0xffffff);
    this.around.groundColor.setHex(g.night || sewer ? 0x3a4260 : 0xd6cfc0);
    this.around.intensity = sewer ? 0.9 : dark ? 0.35 : g.night ? 1.5 : 2.6;
    if (ringing) this.around.color.lerp(this.tint.setHex(0xff3020), ringing * 0.75);
    this.sun.intensity = sewer || dark ? 0 : g.night ? 0.4 : 1.5;
    this.sun.color.setHex(g.night ? 0xa9c4ff : 0xfff2d8);
    this.lamp.intensity = sewer ? 13 : dark ? 12 : g.night ? 9 : 0;
    // The ceiling lamps, and the stars of the knocked out, glow by themselves.
    this.light.color.setScalar(dark ? 0.05 : 1);
    this.handSkin.color.setScalar(this.lamp.intensity ? 0.3 : 1);
  }

  private drawThings(g: Game, area: Area): void {
    for (const [i, mesh] of area.pickups) {
      mesh.visible = !g.taken.has(i);
      mesh.children[0]!.rotation.y = Math.sin(this.clock * 1.2 + i) * 0.35;
    }
    const { poster, crack, manhole, tunnel, head, hole, open, plank, dug, heli, tail } = area.extras;
    if (poster && tunnel) {
      tunnel.visible = g.dug > 0.02;
      tunnel.scale.setScalar(0.35 + 0.65 * g.dug);
      tunnel.position.y = 0.95 * (1 - tunnel.scale.y);
      // It hangs by one corner once somebody has looked behind it.
      poster.rotation.z = g.dug > 0.02 ? 0.9 : 0;
      poster.position.z = metres(2) + (g.dug > 0.02 ? -0.95 : 0);
    }
    if (crack) crack.visible = !g.drilled;
    if (hole) hole.visible = g.drilled;
    if (manhole) manhole.visible = !g.unscrewed;
    if (open) open.visible = g.unscrewed;
    if (head) head.visible = g.head;
    if (plank) plank.visible = g.plank;
    if (dug) dug.visible = g.hole;
    if (tail) tail.rotation.set(0, Math.PI * 1.5, 0).z = g.fed ? Math.sin(this.clock * 16) * 0.7 : 0.1;
    if (tail) tail.position.x = DOG_AT.x + 0.42;
    for (const one of area.inmates) {
      one.visible = !one.userData.daily || !g.night;
      one.position.y = Math.abs(Math.sin(this.clock * 1.3 + one.position.x)) * 0.02;
    }
    if (heli) {
      heli.visible = g.heli !== null && g.heli > HELI_COMES - 5;
      const near = Math.min(1, Math.max(0, ((g.heli ?? 0) - HELI_COMES + 5) / 5));
      heli.position.set(metres(14) - 0.9, 3.4 + (1 - near) * 26 + Math.sin(this.clock * 2) * 0.12, metres(4) + (1 - near) * 50);
      heli.rotation.y = Math.PI;
      heli.getObjectByName('rotor')!.rotation.y = this.clock * 26;
    }
  }

  private drawGuard(g: Game, area: Area, i: number, one: Guard, dt: number): void {
    const body = this.guard(area, i, one);
    const out = one.mode === 'out';
    const moved = Math.hypot(one.x - body.x, one.y - body.y);
    [body.x, body.y] = [one.x, one.y];
    body.stride += moved * 3.2;
    body.group.position.set(one.x, out ? 0.2 : 0, one.y);
    body.group.rotation.set(out ? -Math.PI / 2 : 0, Math.PI / 2 - one.turn, 0, 'YXZ');
    const swing = Math.min(1, moved / Math.max(dt, 0.001) / 2) * 0.7;
    body.torso.visible = !one.bare;
    body.undressed.visible = one.bare;
    for (const [n, limb] of body.limbs.entries()) {
      limb.visible = !one.bare;
      const side = n === 0 || n === 3 ? 1 : -1;
      // Chasing, he holds his hands out for you.
      limb.rotation.x = n > 1 && one.mode === 'chase' ? -1.35 + Math.sin(body.stride * 2 + n) * 0.2 : Math.sin(body.stride) * side * swing;
    }
    body.stars.visible = out && !one.bare;
    body.stars.rotation.y = this.clock * 4;
    body.beam.visible = g.night && !out && !one.boss;
    const far = sightOf(g);
    body.beam.scale.set(far * 0.8, far * 0.35, far);
    body.beam.material.color.setHex(one.mode === 'chase' ? 0xff5040 : 0xfff0b8);
    body.mark.visible = !out && (one.mode === 'chase' || one.alert > 0.12);
    body.mark.material.map = one.mode === 'chase' ? this.marks.alert : this.marks.ask;
  }

  punched(): void {
    this.fist = 1;
  }

  private drawHands(g: Game, sway: number, dt: number): void {
    if (g.outfit !== this.outfit) {
      this.outfit = g.outfit;
      for (const mesh of this.hands) {
        mesh.geometry.dispose();
        mesh.geometry = bake(hand(SLEEVES[g.outfit]));
      }
    }
    this.fist = Math.max(0, this.fist - dt * 4.2);
    const busy = g.work ? 1 : 0;
    // On an upright phone they would be off the picture.
    const apart = 0.34 * Math.min(1, this.camera.aspect / 0.9);
    for (const mesh of this.hands) {
      const side = mesh.userData.side as number;
      const reach = side > 0 ? Math.sin(this.fist * Math.PI) * 0.5 : 0;
      const dig = busy * Math.sin(this.clock * 13 + side) * 0.07;
      mesh.position.set(side * (apart - reach * 0.5 - busy * 0.12), -0.36 + reach * 0.34 + busy * 0.08 + Math.sin(this.bob + side) * 0.02 * sway, -0.62 - reach + dig);
      mesh.rotation.set(0.28 - reach * 0.4, side * 0.2, 0);
      mesh.visible = !g.hidden;
    }
  }

  // ---------------------------------------------------------------- a dash

  startDash(dash: Dash): void {
    this.endDash();
    const { kind } = dash;
    const look = SCENERY[kind];
    this.course.background = new THREE.Color(look.sky);
    this.course.fog = new THREE.Fog(look.sky, look.drop ? 90 : 45, look.drop ? 210 : 130);
    this.course.add(new THREE.HemisphereLight(0xffffff, 0x8a7f70, look.light));
    const sun = new THREE.DirectionalLight(0xfff0d0, look.light * 0.7);
    sun.position.set(-30, 60, 40);
    this.course.add(sun);
    if (look.light < 1.6) this.course.add(this.stars);
    this.stars.visible = true;
    const map = picture(512, 512, look.ground);
    const tile = look.drop || kind === 'climb' ? look.wide : look.wide / 2;
    // The country seen from above goes on to both sides.
    const across = look.drop ? 7 : 1;
    map.repeat.set(across, 300 / tile);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(look.wide * across, 300), new THREE.MeshLambertMaterial({ map }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -look.drop;
    this.course.add(ground);
    if (!look.drop && kind !== 'climb') {
      const more = new THREE.Mesh(new THREE.PlaneGeometry(600, 300), new THREE.MeshLambertMaterial({ color: { drive: 0x7d9b4e, sail: 0x1f7fa6, run: 0x3c5a35 }[kind as 'drive' | 'sail' | 'run'] }));
      more.rotation.x = -Math.PI / 2;
      more.position.set(0, -0.06, -100);
      this.course.add(more);
    }
    const looks = BLOCKS[kind]!.map((parts) => bake(parts));
    const blocks = dash.blocks.map((block) => {
      // Only the first look has a mouth to come after you with.
      const mesh = new THREE.Mesh(looks[block.hunts ? 0 : kind === 'sail' ? 1 + (block.look % 2) : block.look], this.skin);
      mesh.position.set(block.x, 0, -block.s);
      this.course.add(mesh);
      return mesh;
    });
    const beside = bake(SIDES[kind]!);
    const roll = dice(61);
    const sides = Array.from({ length: 22 }, (_, i) => {
      const mesh = new THREE.Mesh(beside, this.skin);
      mesh.userData = { x: (i % 2 ? 1 : -1) * (look.side + (kind === 'climb' ? 0 : roll() * 8)), s: i * 7 };
      mesh.position.y = look.drop ? -8 + roll() * 14 : 0;
      this.course.add(mesh);
      return mesh;
    });
    const cockpit = new THREE.Group();
    const parts = COCKPITS[kind]!;
    if (parts.length) cockpit.add(new THREE.Mesh(bake(parts), this.skin));
    const paws = kind === 'climb' || kind === 'run' ? [-1, 1].map((side) => {
      const mesh = new THREE.Mesh(bake(hand(SLEEVES[this.outfit])), this.handSkin);
      mesh.userData.side = side;
      mesh.scale.setScalar(0.72);
      cockpit.add(mesh);
      return mesh;
    }) : [];
    for (const mesh of this.hands) mesh.visible = false;
    this.camera.add(cockpit);
    this.course.add(this.camera);
    this.lamp.intensity = look.light < 1.6 ? 14 : 0;
    this.handSkin.color.setScalar(this.lamp.intensity ? 0.3 : 1);
    this.dash = { kind, ground, blocks, sides, cockpit, paws };
  }

  bumped(): void {
    this.shake = 1;
  }

  /** One picture of a dash. */
  drawDash(dash: Dash, steer: number, dt: number, calm: boolean): void {
    const now = this.dash;
    if (!now) return;
    this.clock += dt;
    const { ground, blocks, sides, cockpit, paws, kind } = now;
    const look = SCENERY[kind];
    const z = -dash.s;
    // A wall has a top, and the sky is above it.
    ground.position.z = kind === 'climb' ? Math.max(z - 120, 148 - DASHES.climb.length) : z - 120;
    const { map } = ground.material;
    if (map) map.offset.y = ((-120 - ground.position.z) * map.repeat.y) / 300;
    for (const [i, block] of dash.blocks.entries()) {
      const mesh = blocks[i]!;
      const ahead = block.s - dash.s;
      mesh.visible = ahead > -4 && ahead < 125;
      mesh.position.x = block.x;
      if (look.drop || kind === 'sail') mesh.position.y = Math.sin(this.clock * 2 + i) * 0.12;
      if (kind === 'balloon' || kind === 'heli') mesh.rotation.z = Math.sin(this.clock * 3 + i) * 0.12;
    }
    const round = sides.length * 7;
    for (const mesh of sides) {
      const { x, s } = mesh.userData as { x: number; s: number };
      const ahead = ((((s - dash.s) % round) + round) % round) - 14;
      mesh.position.set(x, mesh.position.y, z - ahead);
      // The pipes end where the wall does.
      mesh.visible = kind !== 'climb' || dash.s + ahead < DASHES.climb.length - 3;
    }
    this.shake = calm ? 0 : Math.max(0, this.shake - dt * 2.2);
    this.roll += ((calm ? 0 : -steer * 0.05) - this.roll) * Math.min(1, dt * 6);
    const bounce = kind === 'run' ? Math.abs(Math.sin(this.clock * 9)) * 0.09 : kind === 'sail' ? Math.sin(this.clock * 1.8) * 0.1 : kind === 'climb' ? Math.abs(Math.sin(this.clock * 4)) * 0.06 : 0;
    const jolt = Math.sin(this.clock * 70) * this.shake * 0.12;
    this.camera.position.set(dash.x + jolt, look.eye + (calm ? 0 : bounce), z);
    this.camera.rotation.set(kind === 'climb' ? -0.34 : look.drop ? -0.1 : -0.04, 0, this.roll + jolt * 0.3);
    cockpit.rotation.z = kind === 'sail' ? Math.sin(this.clock * 1.5) * 0.03 : 0;
    for (const paw of paws) {
      const side = paw.userData.side as number;
      const beat = Math.sin(this.clock * (kind === 'climb' ? 4 : 9) + (side > 0 ? 0 : Math.PI));
      paw.position.set(side * 0.34, -0.36 + beat * 0.07, -0.6 - beat * (kind === 'climb' ? 0.16 : 0.12));
      paw.rotation.set(kind === 'climb' ? 0.05 : 0.5, 0, 0);
    }
    this.renderer.render(this.course, this.camera);
  }

  private endDash(): void {
    if (!this.dash) return;
    this.camera.remove(this.dash.cockpit);
    this.scene.add(this.camera, this.stars);
    free(this.dash.cockpit);
    free(this.course);
    this.course.clear();
    this.dash = null;
    this.shake = this.roll = 0;
  }

  dispose(): void {
    this.endDash();
    free(this.scene);
    for (const shared of [this.skin, this.light, this.handSkin, this.glowMap, this.marks.alert, this.marks.ask]) shared.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
