import { describe, expect, it, vi } from 'vitest';
import type { BattleCommand } from '../gameplay/battlefield/battlefieldCommands';
import { createFailoverTransport } from './failoverTransport';
import { createLockstep, LOCKSTEP_DELAY_MAX_TICKS, type LockstepReady, type LockstepTransport } from './lockstep';

type OrderListener = (tick: number, commands: BattleCommand[] | null) => void;
type ReadyListener = (ready: LockstepReady) => void;

/** One direction of a link: what was sent on it, and hooks to deliver to the listener. */
function fakeLink() {
  const sent: Array<['o', number, BattleCommand[]] | ['r', LockstepReady] | ['h', number, string]> = [];
  const orders = new Set<OrderListener>();
  const ready = new Set<ReadyListener>();
  const hashes = new Set<(tick: number, hash: string) => void>();
  const pruned: number[] = [];
  const transport: LockstepTransport = {
    sendOrders: (tick, commands) => void sent.push(['o', tick, [...commands]]),
    onPeerOrders(listener) {
      orders.add(listener);
      return () => orders.delete(listener);
    },
    sendReady: (r) => void sent.push(['r', r]),
    onPeerReady(listener) {
      ready.add(listener);
      return () => ready.delete(listener);
    },
    sendHash: (tick, hash) => void sent.push(['h', tick, hash]),
    onPeerHash(listener) {
      hashes.add(listener);
      return () => hashes.delete(listener);
    },
    pruneThrough: (tick) => void pruned.push(tick),
  };
  return {
    transport,
    sent,
    pruned,
    peerOrders: (tick: number, commands: BattleCommand[]) => orders.forEach((l) => l(tick, commands)),
    peerReady: (r: LockstepReady) => ready.forEach((l) => l(r)),
  };
}

const move = (x: number): BattleCommand => ({ kind: 'move', team: 'player', unitIds: [1], x, y: 0 });

describe('createFailoverTransport', () => {
  it('sends on the direct link only, while it is up', () => {
    const direct = fakeLink();
    const backup = fakeLink();
    const t = createFailoverTransport(direct.transport, backup.transport);
    t.sendOrders(6, [move(1)]);
    t.sendReady({ t: 7, c: [] });
    t.sendHash(30, 'abcd');
    t.pruneThrough?.(10);
    expect(direct.sent).toHaveLength(3);
    expect(backup.sent).toHaveLength(0);
    expect(backup.pruned).toEqual([]);
    expect(t.onBackup()).toBe(false);
  });

  it('replays orders the friend may not have run, then keeps sending on the backup', () => {
    const direct = fakeLink();
    const backup = fakeLink();
    const onFailover = vi.fn();
    const t = createFailoverTransport(direct.transport, backup.transport, onFailover);
    t.onPeerReady(() => undefined);
    t.sendOrders(6, [move(1)]);
    t.sendOrders(40, [move(2)]);
    t.sendOrders(44, [move(3)]);
    t.sendReady({ t: 46, c: [] });
    // The friend's frontier at 20 + max delay proves they ran tick 20, so tick 6 is done.
    direct.peerReady({ t: 20 + LOCKSTEP_DELAY_MAX_TICKS, c: [] });

    t.failover('channel-closed');
    t.failover('again');
    expect(onFailover).toHaveBeenCalledTimes(1);
    expect(onFailover).toHaveBeenCalledWith('channel-closed');
    expect(backup.sent).toEqual([
      ['o', 40, [move(2)]],
      ['o', 44, [move(3)]],
      ['r', { t: 46, c: [] }],
    ]);

    t.sendOrders(50, [move(4)]);
    t.pruneThrough?.(30);
    expect(backup.sent.at(-1)).toEqual(['o', 50, [move(4)]]);
    expect(backup.pruned).toEqual([30]);
    expect(direct.sent.some((m) => m[0] === 'o' && m[1] === 50)).toBe(false);
    expect(t.onBackup()).toBe(true);
  });

  it('moves to the backup when the friend starts writing there', () => {
    const direct = fakeLink();
    const backup = fakeLink();
    const onFailover = vi.fn();
    const t = createFailoverTransport(direct.transport, backup.transport, onFailover);
    const seen: LockstepReady[] = [];
    t.onPeerReady((r) => seen.push(r));
    t.sendOrders(8, [move(1)]);
    backup.peerReady({ t: 9, c: [] });
    expect(seen).toEqual([{ t: 9, c: [] }]);
    expect(onFailover).toHaveBeenCalledWith('peer');
    expect(backup.sent[0]).toEqual(['o', 8, [move(1)]]);
  });

  it('does nothing after stop', () => {
    const direct = fakeLink();
    const backup = fakeLink();
    const t = createFailoverTransport(direct.transport, backup.transport);
    t.sendOrders(8, [move(1)]);
    t.stop();
    t.failover('late');
    expect(backup.sent).toHaveLength(0);
  });

  it('applies an order once when it arrives on both links', () => {
    const direct = fakeLink();
    const backup = fakeLink();
    const lockstep = createLockstep(createFailoverTransport(direct.transport, backup.transport), 2, 1);
    direct.peerOrders(2, [move(9)]);
    direct.peerReady({ t: 3, c: [2] });
    lockstep.beginTick(0);
    lockstep.beginTick(1);
    expect(lockstep.beginTick(2)).toEqual([move(9)]);
    // The friend lost the link and replays the same order and frontier on the backup.
    backup.peerOrders(2, [move(9)]);
    backup.peerReady({ t: 3, c: [2] });
    expect(lockstep.canRun(3)).toBe(true);
    expect(lockstep.beginTick(3)).toEqual([]);
  });
});
