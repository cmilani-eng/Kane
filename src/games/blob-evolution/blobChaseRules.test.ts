import { describe, expect, it } from 'vitest';
import {
  CHASE_ARENA,
  CHASE_BLOB_RADIUS,
  CHASE_BLOB_SPEED,
  CHASE_RIVALS,
  DEVIL_CHOMP_SECONDS,
  DEVIL_FILL,
  DEVIL_HUNT_SECONDS,
  DEVIL_RADIUS,
  DEVIL_ROAR_SECONDS,
  DEVIL_SPEED,
  HIDEOUT_COUNT,
  HIDEOUT_GAP,
  HIDEOUT_RADIUS,
  type ChaseEvent,
  type ChaseState,
  addHideout,
  aliveCount,
  createChase,
  devilRestSeconds,
  devilTopSpeed,
  openCount,
  stepChase,
} from './blobChaseRules';
import { ANGEL_STAGE, STAGES } from './blobRules';

/** Small seeded generator (mulberry32), so every run of a test sees the same "random" game. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STILL = { x: 0, z: 0 };

/**
 * A game where only what the test places can matter: rivals are parked along the south wall,
 * there are no hiding spots, and the devil sleeps in the far corner.
 */
function quiet(): ChaseState {
  const state = createChase(seeded(1));
  state.blobs.forEach((blob, i) => {
    if (i === 0) return;
    Object.assign(blob, { x: -30 + i * 2.5, z: 31, tx: -30 + i * 2.5, tz: 31, speed: 0, reaction: Infinity });
  });
  state.hideouts.length = 0;
  Object.assign(state.devil, { x: 28, z: -28, phase: 'rest', timeLeft: Infinity });
  Object.assign(state.blobs[0], { x: 0, z: 0 });
  return state;
}

/** Let `seconds` pass at a frame rate, collecting everything that happened. */
function run(state: ChaseState, seconds: number, input = STILL, fps = 60, random = seeded(9)): ChaseEvent[] {
  const seen: ChaseEvent[] = [];
  for (let i = 0; i < Math.round(seconds * fps); i++) seen.push(...stepChase(state, 1 / fps, input, random));
  return seen;
}

/** Play frames in which the devil can touch nobody, so a test can watch it with all alive. */
function harmlessStep(state: ChaseState, random: () => number, dt = 1 / 60): ChaseEvent[] {
  const { radius } = state.devil;
  state.devil.radius = -CHASE_BLOB_RADIUS;
  const events = stepChase(state, dt, STILL, random);
  state.devil.radius = radius;
  return events;
}

/** Play on harmlessly until the devil reaches a phase. */
function untilPhase(state: ChaseState, phase: ChaseState['devil']['phase'], random = seeded(31)): void {
  for (let i = 0; i < 60 * 60 && state.devil.phase !== phase; i++) harmlessStep(state, random);
  expect(state.devil.phase).toBe(phase);
}

/** Put the devil on the hunt from a spot. */
function release(state: ChaseState, x: number, z: number): void {
  Object.assign(state.devil, { x, z, vx: 0, vz: 0, phase: 'hunt', timeLeft: 60, target: null, commit: 0 });
}

describe('a new chase', () => {
  const state = createChase(seeded(4));
  const [player] = state.blobs;

  it('puts the player among rivals who are all the same size and speed', () => {
    expect(state.blobs).toHaveLength(1 + CHASE_RIVALS);
    expect(aliveCount(state)).toBe(1 + CHASE_RIVALS);
    for (const blob of state.blobs) {
      expect(blob.radius).toBe(CHASE_BLOB_RADIUS);
      expect(blob.speed).toBe(CHASE_BLOB_SPEED);
    }
    expect(state.outcome).toBeNull();
  });

  it('starts the devil resting well away from the player, a head start for everyone', () => {
    expect(Math.hypot(state.devil.x - player.x, state.devil.z - player.z)).toBeGreaterThanOrEqual(20);
    expect(state.devil.phase).toBe('rest');
    expect(state.devil.timeLeft).toBeGreaterThanOrEqual(3);
  });

  it('spreads its hiding spots inside the arena, all closed', () => {
    for (let seed = 0; seed < 200; seed++) {
      const game = createChase(seeded(seed));
      expect(game.hideouts).toHaveLength(HIDEOUT_COUNT);
      for (const [i, den] of game.hideouts.entries()) {
        expect(den.open).toBe(false);
        expect(den.owner).toBeNull();
        expect(Math.abs(den.x)).toBeLessThanOrEqual(CHASE_ARENA - HIDEOUT_RADIUS);
        expect(Math.abs(den.z)).toBeLessThanOrEqual(CHASE_ARENA - HIDEOUT_RADIUS);
        for (const other of game.hideouts.slice(i + 1)) {
          expect(Math.hypot(den.x - other.x, den.z - other.z)).toBeGreaterThanOrEqual(HIDEOUT_GAP);
        }
      }
    }
  });

  it('never opens enough hiding spots for everyone', () => {
    let last = 0;
    for (let alive = 2; alive <= 30; alive++) {
      expect(openCount(alive)).toBeGreaterThanOrEqual(1);
      expect(openCount(alive)).toBeLessThan(alive);
      expect(openCount(alive)).toBeLessThan(HIDEOUT_COUNT);
      expect(openCount(alive)).toBeGreaterThanOrEqual(last);
      last = openCount(alive);
    }
  });
});

describe('hiding spots', () => {
  it('stay where they are for the whole game', () => {
    const state = createChase(seeded(11));
    const places = () => JSON.stringify(state.hideouts.map((den) => [den.x, den.z]));
    const before = places();
    for (let round = 0; round < 3; round++) {
      untilPhase(state, 'hunt');
      untilPhase(state, 'rest');
    }
    expect(places()).toBe(before);
  });

  it('open when the devil roars, as many as there should be, away from its jaws', () => {
    for (let seed = 0; seed < 100; seed++) {
      const state = createChase(seeded(seed));
      for (let i = 1 + (seed % 10); i < state.blobs.length; i++) state.blobs[i].alive = false;
      untilPhase(state, 'roar', seeded(seed + 1));
      const open = state.hideouts.filter((den) => den.open);
      expect(open).toHaveLength(openCount(aliveCount(state)));
      for (const den of open) {
        expect(Math.hypot(den.x - state.devil.x, den.z - state.devil.z)).toBeGreaterThan(DEVIL_RADIUS + HIDEOUT_RADIUS);
      }
    }
  });

  it('are not the same ones every time, so nobody can wait in the right place', () => {
    const state = createChase(seeded(12));
    for (let i = 6; i < state.blobs.length; i++) state.blobs[i].alive = false;
    const random = seeded(13);
    const seen = new Set<string>();
    for (let round = 0; round < 5; round++) {
      untilPhase(state, 'roar', random);
      seen.add(state.hideouts.filter((den) => den.open).map((den) => den.id).join());
      untilPhase(state, 'rest', random);
    }
    expect(seen.size).toBeGreaterThan(2);
  });

  it('hide nobody while they are closed', () => {
    const state = quiet();
    const den = addHideout(state, 0, 0, false);
    run(state, 0.2);
    expect(state.blobs[0].hideout).toBeNull();
    expect(den.owner).toBeNull();
  });

  it('hide a blob inside, until it walks out', () => {
    const state = quiet();
    const den = addHideout(state, 0, 0, true);
    const [player] = state.blobs;
    const events = run(state, 0.1);
    expect(player.hideout).toBe(den);
    expect(den.owner).toBe(player);
    expect(events.some((e) => e.type === 'hid')).toBe(true);
    run(state, 1.5, { x: 1, z: 0 });
    expect(player.hideout).toBeNull();
    expect(den.owner).toBeNull();
  });

  it('hold one blob each', () => {
    const state = quiet();
    const den = addHideout(state, 0, 0, true);
    const [player, rival] = state.blobs;
    run(state, 0.1);
    Object.assign(rival, { x: 0.3, z: 0, tx: 0.3, tz: 0 });
    run(state, 0.1);
    expect(den.owner).toBe(player);
    expect(rival.hideout).toBeNull();
  });

  it('close when the devil stops, turning the blob inside out into the open, unharmed', () => {
    const state = quiet();
    const den = addHideout(state, 0, 0, true);
    const [player] = state.blobs;
    run(state, 0.1);
    Object.assign(state.devil, { x: 0, z: 0, phase: 'hunt', timeLeft: 0.05 });
    run(state, 2);
    expect(state.devil.phase).toBe('rest');
    expect(den.open).toBe(false);
    expect(player.hideout).toBeNull();
    expect(player.alive).toBe(true);
  });
});

describe('the devil blob', () => {
  it('is massive, and far faster than any blob', () => {
    expect(DEVIL_RADIUS).toBeGreaterThanOrEqual(CHASE_BLOB_RADIUS * 4);
    expect(DEVIL_SPEED).toBeGreaterThanOrEqual(CHASE_BLOB_SPEED * 2.5);
    expect(DEVIL_SPEED).toBeGreaterThan(STAGES[ANGEL_STAGE].speed * 2);
  });

  it('runs down a blob that tries to run away', () => {
    const state = quiet();
    release(state, -26, 0);
    state.blobs[0].x = -12;
    run(state, 3, { x: 1, z: 0 });
    expect(state.blobs[0].alive).toBe(false);
  });

  it('cannot find a blob in a hiding spot, even on top of it', () => {
    const state = quiet();
    addHideout(state, 0, 0, true);
    run(state, 0.1);
    release(state, 0, 0);
    // Nobody else in reach: park the rivals out of play so the hunt has no other target.
    for (let i = 1; i < state.blobs.length; i++) state.blobs[i].x = -31;
    run(state, 1);
    expect(state.blobs[0].alive).toBe(true);
    expect(state.devil.target).not.toBe(state.blobs[0]);
  });

  it('goes after the nearest blob it can see', () => {
    const state = quiet();
    const rival = state.blobs[1];
    Object.assign(rival, { x: 6, z: -20, tx: 6, tz: -20 });
    release(state, 20, -20);
    run(state, 0.1);
    expect(state.devil.target).toBe(rival);
  });

  it('catches its breath, roars, then hunts, over and over', () => {
    const state = createChase(seeded(8));
    const phases: string[] = [];
    for (let i = 0; i < 40 * 60 && phases.length < 6; i++) {
      for (const event of harmlessStep(state, seeded(i))) {
        if (event.type === 'roar' || event.type === 'hunt' || event.type === 'rest') phases.push(event.type);
      }
    }
    expect(phases).toEqual(['roar', 'hunt', 'rest', 'roar', 'hunt', 'rest']);
  });

  it('stands still while it rests and while it roars', () => {
    for (const phase of ['rest', 'roar'] as const) {
      const state = quiet();
      Object.assign(state.devil, { phase, timeLeft: DEVIL_ROAR_SECONDS });
      const { x, z } = state.devil;
      run(state, 1);
      expect(Math.hypot(state.devil.x - x, state.devil.z - z)).toBeLessThan(0.01);
    }
  });

  it('gets angrier with every hunt: shorter rests and more speed, within limits', () => {
    for (let hunts = 1; hunts < 30; hunts++) {
      expect(devilRestSeconds(hunts)).toBeLessThanOrEqual(devilRestSeconds(hunts - 1));
      expect(devilTopSpeed(hunts)).toBeGreaterThanOrEqual(devilTopSpeed(hunts - 1));
    }
    expect(devilRestSeconds(6)).toBeLessThan(devilRestSeconds(0));
    expect(devilTopSpeed(6)).toBeGreaterThan(devilTopSpeed(0));
    expect(devilRestSeconds(100)).toBeGreaterThanOrEqual(1);
    expect(devilTopSpeed(100)).toBeLessThanOrEqual(DEVIL_SPEED * 1.5);
  });

  it('eats nobody while it rests or roars: a blob that bumps into it is pushed off', () => {
    for (const phase of ['rest', 'roar'] as const) {
      const state = quiet();
      Object.assign(state.devil, { x: 0, z: 0, phase, timeLeft: Infinity });
      Object.assign(state.blobs[0], { x: 0.5, z: 0 });
      run(state, 1, { x: -1, z: 0 });
      const [player] = state.blobs;
      expect(player.alive).toBe(true);
      expect(Math.hypot(player.x, player.z)).toBeGreaterThanOrEqual(DEVIL_RADIUS + player.radius - 0.01);
    }
  });

  it('stops to chomp after a catch, then carries on hunting', () => {
    const state = quiet();
    const rival = state.blobs[1];
    Object.assign(rival, { x: 0, z: -20, tx: 0, tz: -20 });
    state.blobs[0].x = 30;
    release(state, 0, -20);
    const events = run(state, 0.1);
    expect(events.filter((e) => e.type === 'caught')).toHaveLength(1);
    expect(state.devil.phase).toBe('chomp');
    run(state, DEVIL_CHOMP_SECONDS + 0.05);
    expect(state.devil.phase).toBe('hunt');
  });

  it('stops to digest once it has eaten its fill, however long was left', () => {
    const state = quiet();
    for (let i = 1; i <= DEVIL_FILL + 1; i++) Object.assign(state.blobs[i], { x: 0, z: -20, tx: 0, tz: -20 });
    state.blobs[0].x = 30;
    release(state, 0, -20);
    run(state, DEVIL_FILL * (DEVIL_CHOMP_SECONDS + 0.2) + 0.2);
    expect(aliveCount(state)).toBe(1 + CHASE_RIVALS - DEVIL_FILL);
    expect(state.devil.phase).toBe('rest');
  });

  it('never leaves the arena', () => {
    for (let seed = 0; seed < 20; seed++) {
      const state = createChase(seeded(seed));
      const random = seeded(seed + 500);
      for (let i = 0; i < 60 * 30 && !state.outcome; i++) {
        stepChase(state, 1 / 30, STILL, random);
        expect(Math.abs(state.devil.x)).toBeLessThanOrEqual(CHASE_ARENA);
        expect(Math.abs(state.devil.z)).toBeLessThanOrEqual(CHASE_ARENA);
      }
    }
  });

  it('gives up a hunt after its full time when it catches nothing', () => {
    const state = quiet();
    state.devil.radius = -CHASE_BLOB_RADIUS;
    Object.assign(state.devil, { phase: 'roar', timeLeft: 0.01 });
    run(state, 0.05);
    expect(state.devil.phase).toBe('hunt');
    run(state, DEVIL_HUNT_SECONDS - 0.2);
    expect(state.devil.phase).toBe('hunt');
    run(state, 0.4);
    expect(state.devil.phase).toBe('rest');
  });
});

describe('last one standing', () => {
  it('ends in defeat when the player is caught, with the place they finished', () => {
    const state = quiet();
    state.blobs[1].alive = false;
    state.blobs[2].alive = false;
    const alive = aliveCount(state);
    release(state, 0, 0);
    run(state, 0.1);
    expect(state.outcome).toEqual({ won: false, place: alive });
  });

  it('ends in victory when the last rival is caught', () => {
    const state = quiet();
    for (let i = 2; i < state.blobs.length; i++) state.blobs[i].alive = false;
    const rival = state.blobs[1];
    release(state, rival.x, rival.z);
    run(state, 0.1);
    expect(state.outcome).toEqual({ won: true, place: 1 });
  });

  it('freezes everything once the game is decided', () => {
    const state = quiet();
    release(state, 0, 0);
    run(state, 0.1);
    const frozen = JSON.stringify(state.blobs.map((b) => [b.x, b.z, b.alive]));
    expect(run(state, 2, { x: 1, z: 0 })).toHaveLength(0);
    expect(JSON.stringify(state.blobs.map((b) => [b.x, b.z, b.alive]))).toBe(frozen);
  });
});

describe('rival blobs', () => {
  it('race for the hiding spots when the devil roars', () => {
    let filled = 0;
    let spots = 0;
    for (let seed = 0; seed < 20; seed++) {
      const state = createChase(seeded(seed));
      const random = seeded(seed + 100);
      untilPhase(state, 'hunt', random);
      for (let i = 0; i < 90; i++) harmlessStep(state, random);
      const open = state.hideouts.filter((den) => den.open);
      filled += open.filter((den) => den.owner).length;
      spots += open.length;
    }
    expect(filled / spots).toBeGreaterThan(0.6);
  });

  it('do not all react to a roar at the same moment', () => {
    const reactions = createChase(seeded(3)).blobs.slice(1).map((b) => b.reaction);
    expect(new Set(reactions.map((r) => r.toFixed(2))).size).toBeGreaterThan(4);
    for (const r of reactions) expect(r).toBeGreaterThan(0.2);
  });
});

/**
 * A sensible player with human-like reactions, to see whether the game can be won: it waits
 * by a hiding spot while the devil rests, then makes for the nearest one that opens.
 */
describe('blobs', () => {
  it('cannot pass through each other', () => {
    const state = quiet();
    const [player, rival] = state.blobs;
    Object.assign(rival, { x: 3, z: 0, tx: 3, tz: 0 });
    run(state, 2, { x: 1, z: 0 });
    expect(rival.x - player.x).toBeGreaterThan(CHASE_BLOB_RADIUS * 2 - 0.05);
    expect(rival.x).toBeGreaterThan(3);
  });

  it('cannot shove a hidden blob out of its spot', () => {
    const state = quiet();
    const den = addHideout(state, 0, 0, true);
    const [player, rival] = state.blobs;
    run(state, 0.1);
    Object.assign(rival, { x: 0.3, z: 0, tx: 0.3, tz: 0 });
    run(state, 0.1);
    expect(den.owner).toBe(player);
    expect(Math.hypot(player.x, player.z)).toBeLessThan(0.01);
    expect(rival.x).toBeGreaterThan(CHASE_BLOB_RADIUS * 2 - 0.05);
  });
});

function scriptedMove(state: ChaseState, dt: number, memory: { alarmFor: number }): { x: number; z: number } {
  const me = state.blobs[0];
  const { devil } = state;
  const calm = devil.phase === 'rest';
  memory.alarmFor = calm ? 0 : memory.alarmFor + dt;

  const toward = (x: number, z: number, stopAt: number) => {
    const d = Math.hypot(x - me.x, z - me.z);
    return d <= stopAt ? STILL : { x: (x - me.x) / d, z: (z - me.z) / d };
  };
  const nearest = (spots: ChaseState['hideouts']) =>
    spots.reduce<ChaseState['hideouts'][number] | null>(
      (best, den) => (!best || Math.hypot(den.x - me.x, den.z - me.z) < Math.hypot(best.x - me.x, best.z - me.z) ? den : best),
      null,
    );

  if (me.hideout) return toward(me.hideout.x, me.hideout.z, 0.4);
  if (calm || memory.alarmFor < 0.35) {
    // Waits by a spot the devil is not sitting on.
    const wait = nearest(state.hideouts.filter((den) => Math.hypot(den.x - devil.x, den.z - devil.z) > 9));
    return wait ? toward(wait.x, wait.z, 1) : STILL;
  }
  const free = nearest(state.hideouts.filter((den) => den.open && !den.owner));
  if (free) return toward(free.x, free.z, 0.4);
  const d = Math.hypot(me.x - devil.x, me.z - devil.z) || 1;
  return { x: (me.x - devil.x) / d, z: (me.z - devil.z) / d };
}

describe('a whole game', () => {
  /** Play a game to its end, or give up after `limit` seconds. */
  function play(seed: number, player: 'idle' | 'scripted', limit = 300, fps = 30) {
    const state = createChase(seeded(seed));
    const random = seeded(seed + 7000);
    const memory = { alarmFor: 0 };
    let seconds = 0;
    while (!state.outcome && seconds < limit) {
      const input = player === 'idle' ? STILL : scriptedMove(state, 1 / fps, memory);
      stepChase(state, 1 / fps, input, random);
      seconds += 1 / fps;
    }
    return { state, seconds };
  }

  it('always ends: a blob left standing still never keeps it going', () => {
    for (let seed = 0; seed < 40; seed++) expect(play(seed, 'idle').state.outcome).not.toBeNull();
  }, 60_000);

  it('can be won by hiding well, but not every time', () => {
    const games = 80;
    let idleWins = 0;
    let wins = 0;
    let seconds = 0;
    for (let seed = 0; seed < games; seed++) {
      if (play(seed, 'idle').state.outcome?.won) idleWins++;
      const result = play(seed, 'scripted');
      expect(result.state.outcome).not.toBeNull();
      if (result.state.outcome?.won) wins++;
      seconds += result.seconds;
    }
    expect(idleWins / games).toBeLessThan(0.03);
    expect(wins / games).toBeGreaterThan(0.15);
    expect(wins / games).toBeLessThan(0.75);
    expect(seconds / games).toBeGreaterThan(25);
    expect(seconds / games).toBeLessThan(150);
  }, 60_000);

  it('plays the same at any frame rate', () => {
    const at = (fps: number) => {
      const state = createChase(seeded(21));
      const random = seeded(22);
      for (let i = 0; i < 20 * fps; i++) stepChase(state, 1 / fps, { x: 0.4, z: -0.2 }, random);
      return state;
    };
    const base = at(60);
    for (const fps of [30, 144]) {
      const other = at(fps);
      expect(aliveCount(other)).toBe(aliveCount(base));
      expect(Math.hypot(other.devil.x - base.devil.x, other.devil.z - base.devil.z)).toBeLessThan(1);
      expect(Math.hypot(other.blobs[0].x - base.blobs[0].x, other.blobs[0].z - base.blobs[0].z)).toBeLessThan(0.1);
    }
  });

  it('ignores time that makes no sense', () => {
    const state = createChase(seeded(2));
    const before = JSON.stringify(state.devil, (key, value) => (key === 'target' ? undefined : value));
    for (const dt of [0, -1, NaN, Infinity]) stepChase(state, dt, STILL, seeded(1));
    expect(JSON.stringify(state.devil, (key, value) => (key === 'target' ? undefined : value))).toBe(before);
  });
});
