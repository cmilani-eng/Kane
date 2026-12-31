/**
 * What a two-player match needs to come back after a page reload, kept in the tab's
 * session storage. The battle is deterministic, so the match's start data plus every
 * order that was applied, tick by tick, rebuilds it exactly: the reloaded page replays
 * the log and carries on from the tick it had reached.
 *
 * - `match`: how the battle was started (written once).
 * - `t.<tick>`: the orders applied on a tick, both players', only for ticks that had any.
 * - `pos`: the last tick run and this side's lockstep position (rewritten every tick).
 */
import type { BattleCommand } from '../gameplay/battlefield/battlefieldCommands';
import type { LockstepResume } from './lockstep';

const PREFIX = 'kane.rejoin.';
/** A match left for longer than this is over: the friend has been given the win by then. */
export const REJOIN_MAX_AGE_MS = 25_000;

export interface RejoinPos extends LockstepResume {
  /** This side's order delay when the page went away. */
  delay: number;
  /** `Date.now()` when this was written. */
  at: number;
}

export interface RejoinState<Start> {
  start: Start;
  pos: RejoinPos;
  /** Orders applied on each tick that had any, through `pos.ranThrough`. */
  ticks: Map<number, BattleCommand[]>;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

function tabStore(): Store | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

function put(store: Store | null, key: string, value: unknown): void {
  try {
    store?.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the match goes on, it just cannot be rejoined */
  }
}

export function clearRejoin(store: Store | null = tabStore()): void {
  if (!store) return;
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  for (const key of keys) store.removeItem(key);
}

/** Starts a fresh log for a new match. */
export function saveRejoinStart(start: unknown, store: Store | null = tabStore()): void {
  clearRejoin(store);
  put(store, 'match', start);
}

export function saveRejoinTick(tick: number, commands: BattleCommand[], store: Store | null = tabStore()): void {
  put(store, `t.${tick}`, commands);
}

export function saveRejoinPos(pos: RejoinPos, store: Store | null = tabStore()): void {
  put(store, 'pos', pos);
}

/** The match this tab was in, if it was left recently enough to still be going. */
export function loadRejoin<Start>(now = Date.now(), store: Store | null = tabStore()): RejoinState<Start> | null {
  if (!store) return null;
  try {
    const start = JSON.parse(store.getItem(PREFIX + 'match') ?? 'null') as Start | null;
    const pos = JSON.parse(store.getItem(PREFIX + 'pos') ?? 'null') as RejoinPos | null;
    if (!start || !pos || !Number.isInteger(pos.ranThrough) || now - pos.at > REJOIN_MAX_AGE_MS) return null;
    const ticks = new Map<number, BattleCommand[]>();
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (!key?.startsWith(PREFIX + 't.')) continue;
      const tick = Number(key.slice(PREFIX.length + 2));
      if (tick <= pos.ranThrough) ticks.set(tick, JSON.parse(store.getItem(key) ?? '[]') as BattleCommand[]);
    }
    return { start, pos, ticks };
  } catch {
    return null;
  }
}
