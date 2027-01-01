/**
 * Skate Rush 3 — the devil's part of a Hard or Extreme run: its numbers, and what a run keeps
 * about it. The other two levels never meet him.
 *  1. At the third world he holds the run still ("IT ENDS NOW!") and sends the skater to the
 *     mines: much faster, with a rainbow trailing behind.
 *  2. Past the mines the skater gets a Shield and the screen is upside down for a while.
 *  3. Then he comes himself: nothing else spawns, and he fires rays. A low one has to be jumped,
 *     a high one kills whoever is in the air. The screen keeps going to static.
 *  4. After his last ray the run goes on as before, a bit faster and with the rainbow kept.
 * skateRules.ts steps it (`stepDevil`), so the fairness tests, which play whole Hard and Extreme
 * runs, play through all of it too.
 *
 * Called by: src/games/skate-rush/skateRules.ts, skateTaunts.ts, skateDevilArt.ts, SkateRushScene.ts
 * Tested by: src/games/skate-rush/skateDevil.test.ts, skateFairness.{hard,extreme}.test.ts
 */
import type { LevelId } from './skateLevels';

export const DEVIL_LEVELS: readonly LevelId[] = ['hard', 'extreme'];

export type DevilStage = 'cutscene' | 'mines' | 'flipped' | 'boss' | 'after';

/** Never changed in place, only replaced: copies of a run (the test bots make many) share it. */
export interface Devil {
  readonly stage: DevilStage;
  /**
   * Steps left: of the cutscene, of the flash after the teleport, until the boss's next ray, or
   * of his parting words.
   */
  readonly wait: number;
  /** Rays the boss has still to fire, and whether the next one goes high. */
  readonly shots: number;
  readonly high: boolean;
  /** How high the skater was on each of the last steps, newest first: the rainbow. */
  readonly trail: readonly number[];
}

/** The score each part starts at. The third world starts at 360. */
export const DEVIL_SCORE = { cutscene: 360, flipped: 540, boss: 630 } as const;

export const CUTSCENE_STEPS = 210;
/** The white flash going into the mines, and out of the cutscene. */
export const FLASH_STEPS = 30;
export const TRAIL_STEPS = 14;

/**
 * How much further along its speed ramp a run is in each part. It is never past the level's top
 * speed, which is as fast as the level is proved beatable at, so late in a run it adds nothing.
 */
export const DEVIL_SPEED: Readonly<Record<DevilStage, number>> = { cutscene: 0, mines: 3, flipped: 3, boss: 3, after: 1 };

export const BOSS = {
  shots: 12,
  /** Steps from one ray to the next: time to land from jumping one before the next arrives. */
  gap: [80, 110],
  /** The chance that a ray goes high. */
  high: 0.4,
  /** How long before a ray he shows where it will go. */
  warn: 30,
  /** Steps after his last ray before he leaves: it has gone by. */
  leave: 120,
  /** How long his parting words stay up. */
  lastWords: 240,
} as const;

/** A ray's width, how far up a low one reaches, and how far above the ground a high one stops. */
export const RAY = { w: 70, low: 30, high: 66 } as const;

export const inMines = (devil: Devil | undefined): boolean => devil?.stage === 'mines';

/** Whether the boss has the screen in static right now: three quarters of a second in every five. */
export const staticOn = (devil: Devil | undefined, frame: number): boolean => devil?.stage === 'boss' && frame % 300 < 45;
