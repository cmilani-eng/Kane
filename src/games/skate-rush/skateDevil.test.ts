/**
 * Skate Rush 3 — the devil's part of a Hard or Extreme run, from the cutscene to his leaving.
 * That all of it can be got through is proved elsewhere: the whole runs that
 * skateFairness.{hard,extreme}.test.ts play go through the mines and the boss.
 */
import { describe, expect, it } from 'vitest';
import { CATALOGS, LOCALES } from '../../i18n';
import { drawFrame } from './skateArt';
import { BOSS, CUTSCENE_STEPS, DEVIL_SCORE, TRAIL_STEPS, staticOn, type Devil, type DevilStage } from './skateDevil';
import { LEVEL_IDS, type LevelId } from './skateLevels';
import { SKATER_X, createRun, cruiseSpeed, jump, stepRun, worldOf, type Item, type Run, type RunEvent } from './skateRules';
import { roll } from './skateSolver.testkit';
import {
  BOSS_TAUNT_KEYS,
  CRASH_TAUNT_KEY,
  DEVIL_BEATEN_KEY,
  DEVIL_INTRO_KEY,
  MINES_TAUNT_KEYS,
  TAUNT_KEYS,
  tauntFor,
} from './skateTaunts';

const isPickup = (o: Item): boolean => o.type === 'coin' || o.type === 'power';
const stageOf = (run: Run): DevilStage | undefined => run.devil?.stage;

interface Ridden {
  events: RunEvent[];
  rays: Item[];
  /** The step each ray was fired on. */
  firedAt: number[];
}

/**
 * Step on until `done`, watching and not playing: whatever is about to reach the skater is taken
 * off the track, so nothing can end the run.
 */
function ride(run: Run, done: (run: Run) => boolean, seed = 1): Ridden {
  const random = roll({ state: seed });
  const ridden: Ridden = { events: [], rays: [], firedAt: [] };
  for (let i = 0; i < 40000 && !done(run); i++) {
    ridden.events.push(...stepRun(run, random, () => 0.5));
    for (const o of run.items) {
      if (o.type !== 'ray' || ridden.rays.includes(o)) continue;
      ridden.rays.push(o);
      ridden.firedAt.push(run.frame);
    }
    run.items = run.items.filter((o) => o.x > SKATER_X + 120);
  }
  return ridden;
}

/** Ride on for this many more steps of the run's own clock. */
function rideFor(run: Run, steps: number): Ridden {
  const until = run.frame + steps;
  return ride(run, (r) => r.frame >= until);
}

const to = (level: LevelId, stage: DevilStage, seed = 1): Run => {
  const run = createRun('basic', level);
  ride(run, (r) => stageOf(r) === stage, seed);
  return run;
};

describe('who meets the devil', () => {
  it.each(['easy', 'medium'] as const)('%s never does', (level) => {
    const run = createRun('basic', level);
    ride(run, (r) => r.score >= 900);
    expect(run.devil).toBeUndefined();
  });

  it.each(['hard', 'extreme'] as const)('%s does, on reaching the third world', (level) => {
    const run = createRun('basic', level);
    const { events } = ride(run, (r) => r.devil !== undefined);
    expect(stageOf(run)).toBe('cutscene');
    expect(run.score).toBeGreaterThanOrEqual(DEVIL_SCORE.cutscene);
    expect(run.score).toBeLessThan(DEVIL_SCORE.cutscene + 0.2);
    expect(run.worldIndex).toBe(2);
    expect(events).toContain('devil');
  });
});

describe('the cutscene', () => {
  it('holds the run still, jumps and all, then sends the skater to the mines with an empty track', () => {
    const run = to('hard', 'cutscene');
    const { frame, score } = run;
    const random = roll({ state: 9 });
    run.items = [{ type: 'crate', x: 400, y: 0, w: 50, h: 0, phase: 0 }];
    let held = 0;
    while (stageOf(run) === 'cutscene') {
      expect(jump(run, random)).toBe(false);
      expect(run.frame).toBe(frame);
      expect(run.score).toBe(score);
      expect(run.items[0].x).toBe(400);
      stepRun(run, random);
      held++;
    }
    expect(held).toBe(CUTSCENE_STEPS);
    expect(stageOf(run)).toBe('mines');
    expect(worldOf(run).id).toBe('mines');
    expect(run.items).toEqual([]);
    expect(run.over).toBe(false);
  });
});

describe('the mines, and after them', () => {
  it('are much faster, with a rainbow that grows behind the skater', () => {
    const run = to('hard', 'mines');
    expect(cruiseSpeed(run) - cruiseSpeed({ ...run, devil: undefined })).toBeCloseTo(3, 5);
    ride(run, (r) => (r.devil?.trail.length ?? 0) >= TRAIL_STEPS);
    expect(stageOf(run)).toBe('mines');
    expect(run.devil?.trail).toHaveLength(TRAIL_STEPS);
  });

  it('never go past the top speed the level is proved at', () => {
    const run = to('extreme', 'mines');
    expect(cruiseSpeed({ ...run, frame: 100000 })).toBe(cruiseSpeed({ ...run, frame: 100000, devil: undefined }));
  });

  it('end with a Shield, back in the worlds, upside down until the boss', () => {
    const run = to('hard', 'mines');
    run.shield = false;
    ride(run, (r) => stageOf(r) !== 'mines');
    expect(stageOf(run)).toBe('flipped');
    expect(run.score).toBeGreaterThanOrEqual(DEVIL_SCORE.flipped);
    expect(run.shield).toBe(true);
    expect(worldOf(run).id).toBe('space');
    ride(run, (r) => stageOf(r) !== 'flipped');
    expect(stageOf(run)).toBe('boss');
    expect(run.score).toBeGreaterThanOrEqual(DEVIL_SCORE.boss);
  });
});

describe('the boss', () => {
  it.each(['hard', 'extreme'] as const)('on %s fires his rays, high and low, with nothing else on the track, then leaves', (level) => {
    const run = to(level, 'boss');
    const arrived = run.frame;
    const { rays, firedAt, events } = ride(run, (r) => {
      // Once his first ray is out, he is all there is.
      if (r.items.some((o) => o.type === 'ray')) expect(r.items.filter((o) => !isPickup(o) && o.type !== 'ray')).toEqual([]);
      return stageOf(r) !== 'boss';
    });
    expect(rays).toHaveLength(BOSS.shots);
    expect(rays.some((o) => o.high)).toBe(true);
    expect(rays.some((o) => !o.high)).toBe(true);
    for (let i = 1; i < firedAt.length; i++) {
      expect(firedAt[i] - firedAt[i - 1]).toBeGreaterThanOrEqual(BOSS.gap[0]);
      expect(firedAt[i] - firedAt[i - 1]).toBeLessThanOrEqual(BOSS.gap[1]);
    }
    expect(firedAt[0] - arrived).toBeGreaterThanOrEqual(BOSS.warn - 1);
    expect(events).toContain('devil-gone');

    // After him: a bit faster than it would have been, spawning again, and the rainbow is kept.
    expect(stageOf(run)).toBe('after');
    expect(cruiseSpeed(run) - cruiseSpeed({ ...run, devil: undefined })).toBeCloseTo(1, 5);
    run.spawn = 1;
    const types = new Set<string>();
    const more = ride(run, (r) => {
      for (const o of r.items) types.add(o.type);
      return r.frame >= arrived + 4000;
    });
    expect(more.rays).toEqual([]);
    expect(types.size).toBeGreaterThan(3);
    expect(stageOf(run)).toBe('after');
    expect(run.devil?.trail).toHaveLength(TRAIL_STEPS);
  });

  it('puts the screen in static now and then, and only while he is here', () => {
    const devil = (stage: DevilStage): Devil => ({ stage, wait: 0, shots: 3, high: false, trail: [] });
    const frames = Array.from({ length: 600 }, (_, frame) => frame);
    const on = frames.filter((frame) => staticOn(devil('boss'), frame)).length;
    expect(on).toBeGreaterThan(0);
    expect(on).toBeLessThan(150);
    for (const stage of ['cutscene', 'mines', 'flipped', 'after'] as const) {
      expect(frames.some((frame) => staticOn(devil(stage), frame))).toBe(false);
    }
  });

  /** One ray on an otherwise empty track; the skater jumps `lead` steps before it arrives, or never. */
  function meetsRay(high: boolean, lead: number | undefined, jumps = 1): boolean {
    const run = createRun('basic', 'hard');
    run.spawn = 1e9;
    run.items.push({ type: 'ray', x: 700, y: 0, w: 70, h: 0, phase: 0, ...(high && { high }) });
    const random = roll({ state: 1 });
    for (let i = 0; i < 200 && !run.over; i++) {
      const steps = (run.items[0]?.x - SKATER_X - 43) / run.speed;
      if (lead !== undefined && steps <= lead && run.player.jumps < jumps) jump(run, random);
      stepRun(run, random);
    }
    return !run.over;
  }

  it('a low ray has to be jumped', () => {
    expect(meetsRay(false, undefined)).toBe(false);
    for (const lead of [6, 10, 14, 18]) expect(meetsRay(false, lead), `jumping ${lead} steps ahead`).toBe(true);
  });

  it('a high ray kills whoever is in the air, however high, and nobody on the ground', () => {
    expect(meetsRay(true, undefined)).toBe(true);
    for (const lead of [4, 8, 12, 16, 20, 24]) {
      expect(meetsRay(true, lead), `one jump ${lead} steps ahead`).toBe(false);
      expect(meetsRay(true, lead, 2), `two jumps ${lead} steps ahead`).toBe(false);
    }
  });
});

describe('what the devil says', () => {
  const devil = (stage: DevilStage, wait = 0): Devil => ({ stage, wait, shots: 0, high: false, trail: [] });
  const say = (level: LevelId, stage: DevilStage, frame = 0, over = false, wait = 0) =>
    tauntFor({ level, frame, over, devil: devil(stage, wait) }, 0);

  it.each(['hard', 'extreme'] as const)('on %s: his line in the cutscene, meaner ones in the mines, his worst as the boss', (level) => {
    expect(say(level, 'cutscene')).toBe(DEVIL_INTRO_KEY);
    const heard = (stage: DevilStage) => new Set(MINES_TAUNT_KEYS.map((_, n) => say(level, stage, n * 240)));
    expect(heard('mines')).toEqual(new Set(MINES_TAUNT_KEYS));
    expect(heard('flipped')).toEqual(new Set(MINES_TAUNT_KEYS));
    expect(heard('boss')).toEqual(new Set(BOSS_TAUNT_KEYS));
    expect(say(level, 'after', 0, false, 100)).toBe(DEVIL_BEATEN_KEY);
    expect(say(level, 'boss', 0, true)).toBe(CRASH_TAUNT_KEY);
  });

  it('once he has gone, Hard is quiet again and Extreme goes back to its own', () => {
    expect(say('hard', 'after')).toBeUndefined();
    expect(say('hard', 'after', 0, true)).toBeUndefined();
    expect(say('extreme', 'after')).toBe(TAUNT_KEYS[0]);
  });

  it.each(LOCALES)('is all different, and short enough for the top of a phone, in %s', (locale) => {
    const catalog = CATALOGS[locale];
    const short = [...MINES_TAUNT_KEYS, ...BOSS_TAUNT_KEYS, DEVIL_BEATEN_KEY].map((key) => catalog[key]);
    const all = [...short, catalog[DEVIL_INTRO_KEY], ...[...TAUNT_KEYS, CRASH_TAUNT_KEY].map((key) => catalog[key])];
    expect(new Set(all).size).toBe(all.length);
    for (const line of short) expect(line.length, line).toBeLessThanOrEqual(36);
    // The cutscene's line goes in the speech bubble, which wraps it.
    expect(catalog[DEVIL_INTRO_KEY].length).toBeLessThanOrEqual(48);
  });
});

describe('the picture', () => {
  /** Draw on a stand-in canvas and note the colours it strokes with. */
  function strokes(run: Run): Set<string> {
    const seen = new Set<string>();
    const record: Record<string, unknown> = { createLinearGradient: () => ({ addColorStop: () => undefined }) };
    const canvas = new Proxy(record, {
      get: (target, key: string) => target[key] ?? (() => undefined),
      set: (_target, key: string, value) => {
        if (key === 'strokeStyle') seen.add(String(value));
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    drawFrame(canvas, run, 'cyan');
    return seen;
  }

  /** The rows of text drawn, on a stand-in canvas where every letter is 16 wide. */
  function rowsDrawn(run: Run, speech: string): string[] {
    const rows: string[] = [];
    const record: Record<string, unknown> = {
      createLinearGradient: () => ({ addColorStop: () => undefined }),
      measureText: (text: string) => ({ width: text.length * 16 }),
      fillText: (text: string) => rows.push(text),
    };
    const canvas = new Proxy(record, {
      get: (target, key: string) => target[key] ?? (() => undefined),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    drawFrame(canvas, run, 'cyan', speech);
    return rows;
  }

  it.each(LOCALES)('puts his opening line in a speech bubble once he has arrived, whole and wrapped, in %s', (locale) => {
    const line = CATALOGS[locale][DEVIL_INTRO_KEY];
    const run = to('hard', 'cutscene');
    // The track is held as it was: empty it, so that no boss's crown is among the text drawn.
    run.items = [];
    expect(rowsDrawn(run, line)).toEqual([]);
    const random = roll({ state: 1 });
    for (let i = 0; i < 40; i++) stepRun(run, random);
    const rows = rowsDrawn(run, line);
    expect(rows.join(' ')).toBe(line);
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.length).toBeLessThanOrEqual(4);
    for (const row of rows) expect(row.length * 16, row).toBeLessThanOrEqual(310);
  });

  it('has no speech bubble outside the cutscene', () => {
    const run = to('hard', 'mines');
    run.items = [];
    expect(rowsDrawn(run, 'Wow')).toEqual([]);
  });

  it('has no rainbow before the devil, and on no other level', () => {
    for (const level of LEVEL_IDS) expect(strokes(createRun('basic', level))).not.toContain('#a855f7');
    expect(strokes(to('hard', 'cutscene'))).not.toContain('#a855f7');
  });

  it.each(['mines', 'flipped', 'boss', 'after'] as const)('has the rainbow in the %s part, and draws it without a hitch', (stage) => {
    const run = to('hard', stage);
    rideFor(run, 20);
    expect(strokes(run)).toContain('#a855f7');
  });
});
