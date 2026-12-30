/**
 * Horror Hub — the little locked room at the end of the party: its door from the inside with the
 * window he looks in through, what he has scrawled on the walls, the things a note can be hidden
 * in, and the computer that wants the code. Built with horrorKit.ts.
 *
 * Called by: ./horrorWorld.ts
 */
import * as THREE from 'three';
import { paint, paintSymbol } from './horrorArt';
import { glowing, mesh, texture } from './horrorHeads';
import { chunk, orb, pieces, ring, rod, sheet, spun, wire, type Kit, type Pieces } from './horrorKit';
import { balloon, chore, type Job } from './horrorProps';
import { HATCH, SIDES } from './horrorRooms';
import { CELL, cellsWith, COMPUTER, middleOf, tileAt, type Game, type Item, type Story } from './horrorRules';

/** His handwriting: chalk and crayon, all over the walls. */
function paintScrawl(n: number): HTMLCanvasElement {
  return paint(512, 512, (ctx) => {
    ctx.lineCap = ctx.lineJoin = 'round';
    const wobble = (): number => (Math.random() - 0.5) * 5;
    /** A line that somebody drew too hard, twice. */
    const line = (points: readonly (readonly [number, number])[], colour: string, wide: number): void => {
      ctx.strokeStyle = colour;
      for (let pass = 0; pass < 2; pass++) {
        ctx.lineWidth = wide * (0.7 + Math.random() * 0.6);
        ctx.beginPath();
        for (const [x, y] of points) ctx.lineTo(x + wobble(), y + wobble());
        ctx.stroke();
      }
    };
    const round = (x: number, y: number, r: number, from = 0, to = Math.PI * 2.1): [number, number][] => Array.from({ length: 26 }, (_, i) => [x + Math.cos(from + ((to - from) * i) / 25) * r, y + Math.sin(from + ((to - from) * i) / 25) * r]);
    const face = (x: number, y: number, r: number, colour: string): void => {
      line(round(x, y, r), colour, r * 0.08);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 5; i++) line(round(x + side * r * 0.36, y - r * 0.2, r * 0.05 * (i + 1)), colour, r * 0.05);
      }
      line(round(x, y + r * 0.05, r * 0.62, 0.15, Math.PI - 0.15), colour, r * 0.09);
      for (let i = 1; i < 8; i++) {
        const a = 0.15 + ((Math.PI - 0.3) * i) / 8;
        line([[x + Math.cos(a) * r * 0.5, y + r * 0.05 + Math.sin(a) * r * 0.5], [x + Math.cos(a) * r * 0.72, y + r * 0.05 + Math.sin(a) * r * 0.74]], colour, r * 0.05);
      }
    };
    const chalk = ['rgba(232,224,204,0.8)', 'rgba(20,14,16,0.85)', 'rgba(206,176,70,0.75)'][n % 3]!;
    if (n % 3 === 0) {
      ctx.fillStyle = chalk;
      for (let i = 0; i < 9; i++) {
        ctx.save();
        ctx.translate(30 + Math.random() * 330, 60 + i * 50);
        ctx.rotate((Math.random() - 0.5) * 0.35);
        ctx.font = `900 ${34 + Math.random() * 44}px "Comic Sans MS", "Chalkboard SE", cursive`;
        ctx.fillText('HA HA HA'.slice(0, 2 + 3 * Math.floor(Math.random() * 3)), 0, 0);
        ctx.restore();
      }
    } else if (n % 3 === 1) {
      face(256, 250, 200, chalk);
      face(90, 90, 46, chalk);
      face(430, 420, 60, chalk);
    } else {
      // The days somebody was in here, five at a time.
      for (let row = 0; row < 7; row++) {
        for (let five = 0; five < 5; five++) {
          const [x, y] = [30 + five * 96, 30 + row * 68];
          for (let i = 0; i < 4; i++) line([[x + i * 15, y], [x + i * 15 + 2, y + 44]], chalk, 5);
          if (row < 6 || five < 2) line([[x - 10, y + 36], [x + 60, y + 6]], chalk, 5);
        }
      }
    }
  });
}

/** The inside of the door that shut behind you, with a hole to look in through, and the walls. */
export function makeLocked(kit: Kit, story: Story): THREE.Group {
  const group = new THREE.Group();
  const p = pieces(kit, 61);
  const door = middleOf(cellsWith(story, 'L')[0]!);
  p.from(door.x + CELL / 2, 0, door.z, Math.PI / 2);
  const [board, frame] = [0x3a2a20, 0x1a120e];
  const { wide, tall, y } = HATCH;
  const [w, h] = [0.75, 2.36];
  // Boards all round the hole.
  for (const s of [-1, 1]) p.put('wood', board, chunk(w - wide, h, 0.05), (s * (w + wide)) / 2, h / 2, 0.075);
  p.put('wood', board, chunk(wide * 2, y - tall, 0.05), 0, (y - tall) / 2, 0.075);
  p.put('wood', board, chunk(wide * 2, h - y - tall, 0.05), 0, (h + y + tall) / 2, 0.075);
  for (const s of [-1, 1]) {
    p.put('metal', 0x4a4a48, chunk(0.05, tall * 2 + 0.1, 0.04), s * (wide + 0.02), y, 0.1);
    p.put('metal', 0x4a4a48, chunk(wide * 2 + 0.1, 0.05, 0.04), 0, y + s * (tall + 0.02), 0.1);
    p.put('wood', frame, chunk(0.14, 2.5, 0.16), s * 0.82, 1.25, 0.05);
  }
  p.put('wood', frame, chunk(1.8, 0.16, 0.18), 0, 2.45, 0.05);
  // Two bars, bent apart from the outside.
  for (const s of [-1, 1]) p.put('metal', 0x6a6a66, wire([[s * 0.1, y - tall, 0.075], [s * 0.15, y, 0.082], [s * 0.1, y + tall, 0.075]], 0.011, 12, 8), 0, 0, 0);
  // Iron straps, and the marks of nails: somebody wanted to get out.
  for (const at of [0.35, 1.12, 2.12]) {
    p.put('metal', 0x3a3a38, chunk(1.5, 0.09, 0.014), 0, at, 0.106);
    for (const x of [-0.62, -0.3, 0.3, 0.62]) p.put('metal', 0x6a6a66, orb(0.016, 8, 6), x, at, 0.112);
  }
  for (let i = 0; i < 9; i++) p.put('dull', 0x8a6a48, chunk(0.006, 0.24 + (i % 3) * 0.09, 0.002, 0.0005), -0.5 + (i % 5) * 0.035 + Math.floor(i / 5) * 0.72, 0.78 - (i % 4) * 0.03, 0.1015, 0, 0, 0.12 - (i % 3) * 0.07);
  group.add(p.done());

  // He has written on every wall that has nothing else on it.
  const faces = cellsWith(story, ',').flatMap((cell) => SIDES.flatMap(([c, r]) => (tileAt(story, { col: cell.col + c, row: cell.row + r }) === '#' ? [{ ...middleOf(cell), c, r }] : [])));
  faces.forEach(({ x, z, c, r }, i) => {
    const ink = new THREE.MeshStandardMaterial({ map: texture(paintScrawl(i)), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
    const one = mesh(new THREE.PlaneGeometry(1.9, 1.5), ink, x + c * (CELL / 2 - 0.012), 1.86, z + r * (CELL / 2 - 0.012));
    one.rotation.set(0, Math.atan2(-c, -r), 0);
    one.receiveShadow = true;
    group.add(one);
  });
  return group;
}

/** The note itself: a sign and its number, or for the place with nothing in it, a smile. */
const paintNote = (sign: number | undefined, digit: number): HTMLCanvasElement =>
  paint(256, 160, (ctx) => {
    ctx.fillStyle = '#d8cba4';
    ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = 'rgba(60,80,120,0.25)';
    for (let y = 26; y < 160; y += 22) ctx.strokeRect(-2, y, 260, 0.5);
    ctx.fillStyle = '#1a1210';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 118px "Comic Sans MS", "Chalkboard SE", cursive';
    if (sign === undefined) {
      ctx.fillText(': )', 128, 84);
      return;
    }
    ctx.fillRect(18, 26, 108, 108);
    paintSymbol(ctx, sign, 72, 80, 40);
    ctx.fillStyle = '#1a1210';
    ctx.fillText(String(digit), 190, 88);
  });

type Hiding = { build: (p: Pieces, was: Pieces, is: Pieces) => void; note: readonly [number, number, number, number] };

/** What a note can be hidden in, closed and open, and where the note is then: its place, and how far it leans back. */
const HIDING: readonly Hiding[] = [
  {
    // A present, with nobody's name on it.
    note: [0, 0.6, 0.02, -0.5],
    build(p, was, is) {
      p.put('cloth', 0x5a1a2a, chunk(0.7, 0.5, 0.6, 0.01), 0, 0.25, 0);
      for (const s of [-1, 1]) p.put('cloth', 0x9a7a2a, chunk(0.08, 0.505, 0.606, 0.003), 0, 0.252, 0, 0, s > 0 ? 0 : Math.PI / 2, 0);
      const lid = (to: Pieces, x: number, y: number, z: number, rx: number): void => {
        to.put('cloth', 0x6a2030, chunk(0.76, 0.1, 0.66, 0.01), x, y, z, rx);
        to.put('cloth', 0x9a7a2a, chunk(0.085, 0.104, 0.664, 0.003), x, y, z, rx);
      };
      lid(was, 0, 0.55, 0, 0);
      for (const s of [-1, 1]) was.put('cloth', 0x9a7a2a, ring(0.09, 0.022, 20, 6), s * 0.09, 0.66, 0, 0.5, s * 0.6, 0);
      lid(is, 0.06, 0.36, 0.4, 1.25);
      is.put('dull', 0x030303, chunk(0.62, 0.02, 0.52), 0, 0.495, 0);
      for (let i = 0; i < 6; i++) is.put('cloth', 0xb0a48a, sheet(10, 1, (u, v) => [u * 0.5 - 0.25, 0.52 + 0.07 * Math.sin(u * 9 + i) + v * 0.08, 0.2 - i * 0.08], 0.5, 0.1));
    },
  },
  {
    // A cake that has been waiting for years.
    note: [0.02, 1.06, 0.1, -0.35],
    build(p, was, is) {
      p.put('wood', 0x2e1c10, rod(0.05, 0.72, 12, 0.04), 0, 0.36, 0);
      p.put('wood', 0x2e1c10, rod(0.24, 0.05, 20, 0.2), 0, 0.03, 0);
      p.put('cloth', 0x8a8068, spun([[0.44, 0.42], [0.41, 0.6], [0.4, 0.735], [0, 0.745]], 28), 0, 0, 0);
      p.put('gloss', 0x9a9484, spun([[0.0, 0], [0.26, 0.004], [0.3, 0.022]], 28), 0, 0.75, 0);
      const cake = (to: Pieces, high: number): void => {
        to.put('dull', 0x9a7a78, spun([[0.235, 0], [0.24, high * 0.9], [0.22, high], [0, high]], 30), 0, 0.77, 0);
        for (let i = 0; i < 12; i++) to.put('dull', 0xb8a890, orb(0.03, 10, 8), Math.sin(i * 0.5236) * 0.21, 0.775 + high, Math.cos(i * 0.5236) * 0.21);
      };
      cake(was, 0.2);
      for (let i = 0; i < 6; i++) {
        const [x, z] = [Math.sin(i * 1.047) * 0.12, Math.cos(i * 1.047) * 0.12];
        was.put('gloss', [0x8a2a2a, 0x2a5a8a][i % 2]!, rod(0.008, 0.12, 8), x, 1.03, z);
        was.put('glow', 0xffc060, orb(0.012, 8, 8).scale(1, 2, 1), x, 1.11, z);
      }
      cake(is, 0.1);
      for (let i = 0; i < 7; i++) is.put('dull', [0x3a2016, 0x9a7a78][i % 2]!, orb(0.045 + (i % 3) * 0.018, 9, 7), Math.sin(i * 2.4) * 0.2, 0.86, Math.cos(i * 2.4) * 0.2);
    },
  },
  {
    // A jack-in-the-box. Somebody has wound it up.
    note: [0, 0.4, 0.285, 0],
    build(p, was, is) {
      p.put('enamel', 0x27405a, chunk(0.52, 0.56, 0.52, 0.014), 0, 0.28, 0);
      for (const s of [-1, 1]) for (const t of [-1, 1]) p.put('metal', 0x8a6428, chunk(0.045, 0.58, 0.045), s * 0.25, 0.29, t * 0.25);
      p.put('metal', 0x8a6428, wire([[0.26, 0.3, 0], [0.36, 0.3, 0], [0.36, 0.42, 0], [0.42, 0.42, 0]], 0.012, 16, 8));
      p.put('gloss', 0x9a2a22, orb(0.03, 12, 10), 0.43, 0.42, 0);
      was.put('enamel', 0x8a2f2a, chunk(0.55, 0.05, 0.55, 0.012), 0, 0.58, 0);
      is.put('enamel', 0x8a2f2a, chunk(0.55, 0.05, 0.55, 0.012), 0, 0.8, -0.29, Math.PI / 2 - 0.2);
      const coil = Array.from({ length: 60 }, (_, i): [number, number, number] => [Math.sin(i * 0.7) * 0.1, 0.5 + i * 0.0095, Math.cos(i * 0.7) * 0.1 + i * 0.001]);
      is.put('metal', 0x7a7a78, wire(coil, 0.007, 240, 5));
      // Its head: white, bald, and it is not looking at you.
      is.put('gloss', 0x6e6858, orb(0.13, 24, 18).scale(0.92, 1.1, 1), 0, 1.18, 0.07, 0.35);
      for (const s of [-1, 1]) {
        is.put('dull', 0x050505, orb(0.03, 14, 10).scale(1, 1.3, 0.5), s * 0.047, 1.19, 0.185);
        is.put('cloth', 0x3e1a08, orb(0.06, 12, 10), s * 0.135, 1.2, 0.03);
      }
      is.put('gloss', 0x9a1a1a, orb(0.028, 14, 10), 0, 1.15, 0.205);
      is.put('dull', 0x4a0c0c, ring(0.06, 0.009, 18, 6, Math.PI), 0, 1.135, 0.165, 0.35, 0, Math.PI);
      is.put('cloth', 0x8a8068, sheet(48, 1, (u, v) => { const a = u * Math.PI * 2; const r = 0.05 + v * 0.13; return [Math.sin(a) * r, 1.05 + 0.03 * Math.sin(a * 9) * v, 0.05 + Math.cos(a) * r]; }, 0.8, 0.13));
    },
  },
  {
    // Where he puts his face on.
    note: [0.12, 0.72, 0.36, -1.15],
    build(p, was, is) {
      p.put('wood', 0x35200f, chunk(0.92, 0.04, 0.46), 0, 0.74, -0.06);
      p.put('wood', 0x35200f, chunk(0.88, 0.14, 0.42), 0, 0.64, -0.08);
      for (const x of [-0.41, 0.41]) for (const z of [-0.24, 0.12]) p.put('wood', 0x35200f, rod(0.016, 0.6, 8, 0.024), x, 0.3, z);
      p.put('wood', 0x2a170b, chunk(0.72, 0.86, 0.04, 0.012), 0, 1.23, -0.32);
      p.put('metal', 0x4a5054, chunk(0.6, 0.74, 0.012), 0, 1.23, -0.298);
      for (let i = 0; i < 10; i++) p.put(i % 4 === 1 ? 'gloss' : 'glow', i % 4 === 1 ? 0x1a1410 : 0xffd8a0, orb(0.024, 12, 9), (i < 5 ? -1 : 1) * 0.332, 0.9 + (i % 5) * 0.165, -0.285);
      // A crack in the mirror, from a fist.
      for (let i = 0; i < 7; i++) p.put('dull', 0x101010, chunk(0.004, 0.14 + (i % 3) * 0.08, 0.002, 0.0005), 0.08 + Math.sin(i * 0.9) * 0.08, 1.32 + Math.cos(i * 0.9) * 0.08, -0.29, 0, 0, -i * 0.9);
      // His hair, on a stand, and pots of white and red.
      p.put('wood', 0x4a3018, rod(0.07, 0.2, 12, 0.03), -0.28, 0.86, -0.1);
      p.put('dull', 0x4a4234, orb(0.085, 16, 12).scale(1, 1.2, 1), -0.28, 1.04, -0.1);
      for (let i = 0; i < 26; i++) p.put('cloth', 0x401804, orb(0.032, 7, 5), -0.28 + Math.sin(i * 2.4) * 0.09, 1.05 + ((i * 7) % 10) * 0.009, -0.1 + Math.cos(i * 2.4) * 0.08);
      p.put('gloss', 0x6e6858, rod(0.04, 0.05, 16), 0.22, 0.785, -0.12);
      p.put('gloss', 0x7a1a1a, rod(0.03, 0.04, 16), 0.32, 0.78, -0.05);
      const drawer = (to: Pieces, out: number): void => {
        to.put('wood', 0x4a2c14, chunk(0.6, 0.11, 0.02), 0, 0.64, 0.14 + out);
        to.put('metal', 0x8a7030, orb(0.016, 10, 8), 0, 0.64, 0.158 + out);
      };
      drawer(was, 0);
      drawer(is, 0.26);
      for (const s of [-1, 1]) is.put('wood', 0x3a2210, chunk(0.015, 0.09, 0.28), s * 0.29, 0.64, 0.27);
      is.put('wood', 0x2a1808, chunk(0.58, 0.01, 0.28), 0, 0.6, 0.27);
    },
  },
  {
    // A trunk full of whoever was here before.
    note: [-0.1, 0.62, 0.14, -0.6],
    build(p, was, is) {
      p.put('wood', 0x33302a, chunk(0.9, 0.46, 0.5, 0.012), 0, 0.23, -0.02);
      for (const s of [-1, 0, 1]) p.put('metal', 0x5a4a28, chunk(0.05, 0.47, 0.515), s * 0.36, 0.235, -0.02);
      p.put('metal', 0x5a4a28, chunk(0.91, 0.03, 0.515), 0, 0.03, -0.02);
      const lid = (to: Pieces, y: number, z: number, rx: number): void => {
        to.put('wood', 0x33302a, chunk(0.92, 0.12, 0.52, 0.03), 0, y, z, rx);
        for (const s of [-1, 0, 1]) to.put('metal', 0x5a4a28, chunk(0.055, 0.13, 0.53), s * 0.36, y, z, rx);
      };
      lid(was, 0.52, -0.02, 0);
      was.put('metal', 0x8a7030, chunk(0.1, 0.12, 0.03), 0, 0.46, 0.25);
      lid(is, 0.72, -0.32, -1.35);
      is.put('dull', 0x040404, chunk(0.82, 0.02, 0.42), 0, 0.45, -0.02);
      // Shoes, in pairs, and all of them small.
      for (let i = 0; i < 5; i++) {
        for (const s of [-1, 1]) {
          const colour = [0x2a0c0c, 0x0c1626, 0x1c1c18, 0x2c220a, 0x101c10][i]!;
          const [x, z, turn] = [-0.32 + i * 0.16 + s * 0.036, 0.02 * s + ((i * 3) % 4) * 0.03, i * 0.7 + s * 0.15];
          is.put('gloss', colour, orb(0.042, 14, 10).scale(0.75, 0.62, 1.1), x + Math.sin(turn) * 0.035, 0.49, z + Math.cos(turn) * 0.035, 0, turn);
          is.put('gloss', colour, spun([[0.03, 0], [0.032, 0.03], [0.028, 0.055], [0.024, 0.052]], 14), x - Math.sin(turn) * 0.03, 0.475, z - Math.cos(turn) * 0.03);
          is.put('dull', 0x050505, chunk(0.056, 0.012, 0.15, 0.005), x, 0.468, z, 0, turn);
        }
      }
      balloon(is, 0.3, 1.2, -0.05, 0.13, 0xa8201c, true);
    },
  },
];

/** The computer: what it wants, in which order, and how far you have got. */
function computer(kit: Kit, game: Game): Job {
  const p = pieces(kit, 77);
  p.put('metal', 0x3a3c3e, chunk(0.95, 0.04, 0.56), 0, 0.76, -0.05);
  for (const x of [-0.43, 0.43]) for (const z of [-0.28, 0.18]) p.put('metal', 0x3a3c3e, chunk(0.035, 0.75, 0.035), x, 0.375, z);
  const shell = 0x8f8870;
  p.put('enamel', shell, chunk(0.6, 0.5, 0.36, 0.03), 0, 1.08, -0.1);
  p.put('enamel', shell, chunk(0.46, 0.4, 0.2, 0.05), 0, 1.07, -0.32);
  p.put('enamel', shell, chunk(0.34, 0.06, 0.3, 0.012), 0, 0.81, -0.08);
  p.put('dull', 0x050607, chunk(0.52, 0.41, 0.02, 0.015), 0, 1.1, 0.078);
  p.put('enamel', shell, chunk(0.56, 0.035, 0.2, 0.01), 0, 0.8, 0.14, 0.09);
  for (let row = 0; row < 4; row++) for (let i = 0; i < 12; i++) p.put('dull', (row * 5 + i * 3) % 11 ? 0x5a5646 : 0x6a2018, chunk(0.034, 0.014, 0.032, 0.004), -0.21 + i * 0.0385, 0.827 - row * 0.0035, 0.075 + row * 0.041, 0.09);
  p.put('glow', 0x40ff90, orb(0.007, 8, 6), 0.24, 0.86, 0.082);
  p.put('dull', 0x0a0a0a, wire([[0.2, 0.9, -0.4], [0.35, 0.5, -0.42], [0.3, 0.1, -0.4], [0.5, 0.02, -0.42]], 0.01, 20, 6));
  const canvas = Object.assign(document.createElement('canvas'), { width: 384, height: 288 });
  const map = texture(canvas);
  const ctx = canvas.getContext('2d')!;
  const group = p.done();
  const screen = mesh(new THREE.PlaneGeometry(0.47, 0.36), glowing(map), 0, 1.1, 0.0895);
  group.add(screen);
  let shown = '';
  let count = 0;
  let laughs = -Infinity;
  return {
    group,
    glow: 0x50ff90,
    animate(time) {
      const { typed, asked } = game;
      const open = game.items.some((item) => item.kind === COMPUTER && item.got);
      // From three numbers to none at once: that was not the code.
      if (count === asked.length - 1 && !typed.length && !open) laughs = time;
      count = typed.length;
      const laughing = time - laughs < 1.6;
      const now = `${typed.join()} ${open} ${laughing} ${Math.floor(time * 2) % 2}`;
      if (now === shown) return;
      shown = now;
      ctx.fillStyle = laughing ? '#2a0606' : '#04140a';
      ctx.fillRect(0, 0, 384, 288);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = laughing ? '#ff4a3a' : '#6dffa4';
      if (laughing) {
        ctx.font = '900 190px monospace';
        ctx.fillText(':)', 192, 140);
      } else if (open) {
        ctx.font = '900 92px monospace';
        ctx.fillText('OPEN', 192, 150);
      } else {
        asked.forEach((sign, i) => {
          const x = 60 + i * 88;
          paintSymbol(ctx, sign, x, 86, 28);
          ctx.strokeStyle = '#6dffa4';
          ctx.lineWidth = 4;
          ctx.strokeRect(x - 34, 140, 68, 92);
          ctx.fillStyle = '#6dffa4';
          ctx.font = '900 72px monospace';
          ctx.fillText(typed[i] === undefined ? (i === typed.length && now.endsWith('1') ? '_' : '') : String(typed[i]), x, 190);
        });
      }
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      for (let y = 0; y < 288; y += 4) ctx.fillRect(0, y, 384, 1.6);
      map.needsUpdate = true;
    },
    set: () => undefined,
  };
}

export function makeLockedJob(kit: Kit, game: Game, { kind, note }: Item): Job {
  if (kind === COMPUTER) return computer(kit, game);
  const { build, note: [x, y, z, back] } = HIDING[kind]!;
  const job = chore(build)(kit);
  const paper = mesh(new THREE.PlaneGeometry(0.34, 0.21), new THREE.MeshBasicMaterial({ map: texture(paintNote(note, game.code[note ?? 0]!)), side: THREE.DoubleSide }), x, y, z);
  paper.rotation.set(back, 0, 0.06);
  job.group.add(paper);
  return {
    ...job,
    set(done) {
      job.set(done);
      paper.visible = done;
    },
  };
}

