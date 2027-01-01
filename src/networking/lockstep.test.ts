import { describe, expect, it } from 'vitest';
import type { BattleCommand } from '../gameplay/battlefield/battlefieldCommands';
import {
  createLockstep,
  delayTicksFromRttMs,
  LOCKSTEP_DELAY_MAX_TICKS,
  LOCKSTEP_DELAY_MIN_TICKS,
  LOCKSTEP_DELAY_TICKS,
  LOCKSTEP_READY_HEARTBEAT_TICKS,
  type LockstepReady,
  type LockstepTransport,
} from './lockstep';

type OrderListener = (tick: number, commands: BattleCommand[] | null) => void;
type ReadyListener = (ready: LockstepReady) => void;
type HashListener = (tick: number, hash: string) => void;

/**
 * Two players linked by a message queue. Messages wait in the queue until `deliver`
 * is called, so a test can choose when each one arrives.
 *
 * Empty ticks publish ready only (no order message), matching the live transport.
 * Non-empty ticks publish the order batch, then ready with that tick in `c`.
 */
function duo() {
  const queue: Array<() => void> = [];
  const orderListeners: Record<'a' | 'b', Set<OrderListener>> = { a: new Set(), b: new Set() };
  const readyListeners: Record<'a' | 'b', Set<ReadyListener>> = { a: new Set(), b: new Set() };
  const hashListeners: Record<'a' | 'b', Set<HashListener>> = { a: new Set(), b: new Set() };
  const sentOrders: Array<{ from: 'a' | 'b'; tick: number; count: number }> = [];
  const sentReady: Array<{ from: 'a' | 'b'; ready: LockstepReady }> = [];
  const pruned: Array<{ from: 'a' | 'b'; tick: number }> = [];

  const transport = (me: 'a' | 'b'): LockstepTransport => {
    const other = me === 'a' ? 'b' : 'a';
    return {
      sendOrders(tick, commands) {
        sentOrders.push({ from: me, tick, count: commands.length });
        const copy = commands.map((c) => ({ ...c, unitIds: [...c.unitIds] }));
        queue.push(() => orderListeners[other].forEach((l) => l(tick, copy)));
        // Ready follows the order payload and lists this tick in `c`.
        const ready: LockstepReady = { t: tick, c: [tick] };
        sentReady.push({ from: me, ready });
        queue.push(() => readyListeners[other].forEach((l) => l(ready)));
      },
      onPeerOrders(listener) {
        orderListeners[me].add(listener);
        return () => orderListeners[me].delete(listener);
      },
      sendReady(ready) {
        sentReady.push({ from: me, ready });
        queue.push(() => readyListeners[other].forEach((l) => l(ready)));
      },
      onPeerReady(listener) {
        readyListeners[me].add(listener);
        return () => readyListeners[me].delete(listener);
      },
      sendHash(tick, hash) {
        queue.push(() => hashListeners[other].forEach((l) => l(tick, hash)));
      },
      onPeerHash(listener) {
        hashListeners[me].add(listener);
        return () => hashListeners[me].delete(listener);
      },
      pruneThrough(tick) {
        pruned.push({ from: me, tick });
      },
    };
  };

  return {
    a: createLockstep(transport('a')),
    b: createLockstep(transport('b')),
    transport,
    sentOrders,
    sentReady,
    pruned,
    deliver(): void {
      while (queue.length > 0) queue.shift()!();
    },
  };
}

const move = (team: 'player' | 'enemy', x: number): BattleCommand => ({
  kind: 'move',
  team,
  unitIds: [1, 2],
  x,
  y: 100,
});

type Side = ReturnType<typeof createLockstep>;

/** Runs one side as far as it can: each tick needs the other side's orders for it. */
function advance(side: Side, from: number, applied: Map<number, BattleCommand[]>): number {
  let tick = from;
  while (side.canRun(tick)) {
    applied.set(tick, side.beginTick(tick));
    tick++;
  }
  return tick;
}

describe('lockstep', () => {
  it('runs the first ticks without waiting, since no order can be due before the delay', () => {
    const { a } = duo();
    for (let tick = 0; tick < LOCKSTEP_DELAY_TICKS; tick++) {
      expect(a.canRun(tick)).toBe(true);
    }
  });

  it('a side waits for the other side before it runs a tick that needs its orders', () => {
    const d = duo();
    const aApplied = new Map<number, BattleCommand[]>();
    const reached = advance(d.a, 0, aApplied);
    expect(reached).toBe(LOCKSTEP_DELAY_TICKS);
    expect(d.a.canRun(LOCKSTEP_DELAY_TICKS)).toBe(false);
  });

  it('an order given now takes effect on the same tick on both sides', () => {
    const d = duo();
    const aApplied = new Map<number, BattleCommand[]>();
    const bApplied = new Map<number, BattleCommand[]>();
    d.a.issue(0, move('player', 300));
    d.b.issue(0, move('enemy', 500));
    let aTick = 0;
    let bTick = 0;
    for (let round = 0; round < 40; round++) {
      d.deliver();
      aTick = advance(d.a, aTick, aApplied);
      bTick = advance(d.b, bTick, bApplied);
    }
    const onA = aApplied.get(LOCKSTEP_DELAY_TICKS) ?? [];
    expect(onA).toHaveLength(2);
    expect(onA).toEqual(bApplied.get(LOCKSTEP_DELAY_TICKS));
    for (let tick = 0; tick < LOCKSTEP_DELAY_TICKS; tick++) {
      expect(aApplied.get(tick)).toEqual([]);
    }
  });

  it('the same orders apply on the same ticks on both sides, however the messages are delayed', () => {
    const d = duo();
    const aApplied = new Map<number, BattleCommand[]>();
    const bApplied = new Map<number, BattleCommand[]>();
    d.a.issue(0, move('player', 300));
    d.a.issue(4, move('player', 350));
    d.b.issue(2, move('enemy', 500));
    let aTick = 0;
    let bTick = 0;
    for (let round = 0; round < 200; round++) {
      if (round % 3 === 0) d.deliver();
      aTick = advance(d.a, aTick, aApplied);
      bTick = advance(d.b, bTick, bApplied);
    }
    d.deliver();
    aTick = advance(d.a, aTick, aApplied);
    bTick = advance(d.b, bTick, bApplied);
    const ticks = Math.min(aTick, bTick);
    expect(ticks).toBeGreaterThan(LOCKSTEP_DELAY_TICKS + 4);
    for (let tick = 0; tick < ticks; tick++) {
      expect(aApplied.get(tick)).toEqual(bApplied.get(tick));
    }
  });

  it('a side that has not heard from its peer stops, and resumes once the orders arrive', () => {
    const d = duo();
    const aApplied = new Map<number, BattleCommand[]>();
    let aTick = advance(d.a, 0, aApplied);
    expect(d.a.canRun(aTick)).toBe(false);
    const bApplied = new Map<number, BattleCommand[]>();
    const bTick = advance(d.b, 0, bApplied);
    d.deliver();
    aTick = advance(d.a, aTick, aApplied);
    expect(aTick).toBeGreaterThan(LOCKSTEP_DELAY_TICKS);
    expect(bTick).toBe(LOCKSTEP_DELAY_TICKS);
  });

  it('reports the first tick where the two state hashes differ, and only once both are known', () => {
    const d = duo();
    d.a.recordHash(30, 'aaaa');
    d.b.recordHash(30, 'aaaa');
    d.a.recordHash(60, 'bbbb');
    d.b.recordHash(60, 'cccc');
    expect(d.a.desyncTick()).toBeNull();
    d.deliver();
    expect(d.a.desyncTick()).toBe(60);
    expect(d.b.desyncTick()).toBe(60);
    expect(d.a.desyncTick()).toBeNull();
  });

  it('reports a corrupt peer orders payload as out-of-sync', () => {
    const orderListeners = new Set<OrderListener>();
    const transport: LockstepTransport = {
      sendOrders() {},
      onPeerOrders(listener) {
        orderListeners.add(listener);
        return () => orderListeners.delete(listener);
      },
      sendReady() {},
      onPeerReady() {
        return () => undefined;
      },
      sendHash() {},
      onPeerHash() {
        return () => undefined;
      },
    };
    const side = createLockstep(transport);
    expect(side.desyncTick()).toBeNull();
    for (const listener of orderListeners) listener(12, null);
    expect(side.desyncTick()).toBe(12);
    expect(side.desyncTick()).toBe(12);
  });

  it('keeps a hash that the other side has not sent yet until it arrives', () => {
    const d = duo();
    d.a.recordHash(30, 'aaaa');
    expect(d.a.desyncTick()).toBeNull();
    d.b.recordHash(30, 'zzzz');
    d.deliver();
    expect(d.a.desyncTick()).toBe(30);
  });

  it('does not write command payloads for empty ticks, only ready heartbeats', () => {
    const d = duo();
    const aApplied = new Map<number, BattleCommand[]>();
    advance(d.a, 0, aApplied);
    expect(d.sentOrders.filter((s) => s.from === 'a')).toEqual([]);
    expect(d.sentReady.filter((s) => s.from === 'a').length).toBeGreaterThan(0);
    const readyTicks = d.sentReady.filter((s) => s.from === 'a').map((s) => s.ready.t);
    for (let i = 1; i < readyTicks.length; i++) {
      expect(readyTicks[i]! - readyTicks[i - 1]!).toBeLessThanOrEqual(LOCKSTEP_READY_HEARTBEAT_TICKS);
    }
  });

  it('writes a command payload only for ticks that have orders, then advances ready with c', () => {
    const d = duo();
    d.a.issue(0, move('player', 300));
    const aApplied = new Map<number, BattleCommand[]>();
    advance(d.a, 0, aApplied);
    const orders = d.sentOrders.filter((s) => s.from === 'a');
    expect(orders).toEqual([{ from: 'a', tick: LOCKSTEP_DELAY_TICKS, count: 1 }]);
    const ready = d.sentReady.filter((s) => s.from === 'a' && s.ready.c.includes(LOCKSTEP_DELAY_TICKS));
    expect(ready.length).toBeGreaterThan(0);
  });

  it('treats a peer ready frontier as empty orders so both sides stay in step', () => {
    const d = duo();
    const aApplied = new Map<number, BattleCommand[]>();
    const bApplied = new Map<number, BattleCommand[]>();
    let aTick = 0;
    let bTick = 0;
    for (let round = 0; round < 40; round++) {
      aTick = advance(d.a, aTick, aApplied);
      bTick = advance(d.b, bTick, bApplied);
      d.deliver();
    }
    expect(aTick).toBeGreaterThan(LOCKSTEP_DELAY_TICKS);
    expect(aTick).toBe(bTick);
    for (let tick = 0; tick < aTick; tick++) {
      expect(aApplied.get(tick)).toEqual([]);
      expect(bApplied.get(tick)).toEqual([]);
    }
  });

  it('waits for a command listed in ready.c even if ready is observed first', () => {
    const orderListeners = new Set<OrderListener>();
    const readyListeners = new Set<ReadyListener>();
    const transport: LockstepTransport = {
      sendOrders() {},
      onPeerOrders(listener) {
        orderListeners.add(listener);
        return () => orderListeners.delete(listener);
      },
      sendReady() {},
      onPeerReady(listener) {
        readyListeners.add(listener);
        return () => readyListeners.delete(listener);
      },
      sendHash() {},
      onPeerHash() {
        return () => undefined;
      },
    };
    const side = createLockstep(transport);
    const applied = new Map<number, BattleCommand[]>();
    const tick = advance(side, 0, applied);
    expect(tick).toBe(LOCKSTEP_DELAY_TICKS);
    // Ready arrives first, listing the command tick — must not fill it as empty.
    for (const listener of readyListeners) {
      listener({ t: LOCKSTEP_DELAY_TICKS, c: [LOCKSTEP_DELAY_TICKS] });
    }
    expect(side.canRun(LOCKSTEP_DELAY_TICKS)).toBe(false);
    for (const listener of orderListeners) {
      listener(LOCKSTEP_DELAY_TICKS, [move('enemy', 500)]);
    }
    expect(side.canRun(LOCKSTEP_DELAY_TICKS)).toBe(true);
    advance(side, tick, applied);
    expect(applied.get(LOCKSTEP_DELAY_TICKS)?.[0]?.kind).toBe('move');
  });

  it('does not prune until the peer ready frontier shows they have consumed the tick', () => {
    const d = duo();
    d.a.pruneApplied(40, 4);
    expect(d.pruned).toEqual([]);
    // Peer ready at 30 means they have run through tick 30 - delay = 24.
    const readyListeners = new Set<ReadyListener>();
    const orderListeners = new Set<OrderListener>();
    const pruned: number[] = [];
    const transport: LockstepTransport = {
      sendOrders() {},
      onPeerOrders(listener) {
        orderListeners.add(listener);
        return () => orderListeners.delete(listener);
      },
      sendReady() {},
      onPeerReady(listener) {
        readyListeners.add(listener);
        return () => readyListeners.delete(listener);
      },
      sendHash() {},
      onPeerHash() {
        return () => undefined;
      },
      pruneThrough(tick) {
        pruned.push(tick);
      },
    };
    const side = createLockstep(transport);
    for (const listener of readyListeners) listener({ t: 30, c: [] });
    side.pruneApplied(40, 4);
    // peerRanThrough = 30 - max delay 12 = 18; min(40, 18) - 4 = 14
    expect(pruned).toEqual([14]);
  });

  it('keeps both sides in step when one side raises its delay mid-match', () => {
    const d = duo();
    const appliedA = new Map<number, BattleCommand[]>();
    const appliedB = new Map<number, BattleCommand[]>();
    const run = (from: number, to: number): void => {
      for (let tick = from; tick < to; tick++) {
        d.deliver();
        expect(d.a.canRun(tick)).toBe(true);
        appliedA.set(tick, d.a.beginTick(tick));
        d.deliver();
        expect(d.b.canRun(tick)).toBe(true);
        appliedB.set(tick, d.b.beginTick(tick));
      }
    };
    run(0, 10);
    // Queued under the old delay, then the delay goes up before the tick is sent.
    d.a.issue(10, move('player', 7));
    d.a.raiseDelay(LOCKSTEP_DELAY_TICKS + 3);
    d.b.issue(10, move('enemy', 8));
    run(10, 30);
    const at = (applied: Map<number, BattleCommand[]>, x: number): number | undefined =>
      [...applied.entries()].find(([, cmds]) => cmds.some((c) => c.kind === 'move' && c.x === x))?.[0];
    expect(at(appliedA, 7)).toBe(10 + LOCKSTEP_DELAY_TICKS + 3);
    expect(at(appliedB, 7)).toBe(10 + LOCKSTEP_DELAY_TICKS + 3);
    expect(at(appliedA, 8)).toBe(10 + LOCKSTEP_DELAY_TICKS);
    expect(at(appliedB, 8)).toBe(10 + LOCKSTEP_DELAY_TICKS);
    // The delay only goes up.
    d.a.raiseDelay(2);
    d.a.issue(30, move('player', 9));
    run(30, 45);
    expect(at(appliedB, 9)).toBe(30 + LOCKSTEP_DELAY_TICKS + 3);
  });
});

describe('resume after a page reload', () => {
  it('carries on from the saved position without changing what was already declared', () => {
    const d = duo();
    const appliedA = new Map<number, BattleCommand[]>();
    const appliedB = new Map<number, BattleCommand[]>();
    let a: Pick<typeof d.a, 'canRun' | 'beginTick' | 'issue' | 'position'> = d.a;
    const run = (from: number, to: number): void => {
      for (let tick = from; tick < to; tick++) {
        d.deliver();
        expect(a.canRun(tick)).toBe(true);
        appliedA.set(tick, a.beginTick(tick));
        d.deliver();
        expect(d.b.canRun(tick)).toBe(true);
        appliedB.set(tick, d.b.beginTick(tick));
      }
    };
    run(0, 10);
    a.issue(10, move('player', 7)); // sent before the reload, runs after it
    d.b.issue(10, move('enemy', 8));
    run(10, 12);
    // The page reloads: the position was saved, everything else on side A is gone.
    const saved = JSON.parse(JSON.stringify(a.position())) as ReturnType<typeof a.position>;
    expect(saved.ranThrough).toBe(11);
    d.a.stop();
    a = createLockstep(d.transport('a'), LOCKSTEP_DELAY_TICKS + 2, LOCKSTEP_READY_HEARTBEAT_TICKS, saved);
    // The friend's transport repeats its recent orders when the link changes (failover).
    d.transport('b').sendOrders(10 + LOCKSTEP_DELAY_TICKS, [move('enemy', 8)]);
    a.issue(12, move('player', 9)); // given right after coming back
    run(12, 40);
    const at = (applied: Map<number, BattleCommand[]>, x: number): number | undefined =>
      [...applied.entries()].find(([, cmds]) => cmds.some((c) => c.kind === 'move' && c.x === x))?.[0];
    expect(at(appliedA, 7)).toBe(10 + LOCKSTEP_DELAY_TICKS);
    expect(at(appliedB, 7)).toBe(10 + LOCKSTEP_DELAY_TICKS);
    expect(at(appliedA, 8)).toBe(10 + LOCKSTEP_DELAY_TICKS);
    // The new order lands past everything declared before the reload, on both sides.
    expect(at(appliedA, 9)).toBeGreaterThan(saved.readyT);
    expect(at(appliedB, 9)).toBe(at(appliedA, 9));
    for (let tick = 0; tick < 40; tick++) expect(appliedB.get(tick)).toEqual(appliedA.get(tick));
  });
});

describe('behind', () => {
  it('starts past the largest delay and lasts until the gap is back to this side\'s delay', () => {
    const d = duo();
    for (let tick = 0; tick <= 18; tick++) {
      d.b.beginTick(tick);
      d.deliver();
    }
    // The friend has declared through tick 18 + delay.
    const frontier = 18 + LOCKSTEP_DELAY_TICKS;
    expect(d.a.behind(frontier - LOCKSTEP_DELAY_MAX_TICKS)).toBe(false);
    expect(d.a.behind(frontier - LOCKSTEP_DELAY_MAX_TICKS - 1)).toBe(true);
    expect(d.a.behind(frontier - LOCKSTEP_DELAY_TICKS - 1)).toBe(true);
    expect(d.a.behind(frontier - LOCKSTEP_DELAY_TICKS)).toBe(false);
    expect(d.a.behind(frontier - LOCKSTEP_DELAY_MAX_TICKS)).toBe(false);
  });
});

describe('noteStall', () => {
  it('raises the delay a tick after three waits in ten seconds, up to the cap', () => {
    const d = duo();
    expect(d.a.noteStall(10)).toBe(LOCKSTEP_DELAY_TICKS);
    expect(d.a.noteStall(50)).toBe(LOCKSTEP_DELAY_TICKS);
    expect(d.a.noteStall(90)).toBe(LOCKSTEP_DELAY_TICKS + 1);
    // Waits spread over more than ten seconds do not add up.
    expect(d.a.noteStall(400)).toBe(LOCKSTEP_DELAY_TICKS + 1);
    expect(d.a.noteStall(500)).toBe(LOCKSTEP_DELAY_TICKS + 1);
    expect(d.a.noteStall(900)).toBe(LOCKSTEP_DELAY_TICKS + 1);
    let delay = 0;
    for (let tick = 1000; tick < 1200; tick++) delay = d.a.noteStall(tick);
    expect(delay).toBe(LOCKSTEP_DELAY_MAX_TICKS);
  });
});

describe('delayTicksFromRttMs', () => {
  it('maps RTT into clamped tick delay', () => {
    expect(delayTicksFromRttMs(2)).toBe(LOCKSTEP_DELAY_MIN_TICKS); // one-way 1 + 60 slack → 3 → floor 4
    expect(delayTicksFromRttMs(100)).toBe(LOCKSTEP_DELAY_MIN_TICKS); // ceil(110/50)+1
    expect(delayTicksFromRttMs(200)).toBe(5); // ceil(160/50)+1
    expect(delayTicksFromRttMs(400)).toBe(7); // ceil(260/50)+1
    expect(delayTicksFromRttMs(2000)).toBe(LOCKSTEP_DELAY_MAX_TICKS);
  });

  it('falls back to the default for invalid RTT', () => {
    expect(delayTicksFromRttMs(Number.NaN)).toBe(LOCKSTEP_DELAY_TICKS);
    expect(delayTicksFromRttMs(-10)).toBe(LOCKSTEP_DELAY_TICKS);
  });
});
