/**
 * Skate Rush 3 — the four difficulty levels, as numbers. Each is a clear step up from the one
 * before, measured by the reaction time it asks for (skateLevelOrder.test.ts), and even Easy is
 * quicker than the first game ever was. As in skateRules.ts, speeds are pixels per 60 Hz step and
 * distances are pixels ahead of the skater.
 *
 * Called by: src/games/skate-rush/skateRules.ts, skateArt.ts, SkateRushScene.ts
 * Tested by: src/games/skate-rush/skateLevels.test.ts, skateFairness*.test.ts
 */

export const LEVEL_IDS = ['easy', 'medium', 'hard', 'extreme'] as const;
export type LevelId = (typeof LEVEL_IDS)[number];

/** How much bigger a boss enemy is than the ordinary one. */
export const BOSS_SCALE = 1.2;

/** An enemy that outruns the scroll: its extra speed, and how close it is when it puts it on. */
export interface Rush {
  readonly bonus: number;
  readonly trigger: number;
}

export interface Level {
  /**
   * The world speed at the start of a run, the most it speeds up to, and how many steps it takes
   * to gain 1 px a step on the way there.
   */
  readonly speed: { readonly start: number; readonly top: number; readonly ramp: number };
  readonly rushers: Readonly<Record<'roller' | 'chaser' | 'monster', Rush>>;
  /** How high the hoppers bounce. */
  readonly hops: Readonly<Record<'animal' | 'robot', number>>;
  /** Where a flyer locks on to the skater's height and starts its dive, and where it levels out. */
  readonly swoop: { readonly trigger: number; readonly end: number };
  /** A thrown bomb's extra speed. */
  readonly bombBonus: number;
  /** Whether every enemy is a boss: crowned, bigger, and throwing bombs like the boss. */
  readonly crowned: boolean;
  /** A boss throws one bomb at each of these distances, furthest first. */
  readonly throwAt: readonly number[];
  /**
   * Each boss has one more bomb rolling along behind it, which gets to the skater this many
   * steps after the first bomb does. With none, nothing follows a boss.
   */
  readonly rearBomb: number;
  /** Steps between spawns: a range that tightens, as the score rises, from the first to the second. */
  readonly gapEasy: readonly [number, number];
  readonly gapHard: readonly [number, number];
  /** Extra steps after a boss, or any pattern that may call for a second jump, to land again. */
  readonly rest: number;
  /** The chance that a spawn is a timing course (skateCourses.ts) instead of a single pattern. */
  readonly courses: number;
}

/** The gentlest level: nothing is a boss but the boss, and there is the most room between spawns. */
const EASY: Level = {
  speed: { start: 9, top: 15.5, ramp: 1900 },
  rushers: {
    roller: { bonus: 2.5, trigger: 700 },
    chaser: { bonus: 5.5, trigger: 420 },
    monster: { bonus: 4.5, trigger: 400 },
  },
  hops: { animal: 40, robot: 30 },
  swoop: { trigger: 400, end: 210 },
  bombBonus: 6.5,
  crowned: false,
  throwAt: [640],
  rearBomb: 0,
  gapEasy: [76, 112],
  gapHard: [58, 80],
  rest: 30,
  courses: 0,
};

/**
 * Faster, closer together, and every enemy a boss. A boss follows its bombs in, which already
 * spaces spawns out, so it needs less rest after it.
 */
const MEDIUM: Level = {
  ...EASY,
  speed: { start: 11.5, top: 18, ramp: 1900 },
  crowned: true,
  gapEasy: [72, 104],
  gapHard: [56, 76],
  rest: 12,
};

/** How many times stronger than Medium's an enemy is on the upper levels: its bombs, and its extra speed. */
const STRENGTH = { hard: 1.75, extreme: 2 } as const;

const stronger = ({ bonus, trigger }: Rush, times: number): Rush => ({ bonus: bonus * times, trigger });

/** Faster again, with stronger bosses that throw two bombs, and one spawn in four a timing course. */
const HARD: Level = {
  ...MEDIUM,
  speed: { start: 15.5, top: 23, ramp: 12350 / 7.5 },
  rushers: {
    roller: stronger(MEDIUM.rushers.roller, STRENGTH.hard),
    chaser: stronger(MEDIUM.rushers.chaser, STRENGTH.hard),
    monster: stronger(MEDIUM.rushers.monster, STRENGTH.hard),
  },
  bombBonus: MEDIUM.bombBonus * STRENGTH.hard,
  throwAt: [660, 480],
  gapEasy: [64, 92],
  gapHard: [50, 66],
  rest: 14,
  courses: 1 / 4,
};

/**
 * Much faster than Hard, with bosses twice as strong as Medium's, hazards closer together, and
 * one spawn in three a timing course. Every boss also has a bomb rolling in behind it, so its
 * attack lasts nearly as long as a double jump and the jump has to be timed
 * (skateEnemies.test.ts). Tuned to the edge of what can be done: see skateLevelOrder.test.ts.
 */
const EXTREME: Level = {
  ...HARD,
  speed: { start: 17.5, top: 26, ramp: 12350 / 8.5 },
  rushers: {
    roller: stronger(MEDIUM.rushers.roller, STRENGTH.extreme),
    chaser: stronger(MEDIUM.rushers.chaser, STRENGTH.extreme),
    monster: stronger(MEDIUM.rushers.monster, STRENGTH.extreme),
  },
  bombBonus: MEDIUM.bombBonus * STRENGTH.extreme,
  rearBomb: 66,
  gapEasy: [61, 88],
  gapHard: [48, 63],
  rest: 16,
  courses: 1 / 3,
};

export const LEVELS: Readonly<Record<LevelId, Level>> = {
  easy: EASY,
  medium: MEDIUM,
  hard: HARD,
  extreme: EXTREME,
};
