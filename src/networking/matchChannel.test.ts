import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase/database', () => ({
  ref: (_db: unknown, path: string) => ({ path }),
  set: vi.fn(() => Promise.resolve()),
  remove: vi.fn(() => Promise.resolve()),
  onChildAdded: (_ref: unknown, cb: (snap: { key: string | null; val: () => unknown }) => void) => {
    (globalThis as { __kanePeerOrders?: typeof cb }).__kanePeerOrders = cb;
    return vi.fn();
  },
  onChildChanged: (_ref: unknown, cb: (snap: { key: string | null; val: () => unknown }) => void) => {
    (globalThis as { __kanePeerChanged?: typeof cb }).__kanePeerChanged = cb;
    return vi.fn();
  },
  onValue: vi.fn((_ref: unknown, cb: (snap: { val: () => unknown }) => void) => {
    (globalThis as { __kanePeerReady?: typeof cb }).__kanePeerReady = cb;
    return vi.fn();
  }),
}));

import { remove, set } from 'firebase/database';
import { createMatchChannel, sessionStamp } from './matchChannel';

type Snap = { key: string | null; val: () => unknown };
const hooks = globalThis as {
  __kanePeerOrders?: (snap: Snap) => void;
  __kanePeerChanged?: (snap: Snap) => void;
  __kanePeerReady?: (snap: { val: () => unknown }) => void;
};
const move = { kind: 'move', team: 'player', unitIds: [1], x: 1, y: 2 } as const;

describe('createMatchChannel.onPeerOrders', () => {
  it('signals corrupt peer JSON with null (do not invent empty commands)', () => {
    const listener = vi.fn();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    createMatchChannel({} as never, 'ABCD', 'alice', 'bob').onPeerOrders(listener);
    const deliver = (globalThis as { __kanePeerOrders?: (snap: { key: string | null; val: () => unknown }) => void })
      .__kanePeerOrders;
    deliver?.({ key: '3', val: () => 'not-json{' });
    expect(listener).toHaveBeenCalledWith(3, null);
    warn.mockRestore();
  });

  it('signals non-array and empty-array payloads as corrupt', () => {
    const listener = vi.fn();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    createMatchChannel({} as never, 'ABCD', 'alice', 'bob').onPeerOrders(listener);
    const deliver = (globalThis as { __kanePeerOrders?: (snap: { key: string | null; val: () => unknown }) => void })
      .__kanePeerOrders;
    deliver?.({ key: '4', val: () => JSON.stringify({ nope: true }) });
    deliver?.({ key: '5', val: () => JSON.stringify([]) });
    expect(listener).toHaveBeenCalledWith(4, null);
    expect(listener).toHaveBeenCalledWith(5, null);
    warn.mockRestore();
  });

  it('delivers parsed command arrays', () => {
    const listener = vi.fn();
    createMatchChannel({} as never, 'ABCD', 'alice', 'bob').onPeerOrders(listener);
    const deliver = (globalThis as { __kanePeerOrders?: (snap: { key: string | null; val: () => unknown }) => void })
      .__kanePeerOrders;
    deliver?.({ key: '2', val: () => JSON.stringify([{ type: 'noop' }]) });
    expect(listener).toHaveBeenCalledWith(2, [{ type: 'noop' }]);
  });
});

describe('createMatchChannel writes', () => {
  it('sends the order and then its ready frontier without waiting for the server', () => {
    const calls = vi.mocked(set);
    calls.mockClear();
    // A server that never answers must not hold back the next write.
    calls.mockImplementation(() => new Promise<void>(() => undefined));
    const channel = createMatchChannel({} as never, 'ABCD', 'alice', 'bob');
    channel.sendOrders(6, [move]);
    channel.sendReady({ t: 8, c: [] });
    const paths = calls.mock.calls.map(([ref]) => (ref as unknown as { path: string }).path);
    expect(paths).toEqual(['matches/ABCD/cmd/alice/6', 'matches/ABCD/ready/alice', 'matches/ABCD/ready/alice']);
    expect(calls.mock.calls[1]![1]).toEqual({ t: 6, c: [6] });
    expect(calls.mock.calls[2]![1]).toEqual({ t: 8, c: [] });
    calls.mockImplementation(() => Promise.resolve());
  });
});

describe('createMatchChannel with a match session', () => {
  const stamp = sessionStamp('s2');

  it('stamps what it writes and clears the frontier an earlier match left', () => {
    const calls = vi.mocked(set);
    calls.mockClear();
    vi.mocked(remove).mockClear();
    const channel = createMatchChannel({} as never, 'ABCD', 'alice', 'bob', 's2');
    channel.sendOrders(6, [move]);
    channel.sendHash(30, 'a1b2c3d4');
    expect(vi.mocked(remove).mock.calls[0]![0]).toEqual({ path: 'matches/ABCD/ready/alice' });
    expect(JSON.parse(calls.mock.calls[0]![1] as string)).toEqual({ s: stamp, c: [move] });
    expect(calls.mock.calls[1]![1]).toEqual({ t: 6, c: [6], s: stamp });
    expect(calls.mock.calls[2]![1]).toBe(`a1b2c3d4:${stamp}`);
    expect(`a1b2c3d4:${stamp}`.length).toBeLessThanOrEqual(16);
  });

  it('ignores orders, ready and hashes left by another session', () => {
    const orders = vi.fn();
    const ready = vi.fn();
    const hashes = vi.fn();
    const channel = createMatchChannel({} as never, 'ABCD', 'alice', 'bob', 's2');
    channel.onPeerOrders(orders);
    const deliverOrders = hooks.__kanePeerOrders!;
    const changedOrders = hooks.__kanePeerChanged!;
    deliverOrders({ key: '6', val: () => JSON.stringify([move]) });
    deliverOrders({ key: '6', val: () => JSON.stringify({ s: 'old000', c: [move] }) });
    expect(orders).not.toHaveBeenCalled();
    // The same tick, overwritten by this match, arrives as a change.
    changedOrders({ key: '6', val: () => JSON.stringify({ s: stamp, c: [move] }) });
    expect(orders).toHaveBeenCalledWith(6, [move]);

    channel.onPeerReady(ready);
    hooks.__kanePeerReady!({ val: () => ({ t: 900, c: [] }) });
    hooks.__kanePeerReady!({ val: () => ({ t: 900, c: [], s: 'old000' }) });
    expect(ready).not.toHaveBeenCalled();
    hooks.__kanePeerReady!({ val: () => ({ t: 8, c: [6], s: stamp }) });
    expect(ready).toHaveBeenCalledWith({ t: 8, c: [6] });

    channel.onPeerHash(hashes);
    hooks.__kanePeerOrders!({ key: '30', val: () => 'ffffffff' });
    hooks.__kanePeerOrders!({ key: '30', val: () => 'ffffffff:old000' });
    expect(hashes).not.toHaveBeenCalled();
    hooks.__kanePeerChanged!({ key: '30', val: () => `a1b2c3d4:${stamp}` });
    expect(hashes).toHaveBeenCalledWith(30, 'a1b2c3d4');
  });
});
