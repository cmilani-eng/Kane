/**
 * Fighter Heroes — the 3D arena: a round stage in the home of one of the fighters, the two fighters
 * on it, their specials, the sparks, and a camera that circles so that both are always in view from
 * the side. It only draws what the rules say (fightRules.ts) and decides nothing.
 *
 * Called by: ./FighterHeroesScene.ts
 */
import * as THREE from 'three';
import { COLORS, SIZE, fightPose, makeActor, moveActor, type Actor } from './fightCast';
import { ARENA_R, BREATH_LEN, CLOUD_R, EARTH_DELAY, HOLE_R, NOVA_DELAY, NOVA_R, PARRY_WINDOW, RING_SPEED, SPECIALS, TRAP_R, gap, vanished, type Blast, type Fighter, type FighterId, type Match } from './fightRules';

interface Home {
  readonly top: number;
  readonly bottom: number;
  readonly floor: number;
  readonly prop: number;
  /** What stands around the stage. */
  readonly shape: 'spike' | 'boulder' | 'tree' | 'grave' | 'pillar' | 'column' | 'tower' | 'cheese';
  /** The props hang in the air instead of standing. */
  readonly floats?: boolean;
}

/** The homes with a starry night over them. */
const STARRY: readonly FighterId[] = ['nebula', 'zombie', 'ghost', 'blackhole', 'mirror'];

export const HOMES: Record<FighterId, Home> = {
  fire: { top: 0x3a0d12, bottom: 0xff7a2b, floor: 0x5a2f2a, prop: 0x3b1b1b, shape: 'spike' },
  water: { top: 0x1b6fd0, bottom: 0xbdf1ff, floor: 0x5f9fc4, prop: 0xd8f6ff, shape: 'spike' },
  giant: { top: 0x5b86c9, bottom: 0xffe3b0, floor: 0xa98a62, prop: 0x8d7a66, shape: 'boulder' },
  earth: { top: 0x58b0e8, bottom: 0xe6f7c8, floor: 0x7d9a55, prop: 0x3f8f3a, shape: 'tree' },
  nebula: { top: 0x080418, bottom: 0x6a2fa8, floor: 0x3a2c6e, prop: 0x7a5cd0, shape: 'boulder', floats: true },
  zombie: { top: 0x0d1626, bottom: 0x5f7d5a, floor: 0x4c5a45, prop: 0x98a0a8, shape: 'grave' },
  dragon: { top: 0x1f6f9e, bottom: 0xffd9a0, floor: 0x4f8f7a, prop: 0x5d8a78, shape: 'boulder', floats: true },
  kungfu: { top: 0xff9a5a, bottom: 0xffe9b8, floor: 0xc98a4b, prop: 0xc4303a, shape: 'pillar' },
  mouse: { top: 0x6fc7c0, bottom: 0xfff3d6, floor: 0xc9b79a, prop: 0xffd75e, shape: 'cheese' },
  ghost: { top: 0x15103a, bottom: 0x8f86c9, floor: 0x55557d, prop: 0xa9b4d6, shape: 'pillar' },
  spartan: { top: 0x3f8fd8, bottom: 0xffe6b8, floor: 0xd6b27c, prop: 0xf1e7d3, shape: 'column' },
  blackhole: { top: 0x020104, bottom: 0x4a0d2a, floor: 0x24141f, prop: 0x6b2c45, shape: 'boulder', floats: true },
  mirror: { top: 0x1b1f4a, bottom: 0xa9e8ff, floor: 0x7f93b8, prop: 0xe6d4ff, shape: 'spike' },
  copycat: { top: 0x2b1b5e, bottom: 0xff9a7a, floor: 0x54496e, prop: 0x3a2f5f, shape: 'tower' },
};

const SPARKS = 160;
const FOV = 40;
/** Metres of the scene to keep in view on each side of the fighters. */
const ROOM = 1.7;

interface Spark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  size: number;
}

function free(root: THREE.Object3D): void {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    part.geometry.dispose();
    for (const material of [part.material].flat()) material.dispose();
  });
}

const glow = (color: number, opacity = 1): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });

function skyTexture(home: Home, stars: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
    const shade = ctx.createLinearGradient(0, 0, 0, 380);
    shade.addColorStop(0, css(home.top));
    shade.addColorStop(1, css(home.bottom));
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; stars && i < 140; i++) {
      const size = 0.6 + ((i * 7) % 10) / 7;
      ctx.fillRect((i * 197) % 512, (i * 89) % 300, size, size);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeProp(home: Home, i: number): THREE.Object3D {
  const g = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, color: number, y: number): THREE.Mesh => {
    const part = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true }));
    part.position.y = y;
    g.add(part);
    return part;
  };
  const tall = 2.6 + ((i * 37) % 10) * 0.28;
  if (home.shape === 'spike') {
    add(new THREE.ConeGeometry(1.1, tall * 1.7, 5), home.prop, tall * 0.4).rotation.z = Math.sin(i * 5) * 0.16;
    add(new THREE.ConeGeometry(0.7, tall, 5), home.prop, tall * 0.2).position.x = 1.1;
  } else if (home.shape === 'boulder') {
    add(new THREE.DodecahedronGeometry(home.floats ? 0.5 + (i % 3) * 0.4 : tall * 0.62), home.prop, home.floats ? 1 + ((i * 53) % 10) * 0.45 : tall * 0.2).rotation.set(i, i * 2, 0);
  } else if (home.shape === 'tree') {
    add(new THREE.CylinderGeometry(0.18, 0.26, tall, 7), 0x6b4a2c, tall * 0.4);
    add(new THREE.IcosahedronGeometry(1.25), home.prop, tall);
    add(new THREE.IcosahedronGeometry(0.85), home.prop, tall + 0.95);
  } else if (home.shape === 'grave') {
    // A tombstone with a round top, sunk a little to one side.
    add(new THREE.BoxGeometry(1.5, 1.8, 0.35), home.prop, 0.8);
    add(new THREE.CylinderGeometry(0.75, 0.75, 0.35, 18).rotateX(Math.PI / 2), home.prop, 1.7);
    add(new THREE.SphereGeometry(1, 10, 6).scale(1.2, 0.25, 1.6), 0x3e4a38, 0).position.z = -1.3;
    g.rotation.z = Math.sin(i * 5) * 0.14;
  } else if (home.shape === 'tower') {
    // A block of flats with some of the lights on.
    add(new THREE.BoxGeometry(2.2, tall * 2, 2), home.prop, tall);
    for (let k = 0; k < 12; k++) {
      if ((k * 7 + i * 5) % 3 === 0) continue;
      add(new THREE.BoxGeometry(0.34, 0.4, 2.06), 0xffe08a, 1.5 + Math.floor(k / 3) * 0.95).position.x = ((k % 3) - 1) * 0.62;
    }
  } else if (home.shape === 'cheese') {
    // A wedge as big as a house, with holes.
    add(new THREE.CylinderGeometry(1.9, 1.9, tall * 0.7, 3), home.prop, tall * 0.35).rotation.y = i * 1.3;
    for (let k = 0; k < 9; k++) {
      const size = 0.22 + (k % 3) * 0.09;
      const hole = add(new THREE.SphereGeometry(size, 14, 10), 0xc98a1a, tall * (0.14 + (k % 4) * 0.14));
      // In the flat sides, which are half as far from the middle as the corners, with only a cap showing.
      const out = 0.97 - size * 0.9;
      const a = i * 1.3 + Math.PI / 3 + (k % 3) * ((Math.PI * 2) / 3);
      const off = ((k * 5) % 7) / 7 - 0.43;
      hole.position.x = Math.sin(a) * out + Math.cos(a) * off * 2;
      hole.position.z = Math.cos(a) * out - Math.sin(a) * off * 2;
    }
  } else if (home.shape === 'column') {
    add(new THREE.CylinderGeometry(0.42, 0.5, tall * 1.4, 12), home.prop, tall * 0.7);
    for (const y of [0.1, tall * 1.4]) add(new THREE.BoxGeometry(1.35, 0.3, 1.35), home.prop, y);
  } else {
    // A gate: two posts and two beams.
    for (const x of [-1.1, 1.1]) add(new THREE.CylinderGeometry(0.16, 0.18, 3.6, 10), home.prop, 1.6).position.x = x;
    add(new THREE.BoxGeometry(3.4, 0.28, 0.4), home.prop, 3.4);
    add(new THREE.BoxGeometry(2.6, 0.2, 0.26), home.prop, 2.7);
  }
  return g;
}

/** What a special looks like in the air; `showBlast` moves it. */
function makeBlast(kind: Blast['kind']): THREE.Group {
  const g = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
    const part = new THREE.Mesh(geometry, material);
    part.position.set(x, y, z);
    g.add(part);
    return part;
  };
  if (kind === 'fire') {
    add(new THREE.IcosahedronGeometry(0.34, 1), glow(0xfff0a0), 0, 1.15);
    add(new THREE.IcosahedronGeometry(0.5, 1), glow(0xff8a2b, 0.45), 0, 1.15);
    add(new THREE.IcosahedronGeometry(0.68, 1), glow(0xff3b1a, 0.3), 0, 1.15);
  } else if (kind === 'water') {
    for (let i = -3; i <= 3; i++) {
      const high = 1.15 - Math.abs(i) * 0.12;
      add(new THREE.SphereGeometry(0.5, 14, 10), glow(i % 2 ? 0x1f7ae0 : 0x35b6ff, 0.8), i * 0.55, high * 0.6, -Math.abs(i) * 0.12).scale.set(1, high * 1.7, 1);
      add(new THREE.SphereGeometry(0.2, 10, 8), glow(0xf0fcff), i * 0.55, high * 1.4, 0.3 - Math.abs(i) * 0.12);
    }
  } else if (kind === 'giant') {
    add(new THREE.TorusGeometry(1, 0.14, 8, 48).rotateX(Math.PI / 2), glow(0xffe2a0, 0.9), 0, 0.12);
    add(new THREE.TorusGeometry(0.82, 0.07, 8, 48).rotateX(Math.PI / 2), glow(0xd9a441, 0.6), 0, 0.08);
  } else if (kind === 'earth') {
    add(new THREE.RingGeometry(1.1, 1.3, 32).rotateX(-Math.PI / 2), glow(0xffb020, 0.8), 0, 0.03).name = 'mark';
    const rocks = new THREE.Group();
    rocks.name = 'rocks';
    for (let i = 0; i < 6; i++) {
      const a = (i / 5) * Math.PI * 2;
      const middle = i === 5;
      const rock = new THREE.Mesh(
        new THREE.ConeGeometry(middle ? 0.5 : 0.32, middle ? 2.4 : 1.5, 6),
        new THREE.MeshStandardMaterial({ color: i % 2 ? 0x8d8378 : 0x6f665c, roughness: 0.9, flatShading: true }),
      );
      rock.position.set(middle ? 0 : Math.cos(a) * 0.8, middle ? 1 : 0.6, middle ? 0 : Math.sin(a) * 0.8);
      rock.rotation.set(middle ? 0 : Math.sin(a) * 0.4, 0, middle ? 0 : -Math.cos(a) * 0.4);
      rock.castShadow = true;
      rocks.add(rock);
    }
    g.add(rocks);
  } else if (kind === 'zombie') {
    // Puffs that roll round each other over a ring as wide as the harm goes.
    const puffs = new THREE.Group();
    puffs.name = 'spin';
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * Math.PI * 2;
      const far = i === 8 ? 0 : 0.75;
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42 + (i % 3) * 0.1, 2), glow(i % 2 ? 0xc6e81f : 0x6f9c22, 0.42));
      puff.position.set(Math.cos(a) * far, 0.55 + (i % 4) * 0.35, Math.sin(a) * far);
      puffs.add(puff);
    }
    g.add(puffs);
    add(new THREE.RingGeometry(CLOUD_R - 0.1, CLOUD_R, 40).rotateX(-Math.PI / 2), glow(0xc6e81f, 0.7), 0, 0.03);
  } else if (kind === 'mouse') {
    // A plank with cheese on it, and a bar that snaps over; the ring shows how far it reaches, the stars that it has someone.
    const wood = new THREE.MeshStandardMaterial({ color: 0xc08a4e, roughness: 0.9 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xb9c2cc, roughness: 0.4, metalness: 0.5 });
    add(new THREE.BoxGeometry(1, 0.1, 1.7), wood, 0, 0.05).receiveShadow = true;
    add(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 3), new THREE.MeshStandardMaterial({ color: 0xffd23f }), 0, 0.18, -0.55);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.95, 10).rotateZ(Math.PI / 2), steel, 0, 0.14, 0.05);
    add(new THREE.TorusGeometry(0.42, 0.045, 8, 24, Math.PI).scale(1, 1.7, 1), steel, 0, 0.14, 0.05).name = 'bar';
    add(new THREE.RingGeometry(TRAP_R - 0.08, TRAP_R, 40).rotateX(-Math.PI / 2), glow(0xffb3a7, 0.8), 0, 0.03).name = 'mark';
    const stars = new THREE.Group();
    stars.name = 'stars';
    for (let i = 0; i < 4; i++) {
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), glow(0xffe08a));
      star.position.set(Math.cos(i * 1.57) * 0.5, 0, Math.sin(i * 1.57) * 0.5);
      stars.add(star);
    }
    g.add(stars);
  } else if (kind === 'blackhole') {
    // It opens overhead; the ring on the floor shows how far the burst will go.
    add(new THREE.SphereGeometry(0.36, 24, 18), glow(0x05020c), 0, 3.15).name = 'hole';
    add(new THREE.TorusGeometry(0.6, 0.06, 8, 40).rotateX(1.2), glow(0xff2d6f), 0, 3.15).name = 'spin';
    add(new THREE.TorusGeometry(0.85, 0.04, 8, 40).rotateX(1.45), glow(0xffb35c, 0.9), 0, 3.15).name = 'spin';
    add(new THREE.RingGeometry(NOVA_R - 0.16, NOVA_R, 48).rotateX(-Math.PI / 2), glow(0xff2d6f, 0.8), 0, 0.03).name = 'mark';
    add(new THREE.SphereGeometry(NOVA_R, 28, 18), glow(0xff2d6f, 0.35)).name = 'nova';
    add(new THREE.SphereGeometry(NOVA_R * 0.7, 28, 18), glow(0xfff1d6, 0.5)).name = 'nova';
  } else if (kind === 'dragon') {
    // A flame from the mouth, wider the further it goes.
    for (let i = 0; i < 9; i++) {
      const far = i / 8;
      const at = [0, 1.95 - far * 0.85, 0.75 + far * (BREATH_LEN - 1.2)] as const;
      add(new THREE.IcosahedronGeometry(0.2 + far * 0.6, 1), glow(i % 2 ? 0x12b886 : 0x2fd6a0, 0.42), ...at).name = 'puff';
      add(new THREE.IcosahedronGeometry(0.12 + far * 0.3, 1), glow(0xf2ffd0, 0.8), ...at).name = 'puff';
    }
  } else {
    add(new THREE.SphereGeometry(0.5, 24, 18), glow(0x05020c), 0, 1.2);
    add(new THREE.TorusGeometry(0.85, 0.07, 8, 40).rotateX(1.2), glow(0xff7af0, 0.9), 0, 1.2).name = 'spin';
    add(new THREE.TorusGeometry(1.15, 0.04, 8, 40).rotateX(1.45), glow(0x7be0ff, 0.8), 0, 1.2).name = 'spin';
    add(new THREE.RingGeometry(HOLE_R - 0.12, HOLE_R, 40).rotateX(-Math.PI / 2), glow(0xc07bff, 0.6), 0, 0.03);
  }
  return g;
}

function showBlast(b: Blast, g: THREE.Group): void {
  g.position.set(b.x, 0, b.z);
  if (b.kind === 'fire' || b.kind === 'water' || b.kind === 'dragon' || b.kind === 'mouse') g.rotation.y = Math.atan2(b.dx, b.dz);
  const lasts = SPECIALS[b.kind].lasts;
  // Grows out of the hands or the floor, and shrinks away at the end.
  const fade = Math.min(1, b.t * 7, (lasts - b.t) * 6);
  if (b.kind === 'giant') g.scale.set(0.3 + b.t * RING_SPEED, 1, 0.3 + b.t * RING_SPEED);
  else if (b.kind === 'dragon') g.scale.z = Math.max(0.01, fade);
  else if (b.kind === 'blackhole') g.scale.setScalar(Math.max(0.01, Math.min(1, b.t * 7)));
  else if (b.kind !== 'earth') g.scale.setScalar(Math.max(0.01, fade));
  const due = b.kind === 'blackhole' ? NOVA_DELAY : EARTH_DELAY;
  for (const [i, part] of g.children.entries()) {
    if (part.name === 'spin') part.rotation.y = b.t * 9;
    if (part.name === 'puff') part.scale.setScalar(1 + Math.sin(b.t * 28 - i) * 0.18);
    if (part.name === 'mark') part.visible = b.kind === 'mouse' ? b.hits === 0 : b.t < due;
    // Open, the bar lies back; snapped, it stands against the shins.
    if (part.name === 'bar') part.rotation.x = b.hits === 0 ? 1.5 : Math.max(-0.5, 1.5 - b.t * 25);
    // The hole swells as it feeds, and is gone in the burst.
    if (part.name === 'hole') part.scale.setScalar(1 + b.t * 0.3);
    if (b.kind === 'blackhole' && (part.name === 'hole' || part.name === 'spin')) part.visible = b.t < due;
    if (part.name === 'nova') {
      part.visible = b.t >= due;
      part.scale.setScalar(Math.min(1, 0.2 + (b.t - due) * 5));
    }
    if (part.name === 'rocks') {
      const up = Math.min(1, Math.max(0, (b.t - EARTH_DELAY) * 12), Math.max(0, (lasts - b.t) * 5));
      part.position.y = -2.6 * (1 - up);
      part.visible = up > 0;
    }
  }
}

export class FightWorld {
  /** Which way the camera looks, in radians: the scene turns "up" and "right" into the floor's x and z. */
  turn = Math.PI;

  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 90);
  private readonly look = new THREE.Vector3(0, 1.85, 0);
  private home: THREE.Group | null = null;
  private actors: { actor: Actor; ring: THREE.Mesh; shield: THREE.Mesh; walked: number }[] = [];
  /** Over the head of each fighter that someone at this screen plays. */
  private arrows: THREE.Mesh[] = [];
  private readonly blasts = new Map<Blast, THREE.Group>();
  private readonly dots: THREE.InstancedMesh;
  private readonly sparks: Spark[] = [];
  private nextSpark = 0;
  private readonly at = new THREE.Matrix4();
  private time = 0;
  private shake = 0;
  /** How far the camera stands back. */
  private back = 7;

  /** Throws when the browser has no WebGL. */
  constructor(
    parent: HTMLElement,
    private readonly calm: boolean,
  ) {
    this.canvas = document.createElement('canvas');
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', zIndex: '0' });
    parent.appendChild(this.canvas);
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    } catch (error) {
      this.canvas.remove();
      throw error;
    }
    // Phones and tablets cap lower: the 3D canvas is the costliest thing on screen.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8892b0, 1.35));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(4, 9, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
    this.scene.add(sun);

    this.dots = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.07), new THREE.MeshBasicMaterial(), SPARKS);
    this.dots.frustumCulled = false;
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < SPARKS; i++) {
      this.sparks.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, size: 0 });
      this.dots.setMatrixAt(i, none);
      this.dots.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.scene.add(this.dots);
  }

  setSize(width: number, height: number): void {
    this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
    this.camera.aspect = Math.max(1, width) / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  /** Puts these fighters on the stage, in the home of `home`, with an arrow in these colours over the first ones. */
  cast(ids: readonly FighterId[], home: FighterId, marks: readonly number[] = []): void {
    this.clearStage();
    this.buildHome(home);
    for (const id of ids) {
      const actor = makeActor(id);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 32).rotateX(-Math.PI / 2), glow(COLORS[id], 0.75));
      const shield = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15 * SIZE[id], 1), new THREE.MeshBasicMaterial({ color: COLORS[id], wireframe: true, transparent: true, opacity: 0.7 }));
      shield.visible = false;
      ring.position.y = 0.02;
      this.scene.add(actor.group, ring, shield);
      this.actors.push({ actor, ring, shield, walked: 0 });
    }
    this.arrows = marks.map((color) => new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.26, 4).rotateX(Math.PI), glow(color)));
    for (const arrow of this.arrows) this.scene.add(arrow);
    this.turn = Math.PI;
  }

  private buildHome(id: FighterId): void {
    const home = HOMES[id];
    const g = new THREE.Group();
    this.scene.background = skyTexture(home, STARRY.includes(id));
    this.scene.fog = new THREE.Fog(home.bottom, 26, 60);
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_R + 0.9, ARENA_R + 0.3, 0.8, 56), new THREE.MeshStandardMaterial({ color: home.floor, roughness: 0.9 }));
    stage.position.y = -0.4;
    stage.receiveShadow = true;
    g.add(stage);
    // Rings on the floor in the fighter's colour, so it is easy to see how far away things are.
    for (const r of [1.6, 4.2, ARENA_R + 0.55]) {
      const line = new THREE.Mesh(new THREE.RingGeometry(r, r + (r > ARENA_R ? 0.22 : 0.08), 64).rotateX(-Math.PI / 2), glow(COLORS[id], 0.55));
      line.position.y = 0.012;
      g.add(line);
    }
    const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: home.bottom, roughness: 1 }));
    ground.position.y = -1.2;
    if (!home.floats) g.add(ground);
    else free(ground);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.2;
      const far = 12.5 + ((i * 29) % 7);
      const prop = makeProp(home, i);
      prop.position.set(Math.sin(a) * far, home.floats ? 0 : -1.1, Math.cos(a) * far);
      prop.rotation.y = a;
      g.add(prop);
    }
    this.scene.add(g);
    this.home = g;
  }

  /** Throws `count` sparks out from a point. */
  burst(x: number, y: number, z: number, color: number, count: number, speed = 4): void {
    const paint = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const n = this.nextSpark++ % SPARKS;
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * 1.4 - 0.3;
      const v = speed * (0.4 + Math.random() * 0.6);
      Object.assign(this.sparks[n], { x, y, z, vx: Math.cos(a) * v, vy: up * v, vz: Math.sin(a) * v, life: 0.3 + Math.random() * 0.4, size: 0.7 + Math.random() });
      this.dots.setColorAt(n, paint);
    }
    if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true;
  }

  /** Sparks at a fighter's chest. */
  burstAt(f: Fighter, color: number, count: number): void {
    this.burst(f.x, f.y + 1.2, f.z, color, count);
  }

  /** Rocks the picture, unless the device asks for less motion. */
  jolt(amount: number): void {
    if (!this.calm) this.shake = Math.max(this.shake, amount);
  }

  /** The menu: one fighter on guard, turning slowly, between `top` and `bottom` (shares of the height). */
  showcase(id: FighterId, dt: number, { top, bottom }: { top: number; bottom: number }): void {
    this.time += dt;
    const show = this.actors[0];
    if (!show) return;
    const stand = { id, state: 'stand', t: 0, y: 0, side: 1, walked: 0 } as Fighter;
    moveActor(show.actor, fightPose(stand, this.time, false), dt, this.time);
    show.actor.group.rotation.y = this.calm ? 0.35 : Math.sin(this.time * 0.7) * 0.7;
    // From the toes to the tips of the horns, then back until that fits the space, and the width too.
    const tall = 2.85 * SIZE[id];
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const seen = Math.max(tall / Math.max(0.2, bottom - top), 5.9 * 2 * half, (2.6 * SIZE[id]) / this.camera.aspect);
    const y = tall / 2 + ((top + bottom) / 2 - 0.5) * seen;
    this.camera.position.set(0, y + 0.5, seen / 2 / half);
    this.camera.lookAt(0, y, 0);
    this.stepSparks(dt);
    this.trail({ x: 0, y: 0, z: 0 } as Fighter, id, dt, 1);
    this.renderer.render(this.scene, this.camera);
  }

  /** The fight as it stands now. */
  show(m: Match, dt: number): void {
    this.time += dt;
    for (const [i, shown] of this.actors.entries()) {
      const f = m.fighters[i];
      const foe = m.fighters[1 - i];
      const walking = f.walked !== shown.walked;
      shown.walked = f.walked;
      const { group } = shown.actor;
      moveActor(shown.actor, fightPose(f, this.time, walking), dt, this.time);
      group.position.set(f.x, f.y, f.z);
      if (f.state === 'held') {
        // Lying on the carrier's hands, head first, so the side-on camera sees all of them.
        group.position.y = 2.42 * SIZE[foe.id] - 1.05 * SIZE[f.id];
        group.rotation.y = foe.face;
      } else {
        // Once round for a tail whack, with the back to the other one as it lands.
        group.rotation.y = f.face + (f.state === 'tail' ? Math.min(1, f.t / f.len) * Math.PI * 2 : 0);
      }
      const mouth = group.getObjectByName('mouth');
      if (mouth) {
        mouth.visible = f.state === 'pull';
        mouth.scale.setScalar(Math.min(1, 0.05 + f.t * 5));
      }
      const spear = f.id !== 'spartan' ? group.getObjectByName('spear') : undefined;
      if (spear) spear.visible = f.state === 'special' && f.uses === 'spartan';
      const gone = vanished(f);
      if (group.visible === gone) this.burstAt(f, COLORS[f.id], 30);
      group.visible = shown.ring.visible = !gone;
      shown.ring.position.set(f.x, 0.02, f.z);
      shown.shield.visible = (f.state === 'parry' && f.t < PARRY_WINDOW) || (f.state === 'special' && f.uses === 'mirror');
      shown.shield.position.set(f.x, 1.1 * SIZE[f.id], f.z);
      shown.shield.rotation.y = this.time * 4;
      if (m.phase === 'fight') {
        if (f.burn > 0) this.trail(f, 'fire', dt, 30);
        if (foe.state === 'pull') this.trail(f, f.id, dt, 60);
        this.trail(f, f.id, dt, f.state === 'special' ? 60 : f.energy >= 100 ? 14 : 1.5);
      }
    }
    for (const [i, arrow] of this.arrows.entries()) {
      const { id, x, z } = m.fighters[i];
      arrow.position.set(x, this.actors[i].actor.group.position.y + 3.05 * SIZE[id] + Math.sin(this.time * 5) * 0.06, z);
    }

    for (const b of m.blasts) {
      let g = this.blasts.get(b);
      if (!g) {
        g = makeBlast(b.kind);
        this.blasts.set(b, g);
        this.scene.add(g);
      }
      showBlast(b, g);
      const stars = g.getObjectByName('stars');
      if (stars) {
        stars.visible = b.hits > 0;
        stars.position.y = 2.5 * SIZE[m.fighters[1 - b.owner].id];
        stars.rotation.y = this.time * 5;
      }
      if (Math.random() < dt * 40) this.burst(b.x, 0.4 + Math.random(), b.z, COLORS[b.kind], 1, 2);
    }
    for (const [b, g] of this.blasts) {
      if (m.blasts.includes(b)) continue;
      this.scene.remove(g);
      free(g);
      this.blasts.delete(b);
    }

    this.stepSparks(dt);
    this.follow(m, dt);
    this.renderer.render(this.scene, this.camera);
  }

  /** Embers, drops, dust or stars drifting off a fighter, about `rate` a second. */
  private trail(f: Fighter, id: FighterId, dt: number, rate: number): void {
    if (Math.random() > rate * dt) return;
    this.burst(f.x + (Math.random() - 0.5) * 0.7, f.y + 0.4 + Math.random() * 1.4, f.z + (Math.random() - 0.5) * 0.7, COLORS[id], 1, 1.2);
  }

  private stepSparks(dt: number): void {
    for (const [i, s] of this.sparks.entries()) {
      if (s.life <= 0) continue;
      s.life -= dt;
      s.vy -= 6 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      const size = Math.max(0, Math.min(1, s.life * 4)) * s.size;
      this.dots.setMatrixAt(i, this.at.makeScale(size, size, size).setPosition(s.x, s.y, s.z));
    }
    this.dots.instanceMatrix.needsUpdate = true;
  }

  /** Stays side-on to the line between the fighters, on whichever side it already is. */
  private follow(m: Match, dt: number): void {
    const [a, b] = m.fighters;
    const apart = gap(a, b);
    if (apart > 0.8) {
      const line = Math.atan2(b.x - a.x, b.z - a.z);
      const near = (angle: number): number => Math.atan2(Math.sin(angle - this.turn), Math.cos(angle - this.turn));
      const [one, two] = [near(line + Math.PI / 2), near(line - Math.PI / 2)];
      this.turn += (Math.abs(one) < Math.abs(two) ? one : two) * (1 - Math.exp(-dt * 2.5));
    }
    const ease = 1 - Math.exp(-dt * 5);
    // Someone in the air, or held overhead, needs room above.
    const high = Math.max(a.y, b.y, a.state === 'held' || b.state === 'held' ? 1.8 : 0);
    this.look.lerp(new THREE.Vector3((a.x + b.x) / 2, 1.85 + high * 0.35, (a.z + b.z) / 2), ease);
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const back = Math.max(6.6, (apart / 2 + ROOM) / (half * this.camera.aspect));
    this.back += (back + high * 0.9 - this.back) * ease;
    this.shake = Math.max(0, this.shake - dt * 0.9);
    const jolt = (): number => (Math.random() - 0.5) * this.shake;
    this.camera.position.set(this.look.x - Math.sin(this.turn) * this.back, this.look.y + 0.55 + this.back * 0.08, this.look.z - Math.cos(this.turn) * this.back);
    this.camera.lookAt(this.look.x + jolt(), this.look.y + jolt(), this.look.z + jolt());
  }

  private clearStage(): void {
    for (const { actor, ring, shield } of this.actors) {
      for (const part of [actor.group, ring, shield]) {
        this.scene.remove(part);
        free(part);
      }
    }
    this.actors = [];
    for (const part of [this.home, ...this.arrows, ...this.blasts.values()]) {
      if (!part) continue;
      this.scene.remove(part);
      free(part);
    }
    this.home = null;
    this.arrows = [];
    this.blasts.clear();
    if (this.scene.background instanceof THREE.Texture) this.scene.background.dispose();
    for (const s of this.sparks) s.life = Math.min(s.life, 0.01);
    this.look.set(0, 1.85, 0);
  }

  dispose(): void {
    this.clearStage();
    free(this.dots);
    this.dots.dispose();
    this.renderer.dispose();
    // Browsers allow only a few live WebGL contexts, and every visit to the game opens one.
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
