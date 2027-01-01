/**
 * Blob Evolution — the rules of Speed Chase (no Three.js, no Phaser).
 * A massive devil blob hunts a handful of equal blobs. It is far too fast to outrun, so they
 * hide. When it roars, some of the arena's hiding spots open: each takes one blob and there are
 * never enough. They close when it stops, which it does once it has eaten its fill or tired.
 * It eats only while it hunts. The last blob standing wins.
 *
 * The simulation runs in fixed steps with an injected random source, so it plays the same at
 * any frame rate.
 *
 * Called by: src/games/blob-evolution/blobSpeedChase.ts
 * Tested by: blobChaseRules.test.ts
 */
import { ARENA, type MovingBody, approach, stepBot, stepPlayer, wanderTarget } from './blobRules';

export type Random = () => number;

/** The chase is played on the small night arena. */
export const CHASE_ARENA = ARENA;
export const CHASE_RIVALS = 11;
/** Everyone the devil hunts is the same size and speed, so only wits count. */
export const CHASE_BLOB_RADIUS = 0.65;
export const CHASE_BLOB_SPEED = 4.6;

export const DEVIL_RADIUS = 3.4;
/** Its top speed on the first hunt, in units per second. */
export const DEVIL_SPEED = 12.5;
const DEVIL_SPEED_PER_HUNT = 0.45;
const DEVIL_SPEED_MAX = DEVIL_SPEED * 1.4;
/** How quickly its velocity swings round (per second): slowly enough that a sharp turn throws it wide. */
const DEVIL_STEER = 2.6;
const DEVIL_BRAKE = 7;
/** The head start before the first roar. */
export const DEVIL_FIRST_REST_SECONDS = 4.5;
const DEVIL_REST_SECONDS = 4;
const DEVIL_REST_PER_HUNT = 0.3;
const DEVIL_REST_MIN = 1.6;
/** The warning before each hunt. */
export const DEVIL_ROAR_SECONDS = 3;
export const DEVIL_HUNT_SECONDS = 7;
export const DEVIL_CHOMP_SECONDS = 0.9;
/** Once it has eaten this many in one hunt, it stops to digest. */
export const DEVIL_FILL = 2;
/** Share of a blob's radius that counts when the devil touches it. */
export const DEVIL_CONTACT = 0.5;
/** Seconds it sticks with a blob before looking for a nearer one. */
const DEVIL_COMMIT_SECONDS = 1.2;
/** It aims this many seconds ahead of the blob it is after. */
const DEVIL_LEAD_SECONDS = 0.2;
const DEVIL_PROWL_SHARE = 0.4;

/** The devil lands north of the middle; the player starts south of it. */
export const DEVIL_START = { x: 0, z: -18 } as const;
export const PLAYER_START = { x: 0, z: 9 } as const;

/** Hiding spots stand in the same places all game. */
export const HIDEOUT_COUNT = 14;
export const HIDEOUT_RADIUS = 1.7;
/** The least distance between two spots, centre to centre. */
export const HIDEOUT_GAP = 8;
const HIDEOUT_MAX_OPEN = 10;
const HIDEOUT_WALL_MARGIN = 9;
/** Spots this close to the devil stay shut: no blob could get in. */
const HIDEOUT_SHUT_NEAR_DEVIL = DEVIL_RADIUS + HIDEOUT_RADIUS + 1;

/** A rival's reaction to a roar: MIN + random × SPREAD seconds. */
const REACTION_MIN = 0.5;
const REACTION_SPREAD = 1.4;
/** While the devil rests, a rival hangs about this close to a spot of its choosing. */
const LURK_DISTANCE = HIDEOUT_RADIUS + 1.5;
/** A rival with nowhere to hide gets out of the way of the path the devil covers in this long. */
const DODGE_LEAD_SECONDS = 0.6;

const STEP = 1 / 120;
const EPSILON = 1e-9;

export interface ChaseBlob extends MovingBody {
  /** 0 is the player. */
  id: number;
  speed: number;
  tx: number;
  tz: number;
  alive: boolean;
  /** Heading in radians, so the blob faces where it is going. */
  facing: number;
  /** The spot it is hiding in. The devil cannot see it there. */
  hideout: Hideout | null;
  /** Rivals: seconds they take to react to a roar, and what is left of that this time. */
  reaction: number;
  waiting: number;
  /** Rivals: the spot they hang about while the devil rests. */
  perch: number;
  /** Rivals: seconds until they next pick somewhere to wander. */
  think: number;
}

export interface Hideout {
  id: number;
  x: number;
  z: number;
  radius: number;
  /** Only an open spot hides anyone. */
  open: boolean;
  owner: ChaseBlob | null;
  /** Seconds since it last opened or closed, for how it moves. */
  since: number;
}

export type DevilPhase = 'rest' | 'roar' | 'hunt' | 'chomp';

export interface Devil {
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  phase: DevilPhase;
  /** Seconds left of the rest, the roar or the hunt. A chomp does not use up the hunt. */
  timeLeft: number;
  chompLeft: number;
  /** Hunts finished: each leaves it angrier. */
  hunts: number;
  /** Blobs eaten in this hunt. */
  eaten: number;
  target: ChaseBlob | null;
  commit: number;
  /** Where it is heading when it can see nobody. */
  prowlX: number;
  prowlZ: number;
}

export type ChaseEvent = { type: 'rest' | 'roar' | 'hunt' } | { type: 'hid' | 'caught'; blob: ChaseBlob };

export interface ChaseState {
  /** The player first, then the rivals. */
  blobs: ChaseBlob[];
  hideouts: Hideout[];
  devil: Devil;
  /** Play time handed in that has not filled a whole fixed step yet. */
  carry: number;
  /** Null while the chase is on. `place` is where the player finished: 1 is the last standing. */
  outcome: { won: boolean; place: number } | null;
}

/** How many spots open for `alive` blobs: always too few. */
export function openCount(alive: number): number {
  return Math.max(1, Math.min(HIDEOUT_MAX_OPEN, alive - 2));
}

/** The devil's top speed after `hunts` hunts. */
export function devilTopSpeed(hunts: number): number {
  return Math.min(DEVIL_SPEED_MAX, DEVIL_SPEED + hunts * DEVIL_SPEED_PER_HUNT);
}

/** How long it catches its breath after `hunts` hunts. */
export function devilRestSeconds(hunts: number): number {
  return Math.max(DEVIL_REST_MIN, DEVIL_REST_SECONDS - hunts * DEVIL_REST_PER_HUNT);
}

export function aliveCount(state: ChaseState): number {
  let alive = 0;
  for (let i = 0; i < state.blobs.length; i++) if (state.blobs[i].alive) alive++;
  return alive;
}

export function addHideout(state: ChaseState, x: number, z: number, open: boolean): Hideout {
  // A new spot has not moved yet, so it shows as fully shut or fully open.
  const hideout: Hideout = { id: state.hideouts.length + 1, x, z, radius: HIDEOUT_RADIUS, open, owner: null, since: Infinity };
  state.hideouts.push(hideout);
  return hideout;
}

/**
 * Stand the arena's spots: each in the roomiest of a batch of random places, so they spread
 * out. None sits where the devil lands or where the player starts.
 */
function placeHideouts(state: ChaseState, random: Random): void {
  const reach = CHASE_ARENA - HIDEOUT_WALL_MARGIN;
  for (let tries = 0; tries < HIDEOUT_COUNT * 6 && state.hideouts.length < HIDEOUT_COUNT; tries++) {
    let bestX = 0;
    let bestZ = 0;
    let bestRoom = -1;
    for (let candidate = 0; candidate < 24; candidate++) {
      const x = (random() * 2 - 1) * reach;
      const z = (random() * 2 - 1) * reach;
      if (Math.hypot(x - DEVIL_START.x, z - DEVIL_START.z) < DEVIL_RADIUS + 4) continue;
      if (Math.hypot(x - PLAYER_START.x, z - PLAYER_START.z) < HIDEOUT_RADIUS + 3) continue;
      let room = Infinity;
      for (const other of state.hideouts) room = Math.min(room, Math.hypot(x - other.x, z - other.z));
      if (room < HIDEOUT_GAP || room <= bestRoom) continue;
      bestX = x;
      bestZ = z;
      bestRoom = room;
    }
    if (bestRoom >= 0) addHideout(state, bestX, bestZ, false);
  }
}

/** Open a random set of the spots the devil is not sitting on. */
function openSpots(state: ChaseState, random: Random): void {
  const { devil } = state;
  const choice = state.hideouts.filter((den) => Math.hypot(den.x - devil.x, den.z - devil.z) > HIDEOUT_SHUT_NEAR_DEVIL);
  const wanted = Math.min(openCount(aliveCount(state)), choice.length);
  for (let i = 0; i < wanted; i++) {
    // A partial Fisher–Yates shuffle: every spot has the same chance.
    const j = i + Math.floor(random() * (choice.length - i));
    [choice[i], choice[j]] = [choice[j], choice[i]];
    choice[i].open = true;
    choice[i].since = 0;
  }
}

function closeSpots(state: ChaseState): void {
  for (const den of state.hideouts) {
    if (!den.open) continue;
    if (den.owner) {
      den.owner.hideout = null;
      den.owner = null;
    }
    den.open = false;
    den.since = 0;
  }
}

function newBlob(id: number, x: number, z: number, random: Random): ChaseBlob {
  return {
    id,
    x,
    z,
    vx: 0,
    vz: 0,
    radius: CHASE_BLOB_RADIUS,
    speed: CHASE_BLOB_SPEED,
    tx: x,
    tz: z,
    alive: true,
    // The player starts facing the devil's landing place, north.
    facing: id === 0 ? Math.PI : random() * Math.PI * 2,
    hideout: null,
    reaction: REACTION_MIN + random() * REACTION_SPREAD,
    waiting: 0,
    perch: Math.floor(random() * HIDEOUT_COUNT),
    think: random(),
  };
}

export function createChase(random: Random = Math.random, rivals: number = CHASE_RIVALS): ChaseState {
  const blobs = [newBlob(0, PLAYER_START.x, PLAYER_START.z, random)];
  const reach = CHASE_ARENA - 5;
  for (let id = 1; id <= rivals; id++) {
    let x = 0;
    let z = 0;
    for (let tries = 0; tries < 40; tries++) {
      x = (random() * 2 - 1) * reach;
      z = (random() * 2 - 1) * reach;
      const clearOfDevil = Math.hypot(x - DEVIL_START.x, z - DEVIL_START.z) > 14;
      if (clearOfDevil && blobs.every((b) => Math.hypot(x - b.x, z - b.z) > 4)) break;
    }
    blobs.push(newBlob(id, x, z, random));
  }

  const state: ChaseState = {
    blobs,
    hideouts: [],
    devil: {
      x: DEVIL_START.x,
      z: DEVIL_START.z,
      vx: 0,
      vz: 0,
      radius: DEVIL_RADIUS,
      phase: 'rest',
      timeLeft: DEVIL_FIRST_REST_SECONDS,
      chompLeft: 0,
      hunts: 0,
      eaten: 0,
      target: null,
      commit: 0,
      prowlX: 0,
      prowlZ: 0,
    },
    carry: 0,
    outcome: null,
  };

  placeHideouts(state, random);
  return state;
}

// ---------------------------------------------------------------- the rivals

interface Heading {
  x: number;
  z: number;
}

/** Make for a spot, easing off on arrival so as not to run straight through it. */
function arrive(out: Heading, blob: ChaseBlob, x: number, z: number): void {
  const d = Math.hypot(x - blob.x, z - blob.z);
  const pace = d < 0.25 ? 0 : Math.min(1, d / 1.5);
  out.x = pace ? ((x - blob.x) / d) * pace : 0;
  out.z = pace ? ((z - blob.z) / d) * pace : 0;
}

function nearestFreeHideout(state: ChaseState, blob: ChaseBlob): Hideout | null {
  let best: Hideout | null = null;
  let bestDistance = Infinity;
  for (let i = 0; i < state.hideouts.length; i++) {
    const hideout = state.hideouts[i];
    if (!hideout.open || hideout.owner) continue;
    const d = Math.hypot(hideout.x - blob.x, hideout.z - blob.z);
    if (d < bestDistance) {
      best = hideout;
      bestDistance = d;
    }
  }
  return best;
}

/** Nowhere to hide: get out of the way of the devil's path, keeping off the walls. */
function flee(state: ChaseState, blob: ChaseBlob, out: Heading): void {
  const { devil } = state;
  const paceSquared = devil.vx * devil.vx + devil.vz * devil.vz;
  let ahead = 0;
  if (paceSquared > EPSILON) {
    const along = ((blob.x - devil.x) * devil.vx + (blob.z - devil.z) * devil.vz) / paceSquared;
    ahead = Math.max(0, Math.min(DODGE_LEAD_SECONDS, along));
  }
  const dx = blob.x - (devil.x + devil.vx * ahead);
  const dz = blob.z - (devil.z + devil.vz * ahead);
  const d = Math.hypot(dx, dz) || 1;
  let x = dx / d;
  let z = dz / d;
  const edge = CHASE_ARENA - 6;
  if (Math.abs(blob.x) > edge) x -= Math.sign(blob.x) * 0.9;
  if (Math.abs(blob.z) > edge) z -= Math.sign(blob.z) * 0.9;
  const length = Math.hypot(x, z) || 1;
  out.x = x / length;
  out.z = z / length;
}

function wander(blob: ChaseBlob, h: number, random: Random, out: Heading): void {
  blob.think -= h;
  if (blob.think <= 0) {
    blob.think = 0.7 + random() * 0.9;
    const next = wanderTarget({ stage: 0, x: blob.x, z: blob.z }, random, CHASE_ARENA);
    blob.tx = next.x;
    blob.tz = next.z;
  }
  arrive(out, blob, blob.tx, blob.tz);
  out.x *= 0.45;
  out.z *= 0.45;
}

/** Which way a rival wants to go. */
function rivalHeading(state: ChaseState, blob: ChaseBlob, h: number, random: Random, out: Heading): void {
  // Safe where it is: sit tight until the spots close.
  if (blob.hideout) {
    arrive(out, blob, blob.hideout.x, blob.hideout.z);
    return;
  }

  if (state.devil.phase !== 'rest') {
    if (blob.waiting > 0) {
      blob.waiting -= h;
      wander(blob, h, random, out);
      return;
    }
    const free = nearestFreeHideout(state, blob);
    if (free) arrive(out, blob, free.x, free.z);
    else flee(state, blob, out);
    return;
  }

  // All calm: hang about a spot, in case it is one that opens.
  const perch = state.hideouts[blob.perch % Math.max(1, state.hideouts.length)];
  if (perch && Math.hypot(perch.x - blob.x, perch.z - blob.z) > LURK_DISTANCE) arrive(out, blob, perch.x, perch.z);
  else wander(blob, h, random, out);
}

// ---------------------------------------------------------------- the devil

/** Whether the devil can see a blob to chase or catch it. */
function inSight(blob: ChaseBlob): boolean {
  return blob.alive && !blob.hideout;
}

function nearestInSight(state: ChaseState): ChaseBlob | null {
  const { devil } = state;
  let best: ChaseBlob | null = null;
  let bestDistance = Infinity;
  for (let i = 0; i < state.blobs.length; i++) {
    const blob = state.blobs[i];
    if (!inSight(blob)) continue;
    const d = Math.hypot(blob.x - devil.x, blob.z - devil.z);
    if (d < bestDistance) {
      best = blob;
      bestDistance = d;
    }
  }
  return best;
}

/** Swing the devil's velocity toward a point at `pace`; a pace of 0 brakes it. */
function drive(devil: Devil, x: number, z: number, pace: number, h: number): void {
  const d = Math.hypot(x - devil.x, z - devil.z);
  const wantX = pace && d > EPSILON ? ((x - devil.x) / d) * pace : 0;
  const wantZ = pace && d > EPSILON ? ((z - devil.z) / d) * pace : 0;
  const response = pace ? DEVIL_STEER : DEVIL_BRAKE;
  devil.vx = approach(devil.vx, wantX, h, response);
  devil.vz = approach(devil.vz, wantZ, h, response);
  const lim = CHASE_ARENA - devil.radius * 0.6;
  devil.x = Math.min(lim, Math.max(-lim, devil.x + devil.vx * h));
  devil.z = Math.min(lim, Math.max(-lim, devil.z + devil.vz * h));
}

/** The hunt is over: the spots close and the devil catches its breath, angrier than before. */
function takeBreath(state: ChaseState, random: Random, events: ChaseEvent[]): void {
  const { devil } = state;
  devil.hunts++;
  devil.phase = 'rest';
  devil.timeLeft = devilRestSeconds(devil.hunts);
  devil.target = null;
  closeSpots(state);
  for (const blob of state.blobs) blob.perch = Math.floor(random() * HIDEOUT_COUNT);
  events.push({ type: 'rest' });
}

function stepDevil(state: ChaseState, h: number, random: Random, events: ChaseEvent[]): void {
  const { devil } = state;

  if (devil.phase === 'chomp') {
    drive(devil, devil.x, devil.z, 0, h);
    devil.chompLeft -= h;
    if (devil.chompLeft > EPSILON) return;
    devil.phase = 'hunt';
    if (devil.eaten >= DEVIL_FILL) takeBreath(state, random, events);
    return;
  }

  devil.timeLeft -= h;
  const over = devil.timeLeft <= EPSILON;

  if (devil.phase === 'rest') {
    drive(devil, devil.x, devil.z, 0, h);
    if (!over) return;
    devil.phase = 'roar';
    devil.timeLeft = DEVIL_ROAR_SECONDS;
    openSpots(state, random);
    for (const blob of state.blobs) blob.waiting = blob.reaction * (0.8 + random() * 0.4);
    events.push({ type: 'roar' });
  } else if (devil.phase === 'roar') {
    drive(devil, devil.x, devil.z, 0, h);
    if (!over) return;
    devil.phase = 'hunt';
    devil.timeLeft = DEVIL_HUNT_SECONDS;
    devil.eaten = 0;
    devil.target = null;
    events.push({ type: 'hunt' });
  } else if (over) {
    takeBreath(state, random, events);
  } else {
    devil.commit -= h;
    if (!devil.target || !inSight(devil.target) || devil.commit <= 0) {
      devil.target = nearestInSight(state);
      devil.commit = DEVIL_COMMIT_SECONDS;
    }
    const top = devilTopSpeed(devil.hunts);
    const prey = devil.target;
    if (prey) {
      drive(devil, prey.x + prey.vx * DEVIL_LEAD_SECONDS, prey.z + prey.vz * DEVIL_LEAD_SECONDS, top, h);
      return;
    }
    // Nobody in sight: it sniffs around somewhere else rather than waiting by a hiding spot.
    if (Math.hypot(devil.prowlX - devil.x, devil.prowlZ - devil.z) < 3) {
      devil.prowlX = (random() * 2 - 1) * (CHASE_ARENA - 6);
      devil.prowlZ = (random() * 2 - 1) * (CHASE_ARENA - 6);
    }
    drive(devil, devil.prowlX, devil.prowlZ, top * DEVIL_PROWL_SHARE, h);
  }
}

// ---------------------------------------------------------------- a step of the chase

function updateHiding(state: ChaseState, h: number, events: ChaseEvent[]): void {
  const { hideouts, blobs } = state;
  for (let i = 0; i < hideouts.length; i++) {
    hideouts[i].since += h;
    const owner = hideouts[i].owner;
    if (owner && (!owner.alive || Math.hypot(owner.x - hideouts[i].x, owner.z - hideouts[i].z) > hideouts[i].radius)) {
      owner.hideout = null;
      hideouts[i].owner = null;
    }
  }
  // The player is first in the list, so a dead heat for a spot goes to the player.
  for (let i = 0; i < blobs.length; i++) {
    const blob = blobs[i];
    if (!blob.alive || blob.hideout) continue;
    for (let j = 0; j < hideouts.length; j++) {
      const hideout = hideouts[j];
      if (!hideout.open || hideout.owner) continue;
      if (Math.hypot(blob.x - hideout.x, blob.z - hideout.z) > hideout.radius) continue;
      hideout.owner = blob;
      blob.hideout = hideout;
      events.push({ type: 'hid', blob });
      break;
    }
  }
}

/** Blobs are solid to each other. One in a hiding spot holds its ground: the other gives way. */
function keepApart(state: ChaseState): void {
  const { blobs } = state;
  for (let i = 0; i < blobs.length; i++) {
    const a = blobs[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < blobs.length; j++) {
      const b = blobs[j];
      if (!b.alive) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      const overlap = a.radius + b.radius - d;
      if (overlap <= 0) continue;
      const nx = d > EPSILON ? dx / d : 0;
      const nz = d > EPSILON ? dz / d : 1;
      const share = a.hideout ? 0 : b.hideout ? 1 : 0.5;
      a.x -= nx * overlap * share;
      a.z -= nz * overlap * share;
      b.x += nx * overlap * (1 - share);
      b.z += nz * overlap * (1 - share);
    }
  }
}

/** While it rests or roars the devil is only in the way: blobs bump off its sides. */
function bumpOff(state: ChaseState): void {
  const { devil } = state;
  if (devil.phase !== 'rest' && devil.phase !== 'roar') return;
  for (let i = 0; i < state.blobs.length; i++) {
    const blob = state.blobs[i];
    if (!blob.alive || blob.hideout) continue;
    const dx = blob.x - devil.x;
    const dz = blob.z - devil.z;
    const d = Math.hypot(dx, dz);
    const room = devil.radius + blob.radius;
    if (d >= room) continue;
    blob.x = devil.x + (d > EPSILON ? dx / d : 0) * room;
    blob.z = devil.z + (d > EPSILON ? dz / d : 1) * room;
  }
}

/** Take whoever the hunting devil is touching: one at a time, and none while it chomps. */
function catchBlobs(state: ChaseState, events: ChaseEvent[]): void {
  const { devil, blobs } = state;
  if (devil.phase !== 'hunt') return;
  for (let i = 0; i < blobs.length; i++) {
    const blob = blobs[i];
    if (!inSight(blob)) continue;
    if (Math.hypot(blob.x - devil.x, blob.z - devil.z) >= devil.radius + blob.radius * DEVIL_CONTACT) continue;
    const standing = aliveCount(state);
    blob.alive = false;
    devil.eaten++;
    devil.target = null;
    devil.phase = 'chomp';
    devil.chompLeft = DEVIL_CHOMP_SECONDS;
    events.push({ type: 'caught', blob });
    if (i === 0) state.outcome = { won: false, place: standing };
    else if (standing === 2 && blobs[0].alive) state.outcome = { won: true, place: 1 };
    return;
  }
}

const heading: Heading = { x: 0, z: 0 };

function tick(state: ChaseState, h: number, input: Heading, random: Random, events: ChaseEvent[]): void {
  stepDevil(state, h, random, events);
  for (let i = 0; i < state.blobs.length; i++) {
    const blob = state.blobs[i];
    if (!blob.alive) continue;
    if (i === 0) {
      if (input.x !== 0 || input.z !== 0) blob.facing = Math.atan2(input.x, input.z);
      stepPlayer(blob, input.x, input.z, blob.speed, h, 1, CHASE_ARENA);
      continue;
    }
    rivalHeading(state, blob, h, random, heading);
    if (Math.hypot(heading.x, heading.z) > 0.1) blob.facing = Math.atan2(heading.x, heading.z);
    stepBot(blob, heading.x, heading.z, h, 1, CHASE_ARENA);
  }
  keepApart(state);
  bumpOff(state);
  updateHiding(state, h, events);
  catchBlobs(state, events);
}

/** Let `dt` seconds of the chase pass with the player steering `input`. Returns what happened. */
export function stepChase(state: ChaseState, dt: number, input: Heading, random: Random = Math.random): ChaseEvent[] {
  const events: ChaseEvent[] = [];
  if (!Number.isFinite(dt) || dt <= 0) return events;
  state.carry += dt;
  while (!state.outcome && state.carry >= STEP - EPSILON) {
    state.carry -= STEP;
    tick(state, STEP, input, random, events);
  }
  return events;
}
