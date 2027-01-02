/**
 * Prison Escape — the last, fast part of a way out: driving off in the police car, sailing past the
 * sharks, climbing over the roof, flying away or running through the woods. They are one game in six
 * looks: you go forward by yourself, steer left and right past what comes, and three bumps end it.
 *
 * Called by: ./PrisonEscapeScene.ts, ./escapeWorld3d.ts
 * Tested by: ./escapeDash.test.ts
 */
export const DASHES = {
  /** How far it is and how fast, in metres (a second); how far apart the rows are; how fast what is in the way comes after you. */
  drive: { length: 1000, speed: 25, every: 32, hunts: 0 },
  sail: { length: 440, speed: 12, every: 16, hunts: 1.5 },
  climb: { length: 170, speed: 5, every: 7.5, hunts: 0 },
  balloon: { length: 330, speed: 10, every: 14, hunts: 0.8 },
  heli: { length: 620, speed: 17, every: 23, hunts: 0.8 },
  run: { length: 300, speed: 8.5, every: 12, hunts: 0 },
} as const;
export type DashKind = keyof typeof DASHES;

/** Half the width of the way, and the five places across it where something can be. */
export const HALF = 6;
const LANES = [-4.8, -2.4, 0, 2.4, 4.8] as const;
const STEER = 8.5;
const ME = 0.6;
const SAFE = 1.3;
/** At the end you are this much faster than at the start. */
const FASTER = 0.3;

export interface Block {
  s: number;
  x: number;
  r: number;
  /** Which of the looks it has. */
  look: number;
  /** It comes after you. */
  hunts: boolean;
}
export interface Dash {
  readonly kind: DashKind;
  s: number;
  x: number;
  hearts: number;
  /** Seconds in which nothing can hurt you again. */
  safe: number;
  time: number;
  readonly blocks: readonly Block[];
  outcome: 'won' | 'lost' | null;
}

export function createDash(kind: DashKind, random: () => number): Dash {
  const { length, every, hunts } = DASHES[kind];
  const blocks: Block[] = [];
  let free = 2;
  for (let s = every * 2; s < length - every; s += every) {
    // One lane is always free, and never more than one lane away from the last free one.
    free = Math.max(0, Math.min(4, free + Math.floor(random() * 3) - 1));
    const lanes = LANES.map((_, lane) => lane).filter((lane) => lane !== free);
    const hunter = hunts > 0 && random() < 0.35;
    const many = hunter ? 1 : 2 + Math.floor(random() * 2);
    for (let i = 0; i < many; i++) {
      const [lane] = lanes.splice(Math.floor(random() * lanes.length), 1);
      blocks.push({ s, x: LANES[lane!]!, r: 0.95, look: Math.floor(random() * 3), hunts: hunter });
    }
  }
  return { kind, s: 0, x: 0, hearts: 3, safe: 0, time: 0, blocks, outcome: null };
}

/** One step. `steer`: -1 left, 1 right. Returns whether something was hit. */
export function stepDash(dash: Dash, dt: number, steer: number): boolean {
  if (dash.outcome) return false;
  const { length, speed, hunts } = DASHES[dash.kind];
  dash.time += dt;
  dash.safe = Math.max(0, dash.safe - dt);
  dash.s += speed * (1 + (FASTER * dash.s) / length) * (dash.safe > 0 ? 0.6 : 1) * dt;
  dash.x = Math.max(-HALF, Math.min(HALF, dash.x + Math.max(-1, Math.min(1, steer)) * STEER * dt));
  let bumped = false;
  for (const block of dash.blocks) {
    const ahead = block.s - dash.s;
    if (ahead < -2 || ahead > 40) continue;
    if (block.hunts) block.x += Math.sign(dash.x - block.x) * Math.min(Math.abs(dash.x - block.x), hunts * dt);
    if (dash.safe > 0 || Math.abs(ahead) > block.r || Math.abs(block.x - dash.x) > block.r + ME) continue;
    dash.safe = SAFE;
    dash.hearts -= 1;
    bumped = true;
  }
  if (dash.hearts <= 0) dash.outcome = 'lost';
  else if (dash.s >= length) dash.outcome = 'won';
  return bumped;
}
