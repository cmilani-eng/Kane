/**
 * Squad Showdown — the 3D picture, seen through this player's eyes: a yard of concrete and shipping
 * containers under an open sky, the other fighters as soldiers in their team's armour, the shots in
 * the air, the explosions, and the weapon in the player's hands. It draws on a canvas behind Phaser's
 * and only shows what the rules say (showdownRules.ts): the fight itself is still decided flat on
 * the floor, so the view turns left and right but never up or down.
 *
 * The floor's x is the 3D x and its y is the 3D z; up is the 3D y. Everything is built from shapes
 * and painted textures here: there are no model or picture files to load.
 *
 * Called by: ./ShowdownScene.ts
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ARENA, MAPS, SIDES, SMOKE_SIZE, SMOKE_TIME, WEAPONS, clearLine, type ArmId, type Fighter, type MapId, type Rect, type WeaponId, type World } from './showdownRules';

export const TEAM_COLORS = [0x5aa9ff, 0xff6b76] as const;
/** The same two colours as paint on armour: deeper, and not shiny. */
const ARMOUR = [0x2c5c9c, 0xa5323a] as const;
/** How a shot looks in the air: length, thickness, colour. */
const SHOTS: Record<ArmId, readonly [number, number, number]> = {
  sword: [0, 0, 0],
  sniper: [46, 1.6, 0xffe9a8],
  slingshot: [4, 4, 0x9a9fa5],
  rpg: [16, 5, 0xff9f43],
  minigun: [18, 1.2, 0xffd98a],
  grenade: [5, 5, 0x3d4a32],
  smoke: [5, 5, 0xaab0b5],
  katana: [30, 1.3, 0xe4eaf0],
};
/** How far along each gun its muzzle is, for the flash. 0: nothing flashes. */
const MUZZLE: Record<WeaponId, number> = { sword: 0, sniper: 48, slingshot: 0, rpg: 38, minigun: 34 };

const EYE = 64;
const WALL_HEIGHT = 145;
/** The ceiling of the backrooms, and how tall the cover of the bouncy castle is: nobody bounces high enough to see over it. */
const CEILING = 150;
const CASTLE_HEIGHT = 210;
/** Shots fly at chest height, where the weapons are held. */
const CHEST = 46;
/** How high a name is shown over a fighter's head. */
export const NAME_HEIGHT = 90;
/** The weapon in the player's hands is drawn small and close, so it never pokes through a wall. */
const HAND_SCALE = 0.08;
/** The angle of view through the sniper's scope. */
const SCOPE_FOV = 18;
/** How long a flash or a slash stays, in seconds. The scene drops them after this. */
export const FX_TIME = 0.45;
/** How long an explosion stays: its fire is gone in half a second, its smoke hangs on. */
export const BOOM_TIME = 1.7;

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
  legs: THREE.Object3D[];
  /** Where it stood a frame ago, and how far through a stride its legs are. */
  x: number;
  y: number;
  stride: number;
}

type Look = THREE.MeshStandardMaterialParameters;
type Point = readonly [number, number, number];
const METAL: Look = { metalness: 0.85, roughness: 0.38 };
const GUN = 0x23272c;
const WOOD = 0x5a3d23;
const CLOTH = 0x454b3c;
const GEAR = 0x1c1f22;
const SKIN = 0xd9a57e;
const OLIVE = 0x4b5a3a;
const UP = new THREE.Vector3(0, 1, 0);

/** The camera turned to look along a floor angle. */
const turnOf = (aim: number): number => -aim - Math.PI / 2;
const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

/** Another use of a painted texture, `across` times along a wall. */
function again(texture: THREE.Texture, across = 1): THREE.Texture {
  const copy = texture.clone();
  copy.repeat.x = across;
  copy.needsUpdate = true; // a copy is not sent to the graphics card until it is marked
  return copy;
}

/** The same "random" marks every time, so the yard looks the same to everybody. */
function dice(seed: number): () => number {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

function free(root: THREE.Object3D): void {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh || part instanceof THREE.Sprite)) return;
    if (part instanceof THREE.Mesh) part.geometry.dispose();
    for (const material of [part.material].flat()) {
      material.map?.dispose();
      material.dispose();
    }
  });
}

function shaped(geometry: THREE.BufferGeometry, color: number, look: Look = {}): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...look }));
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

/** A round-ended bar from one point to another: a limb, a strap, a handle. */
function bar(from: Point, to: Point, r: number, color: number, look: Look = {}): THREE.Mesh {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const mesh = shaped(new THREE.CapsuleGeometry(r, a.distanceTo(b), 4, 10), color, look);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, b.sub(a).normalize());
  return mesh;
}

/** A block with softened edges, centred on (x, y, z). */
function slab(x: number, y: number, z: number, w: number, h: number, d: number, color: number, look: Look = {}): THREE.Mesh {
  const mesh = shaped(new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.3), color, look);
  mesh.position.set(x, y, z);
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
    const steel: Look = { metalness: 1, roughness: 0.18 };
    const blade = rod(5, 38, 2.8, 2.2, 0xd5dbe2, steel);
    const point = tip(38, 2.2, 7, 0xd5dbe2, steel);
    // Flat, with its edges up and down.
    blade.scale.z = point.scale.z = 0.2;
    group.add(blade, point, slab(4.5, 0, 0, 1.8, 13, 2.6, 0x4a4f57, METAL), rod(-6, 4, 1.5, 1.6, 0x2a1c12), ball(-7, 0, 0, 2.1, 0x4a4f57, METAL));
  } else if (id === 'sniper') {
    const black = 0x101214;
    group.add(
      rod(-17, -5, 3.4, 2.6, WOOD),
      slab(3, 0, 0, 18, 5, 3.6, GUN, METAL),
      rod(12, 44, 1.25, 1.1, GUN, METAL),
      rod(44, 48, 1.9, 1.9, GUN, METAL),
      // The scope: a tube, its two ends, a lens, and the mounts it sits on.
      rod(-3, 13, 2.1, 2.1, black, METAL, 5.2),
      rod(13, 15, 2.1, 2.7, black, METAL, 5.2),
      rod(-5, -3, 2.5, 2.1, black, METAL, 5.2),
      rod(15, 15.3, 2.3, 2.3, 0x3a6ea8, { emissive: 0x16304d, metalness: 1, roughness: 0.1 }, 5.2),
      slab(1, 3, 0, 1.6, 2.4, 1.6, GUN, METAL),
      slab(9, 3, 0, 1.6, 2.4, 1.6, GUN, METAL),
      bar([-3, -2, 0], [-5, -8, 0], 1.6, GUN),
      slab(4, -4.5, 0, 5, 5, 2.6, GUN, METAL),
      ball(-1, 1.5, 2.6, 1, 0xb8c2cc, METAL),
    );
  } else if (id === 'slingshot') {
    // A fork of wood, two rubber bands, and a stone in the pouch.
    const band = 0x151515;
    group.add(
      bar([0, -8, 0], [0, 1, 0], 1.7, WOOD),
      bar([0, 1, 0], [0, 7, -5], 1.3, WOOD),
      bar([0, 1, 0], [0, 7, 5], 1.3, WOOD),
      bar([0, 7, -5], [0, 12, -5], 1.3, WOOD),
      bar([0, 7, 5], [0, 12, 5], 1.3, WOOD),
      bar([0, 12, -5], [-7, 10, 0], 0.35, band),
      bar([0, 12, 5], [-7, 10, 0], 0.35, band),
      slab(-7, 10, 0, 1, 2.6, 3, 0x3a281a),
      ball(-6.2, 10, 0, 1.6, 0x8f9499),
    );
  } else if (id === 'rpg') {
    group.add(
      rod(-16, 22, 3.1, 3.1, OLIVE),
      rod(-4, 8, 3.7, 3.7, WOOD),
      rod(-22, -16, 5.2, 3.1, 0x3d4a30),
      rod(22, 28, 3.1, 4.8, 0x39452c),
      tip(28, 4.8, 10, 0x39452c),
      bar([4, -3, 0], [2, -9, 0], 1.5, GUN),
      bar([-6, -3, 0], [-8, -8, 0], 1.5, GUN),
      slab(6, 5, 0, 5, 3, 1.6, GUN, METAL),
    );
  } else {
    group.add(
      slab(-4, 0, 0, 14, 9, 8, GUN, METAL),
      rod(3, 8, 4.4, 4.4, GUN, METAL),
      rod(20, 22, 4.2, 4.2, GUN, METAL),
      rod(32, 34, 4.2, 4.2, GUN, METAL),
      slab(-4, -8, 0, 9, 7, 6, OLIVE),
      bar([-2, 5, 0], [-2, 8, 0], 0.7, GUN),
      bar([6, 5, 0], [6, 8, 0], 0.7, GUN),
      bar([-2, 8, 0], [6, 8, 0], 0.9, GUN),
      bar([-9, -2, 0], [-11, -8, 0], 1.6, GUN),
    );
    for (let i = 0; i < 6; i++) {
      const turn = (i * Math.PI) / 3;
      group.add(rod(8, 34, 0.95, 0.95, 0x4a5058, METAL, Math.cos(turn) * 2.8, Math.sin(turn) * 2.8));
    }
  }
  return group;
}

/**
 * A soldier facing along its own x: boots and trousers, a vest, a pack, a helmet and goggles, with
 * the helmet, shoulders and chest plates in the team's colour, and the weapon held in both hands.
 *
 * shortcut: each soldier is about forty small shapes, each drawn on its own; merge them into one
 * shape per material if a 5v5 stutters on phones.
 */
function figure(fighter: Fighter): Figure {
  const team = ARMOUR[fighter.team];
  const plate: Look = { roughness: 0.7 };
  const legs = [-1, 1].map((side) => {
    // It swings from the hip.
    const leg = new THREE.Group().add(bar([0, 0, 0], [0, -26, 0], 4.4, CLOTH), slab(2.5, -30, 0, 12, 6, 7.5, GEAR));
    leg.position.set(0, 33, side * 5.2);
    return leg;
  });
  const weapon = weaponModel(fighter.weapon);
  weapon.position.set(15, CHEST, 0);
  // A gun is held at the grip and under the barrel; a sword or a slingshot in one hand.
  const gun = MUZZLE[fighter.weapon] > 0;
  const hands: Point[] = [[14, CHEST - 1, 3], gun ? [25, CHEST - 2, -2] : [2, 38, -13]];
  const helmet = shaped(new THREE.SphereGeometry(7.4, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), team, plate);
  helmet.position.y = 67;
  helmet.scale.x = 1.12; // longer front to back, like a real one
  const mask = 0x2a2d2f;
  const group = new THREE.Group().add(
    ...legs,
    slab(0, 46, 0, 12, 24, 21, CLOTH),
    slab(0, 48, 0, 14.5, 17, 22.5, GEAR),
    slab(7.4, 49, 0, 1.6, 11, 14, team, plate),
    slab(-7.4, 49, 0, 1.6, 11, 14, team, plate),
    slab(-10.5, 47, 0, 6, 15, 14, 0x2f3329),
    ...[1, -1].flatMap((side, i) => [
      slab(0, 58.5, side * 13, 9, 4.5, 8.5, team, plate),
      bar([0, 56, side * 13], hands[i]!, 3.4, CLOTH),
      ball(...hands[i]!, 3.6, GEAR),
    ]),
    // A masked face: a balaclava, a strip of skin at the eyes, and goggles over it.
    bar([0, 58, 0], [0, 62, 0], 3.2, mask),
    ball(0.5, 66, 0, 6.4, mask),
    slab(5.2, 66.6, 0, 2.6, 2.6, 8.4, SKIN),
    slab(6.3, 66.8, 0, 2, 3, 9.6, 0x10171c, { roughness: 0.1, metalness: 0.7 }),
    helmet,
    weapon,
  );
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
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** A soft round mark, `color` in the middle and nothing at its edge, `wide` times as wide as tall. */
function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, wide = 1): void {
  const fade = c.createRadialGradient(0, 0, 0, 0, 0, r);
  fade.addColorStop(0, color);
  fade.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  c.save();
  c.translate(x, y);
  c.scale(wide, 1);
  c.fillStyle = fade;
  c.fillRect(-r, -r, r * 2, r * 2);
  c.restore();
}

/** Grain: a scatter of slightly lighter and darker specks. */
function grain(c: CanvasRenderingContext2D, size: number, roll: () => number, specks: number): void {
  for (let i = 0; i < specks; i++) {
    c.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
    c.fillRect(roll() * size, roll() * size, 1 + roll() * 2, 1 + roll() * 2);
  }
}

/** A floor: grain on its colour, stains, cracks, and the joints between its slabs if it has any. */
function floorTexture(base: string, stain: string, cracks: number, joints: boolean): THREE.Texture {
  const texture = canvasTexture(512, 512, (c) => {
    const roll = dice(3);
    c.fillStyle = base;
    c.fillRect(0, 0, 512, 512);
    grain(c, 512, roll, 5000);
    for (let i = 0; i < 12; i++) glow(c, roll() * 512, roll() * 512, 30 + roll() * 60, stain, 1 + roll());
    c.strokeStyle = 'rgba(20,20,20,0.5)';
    c.lineWidth = 1.2;
    for (let i = 0; i < cracks; i++) {
      let [x, y, turn] = [roll() * 512, roll() * 512, roll() * 6.3];
      c.beginPath();
      c.moveTo(x, y);
      for (let step = 0; step < 9; step++) {
        turn += roll() - 0.5;
        c.lineTo((x += Math.cos(turn) * 16), (y += Math.sin(turn) * 16));
      }
      c.stroke();
    }
    c.fillStyle = 'rgba(30,30,30,0.7)';
    for (const at of joints ? [0, 256] : []) {
      c.fillRect(at, 0, 3, 512);
      c.fillRect(0, at, 512, 3);
    }
  });
  texture.repeat.set(ARENA.w / 400, ARENA.h / 400);
  return texture;
}

/** The side of a shipping container: painted ribs, a rail top and bottom, and rust creeping up. */
function containerTexture(color: number): THREE.Texture {
  return canvasTexture(256, 256, (c) => {
    const roll = dice(color);
    c.fillStyle = css(color);
    c.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 32) {
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.fillRect(x, 0, 7, 256);
      c.fillStyle = 'rgba(255,255,255,0.12)';
      c.fillRect(x + 7, 0, 4, 256);
    }
    grain(c, 256, roll, 900);
    for (let i = 0; i < 16; i++) glow(c, roll() * 256, 170 + roll() * 86, 8 + roll() * 30, 'rgba(74,36,14,0.4)', 1 + roll() * 2);
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.fillRect(0, 0, 256, 12);
    c.fillRect(0, 244, 256, 12);
  });
}

/** The inflated floor of a bouncy castle: bright squares, each bulging up between its seams. */
function castleFloor(): THREE.Texture {
  const texture = canvasTexture(256, 256, (c) => {
    for (const [i, color] of ['#f4c430', '#e5533d', '#e5533d', '#f4c430'].entries()) {
      const [x, y] = [(i % 2) * 128, Math.floor(i / 2) * 128];
      c.fillStyle = color;
      c.fillRect(x, y, 128, 128);
      glow(c, x + 64, y + 64, 70, 'rgba(255,255,255,0.28)');
      c.strokeStyle = 'rgba(70,20,10,0.35)';
      c.lineWidth = 5;
      c.strokeRect(x, y, 128, 128);
    }
  });
  texture.repeat.set(ARENA.w / 200, ARENA.h / 200);
  return texture;
}

/** The wallpaper of the backrooms: faded yellow with a faint pattern, stains, and a skirting board. */
function wallpaperTexture(): THREE.Texture {
  return canvasTexture(256, 256, (c) => {
    const roll = dice(17);
    c.fillStyle = '#c7b352';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = 'rgba(120,100,20,0.18)';
    for (let x = 8; x < 256; x += 32) for (let y = 8; y < 256; y += 32) c.fillRect(x + ((y / 32) % 2) * 16, y, 5, 14);
    grain(c, 256, roll, 1500);
    for (let i = 0; i < 6; i++) glow(c, roll() * 256, roll() * 256, 20 + roll() * 40, 'rgba(70,55,10,0.22)', 1 + roll());
    c.fillStyle = '#6e5f2a';
    c.fillRect(0, 238, 256, 18);
  });
}

/** The ceiling of the backrooms: square tiles in a grid. */
function ceilingTexture(): THREE.Texture {
  const texture = canvasTexture(128, 128, (c) => {
    c.fillStyle = '#c9c39c';
    c.fillRect(0, 0, 128, 128);
    grain(c, 128, dice(19), 700);
    c.strokeStyle = 'rgba(60,55,30,0.6)';
    c.lineWidth = 3;
    c.strokeRect(0, 0, 128, 128);
  });
  texture.repeat.set(ARENA.w / 100, ARENA.h / 100);
  return texture;
}

/** The side of a building, or of the plant on its roof: a wall with rows of windows, a few of them lit. */
function windowsTexture(wall: string, glass: string): THREE.Texture {
  return canvasTexture(128, 128, (c) => {
    const roll = dice(23);
    c.fillStyle = wall;
    c.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 4; x++) {
      for (let y = 0; y < 4; y++) {
        c.fillStyle = roll() < 0.2 ? '#ffe2a0' : glass;
        c.fillRect(x * 32 + 5, y * 32 + 6, 22, 20);
      }
    }
  });
}

/** Poured concrete, or cut stone of another colour: grain, the seams between its panels, and streaks where rain has run down. */
function concreteTexture(base = '#9d9c97'): THREE.Texture {
  return canvasTexture(256, 256, (c) => {
    const roll = dice(11);
    c.fillStyle = base;
    c.fillRect(0, 0, 256, 256);
    grain(c, 256, roll, 2500);
    for (let i = 0; i < 14; i++) {
      c.fillStyle = 'rgba(0,0,0,0.07)';
      c.fillRect(roll() * 256, 0, 3 + roll() * 9, 60 + roll() * 190);
    }
    c.fillStyle = 'rgba(0,0,0,0.3)';
    c.fillRect(0, 0, 2, 256);
    c.fillRect(128, 0, 2, 256);
    c.fillRect(0, 100, 256, 2);
  });
}

/** The fire at a muzzle: a white-hot middle, a soft orange glow, and a few spikes. */
function flashTexture(): THREE.Texture {
  return canvasTexture(128, 128, (c) => {
    glow(c, 64, 64, 64, 'rgba(255,170,60,0.75)');
    c.fillStyle = 'rgba(255,225,150,0.85)';
    for (let i = 0; i < 6; i++) {
      const turn = (i * Math.PI) / 3 + 0.3;
      const [dx, dy] = [Math.cos(turn), Math.sin(turn)];
      c.beginPath();
      c.moveTo(64 + dx * 60, 64 + dy * 60);
      c.lineTo(64 - dy * 7, 64 + dx * 7);
      c.lineTo(64 + dy * 7, 64 - dx * 7);
      c.fill();
    }
    glow(c, 64, 64, 30, 'rgba(255,255,240,1)');
  });
}

const WHITE_HOT = new THREE.Color(0xffc060);

/** One soft, lumpy cloud in white: tinted and stacked, it is fire, smoke and sparks. */
function puffTexture(): THREE.Texture {
  return canvasTexture(128, 128, (c) => {
    const random = dice(97);
    glow(c, 64, 64, 50, 'rgba(255,255,255,0.9)');
    for (let i = 0; i < 14; i++) {
      const [turn, far] = [random() * Math.PI * 2, 14 + random() * 26];
      glow(c, 64 + Math.cos(turn) * far, 64 + Math.sin(turn) * far, 14 + random() * 12, 'rgba(255,255,255,0.55)');
    }
  });
}

/** What an explosion leaves on the floor: a burnt middle and streaks of soot thrown outwards. */
function scorchTexture(): THREE.Texture {
  return canvasTexture(128, 128, (c) => {
    const random = dice(41);
    glow(c, 64, 64, 60, 'rgba(12,10,9,0.5)');
    glow(c, 64, 64, 34, 'rgba(8,7,6,0.85)');
    c.strokeStyle = 'rgba(10,9,8,0.22)';
    for (let i = 0; i < 26; i++) {
      const [turn, far] = [random() * Math.PI * 2, 30 + random() * 32];
      c.lineWidth = 1 + random() * 3;
      c.beginPath();
      c.moveTo(64 + Math.cos(turn) * 16, 64 + Math.sin(turn) * 16);
      c.lineTo(64 + Math.cos(turn) * far, 64 + Math.sin(turn) * far);
      c.stroke();
    }
  });
}

/** The whole sky, wrapped round the map: its colour overhead, halfway down and at the horizon, the sun, clouds, and a hazy skyline if there is a town. */
function skyTexture(top: string, mid: string, low: string, town: boolean): THREE.Texture {
  return canvasTexture(1024, 512, (c) => {
    const roll = dice(7);
    const fade = c.createLinearGradient(0, 0, 0, 512);
    fade.addColorStop(0, top);
    fade.addColorStop(0.4, mid);
    fade.addColorStop(0.5, low);
    fade.addColorStop(1, low);
    c.fillStyle = fade;
    c.fillRect(0, 0, 1024, 512);
    // The sun stands where the light in the yard comes from.
    glow(c, 922, 102, 170, 'rgba(255,246,220,0.9)');
    glow(c, 922, 102, 26, 'rgba(255,255,255,1)');
    for (let i = 0; i < 30; i++) glow(c, 40 + roll() * 940, 130 + roll() * 95, 16 + roll() * 26, 'rgba(255,255,255,0.55)', 2 + roll() * 2.5);
    for (const [shade, tall] of town ? ([['#b6c7d4', 34], ['#a3b6c4', 18]] as const) : []) {
      c.fillStyle = shade;
      for (let x = 0; x < 1024; ) {
        const wide = 8 + roll() * 24;
        const high = 4 + roll() * tall;
        c.fillRect(x, 256 - high, wide - 2, high + 2);
        x += wide;
      }
    }
  });
}

/** How a map looks before anything is built on it. */
interface Theme {
  /** The sky overhead, halfway down and at the horizon, and whether a town shows there. Null indoors. */
  sky: readonly [string, string, string, boolean] | null;
  /** The haze: its colour, and where it starts and ends. */
  fog: readonly [number, number, number];
  /** The sun's colour and strength, and the strength of the light from everywhere else. */
  sun: readonly [number, number, number];
  floor: () => THREE.Texture;
}
const THEMES: Record<MapId, Theme> = {
  arena: { sky: ['#1d5aa8', '#8fbfe6', '#ead9b8', true], fog: [0xead9b8, 900, 3400], sun: [0xfff0d2, 2.6, 0.9], floor: () => floorTexture('#c4a165', 'rgba(110,70,25,0.15)', 0, false) },
  backrooms: { sky: null, fog: [0x8a7a32, 250, 1500], sun: [0xfff2b0, 0.6, 1.7], floor: () => floorTexture('#8e7c3e', 'rgba(50,40,8,0.25)', 0, false) },
  ship: { sky: ['#1d5aa8', '#8fbfe6', '#d6e6f0', false], fog: [0xd6e6f0, 900, 3400], sun: [0xfff0d2, 2.4, 0.9], floor: () => floorTexture('#50625f', 'rgba(74,36,14,0.22)', 3, true) },
  skyscraper: { sky: ['#27345f', '#c98a6a', '#f2c48a', false], fog: [0xe8b98c, 1400, 5200], sun: [0xffc890, 2.2, 0.8], floor: () => floorTexture('#6c6f71', 'rgba(25,25,25,0.16)', 7, true) },
  castle: { sky: ['#2a78d8', '#9fd2f5', '#e4f3fb', true], fog: [0xe4f3fb, 1200, 3800], sun: [0xffffff, 2.4, 1.1], floor: castleFloor },
};
/** The bright plastic of a bouncy castle. */
const TOYS = [0xe8413c, 0xf6c51d, 0x2f8ee8, 0x37b24d, 0x9b4ddb] as const;
const PLASTIC: Look = { roughness: 0.35 };

export class ShowdownWorld3d {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(75, 1, 1, 6000);
  private readonly sky: THREE.Mesh;
  /** Everything that belongs to the map being played: its light, floor, cover and surroundings. */
  private place = new THREE.Group();
  private built: MapId | null = null;
  /** How far this player is down into a slide: 0 standing, 1 low. */
  private low = 0;
  private readonly figures = new Map<string, Figure>();
  private readonly shots: THREE.Mesh[] = [];
  private readonly flashes: THREE.Mesh[] = [];
  private readonly slashes: THREE.Group[] = [];
  private readonly dots: THREE.Mesh[] = [];
  /** Clouds of fire, smoke and sparks, all cut from one picture. */
  private readonly puffs: THREE.Sprite[] = [];
  private readonly puffMap = puffTexture();
  private readonly waves: THREE.Mesh[] = [];
  /** The burn marks of the last few explosions, and how many there have been. */
  private readonly scorches: THREE.Mesh[] = [];
  private readonly scorchMap = scorchTexture();
  private scorched = 0;
  /** The light an explosion throws on the yard. */
  private readonly blaze = new THREE.PointLight(0xffa040, 0, 1400, 2);
  private readonly tint = new THREE.Color();
  private readonly at = new THREE.Vector3();
  /** The weapon in this player's hands, fixed to the camera, with the flash and the light of its shot. */
  private hands: THREE.Group | null = null;
  private flash: THREE.Sprite | null = null;
  private readonly flare = new THREE.PointLight(0xffb060, 0, 700, 2);
  private weapon: WeaponId = 'sword';
  /** 1 right after this player's shot, back to 0 as the weapon settles. */
  private kick = 0;
  /** How far through a step this player's head is, and where it was a frame ago. */
  private bob = 0;
  private last = { x: 0, y: 0 };
  /** The angle of view without the scope, and how far the eye is to it: 0 away, 1 looking through. */
  private fov = 75;
  private zoom = 0;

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
    this.scene.background = new THREE.Color(0xd6e6f0);
    this.scene.fog = new THREE.Fog(0xd6e6f0, 900, 3400);
    // Something for the metal of the weapons to reflect.
    const room = new RoomEnvironment();
    const mirror = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = mirror.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.5;
    mirror.dispose();
    room.dispose();
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera, this.blaze);
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(5000, 32, 16),
      new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }),
    );
    this.scene.add(this.sky);
    this.build('arena');
  }

  /** The place of a match, built when a match is on another map than the last. */
  private build(map: MapId): void {
    if (this.built === map) return;
    this.built = map;
    this.scene.remove(this.place);
    this.place.traverse((part) => part instanceof THREE.DirectionalLight && part.dispose());
    free(this.place);
    const place = (this.place = new THREE.Group());
    this.scene.add(place);
    const theme = THEMES[map];
    const { walls } = MAPS[map];
    const phone = window.matchMedia('(pointer: coarse)').matches;

    const [haze, near, far] = theme.fog;
    this.scene.background = new THREE.Color(haze);
    this.scene.fog = new THREE.Fog(haze, near, far);
    const above = this.sky.material as THREE.MeshBasicMaterial;
    above.map?.dispose();
    above.map = theme.sky ? skyTexture(...theme.sky) : null;
    above.needsUpdate = true;
    this.sky.visible = theme.sky !== null;

    const [sunColor, sunPower, fill] = theme.sun;
    place.add(new THREE.HemisphereLight(0xcfe2f5, 0x6b6a62, fill));
    // The sun, low enough for every wall and fighter to throw a shadow; indoors, the lamps right overhead.
    const sun = new THREE.DirectionalLight(sunColor, sunPower);
    sun.position.set(ARENA.w / 2 - (theme.sky ? 520 : 40), 900, ARENA.h / 2 - (theme.sky ? 380 : 60));
    sun.target.position.set(ARENA.w / 2, 0, ARENA.h / 2);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(phone ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -1050, right: 1050, top: 1050, bottom: -1050, near: 100, far: 2400 });
    sun.shadow.normalBias = 1.5;
    place.add(sun, sun.target);

    /** A flat sheet lying at a height, facing up (or down, for a ceiling). */
    const sheet = (w: number, h: number, height: number, material: THREE.Material, down = false): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
      mesh.rotation.x = down ? Math.PI / 2 : -Math.PI / 2;
      mesh.position.set(ARENA.w / 2, height, ARENA.h / 2);
      place.add(mesh);
      return mesh;
    };
    const ground = theme.floor();
    ground.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    sheet(ARENA.w, ARENA.h, 0, new THREE.MeshStandardMaterial({ map: ground, roughness: map === 'castle' ? 0.5 : 0.95 })).receiveShadow = true;
    // Paint on the floor: each team's end in its colour, and a line across the middle.
    const paint = (x: number, wide: number, color: number, opacity: number): void => {
      sheet(wide, ARENA.h, 0.4, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })).position.x = x;
    };
    for (const [team, color] of TEAM_COLORS.entries()) {
      paint(team === 0 ? 100 : ARENA.w - 100, 200, color, 0.1);
      paint(team === 0 ? 200 : ARENA.w - 200, 8, color, 0.7);
    }
    paint(ARENA.w / 2, 8, 0xf2f2ee, 0.6);

    /** Puts a solid thing over a piece of the floor, its foot at `base`. */
    const stand = <T extends THREE.Object3D>(thing: T, on: Rect, high: number, base = 0): T => {
      thing.position.set(on.x + on.w / 2, base + high / 2, on.y + on.h / 2);
      thing.castShadow = thing.receiveShadow = true;
      place.add(thing);
      return thing;
    };
    /** A box with a painted texture round its sides, once every `per` along them and `floors` times up, and a plain lid. */
    const block = (on: Rect, high: number, texture: THREE.Texture, per: number, lid: number, look: Look = { roughness: 0.95 }, base = 0, floors = 1): THREE.Mesh => {
      const side = (long: number): THREE.MeshStandardMaterial => {
        const skin = again(texture, Math.max(1, Math.round(long / per)));
        skin.repeat.y = floors;
        return new THREE.MeshStandardMaterial({ map: skin, ...look });
      };
      const top = new THREE.MeshStandardMaterial({ color: lid, ...look });
      // A box's faces come in pairs: its two ends, its top and bottom, its two long sides.
      return stand(new THREE.Mesh(new THREE.BoxGeometry(on.w, high, on.h), [side(on.h), side(on.h), top, top, side(on.w), side(on.w)]), on, high, base);
    };
    /** The four strips just outside the floor, `edge` wide. */
    const round = (edge: number): Rect[] => [
      { x: -edge, y: -edge, w: ARENA.w + edge * 2, h: edge },
      { x: -edge, y: ARENA.h, w: ARENA.w + edge * 2, h: edge },
      { x: -edge, y: 0, w: edge, h: ARENA.h },
      { x: ARENA.w, y: 0, w: edge, h: ARENA.h },
    ];

    if (map === 'arena') {
      // Blocks of sandstone with a darker cap, inside a high wall hung with both teams' banners.
      const stone = concreteTexture('#c8a970');
      for (const wall of walls) {
        block(wall, WALL_HEIGHT, stone, 110, 0xb8985c);
        stand(shaped(new THREE.BoxGeometry(wall.w + 8, 8, wall.h + 8), 0x97783f), wall, 8, WALL_HEIGHT);
      }
      for (const wall of round(40)) {
        block(wall, WALL_HEIGHT + 70, stone, 220, 0xb8985c);
        stand(shaped(new THREE.BoxGeometry(wall.w + 6, 8, wall.h + 6), 0x97783f), wall, 8, WALL_HEIGHT + 70);
      }
      for (const [team, color] of TEAM_COLORS.entries()) {
        for (const z of [0.25, 0.5, 0.75]) stand(shaped(new THREE.BoxGeometry(2, 90, 46), color), { x: team ? ARENA.w - 2 : 0, y: ARENA.h * z - 23, w: 2, h: 46 }, 90, 95);
      }
      stone.dispose();
    } else if (map === 'backrooms') {
      // The same wallpaper everywhere, up to a low ceiling of tiles and humming lamps.
      const paper = wallpaperTexture();
      for (const wall of [...walls, ...round(40)]) block(wall, CEILING, paper, 120, 0xb9a550);
      paper.dispose();
      sheet(ARENA.w, ARENA.h, CEILING, new THREE.MeshStandardMaterial({ map: ceilingTexture(), roughness: 1 }), true);
      for (let x = 100; x < ARENA.w; x += 200) {
        for (let z = 100; z < ARENA.h; z += 200) {
          sheet(80, 34, CEILING - 0.6, new THREE.MeshBasicMaterial({ color: 0xfffbe0, toneMapped: false, fog: false }), true).position.set(x, CEILING - 0.6, z);
        }
      }
    } else if (map === 'ship') {
      // Containers, some of them two high, on the deck of a ship at sea.
      const paints = [0x2f5d7c, 0x8c3b2a, 0x3f6b4a, 0xa8842f, 0x7a4a2a];
      for (const [i, wall] of walls.entries()) {
        for (const [floor, color] of [paints[i % 5]!, paints[(i + 2) % 5]!].slice(0, i % 3 ? 1 : 2).entries()) {
          const ribs = containerTexture(color);
          block(wall, WALL_HEIGHT, ribs, 145, color, { metalness: 0.35, roughness: 0.6 }, floor * WALL_HEIGHT);
          ribs.dispose();
        }
      }
      // A rail all the way round: a low steel side, posts, and two bars.
      for (const side of round(10)) {
        stand(shaped(new THREE.BoxGeometry(side.w, 14, side.h), 0x7a2a22), side, 14);
        for (const height of [34, 54]) stand(shaped(new THREE.BoxGeometry(Math.max(3, side.w - 7), 3, Math.max(3, side.h - 7)), 0xe9ecee, METAL), side, 3, height);
        const long = Math.max(side.w, side.h);
        for (let at = 5; at < long; at += 100) {
          const post = { x: side.w > side.h ? side.x + at - 3 : side.x + 2, y: side.w > side.h ? side.y + 2 : side.y + at - 3, w: 6, h: 6 };
          stand(shaped(new THREE.BoxGeometry(5, 44, 5), 0xe9ecee, METAL), post, 44, 14);
        }
      }
      // The hull under the deck, the bridge behind the blue end, and the sea.
      stand(shaped(new THREE.BoxGeometry(ARENA.w + 360, 90, ARENA.h + 20), 0x7a2a22), { x: -340, y: -10, w: ARENA.w + 360, h: ARENA.h + 20 }, 90, -90.5);
      sheet(320, ARENA.h, 0.2, new THREE.MeshStandardMaterial({ color: 0x4a5a58, roughness: 0.9 })).position.x = -170;
      const cabin = windowsTexture('#e8ecee', '#25405a');
      block({ x: -300, y: 200, w: 180, h: ARENA.h - 400 }, 330, cabin, 90, 0xd9dee2, { roughness: 0.7 }, 0, 4);
      cabin.dispose();
      const waves = floorTexture('#1c5f8c', 'rgba(255,255,255,0.12)', 0, false);
      waves.repeat.set(36, 36);
      sheet(16000, 16000, -90, new THREE.MeshStandardMaterial({ map: waves, roughness: 0.3, metalness: 0.2 }));
    } else if (map === 'skyscraper') {
      // The plant on a roof with no rail: only a low kerb, and a long way down to the street.
      const plant = containerTexture(0x8e969b);
      for (const wall of walls) block(wall, WALL_HEIGHT, plant, 120, 0x7d858a, { metalness: 0.5, roughness: 0.5 });
      plant.dispose();
      for (const side of round(12)) stand(shaped(new THREE.BoxGeometry(side.w, 5, side.h), 0x4a4d50), side, 5);
      const glass = windowsTexture('#3b4654', '#1a2a3c');
      const deep = 3000;
      block({ x: -12, y: -12, w: ARENA.w + 24, h: ARENA.h + 24 }, deep, glass, 200, 0x3b4654, { metalness: 0.4, roughness: 0.5 }, -deep - 0.5, deep / 200);
      // The towers round about, some higher and most lower, the same for everybody.
      const roll = dice(29);
      for (let i = 0; i < 18; i++) {
        const turn = (i / 18) * Math.PI * 2 + roll() * 0.2;
        const away = 1700 + roll() * 1400;
        const [w, h] = [260 + roll() * 320, 260 + roll() * 320];
        const high = deep - 1300 + roll() * 1700;
        block(
          { x: ARENA.w / 2 + Math.cos(turn) * away - w / 2, y: ARENA.h / 2 + Math.sin(turn) * away - h / 2, w, h },
          high,
          glass,
          200,
          0x3b4654,
          { metalness: 0.4, roughness: 0.5 },
          -deep,
          Math.round(high / 200),
        );
      }
      glass.dispose();
      sheet(16000, 16000, -deep, new THREE.MeshStandardMaterial({ color: 0x34383d, roughness: 1 }));
    } else {
      // The bouncy castle: fat pillars with pointed tops, a wall of two blown-up tubes, and a tower at each corner.
      for (const [i, wall] of walls.entries()) {
        const fat = Math.min(wall.w, wall.h);
        stand(shaped(new RoundedBoxGeometry(wall.w, CASTLE_HEIGHT, wall.h, 4, fat * 0.3), TOYS[i % 5]!, PLASTIC), wall, CASTLE_HEIGHT);
        stand(shaped(new THREE.ConeGeometry(fat * 0.55, 70, 20), TOYS[(i + 2) % 5]!, PLASTIC), wall, 70, CASTLE_HEIGHT - 12);
      }
      for (const [i, side] of round(70).entries()) {
        const along = side.w > side.h;
        for (const floor of [0, 1]) {
          const tube = stand(shaped(new THREE.CylinderGeometry(38, 38, Math.max(side.w, side.h), 18), TOYS[(i + floor * 2) % 5]!, PLASTIC), side, 76, floor * 66);
          tube.rotation.set(along ? 0 : Math.PI / 2, 0, along ? Math.PI / 2 : 0);
        }
      }
      for (const [i, [x, y]] of ([[-35, -35], [ARENA.w + 35, -35], [-35, ARENA.h + 35], [ARENA.w + 35, ARENA.h + 35]] as const).entries()) {
        const corner = { x: x - 60, y: y - 60, w: 120, h: 120 };
        stand(shaped(new THREE.CylinderGeometry(60, 60, 250, 20), TOYS[(i + 1) % 5]!, PLASTIC), corner, 250);
        stand(shaped(new THREE.ConeGeometry(78, 110, 20), TOYS[(i + 3) % 5]!, PLASTIC), corner, 110, 250);
      }
    }
  }

  setSize(width: number, height: number): void {
    this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
    this.camera.aspect = Math.max(1, width) / Math.max(1, height);
    // A phone held upright would see only a narrow strip; it gets a wider angle.
    this.fov = this.camera.aspect < 1 ? 95 : 75;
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
    this.build(world.map);
    this.low = 0;
    for (const mark of this.scorches) mark.visible = false;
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
    // The weapon, a glove on its grip and a sleeve running back out of view; a gun has a second hand under its barrel.
    const held = weaponModel(weapon);
    held.rotation.y = Math.PI / 2;
    this.hands = new THREE.Group().add(held, ball(0.5, -3.5, 1, 3.8, GEAR), bar([0.5, -4, 3], [6, -15, 18], 3.4, CLOTH), this.flare);
    this.flash = null;
    if (MUZZLE[weapon] > 0) {
      this.hands.add(ball(0, -4, -14, 3.8, GEAR), bar([-1, -5, -12], [-15, -17, 8], 3.4, CLOTH));
      // A burst of fire at the muzzle, shown for an instant.
      this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexture(), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      this.flash.position.x = MUZZLE[weapon] + 3;
      held.add(this.flash);
    }
    this.flare.position.set(0, 0, -120);
    this.hands.scale.setScalar(HAND_SCALE);
    this.hands.traverse((part) => (part.castShadow = false));
    this.camera.add(this.hands);
    this.kick = this.zoom = 0;
  }

  /** This player pulled the trigger: the weapon jumps and flashes, or the sword swings. */
  fired(): void {
    this.kick = 1;
    if (this.flash) this.flash.material.rotation = Math.random() * 6;
  }

  /** An explosion went off: it burns a mark into the floor, which stays for the match. */
  scorch(x: number, y: number, r: number): void {
    // shortcut: the ten newest marks are kept, the oldest is moved; more only if a match should show every one.
    const i = this.scorched++ % 10;
    const mark = this.pooled(this.scorches, i, () => {
      const made = new THREE.Mesh(
        new THREE.CircleGeometry(1, 24),
        new THREE.MeshBasicMaterial({ map: this.scorchMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      );
      made.rotation.x = -Math.PI / 2;
      return made;
    });
    mark.position.set(x, 0.7 + i * 0.02, y);
    mark.rotation.z = Math.random() * 6;
    mark.scale.setScalar(r * 1.15);
  }

  /** One cloud facing the camera: fire when it `glows` (its light adds up), smoke when not. */
  private puff(i: number, x: number, height: number, y: number, size: number, color: number, opacity: number, glows: boolean, turn = 0): void {
    const sprite = this.pooled(this.puffs, i, () => new THREE.Sprite(new THREE.SpriteMaterial({ map: this.puffMap, depthWrite: false, toneMapped: false })));
    sprite.material.color.setHex(color);
    sprite.material.opacity = opacity;
    sprite.material.blending = glows ? THREE.AdditiveBlending : THREE.NormalBlending;
    sprite.material.rotation = turn;
    sprite.scale.setScalar(size * 2);
    sprite.position.set(x, height, y);
  }

  /**
   * An explosion `age` seconds old. Everything about it follows from where it is and how old it
   * is, so that every browser in the match sees the same one without anything being remembered.
   */
  private explode(puffs: number, waves: number, x: number, y: number, r: number, age: number): number {
    const random = dice(Math.floor(Math.abs(x * 31 + y * 17)) + 7);
    // The first instant is one white flash, bigger than the blast itself.
    if (age < 0.1) this.puff(puffs++, x, CHEST, y, r * 1.6, 0xffe2a8, 1 - age / 0.1, true);
    // The fireball bursts out fast, slows, rolls upwards and cools from white to yellow to red.
    const out = 1 - Math.exp(-age * 10);
    for (let i = 0; i < 9; i++) {
      const [turn, far, high, size, spin] = [random() * 6.283, random() * 0.6, random(), 0.42 + random() * 0.3, random() * 6];
      const heat = 1 - age / (0.5 + high * 0.4);
      if (heat <= 0) continue;
      this.tint.setHex(0xb82406).lerp(WHITE_HOT, heat * heat);
      this.puff(
        puffs++,
        x + Math.cos(turn) * far * r * out,
        14 + high * r * 0.75 * out + age * 50,
        y + Math.sin(turn) * far * r * out,
        r * size * (0.3 + out * 0.8),
        this.tint.getHex(),
        Math.min(0.7, heat * 1.4),
        true,
        spin + age * (i % 2 ? 1.5 : -1.5),
      );
    }
    // Smoke takes the fire's place, and climbs and thins out long after it.
    for (let i = 0; i < 8; i++) {
      const [turn, far, high, size, born, spin] = [random() * 6.283, random() * 0.55, random(), 0.5 + random() * 0.35, 0.1 + random() * 0.2, random() * 6];
      const life = (age - born) / (BOOM_TIME - born);
      if (life <= 0) continue;
      const shade = 0x1c + Math.floor(life * 0x3c);
      this.puff(
        puffs++,
        x + Math.cos(turn) * far * r * (0.8 + life * 0.5),
        20 + high * r * 0.8 + life * (110 + high * 90),
        y + Math.sin(turn) * far * r * (0.8 + life * 0.5),
        r * size * (0.55 + life * 0.9),
        (shade << 16) | ((shade - 2) << 8) | (shade - 4),
        0.8 * Math.min(1, life * 7) * (1 - life) ** 1.4,
        false,
        spin + age * (i % 2 ? 0.5 : -0.5),
      );
    }
    // Burning bits are thrown out and fall back in an arc.
    for (let i = 0; i < 14; i++) {
      const [turn, speed, lift] = [random() * 6.283, 180 + random() * 420, 160 + random() * 420];
      const height = CHEST * 0.5 + lift * age - 520 * age * age;
      if (age > 0.95 || height < 0) continue;
      this.puff(puffs++, x + Math.cos(turn) * speed * age, height, y + Math.sin(turn) * speed * age, 2 + (i % 3), i % 2 ? 0xffb050 : 0xff7a20, 1 - age / 0.95, true);
    }
    // A ring of dust races out along the floor.
    if (age < 0.4) {
      const wave = this.pooled(this.waves, waves, () => {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.78, 1, 40),
          new THREE.MeshBasicMaterial({ color: 0xe8dcc8, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
        );
        ring.rotation.x = -Math.PI / 2;
        return ring;
      });
      wave.position.set(x, 1.5, y);
      wave.scale.setScalar(r * (0.4 + (age / 0.4) * 1.7));
      (wave.material as THREE.MeshBasicMaterial).opacity = (1 - age / 0.4) * 0.55;
    }
    return puffs;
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

  /** A ball of light at chest height, for an explosion or a hit. */
  private burst(i: number, x: number, y: number, r: number, color: number, opacity: number): void {
    const mesh = this.pooled(this.flashes, i, () => new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false })));
    const material = mesh.material as THREE.MeshBasicMaterial;
    material.color.setHex(color);
    material.opacity = opacity;
    mesh.scale.setScalar(r);
    mesh.position.set(x, CHEST, y);
  }

  /** `scoped`: this player is looking through the sniper's scope. */
  draw(world: World, me: Fighter, aim: number, fx: readonly Fx[], dt: number, scoped: boolean): void {
    // Walking bobs the head, and the weapon with it.
    const walked = Math.hypot(me.x - this.last.x, me.y - this.last.y);
    if (walked < 40) this.bob += walked * 0.045;
    this.last = { x: me.x, y: me.y };
    // Knocked out: the view lifts off and looks down at where it happened.
    const up = me.hp > 0 ? 0 : 1;
    // A slide is seen from low down, leaning into it.
    this.low += ((me.slide > 0 ? 1 : 0) - this.low) * Math.min(1, dt * 12);
    this.camera.position.set(me.x, EYE + me.z - this.low * 34 + up * 150 + Math.sin(this.bob * 2) * 0.9 * (1 - this.zoom), me.y);
    this.camera.rotation.set(-0.7 * up, turnOf(aim), this.low * 0.07);
    // Over the edge of a roof: the long way down, watching the street come up.
    const [offX, offY] = [me.x <= 0 ? -1 : me.x >= ARENA.w ? 1 : 0, me.y <= 0 ? -1 : me.y >= ARENA.h ? 1 : 0];
    if (up && MAPS[world.map].edge && (offX || offY)) {
      const fallen = Math.min(2600, 600 * (MAPS[world.map].respawn - me.respawn) ** 2);
      this.camera.position.set(me.x + offX * 70, EYE - fallen, me.y + offY * 70);
      this.camera.rotation.x = -1.1;
    }
    this.sky.position.copy(this.camera.position);
    this.zoom += ((scoped ? 1 : 0) - this.zoom) * Math.min(1, dt * 14);
    this.camera.fov = this.fov + (SCOPE_FOV - this.fov) * this.zoom;
    this.camera.updateProjectionMatrix();

    // Read before the weapon settles, so that even a slow frame shows the flash of a shot once.
    const flashing = this.kick > 0.55 && this.zoom < 0.3;
    this.kick = Math.max(0, this.kick - dt * (this.weapon === 'sword' ? 4 : 9));
    if (this.flash) {
      this.flash.visible = flashing;
      this.flash.scale.setScalar(18 + this.kick * 14);
    }
    this.flare.intensity = flashing && this.flash ? 90000 * this.kick : 0;
    if (this.hands) {
      const { kick } = this;
      const [swayX, swayY] = [Math.cos(this.bob) * 0.035, Math.abs(Math.sin(this.bob)) * 0.03];
      this.hands.visible = me.hp > 0 && this.zoom < 0.3;
      if (this.weapon === 'sword') {
        // Held up and across, and swung down through the middle of the view.
        this.hands.position.set(1.5 - kick * 1.1 + swayX, -1.5 - swayY, -2.7);
        this.hands.rotation.set(0.75 - kick * 1.1, 0.3 + kick * 0.9, -kick * 0.5);
      } else {
        this.hands.position.set(1.25 + swayX, (this.weapon === 'sniper' ? -1.45 : -1.2) - swayY, -2.9 + kick * 0.3);
        this.hands.rotation.set(kick * 0.09, 0.04, 0);
      }
    }

    for (const dot of this.dots) dot.visible = false;
    let dots = 0;
    for (const fighter of world.fighters) {
      const made = this.figures.get(fighter.id);
      if (!made) continue;
      const { group, legs } = made;
      group.visible = fighter.hp > 0;
      // Legs swing with the ground covered, and come to rest when it stands still.
      const stepped = Math.hypot(fighter.x - made.x, fighter.y - made.y);
      made.stride = stepped > 0.05 && stepped < 40 ? made.stride + stepped * 0.09 : made.stride * 0.8;
      made.x = fighter.x;
      made.y = fighter.y;
      for (const [i, leg] of legs.entries()) leg.rotation.z = Math.sin(made.stride) * (i ? 0.6 : -0.6);
      group.position.set(fighter.x, fighter.z + Math.abs(Math.sin(made.stride)) * 1.2, fighter.y);
      group.rotation.y = -fighter.aim;
      if (fighter.hp <= 0 || fighter.weapon !== 'sniper') continue;
      // A sniper's red dot shows on whatever it is pointing at: the furthest clear point along its aim.
      const [dx, dy] = [Math.cos(fighter.aim), Math.sin(fighter.aim)];
      let [near, far] = [0, WEAPONS.sniper.range];
      for (let i = 0; i < 9; i++) {
        const mid = (near + far) / 2;
        const clear = clearLine(fighter.x, fighter.y, fighter.x + dx * mid, fighter.y + dy * mid);
        if (clear && fighter.x + dx * mid > 0 && fighter.x + dx * mid < ARENA.w && fighter.y + dy * mid > 0 && fighter.y + dy * mid < ARENA.h) near = mid;
        else far = mid;
      }
      const dot = this.pooled(this.dots, dots++, () => new THREE.Mesh(new THREE.SphereGeometry(2.4, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff1e1e, toneMapped: false })));
      dot.position.set(fighter.x + dx * (near - 3), CHEST, fighter.y + dy * (near - 3));
    }

    for (const mesh of this.shots) mesh.visible = false;
    for (const sprite of this.puffs) sprite.visible = false;
    let shots = 0;
    let puffs = 0;
    for (const shot of world.shots) {
      // This player's own shot leaves from between the eyes: it is shown once it is clear of them.
      if (shot.by === me.id && Math.hypot(shot.x - me.x, shot.y - me.y) < 110) continue;
      const mesh = this.pooled(this.shots, shots++, () => new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ toneMapped: false })));
      const [length, thick, color] = SHOTS[shot.weapon];
      (mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
      mesh.scale.set(length, thick, thick);
      mesh.position.set(shot.x, CHEST, shot.y);
      mesh.rotation.y = -Math.atan2(shot.vy, shot.vx);
      // What is thrown goes up and comes down; a blade turns over and over as it flies.
      if (shot.weapon === 'grenade' || shot.weapon === 'smoke') mesh.position.y += Math.sin((Math.PI * shot.left) / SIDES[shot.weapon].range) * 45;
      if (shot.weapon === 'katana') mesh.rotation.y += shot.left * 0.09;
      if (shot.weapon !== 'rpg') continue;
      // A rocket burns at its tail and leaves smoke along the way it came, as far back as it has flown.
      const flown = WEAPONS.rpg.range - shot.left;
      const speed = Math.hypot(shot.vx, shot.vy) || 1;
      const [bx, by] = [-shot.vx / speed, -shot.vy / speed];
      this.puff(puffs++, shot.x + bx * 12, CHEST, shot.y + by * 12, 9, 0xffb04a, 1, true);
      for (let i = 1; i <= 7 && i * 24 < flown - (shot.by === me.id ? 110 : 0); i++) {
        this.puff(puffs++, shot.x + bx * i * 24, CHEST + i * 1.5, shot.y + by * i * 24, 6 + i * 2.6, 0x8e8a85, 0.5 * (1 - i / 8), false, i);
      }
    }

    // A cloud of smoke: it billows out in its first moments, churns slowly, and thins at the end.
    for (const smoke of world.smokes) {
      const random = dice(Math.floor(Math.abs(smoke.x * 31 + smoke.y * 17)) + 3);
      const age = SMOKE_TIME - smoke.left;
      const out = Math.min(1, age * 2.5);
      const thick = Math.min(1, smoke.left / 1.5);
      for (let i = 0; i < 26; i++) {
        const [turn, away, high] = [random() * Math.PI * 2 + age * 0.05, Math.sqrt(random()) * SMOKE_SIZE * 0.85 * out, 15 + random() * 150];
        this.puff(puffs++, smoke.x + Math.cos(turn) * away, high * out, smoke.y + Math.sin(turn) * away, (95 + random() * 60) * out, 0xc2c6c9, thick, false, i + age * 0.1);
      }
    }

    for (const thing of [...this.flashes, ...this.slashes, ...this.waves]) thing.visible = false;
    let bursts = 0;
    let slashes = 0;
    let waves = 0;
    let [glare, shake] = [0, 0];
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
      } else if (kind === 'boom') {
        puffs = this.explode(puffs, waves++, x, y, r, age);
        // The newest blast lights the yard, and a near one shakes the player's head.
        const bright = Math.max(0, 1 - age / 0.35);
        if (bright > glare) {
          glare = bright;
          this.blaze.position.set(x, CHEST + 20, y);
        }
        shake = Math.max(shake, Math.max(0, 1 - age / 0.5) * Math.max(0, 1 - Math.hypot(x - me.x, y - me.y) / 900));
      } else {
        this.burst(bursts++, x, y, r * (0.4 + (1 - fade) * 0.6), 0xffe9b0, fade * 0.8);
      }
    }

    this.blaze.intensity = 900000 * glare * glare;
    if (shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * 9 * shake;
      this.camera.position.y += (Math.random() - 0.5) * 9 * shake;
      this.camera.position.z += (Math.random() - 0.5) * 9 * shake;
      this.camera.rotation.z = (Math.random() - 0.5) * 0.05 * shake;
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
    this.puffMap.dispose();
    this.scorchMap.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
    // Browsers allow only a few live WebGL contexts, and every visit to the game opens one.
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
