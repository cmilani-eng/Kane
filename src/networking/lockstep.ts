/**
 * Lockstep for a two-player match. An order takes effect a few ticks after it is
 * given, so both clients can apply the same orders on the same tick. A client does
 * not run tick N until it has the other player's orders for N, which keeps the two
 * simulations in step without sending the whole match.
 *
 * Empty ticks are not written as command children. Instead each side publishes a
 * ready frontier: every tick at or below that value without a command payload is
 * treated as an empty order list. That cuts idle Realtime Database traffic from
 * one new child per tick down to overwrites of a single ready node (plus real
 * orders when someone issues a command).
 */
import { compareBattleCommands, type BattleCommand } from '../gameplay/battlefield/battlefieldCommands';

/** Ticks between giving an order and it taking effect: 300 ms at a 50 ms step. */
export const LOCKSTEP_DELAY_TICKS = 6;

/**
 * How often an idle side refreshes its ready frontier (in ticks). Real orders
 * always bump ready immediately after their command write lands.
 */
export const LOCKSTEP_READY_HEARTBEAT_TICKS = 2;

export interface LockstepTransport {
  /**
   * Sends this player's non-empty orders that take effect on `tick`. Empty lists
   * are omitted; the ready frontier covers them.
   */
  sendOrders(tick: number, commands: readonly BattleCommand[]): void;
  /** Calls `listener` for each non-empty batch the other player sends. Returns the stop function. */
  onPeerOrders(listener: (tick: number, commands: BattleCommand[]) => void): () => void;
  /**
   * Publishes the highest tick for which this player has finished sending orders
   * (empty ticks included). Ticks at or below this value with no command child
   * are empty.
   */
  sendReady(tick: number): void;
  /** Calls `listener` whenever the peer's ready frontier advances. */
  onPeerReady(listener: (tick: number) => void): () => void;
  sendHash(tick: number, hash: string): void;
  onPeerHash(listener: (tick: number, hash: string) => void): () => void;
  /** Removes this player's command and hash nodes at or before `tick`, if supported. */
  pruneThrough?(tick: number): void;
}

export function createLockstep(transport: LockstepTransport, delay = LOCKSTEP_DELAY_TICKS) {
  /** Orders given here, keyed by the tick they take effect on, until that tick is sent. */
  const outbox = new Map<number, BattleCommand[]>();
  /** Orders this player sent for a tick, kept until the tick runs. */
  const sent = new Map<number, BattleCommand[]>();
  /** The other player's orders by tick, kept until the tick runs. */
  const peer = new Map<number, BattleCommand[]>();
  const peerHashes = new Map<number, string>();
  const localHashes = new Map<number, string>();
  /** Highest tick the peer has fully published (empties included). */
  let peerReady = -1;
  /** Highest tick this side has published on the ready frontier. */
  let localReadySent = -1;

  const stopOrders = transport.onPeerOrders((tick, commands) => peer.set(tick, commands));
  const stopReady = transport.onPeerReady((tick) => {
    if (tick > peerReady) peerReady = tick;
  });
  const stopHashes = transport.onPeerHash((tick, hash) => peerHashes.set(tick, hash));

  const publishReady = (tick: number, force: boolean): void => {
    if (!force && tick - localReadySent < LOCKSTEP_READY_HEARTBEAT_TICKS) return;
    localReadySent = tick;
    transport.sendReady(tick);
  };

  return {
    /** Records an order given while `currentTick` is the next tick to run. */
    issue(currentTick: number, command: BattleCommand): void {
      const at = currentTick + delay;
      outbox.set(at, [...(outbox.get(at) ?? []), command]);
    },

    /**
     * True once the other player's orders for `tick` are known: either an explicit
     * batch arrived, or their ready frontier has passed the tick (meaning empty).
     */
    canRun(tick: number): boolean {
      return tick < delay || peer.has(tick) || peerReady >= tick;
    },

    /**
     * Call once before running `tick`, after `canRun(tick)` is true. Sends this player's
     * orders for `tick + delay` and returns every order that takes effect on `tick`, from
     * both players. The caller applies them in the schedule's fixed order.
     */
    beginTick(tick: number): BattleCommand[] {
      const at = tick + delay;
      const mine = outbox.get(at) ?? [];
      outbox.delete(at);
      sent.set(at, mine);
      if (mine.length > 0) {
        // Transport advances the ready frontier only after the command write lands,
        // so the peer never treats a non-empty tick as empty.
        transport.sendOrders(at, mine);
        localReadySent = at;
      } else {
        publishReady(at, false);
      }

      const ours = sent.get(tick) ?? [];
      sent.delete(tick);
      const theirs = peer.get(tick) ?? [];
      peer.delete(tick);
      return [...ours, ...theirs].sort(compareBattleCommands);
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
     * Asks the transport to drop command and hash nodes that both sides have already
     * applied. Safe once `tick` has finished running locally.
     */
    pruneThrough(tick: number): void {
      transport.pruneThrough?.(tick);
    },

    stop(): void {
      stopOrders();
      stopReady();
      stopHashes();
    },
  };
}

export type Lockstep = ReturnType<typeof createLockstep>;
