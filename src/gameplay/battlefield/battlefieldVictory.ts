/**
 * Victory / defeat — keep destroyed or CORE hold win.
 *
 * A "wipe" (army + barracks gone while the keep still stands) is not used: the
 * keep trains workers who can rebuild, and at match start neither side has
 * barracks yet, so wipe would fire incorrectly.
 */
import { CORE_FRAGMENT } from './battlefieldCoreFragments';
import { keepAlive } from './battlefieldCombat';
import type { BattlefieldWorld } from './battlefieldWorld';

export type MatchResult = 'ongoing' | 'victory' | 'defeat';

/** The result as seen from `team`: the simulation reports it from the player side. */
export function resultForTeam(result: MatchResult, team: 'player' | 'enemy'): MatchResult {
  if (team === 'player' || result === 'ongoing') return result;
  return result === 'victory' ? 'defeat' : 'victory';
}

/** Why the match ended (for end-screen copy). `wipe` is kept for older summaries only. */
export type MatchEndReason = 'keep' | 'wipe' | 'core_hold' | null;

export function evaluateMatch(world: BattlefieldWorld): MatchResult {
  if (!keepAlive(world, 'player')) return 'defeat';
  if (!keepAlive(world, 'enemy')) return 'victory';

  const winMs = CORE_FRAGMENT.holdWinMs;
  if ((world.playerCoreHoldMs ?? 0) >= winMs) return 'victory';
  if ((world.enemyCoreHoldMs ?? 0) >= winMs) return 'defeat';

  return 'ongoing';
}

/** Why the match ended (for end-screen copy). `result` is the viewer's own. */
export function matchEndReason(
  world: BattlefieldWorld,
  result: Exclude<MatchResult, 'ongoing'>,
): MatchEndReason {
  const hostWon = (result === 'victory') === (world.controlTeam === 'player');
  const winnerHoldMs = (hostWon ? world.playerCoreHoldMs : world.enemyCoreHoldMs) ?? 0;
  // Live matches only end on keep or CORE hold.
  return winnerHoldMs >= CORE_FRAGMENT.holdWinMs ? 'core_hold' : 'keep';
}
