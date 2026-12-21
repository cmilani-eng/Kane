/**
 * Movie Animator — what each timeline effect looks like, as a list of shapes for a moment in
 * its life. Everything is worked out from the effect's age alone (the scatter comes from a fixed
 * recipe, not from chance), so scrubbing back and forth shows the same picture every time and
 * the video export matches the stage.
 *
 * Called by: movieArt.ts, movieExport.ts, movieIcons.ts
 * Tested by: movieEffects.test.ts
 */
import { EFFECT_SECONDS, type Cue, type EffectId } from './movieRules';
import type { Frame, Shape } from './movieShapes';

/** A fixed scatter: the same i always gives the same number between 0 and 1. */
function scatter(i: number, salt = 0): number {
  const v = Math.sin(i * 127.1 + salt * 311.7 + 17.3) * 43758.5453;
  return v - Math.floor(v);
}

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));
/** Fast out, slow in. */
const easeOut = (u: number): number => 1 - (1 - clamp01(u)) ** 3;
/** Pops past full size, then settles. */
const pop = (u: number): number => {
  const v = clamp01(u) - 1;
  return 1 + 2.7 * v * v * v + 1.7 * v * v;
};

const PARTY = [0xff4d6d, 0xffd23f, 0x3aa0ff, 0x4bd68a, 0xc77dff, 0xff8a3d];

function spikes(cx: number, cy: number, outer: number, inner: number, points: number, turn = 0): number[] {
  const out: number[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = turn + (i * Math.PI) / points;
    const r = i % 2 === 0 ? outer : inner;
    out.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return out;
}

function heart(cx: number, cy: number, size: number, c: number, a: number): Shape[] {
  return [
    { k: 'disc', x: cx - size * 0.5, y: cy - size * 0.3, r: size * 0.56, c, a },
    { k: 'disc', x: cx + size * 0.5, y: cy - size * 0.3, r: size * 0.56, c, a },
    { k: 'poly', p: [cx - size * 1.02, cy - size * 0.08, cx + size * 1.02, cy - size * 0.08, cx, cy + size * 1.05], c, a },
  ];
}

/** "POW!" in thick strokes, each letter drawn in a unit box. */
const LETTERS: readonly (readonly number[])[] = [
  [0, 1, 0, 0, 0.7, 0, 0.85, 0.14, 0.85, 0.38, 0.7, 0.52, 0, 0.52],
  [0.25, 0, 0.75, 0, 1, 0.25, 1, 0.75, 0.75, 1, 0.25, 1, 0, 0.75, 0, 0.25, 0.25, 0],
  [0, 0, 0.25, 1, 0.5, 0.35, 0.75, 1, 1, 0],
  [0.4, 0, 0.4, 0.6],
];

function powWord(cx: number, cy: number, size: number, tilt: number): Shape[] {
  const lw = size * 0.3;
  const lh = size * 0.44;
  const gap = size * 0.1;
  const total = lw * 3 + gap * 3 + lw * 0.4;
  const c = Math.cos(tilt);
  const n = Math.sin(tilt);
  const at = (x: number, y: number): [number, number] => {
    const dx = x - total / 2;
    const dy = y - lh / 2;
    return [cx + dx * c - dy * n, cy + dx * n + dy * c];
  };
  const out: Shape[] = [];
  for (const [w, color] of [
    [size * 0.16, 0x2a0a12],
    [size * 0.08, 0xffffff],
  ] as const) {
    LETTERS.forEach((letter, i) => {
      const left = i * (lw + gap);
      const p: number[] = [];
      for (let k = 0; k < letter.length; k += 2) p.push(...at(left + letter[k]! * lw, letter[k + 1]! * lh));
      out.push({ k: 'line', p, w, c: color });
    });
    const [dx, dy] = at(3 * (lw + gap) + 0.4 * lw, lh * 0.96);
    out.push({ k: 'disc', x: dx, y: dy, r: w * 0.62, c: color });
  }
  return out;
}

/**
 * The shapes of one effect `age` seconds after it went off at (x, y). `scale` is the height of
 * a figure on this stage and `frame` the stage itself (for bolts from the sky, lights and washes).
 */
export function effectShapes(fx: EffectId, age: number, x: number, y: number, scale: number, frame: Frame): Shape[] {
  const life = EFFECT_SECONDS[fx];
  if (age < 0 || age >= life) return [];
  const u = age / life;
  const fade = clamp01((1 - u) * 3.5);
  const out: Shape[] = [];

  switch (fx) {
    case 'confetti': {
      for (let i = 0; i < 34; i++) {
        const a = -Math.PI / 2 + (scatter(i) - 0.5) * 2.4;
        const speed = scale * (2 + scatter(i, 1) * 2.6);
        // Thrown hard, slowed by the air, pulled back down.
        const reach = (1 - Math.exp(-age * 2.4)) / 2.4;
        const px = x + Math.cos(a) * speed * reach + Math.sin(age * 5 + i) * scale * 0.05;
        const py = y + Math.sin(a) * speed * reach + scale * 1.1 * age * age;
        const turn = age * (5 + scatter(i, 2) * 9) + i;
        const w = scale * 0.075;
        const h = scale * 0.04 * Math.abs(Math.cos(turn * 0.7)) + scale * 0.012;
        const c = Math.cos(turn);
        const n = Math.sin(turn);
        out.push({
          k: 'poly',
          p: [
            px - w * c + h * n, py - w * n - h * c,
            px + w * c + h * n, py + w * n - h * c,
            px + w * c - h * n, py + w * n + h * c,
            px - w * c - h * n, py - w * n + h * c,
          ],
          c: PARTY[i % PARTY.length]!,
          a: fade,
        });
      }
      if (u < 0.12) out.push({ k: 'ring', x, y, r: scale * (0.1 + u * 4), w: scale * 0.05, c: 0xffffff, a: 1 - u / 0.12 });
      break;
    }
    case 'boom': {
      const grow = easeOut(u * 1.4);
      out.push({ k: 'wash', c: 0xfff3c4, a: clamp01(0.55 - u * 3.2) });
      out.push({ k: 'ring', x, y, r: scale * (0.3 + grow * 1.5), w: scale * 0.09 * (1 - u), c: 0x2b2f3a, a: 0.5 * (1 - u) });
      for (let i = 0; i < 7; i++) {
        const a = scatter(i) * Math.PI * 2;
        const d = scale * grow * (0.25 + scatter(i, 1) * 0.6);
        out.push({
          k: 'disc',
          x: x + Math.cos(a) * d,
          y: y + Math.sin(a) * d - scale * u * 0.25,
          r: scale * (0.22 + scatter(i, 2) * 0.2) * (0.6 + grow * 0.6),
          c: u < 0.45 ? 0xff7a1a : 0x4a4f5c,
          a: (u < 0.45 ? 0.95 : 0.6) * fade,
        });
      }
      if (u < 0.6) {
        const k = 1 - u / 0.6;
        out.push({ k: 'poly', p: spikes(x, y, scale * (0.5 + grow * 0.6), scale * (0.25 + grow * 0.3), 9, age * 2), c: 0xffb21f, a: k });
        out.push({ k: 'disc', x, y, r: scale * (0.2 + grow * 0.34), c: 0xffe98a, a: k });
        out.push({ k: 'disc', x, y, r: scale * (0.08 + grow * 0.16), c: 0xffffff, a: k });
      }
      for (let i = 0; i < 10; i++) {
        const a = scatter(i, 3) * Math.PI * 2;
        const d = scale * easeOut(u) * (0.9 + scatter(i, 4) * 1.1);
        out.push({ k: 'disc', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d + scale * u * u * 0.9, r: scale * 0.035, c: 0x2b2f3a, a: fade });
      }
      break;
    }
    case 'hearts': {
      for (let i = 0; i < 8; i++) {
        const start = i * 0.13;
        const t = age - start;
        if (t < 0) continue;
        const rise = scale * (0.75 + scatter(i) * 0.5) * t;
        const px = x + (scatter(i, 1) - 0.5) * scale * 0.9 + Math.sin(t * 4 + i) * scale * 0.09;
        const size = scale * (0.07 + scatter(i, 2) * 0.07) * pop(t * 3);
        out.push(...heart(px, y - rise, size, i % 3 === 0 ? 0xff8fb1 : 0xff3d6e, clamp01((life - age) * 2.5)));
      }
      break;
    }
    case 'zap': {
      const flicker = Math.floor(age * 28) % 3 === 1 ? 0.45 : 1;
      out.push({ k: 'wash', c: 0xffffff, a: clamp01(0.5 - u * 2.4) * flicker });
      if (u < 0.7) {
        const p: number[] = [];
        const top = frame.y;
        const steps = 7;
        for (let i = 0; i <= steps; i++) {
          const f = i / steps;
          const off = i === steps ? 0 : (scatter(i, 5) - 0.5) * scale * 0.7 * (1 - f * 0.4);
          p.push(x + off + (1 - f) * scale * 0.5, top + (y - top) * f);
        }
        const k = (1 - u / 0.7) * flicker;
        out.push({ k: 'line', p, w: scale * 0.16, c: 0x7be0ff, a: 0.35 * k });
        out.push({ k: 'line', p, w: scale * 0.085, c: 0xffe45c, a: k });
        out.push({ k: 'line', p, w: scale * 0.03, c: 0xffffff, a: k });
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.3;
        const from = scale * (0.12 + u * 0.3);
        const to = scale * (0.3 + u * 0.75);
        out.push({
          k: 'line',
          p: [x + Math.cos(a) * from, y + Math.sin(a) * from * 0.6, x + Math.cos(a) * to, y + Math.sin(a) * to * 0.6],
          w: scale * 0.035,
          c: 0xffe45c,
          a: fade,
        });
      }
      out.push({ k: 'oval', x, y: y + scale * 0.02, rx: scale * 0.3, ry: scale * 0.09, c: 0x1a1d26, a: 0.45 * fade });
      break;
    }
    case 'pow': {
      const size = scale * 0.95 * pop(u * 4) * (u > 0.8 ? 1 - (u - 0.8) * 2 : 1);
      const turn = -0.2 + Math.sin(age * 20) * 0.03;
      out.push({ k: 'poly', p: spikes(x, y, size * 1.08, size * 0.66, 11, turn), c: 0x2a0a12, a: fade });
      out.push({ k: 'poly', p: spikes(x, y, size, size * 0.62, 11, turn), c: 0xff3b3b, a: fade });
      out.push({ k: 'poly', p: spikes(x, y, size * 0.78, size * 0.5, 11, turn + 0.14), c: 0xffd23f, a: fade });
      if (fade > 0.5) out.push(...powWord(x, y, size * 0.92, -0.14));
      break;
    }
    case 'shake': {
      for (let i = 0; i < 3; i++) {
        const r = scale * (0.25 + ((u + i / 3) % 1) * 1.2);
        out.push({ k: 'ring', x: x + Math.sin(age * 60 + i) * scale * 0.04, y, r, w: scale * 0.04, c: 0xffffff, a: 0.5 * (1 - ((u + i / 3) % 1)) * fade });
      }
      for (let i = 0; i < 6; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const px = x + side * scale * (0.5 + scatter(i) * 0.5);
        const py = y + (scatter(i, 1) - 0.5) * scale * 0.8;
        const jig = Math.sin(age * 50 + i * 2) * scale * 0.06;
        out.push({ k: 'line', p: [px, py + jig, px + side * scale * 0.18, py - jig, px + side * scale * 0.36, py + jig], w: scale * 0.04, c: 0xffe45c, a: fade });
      }
      break;
    }
    case 'disco': {
      const glow = clamp01(u * 8) * clamp01((1 - u) * 6);
      const by = frame.y + scale * 0.55;
      const r = scale * 0.28;
      out.push({ k: 'wash', c: PARTY[Math.floor(age * 3.5) % PARTY.length]!, a: 0.12 * glow });
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 2 + Math.sin(age * 1.6 + i * 1.05) * 1.1;
        const len = frame.h * 1.25;
        const wide = 0.09;
        out.push({
          k: 'poly',
          p: [x, by, x + Math.cos(a - wide) * len, by + Math.sin(a - wide) * len, x + Math.cos(a + wide) * len, by + Math.sin(a + wide) * len],
          c: PARTY[i % PARTY.length]!,
          a: 0.2 * glow,
        });
        const fx2 = x + Math.cos(a) * (frame.h * 0.8);
        out.push({ k: 'oval', x: fx2, y: frame.y + frame.h * 0.86, rx: scale * 0.3, ry: scale * 0.09, c: PARTY[i % PARTY.length]!, a: 0.4 * glow });
      }
      out.push({ k: 'line', p: [x, frame.y, x, by - r], w: Math.max(1.5, scale * 0.02), c: 0xcfd8e6, a: glow });
      out.push({ k: 'disc', x, y: by, r: r * 1.08, c: 0x0a1422, a: 0.6 * glow });
      out.push({ k: 'disc', x, y: by, r, c: 0xaab6c8, a: glow });
      // Mirror tiles that twinkle as the ball turns.
      for (let i = 0; i < 14; i++) {
        const a = scatter(i) * Math.PI * 2 + age * 1.2;
        const d = Math.sqrt(scatter(i, 1)) * r * 0.82;
        const lit = Math.sin(age * 9 + i * 2.3) > 0.2;
        out.push({ k: 'disc', x: x + Math.cos(a) * d, y: by + Math.sin(a) * d * 0.9, r: r * 0.13, c: lit ? 0xffffff : 0x7d8aa0, a: glow });
      }
      break;
    }
    case 'boing': {
      const bounce = Math.abs(Math.sin(age * 13)) * Math.exp(-age * 2.6);
      const height = scale * (0.25 + bounce * 0.75);
      const wide = scale * (0.24 - bounce * 0.07);
      const p: number[] = [];
      const coils = 7;
      for (let i = 0; i <= coils; i++) p.push(x + (i === 0 || i === coils ? 0 : i % 2 === 0 ? -wide : wide), y - (height * i) / coils);
      out.push({ k: 'line', p, w: scale * 0.085, c: 0x0a1422, a: 0.6 * fade });
      out.push({ k: 'line', p, w: scale * 0.05, c: 0xd7e3f4, a: fade });
      out.push({ k: 'disc', x, y: y - height, r: scale * 0.11, c: 0x0a1422, a: 0.6 * fade });
      out.push({ k: 'disc', x, y: y - height, r: scale * 0.085, c: 0xff4d6d, a: fade });
      for (const side of [-1, 1]) {
        for (let i = 0; i < 2; i++) {
          const d = scale * (0.4 + i * 0.16 + bounce * 0.2);
          const p2: number[] = [];
          for (let k = -2; k <= 2; k++) p2.push(x + side * (d - Math.abs(k) * scale * 0.035), y - height * 0.5 + k * scale * 0.09);
          out.push({ k: 'line', p: p2, w: scale * 0.03, c: 0xffffff, a: 0.75 * fade * (1 - i * 0.4) });
        }
      }
      break;
    }
    case 'scratch': {
      const r = scale * 0.44 * pop(u * 5);
      const turn = Math.sin(age * 17) * 0.9;
      out.push({ k: 'disc', x, y, r: r * 1.06, c: 0x05080f, a: 0.6 * fade });
      out.push({ k: 'disc', x, y, r, c: 0x14171f, a: fade });
      for (const f of [0.82, 0.66, 0.5]) out.push({ k: 'ring', x, y, r: r * f, w: Math.max(1, r * 0.03), c: 0x3a4152, a: fade });
      out.push({ k: 'disc', x, y, r: r * 0.34, c: 0xff4d6d, a: fade });
      out.push({ k: 'disc', x, y, r: r * 0.07, c: 0xffffff, a: fade });
      out.push({ k: 'line', p: [x + Math.cos(turn) * r * 0.4, y + Math.sin(turn) * r * 0.4, x + Math.cos(turn) * r * 0.92, y + Math.sin(turn) * r * 0.92], w: Math.max(1.5, r * 0.06), c: 0xffffff, a: 0.7 * fade });
      for (let i = 0; i < 3; i++) {
        const py = y - r * 0.9 + i * r * 0.5;
        const px = x + r * 1.2;
        const jig = Math.sin(age * 40 + i) * r * 0.08;
        out.push({ k: 'line', p: [px, py, px + r * 0.25, py + r * 0.14 + jig, px + r * 0.5, py - jig, px + r * 0.75, py + r * 0.14], w: scale * 0.035, c: 0xffe45c, a: fade });
      }
      break;
    }
    case 'applause': {
      // A row of hands coming up from the bottom of the frame, clapping.
      const up = clamp01(u * 7) * clamp01((1 - u) * 7);
      const bottom = frame.y + frame.h;
      const people = 9;
      for (let i = 0; i < people; i++) {
        const bx = frame.x + (frame.w * (i + 0.5 + (scatter(i) - 0.5) * 0.4)) / people;
        const reach = scale * (0.42 + scatter(i, 1) * 0.22) * up;
        const clap = Math.abs(Math.sin(age * 11 + scatter(i, 2) * 3));
        const tone = [0xf2c9a0, 0xd9a273, 0x9c6b4a, 0xffdcbd][i % 4]!;
        for (const side of [-1, 1]) {
          const hx = bx + side * scale * (0.04 + clap * 0.11);
          const hy = bottom - reach;
          out.push({ k: 'line', p: [bx + side * scale * 0.16, bottom + scale * 0.05, hx, hy], w: scale * 0.1, c: 0x0a1422, a: 0.55 });
          out.push({ k: 'line', p: [bx + side * scale * 0.16, bottom + scale * 0.05, hx, hy], w: scale * 0.07, c: PARTY[(i + 1) % PARTY.length]!, a: 1 });
          out.push({ k: 'disc', x: hx, y: hy, r: scale * 0.075, c: tone });
        }
        if (clap < 0.25 && up > 0.8) {
          for (let k = 0; k < 3; k++) {
            const a = -Math.PI / 2 + (k - 1) * 0.6;
            out.push({
              k: 'line',
              p: [bx + Math.cos(a) * scale * 0.14, bottom - reach + Math.sin(a) * scale * 0.14, bx + Math.cos(a) * scale * 0.26, bottom - reach + Math.sin(a) * scale * 0.26],
              w: scale * 0.03,
              c: 0xffffff,
              a: 0.9,
            });
          }
        }
      }
      break;
    }
    case 'toot': {
      for (let i = 0; i < 6; i++) {
        const t = age - i * 0.07;
        if (t < 0) continue;
        const drift = easeOut(t / life);
        const a = -0.5 + (scatter(i) - 0.5) * 1.3;
        const px = x - Math.cos(a) * scale * drift * (0.5 + scatter(i, 1) * 0.5);
        const py = y + Math.sin(a) * scale * drift * 0.5 - scale * t * 0.18;
        const r = scale * (0.1 + drift * (0.14 + scatter(i, 2) * 0.1));
        out.push({ k: 'disc', x: px, y: py, r: r * 1.1, c: 0x4d6b1f, a: 0.35 * fade });
        out.push({ k: 'disc', x: px, y: py, r, c: i % 2 ? 0xb9e06a : 0xd3ef8f, a: 0.8 * fade });
      }
      for (let i = 0; i < 3; i++) {
        const py = y - scale * 0.12 + i * scale * 0.12;
        out.push({ k: 'line', p: [x - scale * 0.1, py, x - scale * (0.3 + u * 0.5), py + (i - 1) * scale * 0.1], w: scale * 0.03, c: 0xffffff, a: 0.7 * fade });
      }
      break;
    }
  }
  return out;
}

/** How far the whole picture should jolt right now, in pixels, for the effects that rock the stage. */
export function stageShake(active: readonly { cue: Cue; age: number }[], scale: number): { dx: number; dy: number } {
  let amp = 0;
  let clock = 0;
  for (const { cue, age } of active) {
    const u = age / EFFECT_SECONDS[cue.fx];
    const strength = cue.fx === 'shake' ? 0.11 * (1 - u) : cue.fx === 'boom' ? 0.08 * clamp01(1 - u * 1.8) : cue.fx === 'zap' ? 0.03 * clamp01(1 - u * 2.5) : 0;
    if (strength > amp) {
      amp = strength;
      clock = age;
    }
  }
  if (amp === 0) return { dx: 0, dy: 0 };
  return { dx: Math.sin(clock * 83) * amp * scale, dy: Math.cos(clock * 67) * amp * scale * 0.7 };
}
