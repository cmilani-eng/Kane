/**
 * Chess Masters — saved progress (upgrade points, bought upgrades and power-ups, which upgrades each side
 * uses against the computer, results against it and the last choices) in localStorage, as one
 * JSON value under `kane.chessMasters.v1` like the other games. Everything read back is
 * checked, so a hand-edited or older value can never break the game. Two-player games never
 * read or change the upgrades here.
 *
 * Called by: src/games/chess-masters/ChessMastersScene.ts
 * Tested by: src/games/chess-masters/chessStore.test.ts
 */
import { loadJson, saveJson, type StorageLike } from '../../storage/deviceJsonStore';
import { SHOP_POWERS, emptyStock, type PieceType, type ShopPower, type Stock } from './chessCore';
import { TIME_CONTROLS, type TimeControlId } from './chessClock';
import {
  LEVELS,
  CHECKMATE_POINTS,
  START_POINTS,
  UPGRADE_IDS,
  costOf,
  pickPower,
  pickUpgrade,
  pointsEarned,
  stockCost,
  type Level,
  type UpgradeId,
} from './chessUpgrades';

export const STORAGE_KEY = 'kane.chessMasters.v1';
const MAX_POINTS = 9999;

export type PlayAs = 'white' | 'black';

export interface Progress {
  /** Points not yet spent in the Workshop. */
  points: number;
  owned: UpgradeId[];
  /** Workshop power-ups bought: this many of each in every Upgrades game. */
  powers: Stock;
  /** Results against the computer, all modes. */
  wins: number;
  losses: number;
  draws: number;
  playAs: PlayAs;
  blitz: TimeControlId;
  /** The level last played, which Enter picks again. */
  level: Level;
  /** Bought upgrades switched off for games against the computer. A new purchase starts switched on. */
  benched: UpgradeId[];
  /** The computer's upgrades as picked by the player; null while the computer picks its own. */
  foePicks: UpgradeId[] | null;
}

export type GameResult = 'win' | 'draw' | 'loss';

export function emptyProgress(): Progress {
  return {
    points: START_POINTS,
    owned: [],
    powers: emptyStock(),
    wins: 0,
    losses: 0,
    draws: 0,
    playAs: 'white',
    blitz: '3+2',
    level: 'easy',
    benched: [],
    foePicks: null,
  };
}

/** What the player brings to a game against the computer: bought, and not switched off. */
export const upgradesInUse = (progress: Progress): UpgradeId[] => progress.owned.filter((id) => !progress.benched.includes(id));

const wholeNumber = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.min(MAX_POINTS, Math.floor(value)) : fallback;

/** The upgrades named in a saved list, in their usual order and without repeats. */
const knownUpgrades = (value: unknown): UpgradeId[] => {
  const list: unknown[] = Array.isArray(value) ? value : [];
  return UPGRADE_IDS.filter((id) => list.includes(id));
};

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

function clean(raw: unknown): Progress {
  const empty = emptyProgress();
  if (!raw || typeof raw !== 'object') return empty;
  const r = raw as Record<string, unknown>;
  const owned = knownUpgrades(r.owned);
  const powers = (r.powers ?? {}) as Record<string, unknown>;
  return {
    points: wholeNumber(r.points, empty.points),
    owned,
    powers: Object.fromEntries(SHOP_POWERS.map((kind) => [kind, wholeNumber(powers[kind], 0)])) as Stock,
    wins: wholeNumber(r.wins, 0),
    losses: wholeNumber(r.losses, 0),
    draws: wholeNumber(r.draws, 0),
    playAs: oneOf<PlayAs>(r.playAs, ['white', 'black'], empty.playAs),
    blitz: oneOf(r.blitz, TIME_CONTROLS, empty.blitz),
    level: oneOf(r.level, LEVELS, empty.level),
    benched: knownUpgrades(r.benched).filter((id) => owned.includes(id)),
    foePicks: Array.isArray(r.foePicks) ? knownUpgrades(r.foePicks) : null,
  };
}

export function loadProgress(storage?: StorageLike | null): Progress {
  return loadJson(STORAGE_KEY, emptyProgress, clean, storage);
}

export function saveProgress(progress: Progress, storage?: StorageLike | null): void {
  saveJson(STORAGE_KEY, progress, storage);
}

export function buyUpgrade(progress: Progress, id: UpgradeId): { progress: Progress; result: 'bought' | 'owned' | 'short' } {
  const { picks, points, result } = pickUpgrade(progress.owned, progress.points, id);
  return { progress: { ...progress, owned: picks, points }, result };
}

export function buyPower(progress: Progress, kind: ShopPower): { progress: Progress; result: 'bought' | 'short' } {
  const { stock, points, result } = pickPower(progress.powers, progress.points, kind);
  return { progress: { ...progress, powers: stock, points }, result };
}

/** Give every upgrade and power-up back for its full price, to try a different set. */
export function refundUpgrades(progress: Progress): Progress {
  const back = costOf(progress.owned) + stockCost(progress.powers);
  return { ...progress, owned: [], benched: [], powers: emptyStock(), points: Math.min(MAX_POINTS, progress.points + back) };
}

/**
 * Record a game against the computer. Every mode earns points. When the player hand-picked the
 * computer's upgrades it pays as Easy does, so that points cannot be farmed against a weak set.
 * `claim` is what a win by checkmate lets the player add with `claimPoints`; 0 for any other end.
 */
export function finishGame(
  progress: Progress,
  game: { level: Level; result: GameResult; captured: readonly PieceType[]; handPicked?: boolean; checkmate?: boolean },
): { progress: Progress; earned: number; claim: number } {
  const level = game.handPicked ? 'easy' : game.level;
  const earned = pointsEarned(game.captured, game.result, level);
  return {
    progress: {
      ...claimPoints(progress, earned),
      wins: progress.wins + (game.result === 'win' ? 1 : 0),
      losses: progress.losses + (game.result === 'loss' ? 1 : 0),
      draws: progress.draws + (game.result === 'draw' ? 1 : 0),
    },
    earned,
    claim: game.checkmate && game.result === 'win' ? CHECKMATE_POINTS[level] : 0,
  };
}

export const claimPoints = (progress: Progress, points: number): Progress => ({
  ...progress,
  points: Math.min(MAX_POINTS, progress.points + points),
});
