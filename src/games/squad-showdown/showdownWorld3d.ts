/**
 * Squad Showdown — the 3D picture, seen through this player's eyes: the arena floor and walls, the
 * other fighters, the shots in the air, the explosions, and the weapon in the player's hands. It
 * draws on a canvas behind Phaser's and only shows what the rules say (showdownRules.ts): the fight
 * itself is still decided flat on the floor, so the view turns left and right but never up or down.
 *
 * The floor's x is the 3D x and its y is the 3D z; up is the 3D y.
 *
 * Called by: ./ShowdownScene.ts
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ARENA, WALLS, type Fighter, type WeaponId, type World } from './showdownRules';

export const TEAM_COLORS = [0x5aa9ff, 0xff6b76] as const;
/** How a shot looks in the air: length, thickness, colour. */
const SHOTS: Record<WeaponId, readonly [number, number, number]> = {
  sword: [0, 0, 0],
  sniper: [34, 2.5, 0xffe28a],
  slingshot: [5, 5, 0xcfd6dd],
  rpg: [16, 6, 0xff9f43],
  minigun: [12, 2, 0xffe28a],
};

const EYE = 58;
const WALL_HEIGHT = 110;
/** Shots fly at chest height, where the weapons are held. */
const CHEST = 40;
/** How high a name is shown over a fighter's head. */
export const NAME_HEIGHT = 84;
/** The weapon in the player's hands is drawn small and close, so it never pokes through a wall. */
const HAND_SCALE = 0.08;
/** How long a flash, a slash or an explosion stays, in seconds. The scene drops them after this. */
export const FX_TIME = 0.3;

export interface Fx {
  kind: 'boom' | 'hit' | 'slash';
  x: number;
  y: number;
  r: number;
  a: number;
  age: number;
}

interface Figure {
  group: THREE.Group;
  legs: THREE.Mesh[];
  /** Where it stood a frame ago, and how far through a stride its legs are. */
  x: number;
  y: number;
  stride: number;
}

type Look = THREE.MeshStandardMaterialParameters;
const METAL: Look = { metalness: 0.75, roughness: 0.3 };
const WOOD = 0x6b4a2b;
const DARK = 0x2b333d;

/** The camera turned to look along a floor angle. */
const turnOf = (aim: number): number => -aim - Math.PI / 2;

function free(root: THREE.Object3D): void {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    part.geometry.dispose();
    for (const material of [part.material].flat()) {
      material.map?.dispose();
      material.dispose();
    }
  });
}

function shaped(geometry: THREE.BufferGeometry, color: number, look: Look = {}): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.65, ...look }));
  mesh.castShadow = true;
  return mesh;
}

/** A round bar along x from `from` to `to`, `r1` thick at the start and `r2` at the end. */
function rod(from: number, to: number, r1: number, r2: number, color: number, look: Look = {}, y = 0, z = 0): THREE.Mesh {
  const mesh = shaped(new THREE.CylinderGeometry(r2, r1, to - from, 14), color, look);
  mesh.rotation.z = -Math.PI / 2;
  mesh.position.set((from + to) / 2, y, z);
  return mesh;
}

/** A round bar standing up, centred on (x, y). */
function post(x: number, y: number, r: number, height: number, color: number, look: Look = {}): THREE.Mesh {
  const mesh = shaped(new THREE.CylinderGeometry(r, r, height, 12), color, look);
  mesh.position.set(x, y, 0);
  return mesh;
}

function ball(x: number, y: number, z: number, r: number, color: number, look: Look = {}): THREE.Mesh {
  const mesh = shaped(new THREE.SphereGeometry(r, 16, 12), color, look);
  mesh.position.set(x, y, z);
  return mesh;
}

/** A point on the end of a bar along x. */
function tip(x: number, r: number, length: number, color: number, look: Look = {}): THREE.Mesh {
  const mesh = shaped(new THREE.ConeGeometry(r, length, 14), color, look);
  mesh.rotation.z = -Math.PI / 2;
  mesh.position.x = x + length / 2;
  return mesh;
}

/** A weapon pointing along x, held at (0, 0, 0). */
function weaponModel(id: WeaponId): THREE.Group {
  const group = new THREE.Group();
  if (id === 'sword') {
    const blade = rod(5, 36, 2.7, 2.2, 0xe8f1ff, METAL);
    const point = tip(36, 2.2, 7, 0xe8f1ff, METAL);
    // Flat, with its edges up and down.
    blade.scale.z = point.scale.z = 0.22;
    group.add(blade, point, post(4.5, 0, 1.3, 12, 0xffc94d, METAL), rod(-5, 4, 1.5, 1.5, WOOD), ball(-6, 0, 0, 2.1, 0xffc94d, METAL));
  } else if (id === 'sniper') {
    group.add(
      rod(-15, -4, 3.3, 2.4, WOOD),
      rod(-4, 14, 2.6, 2.4, DARK),
      rod(14, 40, 1.2, 1.2, 0x9fb0c2, METAL),
      rod(40, 44, 1.9, 1.9, DARK),
      rod(-2, 12, 2, 2, 0x14181d, {}, 4.8),
      rod(12, 12.6, 1.7, 1.7, 0x7be0ff, { emissive: 0x2a7f9c }, 4.8),
      post(0, -4.5, 1.5, 6, DARK),
    );
  } else if (id === 'slingshot') {
    // A fork: a handle, a U on top of it, and a stone in the pouch.
    const fork = shaped(new THREE.TorusGeometry(5, 1.4, 10, 20, Math.PI), WOOD);
    fork.rotation.z = Math.PI;
    const across = new THREE.Group().add(fork);
    across.rotation.y = Math.PI / 2;
    across.position.y = 5;
    const prongs = [-5, 5].map((z) => {
      const prong = post(0, 8, 1.4, 6, WOOD);
      prong.position.z = z;
      return prong;
    });
    group.add(post(0, -4, 1.7, 9, WOOD), across, ...prongs, ball(-4, 9, 0, 2.2, 0xcfd6dd));
  } else if (id === 'rpg') {
    group.add(
      rod(-14, 20, 3.2, 3.2, 0x6f9455),
      rod(-19, -14, 5, 3.2, 0x55733f),
      rod(20, 26, 3.2, 4.6, 0x3f5a30),
      tip(26, 4.6, 9, 0x3f5a30),
      post(2, -5.5, 1.6, 6, DARK),
      post(8, 4.5, 0.8, 4, DARK),
    );
  } else {
    group.add(rod(-10, 4, 5, 5, DARK), rod(12, 14, 4.3, 4.3, DARK), rod(27, 29, 4.3, 4.3, DARK), post(-2, 6.5, 1.3, 5, DARK));
    for (let i = 0; i < 6; i++) {
      const turn = (i * Math.PI) / 3;
      group.add(rod(4, 30, 1, 1, 0x9aa6b5, METAL, Math.cos(turn) * 2.8, Math.sin(turn) * 2.8));
    }
    const drum = shaped(new THREE.CylinderGeometry(4.2, 4.2, 7, 14), 0xc9a84c, METAL);
    drum.rotation.x = Math.PI / 2;
    drum.position.set(-4, -6.5, 0);
    group.add(drum);
  }
  return group;
}

/** Legs, a body, arms holding the weapon out in front, and a head under a helmet, facing along its own x. */
function figure(fighter: Fighter): Figure {
  const color = TEAM_COLORS[fighter.team];
  const legs = [-1, 1].map((side) => {
    const leg = shaped(new THREE.CapsuleGeometry(4.5, 14, 4, 10), 0x24364d);
    leg.geometry.translate(0, -11, 0); // it swings from the hip
    leg.position.set(0, 23, side * 5.5);
    return leg;
  });
  const body = shaped(new THREE.CapsuleGeometry(11, 12, 6, 16), color);
  body.position.y = 38;
  body.scale.x = 0.8;
  const arms = [-1, 1].map((side) => {
    const arm = shaped(new THREE.CapsuleGeometry(3.6, 14, 4, 10), color);
    arm.geometry.translate(0, -9, 0); // it reaches from the shoulder to the weapon
    arm.position.set(2, 48, side * 12.5);
    arm.rotation.set(side * 0.9, 0, 1.1);
    return arm;
  });
  const helmet = shaped(new THREE.SphereGeometry(10.6, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), color);
  helmet.position.y = 63;
  const visor = ball(7.2, 62, 0, 5, 0x10161f, { roughness: 0.15, metalness: 0.4 });
  visor.scale.set(0.5, 0.42, 1.35);
  const weapon = weaponModel(fighter.weapon);
  weapon.position.set(17, CHEST, 0);
  const group = new THREE.Group().add(...legs, body, ...arms, ball(0, 62, 0, 9.5, 0xffd9b3), helmet, visor, weapon);
  return { group, legs, x: fighter.x, y: fighter.y, stride: 0 };
}

function canvasTexture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context) draw(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** One paving slab, repeated: a little grain, a dark joint and a light bevel, so the floor is seen to move underfoot. */
function floorTexture(): THREE.Texture {
  const texture = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#44708f';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1200; i++) {
      c.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
      c.fillRect(Math.random() * 256, Math.random() * 256, 4, 4);
    }
    c.strokeStyle = 'rgba(8,22,40,0.6)';
    c.lineWidth = 6;
    c.strokeRect(0, 0, 256, 256);
    c.strokeStyle = 'rgba(255,255,255,0.1)';
    c.lineWidth = 2;
    c.strokeRect(6, 6, 244, 244);
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(ARENA.w / 100, ARENA.h / 100);
  return texture;
}

/** Deep blue overhead, paling to haze at the horizon and below it. */
function skyTexture(): THREE.Texture {
  return canvasTexture(2, 256, (c) => {
    const fade = c.createLinearGradient(0, 0, 0, 256);
    fade.addColorStop(0, '#2f7fd6');
    fade.addColorStop(0.5, '#d3e9f8');
    fade.addColorStop(1, '#d3e9f8');
    c.fillStyle = fade;
    c.fillRect(0, 0, 2, 256);
  });
}

export class ShowdownWorld3d {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(75, 1, 1, 4000);
  private readonly figures = new Map<string, Figure>();
  private readonly shots: THREE.Mesh[] = [];
  private readonly flashes: THREE.Mesh[] = [];
  private readonly slashes: THREE.Group[] = [];
  private readonly at = new THREE.Vector3();
  /** The weapon in this player's hands, fixed to the camera. */
  private hands: THREE.Group | null = null;
  private weapon: WeaponId = 'sword';
  /** 1 right after this player's shot, back to 0 as the weapon settles. */
  private kick = 0;

  /** Throws when the browser has no WebGL. */
  constructor(parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    Object.assign(this.canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', zIndex: '0' });
    parent.appendChild(this.canvas);
    this.show(false);
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    } catch (error) {
      this.canvas.remove();
      throw error;
    }
    // Phones and tablets cap lower: the 3D canvas is the costliest thing on screen.
    const phone = window.matchMedia('(pointer: coarse)').matches;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = skyTexture();
    this.scene.fog = new THREE.Fog(0xd3e9f8, 700, 2800);
    this.scene.add(new THREE.HemisphereLight(0xd6ebff, 0x6a7a66, 1.5));
    // The sun, low enough for every wall and fighter to throw a shadow across the floor.
    const sun = new THREE.DirectionalLight(0xfff0d2, 2.6);
    sun.position.set(ARENA.w / 2 - 520, 900, ARENA.h / 2 - 380);
    sun.target.position.set(ARENA.w / 2, 0, ARENA.h / 2);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(phone ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -1050, right: 1050, top: 1050, bottom: -1050, near: 100, far: 2400 });
    sun.shadow.normalBias = 1.5;
    this.scene.add(sun, sun.target);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    const texture = floorTexture();
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ARENA.w, ARENA.h), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(ARENA.w / 2, 0, ARENA.h / 2);
    floor.receiveShadow = true;
    this.scene.add(floor);
    // Each team's end of the arena is tinted its colour.
    for (const [team, color] of TEAM_COLORS.entries()) {
      const end = new THREE.Mesh(new THREE.PlaneGeometry(200, ARENA.h), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false }));
      end.rotation.x = -Math.PI / 2;
      end.position.set(team === 0 ? 100 : ARENA.w - 100, 0.4, ARENA.h / 2);
      this.scene.add(end);
    }

    // The walls inside the arena: pale stone with rounded corners, a dark foot and a coloured top.
    for (const wall of WALLS) {
      const [x, z] = [wall.x + wall.w / 2, wall.y + wall.h / 2];
      const parts: [THREE.Mesh, number][] = [
        [shaped(new RoundedBoxGeometry(wall.w, WALL_HEIGHT, wall.h, 4, 8), 0xe2d8c6), WALL_HEIGHT / 2],
        [shaped(new RoundedBoxGeometry(wall.w + 6, 12, wall.h + 6, 3, 4), 0x8f8676), 6],
        [shaped(new RoundedBoxGeometry(wall.w + 8, 10, wall.h + 8, 3, 4), 0x2f8fb3), WALL_HEIGHT - 3],
      ];
      for (const [mesh, y] of parts) {
        mesh.position.set(x, y, z);
        mesh.receiveShadow = true;
        this.scene.add(mesh);
      }
    }
    // And four more around it, with a rail along the top.
    const edge = 40;
    for (const wall of [
      { x: -edge, y: -edge, w: ARENA.w + edge * 2, h: edge },
      { x: -edge, y: ARENA.h, w: ARENA.w + edge * 2, h: edge },
      { x: -edge, y: 0, w: edge, h: ARENA.h },
      { x: ARENA.w, y: 0, w: edge, h: ARENA.h },
    ]) {
      const mesh = shaped(new THREE.BoxGeometry(wall.w, WALL_HEIGHT + 30, wall.h), 0x7f95ab);
      mesh.position.set(wall.x + wall.w / 2, (WALL_HEIGHT + 30) / 2, wall.y + wall.h / 2);
      mesh.receiveShadow = true;
      const rail = shaped(new RoundedBoxGeometry(wall.w + 6, 12, wall.h + 6, 3, 5), 0x3d566e);
      rail.position.set(mesh.position.x, WALL_HEIGHT + 30, mesh.position.z);
      this.scene.add(mesh, rail);
    }
  }

  setSize(width: number, height: number): void {
    this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
    this.camera.aspect = Math.max(1, width) / Math.max(1, height);
    // A phone held upright would see only a narrow strip; it gets a wider angle.
    this.camera.fov = this.camera.aspect < 1 ? 95 : 75;
    this.camera.updateProjectionMatrix();
  }

  /** Hidden behind the menu, shown for a match. */
  show(on: boolean): void {
    this.canvas.style.display = on ? '' : 'none';
  }

  /** The fighters of a new match. This player's own is not drawn: the camera is its eyes. */
  cast(world: World, me: string, weapon: WeaponId): void {
    for (const { group } of this.figures.values()) {
      this.scene.remove(group);
      free(group);
    }
    this.figures.clear();
    for (const fighter of world.fighters) {
      if (fighter.id === me) continue;
      const made = figure(fighter);
      this.figures.set(fighter.id, made);
      this.scene.add(made.group);
    }
    if (this.hands) {
      this.camera.remove(this.hands);
      free(this.hands);
    }
    this.weapon = weapon;
    // The weapon, a glove on its grip and a sleeve running back out of view.
    const held = weaponModel(weapon);
    held.rotation.y = Math.PI / 2;
    const sleeve = shaped(new THREE.CapsuleGeometry(3.2, 18, 4, 10), TEAM_COLORS[world.fighters.find((fighter) => fighter.id === me)?.team ?? 0]);
    sleeve.rotation.x = Math.PI / 2 + 0.45;
    sleeve.position.set(0.5, -8.5, 11);
    this.hands = new THREE.Group().add(held, ball(0, -3, 0, 3.6, DARK), sleeve);
    this.hands.scale.setScalar(HAND_SCALE);
    this.hands.traverse((part) => (part.castShadow = false));
    this.camera.add(this.hands);
    this.kick = 0;
  }

  /** This player pulled the trigger: the weapon jumps, or the sword swings. */
  fired(): void {
    this.kick = 1;
  }

  /** The `i`th of a kind of thing that is made once, kept, and shown only while in use. */
  private pooled<T extends THREE.Object3D>(pool: T[], i: number, make: () => T): T {
    let thing = pool[i];
    if (!thing) {
      thing = pool[i] = make();
      this.scene.add(thing);
    }
    thing.visible = true;
    return thing;
  }

  draw(world: World, me: Fighter, aim: number, fx: readonly Fx[], dt: number): void {
    // Knocked out: the view lifts off and looks down at where it happened.
    const up = me.hp > 0 ? 0 : 1;
    this.camera.position.set(me.x, EYE + up * 150, me.y);
    this.camera.rotation.set(-0.7 * up, turnOf(aim), 0);

    this.kick = Math.max(0, this.kick - dt * (this.weapon === 'sword' ? 4 : 9));
    if (this.hands) {
      const { kick } = this;
      this.hands.visible = me.hp > 0;
      if (this.weapon === 'sword') {
        // Held up and across, and swung down through the middle of the view.
        this.hands.position.set(1.5 - kick * 1.1, -1.5, -2.7);
        this.hands.rotation.set(0.75 - kick * 1.1, 0.3 + kick * 0.9, -kick * 0.5);
      } else {
        this.hands.position.set(1.25, -1.2, -2.9 + kick * 0.3);
        this.hands.rotation.set(kick * 0.09, 0.04, 0);
      }
    }

    for (const fighter of world.fighters) {
      const made = this.figures.get(fighter.id);
      if (!made) continue;
      const { group, legs } = made;
      group.visible = fighter.hp > 0;
      group.position.set(fighter.x, 0, fighter.y);
      group.rotation.y = -fighter.aim;
      // Legs swing with the ground covered, and come to rest when it stands still.
      const walked = Math.hypot(fighter.x - made.x, fighter.y - made.y);
      made.stride = walked > 0.05 && walked < 40 ? made.stride + walked * 0.09 : made.stride * 0.8;
      made.x = fighter.x;
      made.y = fighter.y;
      for (const [i, leg] of legs.entries()) leg.rotation.z = Math.sin(made.stride) * (i ? 0.6 : -0.6);
    }

    for (const mesh of this.shots) mesh.visible = false;
    for (const [i, shot] of world.shots.entries()) {
      // This player's own shot leaves from between the eyes: it is shown once it is clear of them.
      if (shot.by === me.id && Math.hypot(shot.x - me.x, shot.y - me.y) < 45) continue;
      const mesh = this.pooled(this.shots, i, () => new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ toneMapped: false })));
      const [length, thick, color] = SHOTS[shot.weapon];
      (mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
      mesh.scale.set(length, thick, thick);
      mesh.position.set(shot.x, CHEST, shot.y);
      mesh.rotation.y = -Math.atan2(shot.vy, shot.vx);
    }

    for (const thing of [...this.flashes, ...this.slashes]) thing.visible = false;
    let flashes = 0;
    let slashes = 0;
    for (const { kind, x, y, r, a, age } of fx) {
      const fade = Math.max(0, 1 - age / FX_TIME);
      if (kind === 'slash') {
        const group = this.pooled(this.slashes, slashes++, () => {
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(r - 10, r, 16, 1, -1.1, 2.2),
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, side: THREE.DoubleSide, toneMapped: false }),
          );
          ring.rotation.x = -Math.PI / 2;
          return new THREE.Group().add(ring);
        });
        group.position.set(x, CHEST, y);
        group.rotation.y = -a;
        ((group.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = fade;
      } else {
        const mesh = this.pooled(this.flashes, flashes++, () => new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false })));
        const material = mesh.material as THREE.MeshBasicMaterial;
        material.color.setHex(kind === 'boom' ? 0xff9f43 : 0xffffff);
        material.opacity = fade * 0.75;
        mesh.scale.setScalar(r * (0.4 + (1 - fade) * 0.6));
        mesh.position.set(x, CHEST, y);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  /** Where a place above the floor is on the screen, in pixels, or null when it is behind the player. */
  project(x: number, y: number, height: number, width: number, screenHeight: number): { x: number; y: number } | null {
    this.at.set(x, height, y).project(this.camera);
    if (this.at.z > 1 || this.at.z < -1) return null;
    return { x: ((this.at.x + 1) / 2) * width, y: ((1 - this.at.y) / 2) * screenHeight };
  }

  dispose(): void {
    free(this.scene);
    (this.scene.background as THREE.Texture).dispose();
    this.renderer.dispose();
    // Browsers allow only a few live WebGL contexts, and every visit to the game opens one.
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
