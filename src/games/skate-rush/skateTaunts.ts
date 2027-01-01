/**
 * Skate Rush 3 — the heckling: a put-down at the top of the screen, a new one every few seconds,
 * and a last one after the crash. Extreme does it all run long. On Hard and Extreme the devil
 * (skateDevil.ts) has lines of his own, meaner in the mines and meanest when he comes himself.
 * They run down the skater's chances and skating, and nothing else about whoever is playing.
 *
 * Called by: src/games/skate-rush/SkateRushScene.ts
 * Tested by: src/games/skate-rush/skateTaunts.test.ts
 */
import type { MessageKey } from '../../i18n';
import type { Run } from './skateRules';

export const TAUNT_KEYS = [
  'skate.taunt.noChance',
  'skate.taunt.giveUp',
  'skate.taunt.luck',
  'skate.taunt.crashComing',
  'skate.taunt.notGoodEnough',
  'skate.taunt.easyMode',
  'skate.taunt.birds',
  'skate.taunt.yourBest',
  'skate.taunt.doomed',
  'skate.taunt.runningOut',
  'skate.taunt.tooBad',
  'skate.taunt.quit',
] as const satisfies readonly MessageKey[];

export const CRASH_TAUNT_KEY: MessageKey = 'skate.taunt.crashed';

/** What the devil says as he stops the run, and as he leaves it. */
export const DEVIL_INTRO_KEY: MessageKey = 'skate.devil.intro';
export const DEVIL_BEATEN_KEY: MessageKey = 'skate.devil.beaten';

export const MINES_TAUNT_KEYS = [
  'skate.devil.mines.noOneLeaves',
  'skate.devil.mines.finished',
  'skate.devil.mines.better',
  'skate.devil.mines.lastJump',
  'skate.devil.mines.tooFast',
  'skate.devil.mines.whyTry',
] as const satisfies readonly MessageKey[];

export const BOSS_TAUNT_KEYS = [
  'skate.devil.boss.dodge',
  'skate.devil.boss.dare',
  'skate.devil.boss.never',
  'skate.devil.boss.pointless',
  'skate.devil.boss.hopeless',
  'skate.devil.boss.worst',
] as const satisfies readonly MessageKey[];

/** How long each one stays up: 4 seconds of 60 Hz steps. */
export const TAUNT_STEPS = 240;

/**
 * What to say at this moment of a run, if anything. They come round in order, starting from the
 * one numbered `first`, so each run can open with a different one and none comes twice in a row.
 */
export function tauntFor(run: Pick<Run, 'level' | 'frame' | 'over' | 'devil'>, first: number): MessageKey | undefined {
  const { stage, wait = 0 } = run.devil ?? {};
  const turn = Math.floor(run.frame / TAUNT_STEPS);
  if (run.over) return run.level === 'extreme' || (stage && stage !== 'after') ? CRASH_TAUNT_KEY : undefined;
  if (stage === 'cutscene') return DEVIL_INTRO_KEY;
  if (stage === 'mines' || stage === 'flipped') return MINES_TAUNT_KEYS[turn % MINES_TAUNT_KEYS.length];
  if (stage === 'boss') return BOSS_TAUNT_KEYS[turn % BOSS_TAUNT_KEYS.length];
  if (stage === 'after' && wait > 0) return DEVIL_BEATEN_KEY;
  if (run.level !== 'extreme') return undefined;
  return TAUNT_KEYS[(first + turn) % TAUNT_KEYS.length];
}
