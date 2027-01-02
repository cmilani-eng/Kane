/**
 * Fighter Heroes — the computer's fighter. It looks at the match a few times a second and answers
 * with the same `Input` a player gives, so it can do nothing a player cannot. The levels differ
 * only in the numbers in `LEVELS`.
 *
 * Called by: ./FighterHeroesScene.ts
 * Tested by: ./fightAi.test.ts
 */
import { FIGHTERS, FULL_ENERGY, SPECIAL_IDS, TRAP_R, canCarry, gap, specialOf, type Action, type Input, type LevelId, type Match } from './fightRules';

interface Skill {
  /** Seconds between decisions. */
  readonly think: number;
  /** Chance of attacking, when near enough, at each decision. */
  readonly attack: number;
  /** Chance of parrying each punch or kick, and of stepping away from a special. */
  readonly parry: number;
  readonly dodge: number;
  /** Chance at each decision of using a special that is ready, and then of choosing a good one; and of a carry when it attacks. */
  readonly special: number;
  readonly carry: number;
  /** Presses a second while being carried. */
  readonly struggle: number;
}

export const LEVELS: Record<LevelId, Skill> = {
  easy: { think: 0.5, attack: 0.4, parry: 0.06, dodge: 0.1, special: 0.1, carry: 0.1, struggle: 2 },
  medium: { think: 0.32, attack: 0.62, parry: 0.22, dodge: 0.4, special: 0.45, carry: 0.2, struggle: 4 },
  hard: { think: 0.18, attack: 0.8, parry: 0.45, dodge: 0.75, special: 0.8, carry: 0.28, struggle: 7 },
};

export interface Brain {
  /** Seconds to the next decision. */
  wait: number;
  x: number;
  z: number;
  /** The blow now coming in has been seen, and answered or not. */
  seen: boolean;
}

export const createBrain = (): Brain => ({ wait: 0.4, x: 0, z: 0, seen: false });

/** What fighter `i` does this tick. */
export function aiInput(m: Match, i: 0 | 1, level: LevelId, brain: Brain, dt: number, rng: () => number): Input {
  const skill = LEVELS[level];
  const me = m.fighters[i];
  const foe = m.fighters[i === 0 ? 1 : 0];
  const press: Action[] = [];
  const answer = (): Input => ({ x: brain.x, z: brain.z, press });
  if (m.phase !== 'fight') return { x: 0, z: 0, press };
  const swaps = FIGHTERS[me.id].swaps && me.swapWait <= 0;
  if (me.state === 'held') {
    if (rng() < skill.struggle * dt) press.push(swaps && rng() < skill.parry ? 'swap' : 'punch');
    return answer();
  }

  const d = gap(me, foe);
  const coming = (foe.state === 'punch' || foe.state === 'kick') && foe.landed === 0 && d < 2.5;
  if (coming && !brain.seen && me.state === 'stand' && rng() < skill.parry) press.push(swaps && rng() < 0.5 ? 'swap' : 'parry');
  brain.seen = coming;

  brain.wait -= dt;
  if (brain.wait > 0 || press.length > 0) return answer();
  brain.wait = skill.think * (0.6 + rng() * 0.8);

  const nx = d > 0.01 ? (foe.x - me.x) / d : 1;
  const nz = d > 0.01 ? (foe.z - me.z) / d : 0;
  const go = (ahead: number, aside: number): void => {
    brain.x = nx * ahead - nz * aside;
    brain.z = nz * ahead + nx * aside;
  };
  const sway = rng() < 0.5 ? -1 : 1;

  // A trap is no danger from afar. A Mirror in its stance would turn any hit back.
  const danger = m.blasts.some((b) => b.owner !== i && (b.kind !== 'mouse' || Math.hypot(b.x - me.x, b.z - me.z) < TRAP_R + 0.7)) || (foe.state === 'special' && foe.uses === 'mirror');
  if (danger && rng() < skill.dodge) {
    go(-0.3, sway);
    return answer();
  }
  if (me.state === 'carry') {
    // Carries them a few steps before the throw.
    go(-1, 0);
    if (rng() < 0.35) press.push('carry');
    return answer();
  }
  if (me.energy >= FULL_ENERGY && d < 4.2 && foe.state !== 'down' && rng() < skill.special) {
    press.push('special');
    if (specialOf(me.id, foe.id)) return answer();
    // The Spartan's stab while half of their health is more than the black hole would take.
    const good = foe.hp / 2 > FIGHTERS.blackhole.special ? 'spartan' : 'blackhole';
    return { ...answer(), pick: rng() < skill.special ? good : SPECIAL_IDS[Math.floor(rng() * SPECIAL_IDS.length)] };
  }
  if (FIGHTERS[me.id].pulls && d > 3 && foe.state !== 'down' && rng() < skill.special * 0.4) {
    press.push('pull');
    return answer();
  }
  if (d > 1.85) {
    go(1, rng() < 0.3 ? sway * 0.7 : 0);
    return answer();
  }
  if (foe.state !== 'down' && rng() < skill.attack) {
    go(0.4, 0);
    // Someone who is parrying can only be picked up, or whacked with a tail. Not everyone can be, but a kick is
    // slow enough to land as the parry runs out.
    const parrying = foe.state === 'parry';
    if (FIGHTERS[me.id].tails && me.tailWait <= 0 && (parrying || rng() < 0.4)) press.push('tail');
    else if (canCarry(me.id, foe.id) && foe.state !== 'trapped' && (parrying || rng() < skill.carry)) press.push('carry');
    else press.push(!parrying && rng() < 0.6 ? 'punch' : 'kick');
    return answer();
  }
  // Nothing doing: circle, or give a little ground.
  go(rng() < 0.4 ? -0.6 : 0, sway * 0.8);
  return answer();
}
