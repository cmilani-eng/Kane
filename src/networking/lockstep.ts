/**
 * Lockstep for a two-player match. An order takes effect a few ticks after it is
 * given, so both clients can apply the same orders on the same tick. A client does
 * not run tick N until it has the other player's orders for N, which keeps the two
 * simulations in step without sending the whole match.
 *
 * Empty ticks are not written as command children. Instead each side publishes a
 * ready frontier `{ t, c }`: `t` is the highest fully published tick, and `c` lists
 * ticks in that window that have a command payload. The peer fills missing ticks
 * as empty only when they are not in `c`, so a ready event that races ahead of
 * `onChildAdded` cannot turn a real order into an empty list.
 */
import { SIM_STEP_MS } from '../gameplay/battlefield/battlefieldSimStep';
import { compareBattleCommands, type BattleCommand } from '../gameplay/battlefield/battlefieldCommands';

/** Ticks between giving an order and it taking effect: 300 ms at a 50 ms step. */
export const LOCKSTEP_DELAY_TICKS = 6;

/** Floor / ceiling for adaptive delay (ticks). */
export const LOCKSTEP_DELAY_MIN_TICKS = 4;
export const LOCKSTEP_DELAY_MAX_TICKS = 12;

/**
 * Slack on top of the one-way trip: a frame on the sending side before the order
 * leaves, a frame on the receiving side before it is read, and some network jitter.
 */
export const LOCKSTEP_JITTER_SLACK_MS = 60;

/**
 * Maps a measured round-trip into lockstep delay ticks. An order issued at `t` has to
 * cross the link once (half the round-trip) and survive frame and network jitter
 * before the peer runs `t + delay`, plus one tick of safety. Clamped so a LAN match
 * stays snappy and a bad link does not explode.
 */
export function delayTicksFromRttMs(rttMs: number, stepMs = SIM_STEP_MS): number {
  if (!Number.isFinite(rttMs) || rttMs < 0) return LOCKSTEP_DELAY_TICKS;
  const ticks = Math.ceil((rttMs / 2 + LOCKSTEP_JITTER_SLACK_MS) / stepMs) + 1;
  return Math.min(LOCKSTEP_DELAY_MAX_TICKS, Math.max(LOCKSTEP_DELAY_MIN_TICKS, ticks));
}

/**
 * How often an idle side refreshes its ready frontier (in ticks). Real orders
 * always bump ready immediately after their command write lands. A database
 * transport uses this to keep its write count down; a data channel can afford
 * every tick, which buys one more tick of slack against jitter.
 */
export const LOCKSTEP_READY_HEARTBEAT_TICKS = 2;
/** This many waits within the window raise the delay by a tick (see `noteStall`). */
const STALLS_TO_RAISE = 3;
const STALL_WINDOW_TICKS = 200;

/** Ready frontier payload: highest published tick, plus ticks that carry commands. */
export interface LockstepReady {
  /** Highest tick this player has fully published (empties included). */
  t: number;
  /** Ticks at or below `t` that have a non-empty command child (still in flight or present). */
  c: number[];
}

export interface LockstepTransport {
  /**
   * Sends this player's non-empty orders that take effect on `tick`. Empty lists
   * are omitted; the ready frontier covers them. The transport must advance ready
   * only after the command write is durable, and must list `tick` in ready.`c`.
   */
  sendOrders(tick: number, commands: readonly BattleCommand[]): void;
  /**
   * Calls `listener` for each non-empty batch the other player sends. Pass `null`
   * commands when the peer payload is corrupt so lockstep can abort as out-of-sync.
   * Returns the stop function.
   */
  onPeerOrders(listener: (tick: number, commands: BattleCommand[] | null) => void): () => void;
  /**
   * Publishes the ready frontier. Ticks at or below `ready.t` that are not in
   * `ready.c` and have no command child are empty.
   */
  sendReady(ready: LockstepReady): void;
  /** Calls `listener` whenever the peer's ready frontier advances. */
  onPeerReady(listener: (ready: LockstepReady) => void): () => void;
  sendHash(tick: number, hash: string): void;
  onPeerHash(listener: (tick: number, hash: string) => void): () => void;
  /** Removes this player's command and hash nodes at or before `tick`, if supported. */
  pruneThrough?(tick: number): void;
}

/** Where this side stood in a match, for carrying on after a page reload. */
export interface LockstepResume {
  /** The last tick this side ran. */
  ranThrough: number;
  /** The highest tick this side had declared (orders sent or declared empty). */
  readyT: number;
  /** The delay the match started with. */
  startDelay: number;
  /** Orders this side had sent for ticks it had not run yet. */
  sent: Array<[number, BattleCommand[]]>;
}

export function createLockstep(
  transport: LockstepTransport,
  delay = LOCKSTEP_DELAY_TICKS,
  readyEveryTicks = LOCKSTEP_READY_HEARTBEAT_TICKS,
  resume?: LockstepResume,
) {
  /** The delay both sides started with: no order from either side exists before this tick. */
  const startDelay = resume?.startDelay ?? delay;
  /** Ticks this side declared before a reload: their orders are fixed, nothing new goes there. */
  const declaredThrough = resume?.readyT ?? -1;
  let catchingUp = false;
  let stallWindowTick = 0;
  let stallsInWindow = 0;
  /** Orders given here, keyed by the tick they take effect on, until that tick is sent. */
  const outbox = new Map<number, BattleCommand[]>();
  /** Orders this player sent for a tick, kept until the tick runs. */
  const sent = new Map<number, BattleCommand[]>(resume?.sent);
  /** The other player's orders by tick, kept until the tick runs. */
  const peer = new Map<number, BattleCommand[]>();
  const peerHashes = new Map<number, string>();
  const localHashes = new Map<number, string>();
  /** Highest tick this side has published on the ready frontier. */
  let localReadySent = declaredThrough;
  /** Highest ready.t observed from the peer (what they have published, not what they have run). */
  let peerReadyT = -1;
  /** Ticks the peer said carry commands but whose payloads have not arrived yet. */
  const peerExpectCmd = new Set<number>();
  /** First tick with a corrupt peer payload — sticky until read by desyncTick. */
  let poisonTick: number | null = null;
  /** Highest tick already run here. Anything the peer repeats for it or earlier is ignored. */
  let ranThrough = resume?.ranThrough ?? -1;
  /** Ticks at or below this are already known from the peer (orders or declared empty). */
  let filledThrough = ranThrough;

  const stopOrders = transport.onPeerOrders((tick, commands) => {
    if (commands === null) {
      if (poisonTick === null) poisonTick = tick;
      return;
    }
    peerExpectCmd.delete(tick);
    // A repeat for a tick that already ran (a second transport replaying it) is not news.
    if (tick <= ranThrough) return;
    peer.set(tick, commands);
  });
  const stopReady = transport.onPeerReady((ready) => {
    if (ready.t > peerReadyT) peerReadyT = ready.t;
    // Cap how many command ticks we wait on from one ready message (stall griefing).
    const listed = ready.c.filter((tick) => tick <= ready.t && tick > ranThrough).slice(0, 32);
    for (const tick of listed) {
      if (!peer.has(tick)) peerExpectCmd.add(tick);
    }
    // Fill only ticks the peer declared empty. Ticks in `c` wait for onPeerOrders.
    // Start past what earlier ready messages covered, so a long match does not rescan from 0.
    for (let tick = Math.max(filledThrough, ranThrough) + 1; tick <= ready.t; tick++) {
      if (peerExpectCmd.has(tick) || peer.has(tick)) continue;
      peer.set(tick, []);
    }
    if (ready.t > filledThrough) filledThrough = ready.t;
  });
  const stopHashes = transport.onPeerHash((tick, hash) => peerHashes.set(tick, hash));

  const publishReady = (tick: number, force: boolean): void => {
    if (!force && tick - localReadySent < readyEveryTicks) return;
    localReadySent = tick;
    transport.sendReady({ t: tick, c: [] });
  };

  if (resume) {
    // The last messages before the reload may never have left the page. The friend ignores
    // a repeat, so say again what was pending, then where the frontier stood.
    for (const [tick, commands] of [...sent].sort((a, b) => a[0] - b[0])) {
      if (commands.length > 0) transport.sendOrders(tick, commands);
    }
    transport.sendReady({ t: declaredThrough, c: [] });
  }

  return {
    /** What `createLockstep` needs to carry on from here after a page reload. */
    position(): LockstepResume {
      return {
        ranThrough,
        readyT: localReadySent,
        startDelay,
        sent: [...sent].filter(([, commands]) => commands.length > 0),
      };
    },

    /** Records an order given while `currentTick` is the next tick to run. */
    issue(currentTick: number, command: BattleCommand): void {
      const at = currentTick + delay;
      outbox.set(at, [...(outbox.get(at) ?? []), command]);
    },

    /**
     * True once the other player's orders for `tick` are known. Ready alone never
     * counts for a tick listed in `c` until the command payload arrives.
     */
    canRun(tick: number): boolean {
      return tick < startDelay || peer.has(tick);
    },

    /**
     * True while this side should run faster than real time to catch up. It starts when
     * `tick`, the next to run here, trails the friend's frontier by more than any delay
     * allows (after a reload or a long freeze), and lasts until the gap is back to this
     * side's own delay. Left alone, this side would stay behind and the friend would
     * wait on every tick.
     */
    behind(tick: number): boolean {
      const lead = peerReadyT - tick;
      if (lead > LOCKSTEP_DELAY_MAX_TICKS) catchingUp = true;
      else if (lead <= delay) catchingUp = false;
      return catchingUp;
    },

    /**
     * Call once before running `tick`, after `canRun(tick)` is true. Sends this player's
     * orders for `tick + delay` and returns every order that takes effect on `tick`, from
     * both players. The caller applies them in the schedule's fixed order.
     */
    beginTick(tick: number): BattleCommand[] {
      const at = tick + delay;
      // Usually one entry, at `at`. After the delay was raised, orders queued under the old
      // delay sit at earlier ticks this side has already declared; they move to `at`.
      const mine: BattleCommand[] = [];
      for (const key of [...outbox.keys()].sort((a, b) => a - b)) {
        if (key > at || at <= declaredThrough) break;
        mine.push(...outbox.get(key)!);
        outbox.delete(key);
      }
      if (at <= declaredThrough) {
        // Declared before the reload: new orders wait in the outbox for the next free tick.
      } else if (mine.length > 0) {
        sent.set(at, mine);
        // Transport lists `at` in ready.c and advances ready only after the cmd write.
        transport.sendOrders(at, mine);
        localReadySent = at;
      } else {
        publishReady(at, false);
      }

      const ours = sent.get(tick) ?? [];
      sent.delete(tick);
      const theirs = peer.get(tick) ?? [];
      peer.delete(tick);
      if (tick > ranThrough) ranThrough = tick;
      return [...ours, ...theirs].sort(compareBattleCommands);
    },

    /**
     * Gives this side's orders more time to arrive, from the next tick on. Each side's
     * delay is its own: the friend only waits for this side's ready frontier, so the two
     * need not change together. The delay never goes down, since a lower one would
     * schedule orders on ticks already declared empty.
     */
    raiseDelay(ticks: number): void {
      const next = Math.min(LOCKSTEP_DELAY_MAX_TICKS, Math.floor(ticks));
      if (next > delay) delay = next;
    },

    /**
     * Tells lockstep the battle had to wait at `tick`. Three waits within ten seconds mean
     * the link is slower or less steady than measured, so this side's delay goes up a tick:
     * a little more input lag for a battle that stops stuttering. Returns the delay now.
     */
    noteStall(tick: number): number {
      if (tick - stallWindowTick > STALL_WINDOW_TICKS) {
        stallWindowTick = tick;
        stallsInWindow = 0;
      }
      if (++stallsInWindow >= STALLS_TO_RAISE) {
        stallsInWindow = 0;
        stallWindowTick = tick;
        delay = Math.min(LOCKSTEP_DELAY_MAX_TICKS, delay + 1);
      }
      return delay;
    },

    /** Records and sends this player's state hash for `tick`. */
    recordHash(tick: number, hash: string): void {
      localHashes.set(tick, hash);
      transport.sendHash(tick, hash);
    },

    /**
     * Compares the hashes recorded so far with the other player's. Returns the first tick
     * where they differ, or null. Ticks compared are forgotten; ticks still waiting for the
     * other player stay until they arrive.
     */
    desyncTick(): number | null {
      if (poisonTick !== null) return poisonTick;
      let mismatch: number | null = null;
      for (const [tick, hash] of [...localHashes.entries()].sort((a, b) => a[0] - b[0])) {
        const theirs = peerHashes.get(tick);
        if (theirs === undefined) continue;
        localHashes.delete(tick);
        peerHashes.delete(tick);
        if (theirs !== hash && mismatch === null) mismatch = tick;
      }
      return mismatch;
    },

    /**
     * Asks the transport to drop command and hash nodes the peer has already consumed.
     * The peer publishes ready for `runTick + their delay` when they run `runTick`, and
     * their delay may have been raised up to the maximum, so they have surely consumed
     * our orders for tick T once `peerReadyT >= T + max delay`. Never prune from
     * local sim alone — that can delete payloads a lagging peer still needs.
     */
    pruneApplied(localTick: number, margin = 4): void {
      const peerRanThrough = peerReadyT - LOCKSTEP_DELAY_MAX_TICKS;
      const pruneAt = Math.min(localTick, peerRanThrough) - margin;
      if (pruneAt >= 0) transport.pruneThrough?.(pruneAt);
    },

    stop(): void {
      stopOrders();
      stopReady();
      stopHashes();
    },
  };
}

export type Lockstep = ReturnType<typeof createLockstep>;
