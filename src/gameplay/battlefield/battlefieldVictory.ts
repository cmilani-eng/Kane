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

/** Why the match ended (for end-screen copy). */
export function matchEndReason(
  world: BattlefieldWorld,
  result: Exclude<MatchResult, 'ongoing'>,
): MatchEndReason {
  const winMs = CORE_FRAGMENT.holdWinMs;
  if (result === 'victory' && (world.playerCoreHoldMs ?? 0) >= winMs) {
    return 'core_hold';
  }
  if (result === 'defeat' && (world.enemyCoreHoldMs ?? 0) >= winMs) {
    return 'core_hold';
  }
  if (result === 'victory' && !keepAlive(world, 'enemy')) return 'keep';
  if (result === 'defeat' && !keepAlive(world, 'player')) return 'keep';
  // Older code paths could report wipe; live matches only end on keep or CORE hold.
  return 'keep';
}
