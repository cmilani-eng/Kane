/**
 * A lockstep transport that prefers a direct link and can move to a backup mid-match.
 *
 * It listens on both from the start, and sends on the direct link until that link is
 * lost. Then it replays the orders the friend may not have received on the backup and
 * keeps sending there. Lockstep messages are safe to repeat (orders and hashes are
 * keyed by tick, the ready frontier only moves forward), so an order that arrives on
 * both links is applied once.
 *
 * A side that sees the friend's ready frontier on the backup knows the friend has
 * moved, and moves too, so one side noticing the lost link is enough.
 */
import type { BattleCommand } from '../gameplay/battlefield/battlefieldCommands';
import { LOCKSTEP_DELAY_MAX_TICKS, type LockstepReady, type LockstepTransport } from './lockstep';

export interface FailoverTransport extends LockstepTransport {
  /** Moves sending to the backup. Safe to call more than once. */
  failover(reason: string): void;
  /** True once sending has moved to the backup. */
  onBackup(): boolean;
  /** Stops reacting to either link (the match is over). */
  stop(): void;
}

export function createFailoverTransport(
  primary: LockstepTransport,
  backup: LockstepTransport,
  onFailover: (reason: string) => void = () => undefined,
): FailoverTransport {
  /** Orders sent that the friend may not have run yet, by the tick they take effect on. */
  const retained = new Map<number, BattleCommand[]>();
  let lastReady: LockstepReady | null = null;
  let peerReadyT = -1;
  let moved = false;
  let stopped = false;
  const stops: Array<() => void> = [];

  const out = (): LockstepTransport => (moved ? backup : primary);

  const failover = (reason: string): void => {
    if (moved || stopped) return;
    moved = true;
    for (const tick of [...retained.keys()].sort((a, b) => a - b)) {
      backup.sendOrders(tick, retained.get(tick)!);
    }
    if (lastReady) backup.sendReady(lastReady);
    onFailover(reason);
  };

  const notePeerReady = (ready: LockstepReady): void => {
    if (ready.t <= peerReadyT) return;
    peerReadyT = ready.t;
    // The friend publishes ready for (their tick + delay), and the delay is never above the
    // maximum, so they have already run every tick at or below `t - max delay`.
    const consumed = peerReadyT - LOCKSTEP_DELAY_MAX_TICKS;
    for (const tick of retained.keys()) {
      if (tick <= consumed) retained.delete(tick);
    }
  };

  return {
    sendOrders(tick, commands) {
      retained.set(tick, [...commands]);
      out().sendOrders(tick, commands);
    },
    onPeerOrders(listener) {
      const a = primary.onPeerOrders(listener);
      const b = backup.onPeerOrders(listener);
      const stop = (): void => {
        a();
        b();
      };
      stops.push(stop);
      return stop;
    },
    sendReady(ready) {
      if (!lastReady || ready.t > lastReady.t) lastReady = ready;
      out().sendReady(ready);
    },
    onPeerReady(listener) {
      const a = primary.onPeerReady((ready) => {
        notePeerReady(ready);
        listener(ready);
      });
      const b = backup.onPeerReady((ready) => {
        notePeerReady(ready);
        listener(ready);
        // The friend only writes here after losing the direct link.
        failover('peer');
      });
      const stop = (): void => {
        a();
        b();
      };
      stops.push(stop);
      return stop;
    },
    sendHash(tick, hash) {
      out().sendHash(tick, hash);
    },
    onPeerHash(listener) {
      const a = primary.onPeerHash(listener);
      const b = backup.onPeerHash(listener);
      const stop = (): void => {
        a();
        b();
      };
      stops.push(stop);
      return stop;
    },
    pruneThrough(tick) {
      if (moved) backup.pruneThrough?.(tick);
    },
    failover,
    onBackup: () => moved,
    stop() {
      stopped = true;
      for (const stop of stops.splice(0)) stop();
    },
  };
}
