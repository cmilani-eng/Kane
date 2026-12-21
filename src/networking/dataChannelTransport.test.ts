import { describe, expect, it } from 'vitest';
import type { BattleCommand } from '../gameplay/battlefield/battlefieldCommands';
import { createLockstep, LOCKSTEP_DELAY_TICKS } from './lockstep';
import {
  createDataChannelTransport,
  parseLockstepWire,
  type DataChannelLike,
} from './dataChannelTransport';

type MessageListener = (ev: { data: unknown }) => void;

function fakeChannelPair() {
  const listenersA = new Set<MessageListener>();
  const listenersB = new Set<MessageListener>();
  const make = (
    mine: Set<MessageListener>,
    peer: Set<MessageListener>,
  ): DataChannelLike => ({
    readyState: 'open',
    send(data: string) {
      for (const listener of peer) listener({ data });
    },
    addEventListener(_type, listener) {
      mine.add(listener);
    },
    removeEventListener(_type, listener) {
      mine.delete(listener);
    },
  });
  return {
    a: make(listenersA, listenersB),
    b: make(listenersB, listenersA),
  };
}

const move = (x: number): BattleCommand => ({
  kind: 'move',
  team: 'player',
  unitIds: [1],
  x,
  y: 0,
});

describe('dataChannelTransport', () => {
  it('parses order, ready and hash wire frames', () => {
    expect(parseLockstepWire(JSON.stringify({ k: 'o', t: 6, c: [move(1)] }))?.k).toBe('o');
    expect(parseLockstepWire(JSON.stringify({ k: 'r', t: 8, c: [6] }))).toEqual({
      k: 'r',
      t: 8,
      c: [6],
    });
    expect(parseLockstepWire(JSON.stringify({ k: 'h', t: 30, h: 'abcd' }))).toEqual({
      k: 'h',
      t: 30,
      h: 'abcd',
    });
    expect(parseLockstepWire('not-json')).toBeNull();
  });

  it('keeps lockstep in sync over the data channel, including empty ready heartbeats', async () => {
    const pair = fakeChannelPair();
    const a = createLockstep(createDataChannelTransport(pair.a));
    const b = createLockstep(createDataChannelTransport(pair.b));
    a.issue(0, move(300));
    b.issue(0, move(500));

    const aApplied = new Map<number, BattleCommand[]>();
    const bApplied = new Map<number, BattleCommand[]>();
    let aTick = 0;
    let bTick = 0;
    for (let round = 0; round < 40; round++) {
      while (a.canRun(aTick)) {
        aApplied.set(aTick, a.beginTick(aTick));
        aTick++;
      }
      while (b.canRun(bTick)) {
        bApplied.set(bTick, b.beginTick(bTick));
        bTick++;
      }
      await Promise.resolve();
    }

    expect(aTick).toBeGreaterThan(LOCKSTEP_DELAY_TICKS);
    expect(aTick).toBe(bTick);
    expect(aApplied.get(LOCKSTEP_DELAY_TICKS)).toEqual(bApplied.get(LOCKSTEP_DELAY_TICKS));
    expect(aApplied.get(LOCKSTEP_DELAY_TICKS)?.length).toBe(2);
  });

  it('poisons lockstep when an order frame has a non-array payload', () => {
    const listeners = new Set<MessageListener>();
    const channel: DataChannelLike = {
      readyState: 'open',
      send() {},
      addEventListener(_type, listener) {
        listeners.add(listener);
      },
      removeEventListener(_type, listener) {
        listeners.delete(listener);
      },
    };
    const side = createLockstep(createDataChannelTransport(channel));
    for (const listener of listeners) {
      listener({ data: JSON.stringify({ k: 'o', t: 9, c: { bad: true } }) });
    }
    expect(side.desyncTick()).toBe(9);
  });

  it('waits for a command listed in ready.c when ready arrives first on the wire', async () => {
    const listeners = new Set<MessageListener>();
    const channel: DataChannelLike = {
      readyState: 'open',
      send() {},
      addEventListener(_type, listener) {
        listeners.add(listener);
      },
      removeEventListener(_type, listener) {
        listeners.delete(listener);
      },
    };
    const side = createLockstep(createDataChannelTransport(channel));
    let tick = 0;
    while (side.canRun(tick) && tick < LOCKSTEP_DELAY_TICKS) {
      side.beginTick(tick);
      tick++;
    }
    expect(tick).toBe(LOCKSTEP_DELAY_TICKS);
    for (const listener of listeners) {
      listener({ data: JSON.stringify({ k: 'r', t: LOCKSTEP_DELAY_TICKS, c: [LOCKSTEP_DELAY_TICKS] }) });
    }
    expect(side.canRun(LOCKSTEP_DELAY_TICKS)).toBe(false);
    for (const listener of listeners) {
      listener({
        data: JSON.stringify({ k: 'o', t: LOCKSTEP_DELAY_TICKS, c: [move(9)] }),
      });
    }
    expect(side.canRun(LOCKSTEP_DELAY_TICKS)).toBe(true);
  });

  it('holds messages that arrive before a listener is added, in order', () => {
    const { a, b } = fakeChannelPair();
    const early = createDataChannelTransport(b);
    // The friend is already sending while this side is still negotiating.
    a.send(JSON.stringify({ k: 'o', t: 6, c: [move(1)] }));
    a.send(JSON.stringify({ k: 'r', t: 6, c: [6] }));
    a.send(JSON.stringify({ k: 'r', t: 8, c: [] }));
    a.send(JSON.stringify({ k: 'h', t: 0, h: 'abcd' }));
    // Pings share the channel and are not lockstep messages.
    a.send(JSON.stringify({ k: 'ping', s: 's1', n: 1 }));

    const lockstep = createLockstep(early, 2);
    expect(lockstep.canRun(6)).toBe(true);
    expect(lockstep.canRun(8)).toBe(true);
    for (let tick = 0; tick < 6; tick++) lockstep.beginTick(tick);
    expect(lockstep.beginTick(6)).toEqual([move(1)]);
    expect(lockstep.desyncTick()).toBeNull();
  });
});
