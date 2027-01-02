/**
 * Fighter Heroes — the rules of a fight, as plain data with no Phaser and no Three.js. Two
 * fighters stand in a round arena (x and z are the floor, y is up) and `stepMatch` moves everything
 * on by one tick. A fight is the first to two rounds.
 *
 * Each move beats another: a punch or kick stops a carry, a parry stops a punch or kick, and a
 * carry picks up someone who is parrying, unless it is the Giant. A tail whack goes through a parry,
 * and the two share the damage. A special needs full energy, which comes from
 * landing hits and from parrying, never from being hit; it cannot be parried, but all of them can be dodged.
 *
 * Called by: ./FighterHeroesScene.ts, ./fightWorld.ts, ./fightAi.ts, ./fightFriend.ts
 * Tested by: ./fightRules.test.ts
 */

export const ELEMENT_IDS = ['fire', 'water', 'giant', 'earth', 'nebula'] as const;
/** The elements, then the ones to buy, cheapest first. */
export const FIGHTER_IDS = [...ELEMENT_IDS, 'zombie', 'dragon', 'kungfu', 'mouse', 'ghost', 'spartan', 'blackhole', 'mirror', 'copycat'] as const;
export type FighterId = (typeof FIGHTER_IDS)[number];
/** A special is named after its fighter. The Copycat has none of its own: it may use any of these. */
export type SpecialId = Exclude<FighterId, 'copycat'>;

/** How special a fighter is, from the plainest up. */
export type Rank = 'common' | 'uncommon' | 'rare' | 'legendary' | 'ultra';

export interface FighterSpec {
  readonly rank: Rank;
  readonly health: number;
  /** Multiplies the damage of punches, kicks and throws. */
  readonly power: number;
  /** Multiplies how fast they walk and how fast their punches, kicks and carries come out. */
  readonly speed: number;
  /** Multiplies how far their arms and legs reach. */
  readonly reach: number;
  /** What their special takes off if all of it lands. The Spartan's halves what there is, the Mouse's only holds them; the Mirror and the Copycat borrow. */
  readonly special: number;
  readonly jumps: boolean;
  /** Can suck the other fighter over to them. */
  readonly pulls?: boolean;
  /** Can trade places with the other fighter. */
  readonly swaps?: boolean;
  /** Punches with a spear: further and harder than a fist. */
  readonly spear?: boolean;
  /** Can spin round and whack with their tail. */
  readonly tails?: boolean;
}

/** Every rank above the elements is stronger than the one below it (see the tests). */
export const FIGHTERS: Record<FighterId, FighterSpec> = {
  fire: { rank: 'common', health: 100, power: 1.08, speed: 1.05, reach: 1, special: 26, jumps: false },
  water: { rank: 'common', health: 100, power: 1, speed: 1.08, reach: 1, special: 20, jumps: false },
  giant: { rank: 'common', health: 150, power: 1.2, speed: 0.86, reach: 1.2, special: 27, jumps: false },
  earth: { rank: 'common', health: 100, power: 1.1, speed: 0.96, reach: 1.05, special: 28, jumps: false },
  nebula: { rank: 'common', health: 100, power: 0.96, speed: 1.12, reach: 1.05, special: 25, jumps: false, pulls: true },
  zombie: { rank: 'uncommon', health: 125, power: 1.2, speed: 0.92, reach: 1.05, special: 30, jumps: false },
  dragon: { rank: 'uncommon', health: 120, power: 1.35, speed: 1.1, reach: 1.1, special: 36, jumps: false, tails: true },
  kungfu: { rank: 'rare', health: 110, power: 1.6, speed: 1.25, reach: 1.05, special: 46, jumps: true },
  mouse: { rank: 'rare', health: 80, power: 2.4, speed: 1.3, reach: 1.05, special: 0, jumps: true },
  ghost: { rank: 'legendary', health: 140, power: 1.9, speed: 1.4, reach: 1.1, special: 48, jumps: false },
  spartan: { rank: 'legendary', health: 200, power: 2.7, speed: 0.5, reach: 1, special: 50, jumps: false, spear: true },
  blackhole: { rank: 'ultra', health: 180, power: 2.8, speed: 1.4, reach: 1.25, special: 64, jumps: false, pulls: true },
  mirror: { rank: 'ultra', health: 160, power: 2.3, speed: 1.5, reach: 1.1, special: 0, jumps: false, swaps: true },
  copycat: { rank: 'ultra', health: 175, power: 2.7, speed: 1.35, reach: 1.1, special: 0, jumps: true, pulls: true, swaps: true, tails: true },
};

export const ACTIONS = ['punch', 'kick', 'carry', 'parry', 'special', 'jump', 'pull', 'swap', 'tail'] as const;
export type Action = (typeof ACTIONS)[number];

/** One fighter's controls for one tick: which way to walk (at most 1 long) and what was pressed. */
export interface Input {
  readonly x: number;
  readonly z: number;
  readonly press: readonly Action[];
  /** With a press of the special: which one, for a fighter who may choose. */
  readonly pick?: SpecialId;
}

/** Seconds from the press to when a move can land, to when it no longer can, and to its end. */
interface Move {
  readonly from: number;
  readonly to: number;
  readonly len: number;
  readonly reach: number;
  readonly damage: number;
}
export const MOVES: Record<'punch' | 'kick' | 'grab' | 'tail', Move> = {
  punch: { from: 0.1, to: 0.18, len: 0.32, reach: 1.8, damage: 6 },
  kick: { from: 0.22, to: 0.32, len: 0.56, reach: 2.15, damage: 10 },
  // The damage is done when the carried fighter is thrown and lands.
  grab: { from: 0.16, to: 0.28, len: 0.6, reach: 1.7, damage: 14 },
  // As hard as a kick, in less than half the time.
  tail: { from: 0.1, to: 0.2, len: 0.38, reach: 2.15, damage: 10 },
};
export const SPEAR: Move = { ...MOVES.punch, reach: 2.4, damage: 15 };

export const ARENA_R = 7;
export const FULL_ENERGY = 100;
export const WINS_NEEDED = 2;
export const READY_TIME = 1.8;
export const KO_TIME = 2.4;
/** A parry only stops what lands this soon after the press. */
export const PARRY_WINDOW = 0.32;
const PARRY_LEN = 0.5;
const PARRY_STAGGER = 0.8;
/** The longest anyone can be carried, and how many presses break them free. */
export const CARRY_TIME = 2.2;
export const BREAK_FREE = 8;
const WALK = 3.2;
const GRAVITY = 16;
const JUMP_SPEED = 6.2;
/** Above this height nothing on the ground can touch a fighter. */
const HIGH = 0.5;
/** A press made this long before a fighter is free to act still counts. */
const PRESS_KEEPS = 0.2;
/** This many hits in a row knock a fighter down, so nobody can be hit for ever without a chance. */
const COMBO_MAX = 4;
const COMBO_GAP = 0.7;
const DOWN_TIME = 0.9;
/** Untouchable for a moment after getting up. */
const SAFE_TIME = 0.5;
/** How close two fighters can stand, so that their big heads do not meet. */
const BODY = 1.3;
/** The black hole's pull: when it starts, how long it can last, and its speed, which nobody can outrun. */
const PULL_FROM = 0.2;
const PULL_LEN = 1.8;
const PULL_SPEED = 12;
/** The Mirror gives this share of every hurt back to whoever did it, and can trade places this often, in seconds. */
const GIVE_BACK = 0.1;
export const SWAP_WAIT = 20;
export const TAIL_WAIT = 5;
const BURN_TIME = 3;
const BURN_RATE = 3;

export const STATES = ['stand', 'punch', 'kick', 'grab', 'tail', 'parry', 'special', 'pull', 'carry', 'held', 'thrown', 'hurt', 'trapped', 'down', 'win'] as const;
export type State = (typeof STATES)[number];

export interface Fighter {
  readonly id: FighterId;
  /** The special they are using, or used last. */
  uses: SpecialId;
  /** The one asked for with the last press. */
  pick: SpecialId | null;
  hp: number;
  energy: number;
  x: number;
  y: number;
  z: number;
  /** Speed from being hit, thrown or jumping; walking is not in here. */
  vx: number;
  vy: number;
  vz: number;
  /** Which way they face, in radians: 0 looks along +z, a quarter turn along +x. */
  face: number;
  state: State;
  /** Seconds in this state, and how many it lasts (0: until something ends it). */
  t: number;
  len: number;
  /** Hits this move has landed, and which arm or leg the next one uses. */
  landed: number;
  side: 1 | -1;
  /** Metres walked, for the swing of the legs. */
  walked: number;
  want: Action | null;
  wantFor: number;
  combo: number;
  sinceHit: number;
  safe: number;
  burn: number;
  struggle: number;
  /** Seconds until they can trade places again, and whack with their tail again. */
  swapWait: number;
  tailWait: number;
}

/** A special that has left its fighter. `dx`, `dz` is the way it was sent. */
export interface Blast {
  readonly kind: Exclude<FighterId, 'kungfu' | 'ghost' | 'spartan' | 'mirror' | 'copycat'>;
  owner: 0 | 1;
  x: number;
  z: number;
  readonly dx: number;
  readonly dz: number;
  t: number;
  hits: number;
}

/** When each special leaves its fighter, how long the fighter is busy, and how long the blast lasts. */
export const SPECIALS: Record<SpecialId, { readonly cast: number; readonly len: number; readonly lasts: number }> = {
  fire: { cast: 0.3, len: 0.6, lasts: 1.3 },
  water: { cast: 0.35, len: 0.7, lasts: 1.2 },
  giant: { cast: 0.45, len: 0.9, lasts: 0.55 },
  earth: { cast: 0.25, len: 0.7, lasts: 1.2 },
  nebula: { cast: 0.3, len: 0.6, lasts: 2 },
  zombie: { cast: 0.4, len: 0.8, lasts: 3.2 },
  dragon: { cast: 0.35, len: 1.4, lasts: 1 },
  kungfu: { cast: 0.15, len: 1.3, lasts: 0 },
  // It lies open for as long as it then holds whoever steps in.
  mouse: { cast: 0.3, len: 0.6, lasts: 5 },
  ghost: { cast: 0.5, len: 1.3, lasts: 0 },
  spartan: { cast: 0.35, len: 1.1, lasts: 0 },
  blackhole: { cast: 0.3, len: 1.1, lasts: 0.85 },
  // Two Mirrors have nothing to borrow: all of it is a stance that turns a hit back on whoever threw it.
  mirror: { cast: 0, len: 1.5, lasts: 0 },
};
export const SPECIAL_IDS = Object.keys(SPECIALS) as SpecialId[];
/** Seconds between the ground cracking and the rocks coming up: the time to step away. */
export const EARTH_DELAY = 0.5;
export const RING_SPEED = 9;
export const HOLE_R = 1.7;
const HOLE_PULL = 2.2;
const HOLE_TICKS = 5;
/** The dragon's breath: how far it goes, how far to each side, and how often it hits. */
export const BREATH_LEN = 5.2;
const BREATH_WIDE = 1;
const BREATH_TICKS = 5;
/** The zombie's cloud: slower than anyone walks, so it can be outrun. */
export const CLOUD_R = 1.3;
const CLOUD_SPEED = 2.4;
const CLOUD_TICKS = 6;
/** The ghost's scare: how long after it turns up behind them, and how near they have to be. */
export const SCARE_DELAY = 0.45;
const SCARE_R = 1.8;
/** The black hole's collapse: how long it drags them in, how hard, and how far the burst goes. */
export const NOVA_DELAY = 0.6;
export const NOVA_R = 2.8;
const NOVA_PULL = 3.2;
/** The mouse trap: how long it takes to land, and how near to it is in it. */
export const TRAP_DELAY = 0.5;
export const TRAP_R = 1.1;
/** In place of anyone's power against a fighter in the trap: five seconds of full blows would always be the end. */
const TRAP_POWER = 0.5;
const RUSH_HITS = 6;
/** The Spartan's stab: one long step straight ahead, then how far the point reaches. */
const LUNGE_TIME = 0.25;
const LUNGE_SPEED = 9;
const STAB_R = 2.4;

export const PHASES = ['ready', 'fight', 'over', 'done'] as const;
export type Phase = (typeof PHASES)[number];

export interface Match {
  fighters: [Fighter, Fighter];
  blasts: Blast[];
  round: number;
  wins: [number, number];
  phase: Phase;
  /** Seconds in this phase. */
  t: number;
  /** Who won the round that is over; null while it is on, or when both fell at once. */
  winner: 0 | 1 | null;
}

export type FightEvent =
  | { readonly kind: 'fight' | 'round' | 'done' }
  /** `who` was hit, parried a hit, was picked up, could not be, broke free, or fell for good. */
  | { readonly kind: 'hit' | 'parry' | 'grab' | 'uncarried' | 'free' | 'ko'; readonly who: 0 | 1; readonly big?: boolean }
  /** `who` swung at something, used a special, has to say which special, jumped, began to suck the other one in, or traded places. */
  | { readonly kind: 'swing' | 'special' | 'choose' | 'jump' | 'pull' | 'swap'; readonly who: 0 | 1 };

/** Hands go right through a Ghost, a Spartan is too heavy to pick up, and so is a Giant for all but a Spartan. */
export const canCarry = (id: FighterId, foe: FighterId): boolean => foe !== 'ghost' && foe !== 'spartan' && (foe !== 'giant' || id === 'spartan');

/** Whose special a fighter has: their own, or for the Mirror the other fighter's. Null is any they like. */
export function specialOf(id: FighterId, foe: FighterId): SpecialId | null {
  const whose = id === 'mirror' ? foe : id;
  return whose === 'copycat' ? null : whose;
}

/** Energy, and the wait for a swap, are kept from round to round; everything else starts afresh. */
function makeFighter(id: FighterId, side: 1 | -1, foe: FighterId, last?: Fighter): Fighter {
  return {
    id,
    uses: specialOf(id, foe) ?? 'fire',
    pick: null,
    hp: FIGHTERS[id].health,
    energy: last?.energy ?? 0,
    x: side * 1.8,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    face: (-side * Math.PI) / 2,
    state: 'stand',
    t: 0,
    len: 0,
    landed: 0,
    side: 1,
    walked: 0,
    want: null,
    wantFor: 0,
    combo: 0,
    sinceHit: 0,
    safe: 0,
    burn: 0,
    struggle: 0,
    swapWait: last?.swapWait ?? 0,
    tailWait: 0,
  };
}

export function createMatch(left: FighterId, right: FighterId): Match {
  return {
    fighters: [makeFighter(left, -1, right), makeFighter(right, 1, left)],
    blasts: [],
    round: 1,
    wins: [0, 0],
    phase: 'ready',
    t: 0,
    winner: null,
  };
}

const other = (i: 0 | 1): 0 | 1 => (i === 0 ? 1 : 0);
export const gap = (a: Fighter, b: Fighter): number => Math.hypot(b.x - a.x, b.z - a.z);

function enter(f: Fighter, state: State, len = 0): void {
  f.state = state;
  f.t = 0;
  f.len = len;
  f.landed = 0;
}

/** A ghost is nowhere at all from the start of its special until it turns up behind the other one. */
export const vanished = (f: Fighter): boolean => f.uses === 'ghost' && f.state === 'special' && f.t < SPECIALS.ghost.cast;

/** Can anything hit them just now? */
function open(f: Fighter): boolean {
  return f.safe <= 0 && !vanished(f) && f.y <= HIGH && f.state !== 'held' && f.state !== 'thrown' && f.state !== 'down';
}

/** The blow they are in the middle of, if any. */
function moveOf(f: Fighter): Move | undefined {
  if (f.state === 'punch' && FIGHTERS[f.id].spear) return SPEAR;
  return (MOVES as Partial<Record<State, Move>>)[f.state];
}

/** A carrier lets go: the carried fighter stands up beside them. */
function release(held: Fighter): void {
  if (held.state === 'held') enter(held, 'stand');
}

interface Blow {
  readonly damage: number;
  readonly stun?: number;
  readonly push?: number;
  /** Knocks them off their feet. */
  readonly floor?: boolean;
  /** Part of one long attack, so it does not count towards being knocked down. */
  readonly flurry?: boolean;
}

/**
 * Takes health off a fighter. By itself this hurts without knocking anyone about: burning, the
 * black hole and the zombie's cloud. The Mirror gives some of it back.
 */
function wound(m: Match, who: 0 | 1, damage: number): void {
  const f = m.fighters[who];
  const foe = m.fighters[other(who)];
  const back = f.id === 'mirror' ? damage * GIVE_BACK : 0;
  f.hp = Math.max(0, f.hp - (damage - back));
  foe.hp = Math.max(0, foe.hp - back);
}

function strike(m: Match, by: 0 | 1, blow: Blow, events: FightEvent[]): void {
  const from = m.fighters[by];
  const to = m.fighters[other(by)];
  wound(m, other(by), blow.damage);
  events.push({ kind: 'hit', who: other(by), big: blow.floor ?? false });
  // No blow gets them out of the trap, and none fills the bar: the next trap would be ready at once.
  if (to.state === 'trapped') return;
  from.energy = Math.min(FULL_ENERGY, from.energy + blow.damage * 1.4);
  // Nothing interrupts a special once it has begun.
  if (to.state === 'special') return;
  if (to.state === 'carry') release(from);
  if (!blow.flurry) to.combo++;
  to.sinceHit = 0;
  const away = Math.max(0.001, gap(from, to));
  const push = blow.push ?? 0;
  to.vx = ((to.x - from.x) / away) * push;
  to.vz = ((to.z - from.z) / away) * push;
  if (blow.floor || to.combo >= COMBO_MAX) {
    to.combo = 0;
    enter(to, 'down', DOWN_TIME);
  } else {
    enter(to, 'hurt', blow.stun ?? 0.3);
  }
}

const facing = (f: Fighter): { x: number; z: number } => ({ x: Math.sin(f.face), z: Math.cos(f.face) });

/** Is the other fighter in front and near enough for this move? */
function inReach(f: Fighter, foe: Fighter, reach: number): boolean {
  const d = gap(f, foe);
  if (d > reach * FIGHTERS[f.id].reach) return false;
  const ahead = facing(f);
  return d < 0.3 || ((foe.x - f.x) * ahead.x + (foe.z - f.z) * ahead.z) / d > 0.6;
}

function throwFoe(f: Fighter, foe: Fighter): void {
  const ahead = facing(f);
  enter(foe, 'thrown');
  foe.y = 1.4;
  foe.vx = ahead.x * 6.5;
  foe.vz = ahead.z * 6.5;
  foe.vy = 2.6;
  // The throw is the end of the grab: it holds its pose for a moment and cannot catch anyone again.
  enter(f, 'grab', 0.3);
  f.landed = 1;
}

/**
 * Trades places, and with them whatever each was in the middle of: the one being carried carries
 * (even someone they could never pick up), the one about to be punched punches, and a blast on its way belongs to whoever swapped.
 */
function swap(m: Match, i: 0 | 1, events: FightEvent[]): void {
  const f = m.fighters[i];
  const foe = m.fighters[other(i)];
  f.swapWait = SWAP_WAIT;
  for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'face', 't', 'len', 'landed', 'combo', 'sinceHit', 'safe'] as const) {
    [f[key], foe[key]] = [foe[key], f[key]];
  }
  [f.state, foe.state] = [foe.state, f.state];
  [f.side, foe.side] = [foe.side, f.side];
  [f.uses, foe.uses] = [foe.uses, f.uses];
  // The same moment of a blow comes sooner for a quick fighter than for a slow one.
  const quicker = FIGHTERS[f.id].speed / FIGHTERS[foe.id].speed;
  for (const [it, by] of [[f, quicker], [foe, 1 / quicker]] as const) {
    if (!moveOf(it)) continue;
    it.t /= by;
    it.len /= by;
  }
  f.struggle = foe.struggle = 0;
  f.want = foe.want = null;
  for (const b of m.blasts) b.owner = i;
  events.push({ kind: 'swap', who: i });
}

/** Start whatever they last asked for, if they are free to. */
function act(m: Match, i: 0 | 1, events: FightEvent[]): void {
  const f = m.fighters[i];
  const foe = m.fighters[other(i)];
  const want = f.want;
  if (!want) return;
  if (f.state === 'carry') {
    if (want === 'carry' || want === 'punch' || want === 'kick') throwFoe(f, foe);
    f.want = null;
    return;
  }
  if (f.state !== 'stand') return;
  const { speed, jumps, pulls, tails } = FIGHTERS[f.id];
  const grounded = f.y <= 0;
  if (want === 'punch' || want === 'kick' || (want === 'carry' && grounded)) {
    const move = want === 'carry' ? 'grab' : want;
    enter(f, move, MOVES[move].len / speed);
    f.side = f.side === 1 ? -1 : 1;
    events.push({ kind: 'swing', who: i });
  } else if (want === 'parry' && grounded) {
    enter(f, 'parry', PARRY_LEN);
  } else if (want === 'special' && grounded && f.energy >= FULL_ENERGY) {
    const uses = specialOf(f.id, foe.id) ?? f.pick;
    if (uses) {
      f.energy = 0;
      f.uses = uses;
      enter(f, 'special', SPECIALS[uses].len);
    }
    events.push({ kind: uses ? 'special' : 'choose', who: i });
  } else if (want === 'jump' && grounded && jumps) {
    f.vy = JUMP_SPEED;
    f.y = 0.001;
    events.push({ kind: 'jump', who: i });
  } else if (want === 'pull' && grounded && pulls) {
    enter(f, 'pull', PULL_LEN);
    events.push({ kind: 'pull', who: i });
  } else if (want === 'tail' && grounded && tails && f.tailWait <= 0) {
    f.tailWait = TAIL_WAIT;
    enter(f, 'tail', MOVES.tail.len / speed);
    events.push({ kind: 'swing', who: i });
  }
  f.want = null;
}

/** Land a punch, kick, tail or carry whose moment has come. */
function swing(m: Match, i: 0 | 1, events: FightEvent[]): void {
  const f = m.fighters[i];
  const foe = m.fighters[other(i)];
  const move = moveOf(f);
  if (!move) return;
  const { speed } = FIGHTERS[f.id];
  const power = foe.state === 'trapped' ? TRAP_POWER : FIGHTERS[f.id].power;
  const at = f.t * speed;
  if (f.landed > 0 || at < move.from || at > move.to || !open(foe) || !inReach(f, foe, move.reach)) return;
  if (f.state === 'grab') {
    // Nobody can be picked up in the air, mid-special, out of a trap or while still reeling from a hit.
    if (foe.y > 0 || foe.state === 'special' || foe.state === 'trapped' || foe.state === 'hurt') return;
    f.landed = 1;
    if (!canCarry(f.id, foe.id)) {
      events.push({ kind: 'uncarried', who: other(i) });
      return;
    }
    enter(f, 'carry', CARRY_TIME);
    enter(foe, 'held');
    foe.struggle = 0;
    foe.want = null;
    foe.vx = foe.vz = 0;
    events.push({ kind: 'grab', who: other(i) });
    return;
  }
  const parried = foe.state === 'parry' && foe.t <= PARRY_WINDOW;
  if (f.state === 'tail' && parried) {
    // No parry stops a tail: each of them takes half.
    f.landed = 1;
    const half = (move.damage * power) / 2;
    wound(m, i, half);
    strike(m, i, { damage: half, stun: 0.6, push: 3 }, events);
    events.push({ kind: 'hit', who: i });
    return;
  }
  if (parried) {
    enter(foe, 'stand');
    foe.energy = Math.min(FULL_ENERGY, foe.energy + 20);
    enter(f, 'hurt', PARRY_STAGGER);
    events.push({ kind: 'parry', who: other(i) });
    return;
  }
  if (foe.state === 'special' && foe.uses === 'mirror') {
    // Like a parry, but the one who threw it takes exactly double.
    enter(foe, 'stand');
    enter(f, 'hurt', PARRY_STAGGER);
    f.hp = Math.max(0, f.hp - move.damage * power * 2);
    events.push({ kind: 'parry', who: other(i) }, { kind: 'hit', who: i, big: true });
    return;
  }
  f.landed = 1;
  const [stun, push] = f.state === 'tail' ? [0.6, 3] : f.state === 'kick' ? [0.42, 5] : [0.3, 2.2];
  strike(m, i, { damage: move.damage * power, stun, push }, events);
}

/** Slides someone towards a place, unless a trap has them. */
function drag(f: Fighter, to: { readonly x: number; readonly z: number }, speed: number, dt: number): void {
  const dx = f.x - to.x;
  const dz = f.z - to.z;
  const d = Math.hypot(dx, dz);
  if (d <= 0.2 || f.state === 'trapped') return;
  f.x -= (dx / d) * speed * dt;
  f.z -= (dz / d) * speed * dt;
}

/** Sucks the other fighter in until they stand face to face. It hurts nobody; a jump or a hit gets out of it. */
function pull(m: Match, i: 0 | 1, dt: number): void {
  const f = m.fighters[i];
  const foe = m.fighters[other(i)];
  if (f.state !== 'pull' || f.t < PULL_FROM) return;
  if (open(foe)) drag(foe, f, PULL_SPEED, dt);
  if (gap(f, foe) <= BODY + 0.1) enter(f, 'stand');
}

/** What the Spartan's stab takes off: half of a whole number of health, the half left rounded up. */
const halfOf = (hp: number): number => Math.max(0, hp - Math.ceil(Math.ceil(hp) / 2));

/** The special leaves its fighter, or, for Kung-Fu, the ghost and the Spartan, carries them to the other one. */
function special(m: Match, i: 0 | 1, dt: number, events: FightEvent[]): void {
  const f = m.fighters[i];
  const foe = m.fighters[other(i)];
  const { cast, len } = SPECIALS[f.uses];
  if (f.state !== 'special' || f.t < cast || f.uses === 'mirror') return;
  const ahead = facing(f);
  if (f.uses === 'ghost') {
    if (f.landed === 0) {
      f.landed = 1;
      // Behind them, or in front when their back is to the edge.
      const look = facing(foe);
      const room = Math.hypot(foe.x - look.x * BODY, foe.z - look.z * BODY) <= ARENA_R;
      const side = room ? -BODY : BODY;
      f.x = foe.x + look.x * side;
      f.z = foe.z + look.z * side;
      f.face = room ? foe.face : foe.face + Math.PI;
    } else if (f.landed === 1 && f.t >= cast + SCARE_DELAY) {
      f.landed = 2;
      if (open(foe) && gap(f, foe) < SCARE_R) strike(m, i, { damage: FIGHTERS.ghost.special, push: 8, floor: true }, events);
    }
    return;
  }
  if (f.uses === 'spartan') {
    if (f.landed > 0) return;
    if (f.t < cast + LUNGE_TIME) {
      // Straight ahead, so a step aside is a step out of it.
      if (gap(f, foe) <= BODY) return;
      f.x += ahead.x * LUNGE_SPEED * dt;
      f.z += ahead.z * LUNGE_SPEED * dt;
      return;
    }
    f.landed = 1;
    if (!open(foe) || !inReach(f, foe, STAB_R)) return;
    strike(m, i, { damage: halfOf(foe.hp), push: 3, floor: true }, events);
    // Half of a big fighter's health would fill the bar again at once.
    f.energy = 0;
    return;
  }
  if (f.uses !== 'kungfu') {
    if (f.landed > 0) return;
    f.landed = 1;
    const atFoe = f.uses === 'earth' || f.uses === 'nebula' || f.uses === 'mouse';
    m.blasts.push({ kind: f.uses, owner: i, x: atFoe ? foe.x : f.x, z: atFoe ? foe.z : f.z, dx: ahead.x, dz: ahead.z, t: 0, hits: 0 });
    return;
  }
  // A dash, then a flurry: the last blow floors them.
  const d = gap(f, foe);
  if (d > BODY) {
    const move = Math.min(d - BODY, 12 * dt);
    f.x += ((foe.x - f.x) / d) * move;
    f.z += ((foe.z - f.z) / d) * move;
  }
  f.face = Math.atan2(foe.x - f.x, foe.z - f.z);
  const due = Math.floor(((f.t - cast) / (len - cast)) * (RUSH_HITS + 2));
  if (f.landed < RUSH_HITS && due > f.landed && d < 2.1 && open(foe)) {
    f.landed++;
    f.side = f.side === 1 ? -1 : 1;
    const last = f.landed === RUSH_HITS;
    const each = FIGHTERS.kungfu.special / (RUSH_HITS + 2);
    strike(m, i, { damage: last ? each * 3 : each, stun: 0.45, push: last ? 7 : 0.5, floor: last, flurry: true }, events);
  }
}

function stepBlast(m: Match, b: Blast, dt: number, events: FightEvent[]): void {
  const owner = m.fighters[b.owner];
  const foe = m.fighters[other(b.owner)];
  const damage = FIGHTERS[b.kind].special;
  b.t += dt;
  const fly = (speed: number): void => {
    b.x += b.dx * speed * dt;
    b.z += b.dz * speed * dt;
  };
  const dx = foe.x - b.x;
  const dz = foe.z - b.z;
  const d = Math.hypot(dx, dz);
  const can = b.hits === 0 && open(foe);
  /** One of `ticks` even beats of a blast that hurts bit by bit; a beat they were out of is gone. */
  const beat = (ticks: number): boolean => {
    const every = SPECIALS[b.kind].lasts / (ticks + 1);
    return b.hits < ticks && Math.floor(b.t / every) > Math.floor((b.t - dt) / every);
  };
  if (b.kind === 'fire') {
    fly(11);
    if (can && d < 0.95) {
      b.hits = 1;
      foe.burn = BURN_TIME;
      strike(m, b.owner, { damage: damage - BURN_TIME * BURN_RATE, stun: 0.5, push: 4 }, events);
      b.t = SPECIALS.fire.lasts;
    }
  } else if (b.kind === 'water') {
    fly(8);
    const along = Math.abs(dx * b.dx + dz * b.dz);
    const across = Math.abs(dx * b.dz - dz * b.dx);
    if (can && along < 0.7 && across < 1.9) {
      b.hits = 1;
      strike(m, b.owner, { damage, push: 10, floor: true }, events);
      owner.hp = Math.min(FIGHTERS[owner.id].health, owner.hp + 10);
    }
  } else if (b.kind === 'giant') {
    if (can && Math.abs(d - b.t * RING_SPEED) < 0.7) {
      b.hits = 1;
      strike(m, b.owner, { damage, push: 5, floor: true }, events);
    }
  } else if (b.kind === 'earth') {
    if (can && d < 1.3 && b.t > EARTH_DELAY && b.t < EARTH_DELAY + 0.2) {
      b.hits = 1;
      strike(m, b.owner, { damage, push: 2, floor: true }, events);
    }
  } else if (b.kind === 'mouse') {
    // It lies where it landed until they step in, and then holds them: nothing stops a special, so not in the middle of one.
    if (b.hits > 0) {
      b.x = foe.x;
      b.z = foe.z;
    } else if (can && b.t > TRAP_DELAY && d < TRAP_R && foe.state !== 'special') {
      if (foe.state === 'carry') release(owner);
      enter(foe, 'trapped', SPECIALS.mouse.lasts);
      b.hits = 1;
      b.t = 0;
      events.push({ kind: 'hit', who: other(b.owner), big: true });
    }
  } else if (b.kind === 'blackhole') {
    // It drags them in from anywhere, then bursts: whoever walks away in time is out of it.
    if (b.t < NOVA_DELAY) {
      if (open(foe)) drag(foe, b, NOVA_PULL, dt);
    } else if (can && b.t < NOVA_DELAY + 0.2 && d < NOVA_R) {
      b.hits = 1;
      strike(m, b.owner, { damage, push: 12, floor: true }, events);
    }
  } else if (b.kind === 'dragon') {
    // The flame goes where the dragon faced when it began, so a step aside is a step out of it.
    const along = dx * b.dx + dz * b.dz;
    const across = Math.abs(dx * b.dz - dz * b.dx);
    if (open(foe) && along > 0 && along < BREATH_LEN && across < BREATH_WIDE && beat(BREATH_TICKS)) {
      b.hits++;
      strike(m, b.owner, { damage: damage / BREATH_TICKS, stun: 0.3, push: 1.2, floor: b.hits === BREATH_TICKS, flurry: true }, events);
    }
  } else if (b.kind === 'zombie') {
    // The cloud creeps after them, and half of what it takes goes to the zombie.
    const step = Math.min(d, CLOUD_SPEED * dt) / Math.max(d, 0.001);
    b.x += dx * step;
    b.z += dz * step;
    if (open(foe) && d < CLOUD_R && beat(CLOUD_TICKS)) {
      b.hits++;
      wound(m, other(b.owner), damage / CLOUD_TICKS);
      owner.hp = Math.min(FIGHTERS[owner.id].health, owner.hp + damage / CLOUD_TICKS / 2);
      events.push({ kind: 'hit', who: other(b.owner) });
    }
  } else {
    // Nebula's little black hole drags them in and wears them down while they are near it.
    if (!open(foe)) return;
    if (d < 5) drag(foe, b, HOLE_PULL, dt);
    if (d < HOLE_R && beat(HOLE_TICKS)) {
      b.hits++;
      wound(m, other(b.owner), damage / HOLE_TICKS);
      events.push({ kind: 'hit', who: other(b.owner) });
    }
  }
}

function moveFighter(m: Match, i: 0 | 1, input: Input, dt: number, events: FightEvent[]): void {
  const f = m.fighters[i];
  const foe = m.fighters[other(i)];
  const { speed } = FIGHTERS[f.id];
  const long = Math.max(1, Math.hypot(input.x, input.z));
  const walk = f.state === 'stand' ? WALK * speed : f.state === 'carry' ? WALK * speed * 0.6 : 0;
  const stepX = (input.x / long) * walk * dt;
  const stepZ = (input.z / long) * walk * dt;
  f.x += stepX + f.vx * dt;
  f.z += stepZ + f.vz * dt;
  f.walked += Math.hypot(stepX, stepZ);

  if (f.state === 'stand' || f.state === 'parry' || f.state === 'pull') f.face = Math.atan2(foe.x - f.x, foe.z - f.z);
  else if (f.state === 'carry' && (stepX || stepZ)) f.face = Math.atan2(stepX, stepZ);
  // A little step into a blow or a carry closes the last of the gap.
  if (moveOf(f) && f.landed === 0 && gap(f, foe) > BODY + 0.2) {
    const ahead = facing(f);
    f.x += ahead.x * 1.6 * dt;
    f.z += ahead.z * 1.6 * dt;
  }

  if (f.state === 'held') {
    f.x = foe.x;
    f.z = foe.z;
  } else if (f.y > 0) {
    f.vy -= GRAVITY * dt;
    f.y += f.vy * dt;
    if (f.y <= 0) {
      f.y = f.vy = 0;
      if (f.state === 'thrown') {
        enter(f, 'stand');
        strike(m, other(i), { damage: MOVES.grab.damage * FIGHTERS[foe.id].power, push: 3, floor: true }, events);
      }
    }
  }
  if (f.state !== 'thrown') {
    f.vx *= Math.exp(-6 * dt);
    f.vz *= Math.exp(-6 * dt);
  }

  const out = Math.hypot(f.x, f.z);
  if (out > ARENA_R) {
    f.x *= ARENA_R / out;
    f.z *= ARENA_R / out;
  }
}

/** Two fighters on the ground cannot stand in the same place. */
function keepApart(m: Match): void {
  const [a, b] = m.fighters;
  if (a.state === 'held' || b.state === 'held' || a.y > HIGH || b.y > HIGH) return;
  const d = gap(a, b);
  if (d >= BODY) return;
  const [nx, nz] = d > 0.001 ? [(b.x - a.x) / d, (b.z - a.z) / d] : [1, 0];
  const each = (BODY - d) / 2;
  a.x -= nx * each;
  a.z -= nz * each;
  b.x += nx * each;
  b.z += nz * each;
}

function endRound(m: Match, events: FightEvent[]): void {
  const [a, b] = m.fighters;
  if (a.hp > 0 && b.hp > 0) return;
  m.phase = 'over';
  m.t = 0;
  m.winner = a.hp > 0 ? 0 : b.hp > 0 ? 1 : null;
  if (m.winner !== null) m.wins[m.winner]++;
  m.blasts = [];
  for (const i of [0, 1] as const) {
    const f = m.fighters[i];
    f.want = null;
    f.burn = 0;
    if (f.hp > 0) {
      enter(f, 'win');
    } else {
      if (f.state !== 'down') enter(f, 'down');
      f.len = 0;
      events.push({ kind: 'ko', who: i });
    }
  }
}

/** Move the fight on by `dt` seconds. */
export function stepMatch(m: Match, inputs: readonly [Input, Input], dt: number): FightEvent[] {
  const events: FightEvent[] = [];
  m.t += dt;
  for (const f of m.fighters) {
    f.t += dt;
    f.sinceHit += dt;
    f.safe = Math.max(0, f.safe - dt);
    f.swapWait = Math.max(0, f.swapWait - dt);
    f.tailWait = Math.max(0, f.tailWait - dt);
    if (f.sinceHit > COMBO_GAP) f.combo = 0;
  }

  if (m.phase === 'ready') {
    if (m.t >= READY_TIME) {
      m.phase = 'fight';
      m.t = 0;
      events.push({ kind: 'fight' });
    }
    return events;
  }
  const still: Input = { x: 0, z: 0, press: [] };
  if (m.phase !== 'fight') {
    for (const i of [0, 1] as const) moveFighter(m, i, still, dt, events);
    if (m.phase === 'over' && m.t >= KO_TIME) {
      m.t = 0;
      if (Math.max(...m.wins) >= WINS_NEEDED) {
        m.phase = 'done';
        events.push({ kind: 'done' });
      } else {
        const [a, b] = m.fighters;
        m.fighters = [makeFighter(a.id, -1, b.id, a), makeFighter(b.id, 1, a.id, b)];
        m.round++;
        m.phase = 'ready';
        m.winner = null;
        events.push({ kind: 'round' });
      }
    }
    return events;
  }

  for (const i of [0, 1] as const) {
    const f = m.fighters[i];
    // Works whatever they are doing, and comes before everything else.
    if (inputs[i].press.includes('swap') && FIGHTERS[f.id].swaps && f.swapWait <= 0) swap(m, i, events);
  }
  for (const i of [0, 1] as const) {
    const f = m.fighters[i];
    const carrier = m.fighters[other(i)];
    if (f.len > 0 && f.t >= f.len) {
      if (f.state === 'carry') {
        throwFoe(f, carrier);
      } else {
        // Out of the trap as off the floor: no blow may be waiting for them.
        if (f.state === 'down' || f.state === 'trapped') f.safe = SAFE_TIME;
        enter(f, 'stand');
      }
    }
    if (f.state === 'held') {
      // Any press at all is a struggle.
      f.struggle += inputs[i].press.length;
      if (f.struggle >= BREAK_FREE) {
        release(f);
        f.safe = SAFE_TIME;
        enter(carrier, 'hurt', 0.5);
        events.push({ kind: 'free', who: i });
      }
      continue;
    }
    f.wantFor -= dt;
    if (f.wantFor <= 0) f.want = null;
    if (inputs[i].press.length > 0) {
      f.want = inputs[i].press[inputs[i].press.length - 1];
      f.wantFor = PRESS_KEEPS;
      f.pick = inputs[i].pick ?? null;
    }
  }
  for (const i of [0, 1] as const) act(m, i, events);
  for (const i of [0, 1] as const) moveFighter(m, i, inputs[i], dt, events);
  for (const i of [0, 1] as const) {
    const f = m.fighters[i];
    swing(m, i, events);
    special(m, i, dt, events);
    pull(m, i, dt);
    if (f.burn > 0) {
      f.burn = Math.max(0, f.burn - dt);
      wound(m, i, BURN_RATE * dt);
    }
  }
  for (const b of m.blasts) stepBlast(m, b, dt, events);
  m.blasts = m.blasts.filter((b) => b.t < SPECIALS[b.kind].lasts);
  keepApart(m);
  endRound(m, events);
  return events;
}

// ---------------------------------------------------------------- points

export const LEVEL_IDS = ['easy', 'medium', 'hard'] as const;
export type LevelId = (typeof LEVEL_IDS)[number];

/** What a win is worth. Losing still earns a little, so everyone can buy them all in the end. */
export const WIN_POINTS: Record<LevelId, number> = { easy: 100, medium: 150, hard: 200 };
export const LOSS_POINTS = 25;
/** What a fighter costs in points; the ones not here are free. */
const PRICES: Partial<Record<FighterId, number>> = { zombie: 8000, dragon: 9000, kungfu: 10000, mouse: 10000, ghost: 12000, spartan: 12000, blackhole: 15000, mirror: 15000, copycat: 15000 };
export const priceOf = (id: FighterId): number => PRICES[id] ?? 0;

export interface Progress {
  /** Points won and not yet spent. */
  readonly points: number;
  /** Fighters bought. The free ones are not listed. */
  readonly bought: readonly FighterId[];
}

export const owns = (progress: Progress, id: FighterId): boolean => priceOf(id) === 0 || progress.bought.includes(id);

/** Pays for a fighter. Nothing changes if they are already owned or cost more than there is. */
export function buy(progress: Progress, id: FighterId): Progress {
  if (owns(progress, id) || progress.points < priceOf(id)) return progress;
  return { points: progress.points - priceOf(id), bought: [...progress.bought, id] };
}

/** Someone else to fight: any other fighter the player owns, so never one still locked. */
export function pickFoe(me: FighterId, progress: Progress, rng: () => number): FighterId {
  const foes = FIGHTER_IDS.filter((id) => id !== me && owns(progress, id));
  return foes[Math.floor(rng() * foes.length)];
}
