/**
 * Skate Rush 3 — Extreme's enemies ask for a well-timed jump. A double jump stays up far longer
 * than a boss and its two thrown bombs take to go by, so on their own they could be cleared with
 * a lazy press. The bomb rolling in behind stretches the attack to nearly the length of that
 * jump. That every enemy can still be passed, after any other pattern and in whole runs, is held
 * by skateFairness.extreme.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { ENEMY_TYPES, createRun, spawnPattern, type BoardId, type Pattern, type Run } from './skateRules';
import { PHYSICS_DECKS } from './skatePairs.testkit';
import { roll } from './skateSolver.testkit';
import { widestRoom } from './skateTiming.testkit';

/** The least room any press is ever given: a fifth of a second. */
const LEAST_ROOM = 12;
/** The most the Starter Deck is given, and the most any deck is, in steps. */
const STARTER_MOST = 28;
const ANY_MOST = 34;

/** Every pattern with an enemy in it. */
const ATTACKS: readonly Pattern[] = [...ENEMY_TYPES, 'double'];

/** Frames that give a level's starting speed and its top speed, without and with Turbo. */
const STEADY = [0, 100000].flatMap((frame) => [0, 100000].map((turbo) => ({ frame, turbo })));

function attack(pattern: Pattern, board: BoardId, frame: number, turbo: number, rearBomb: boolean): Run {
  const run = createRun(board, 'extreme');
  run.frame = frame;
  run.turbo = turbo;
  run.spawn = 1e9;
  spawnPattern(run, pattern, roll({ state: 1 }));
  if (!rearBomb) run.items = run.items.filter((o) => !o.rear);
  return run;
}

describe("Extreme's enemies ask for a well-timed jump", () => {
  it.each(ATTACKS)(
    '%s: still enough room on every deck at every speed, and the rear bomb never adds any',
    (pattern) => {
      for (const board of PHYSICS_DECKS) {
        for (const { frame, turbo } of STEADY) {
          const where = `${board}, frame ${frame}, Turbo ${turbo}`;
          const room = widestRoom(attack(pattern, board, frame, turbo, true), 60);
          const without = widestRoom(attack(pattern, board, frame, turbo, false), 60);
          expect(room, where).toBeGreaterThanOrEqual(LEAST_ROOM);
          expect(room, where).toBeLessThanOrEqual(board === 'basic' ? STARTER_MOST : ANY_MOST);
          // On the Starter Deck it takes some away, except at top speed with Turbo. There, and at
          // top speed on the Air Deck, the chaser, roller and monster are already this tight
          // without it.
          if (board === 'basic' && !(frame > 0 && turbo > 0)) expect(room, where).toBeLessThan(without);
          else expect(room, where).toBeLessThanOrEqual(without);
        }
      }
    },
    60000,
  );
});
