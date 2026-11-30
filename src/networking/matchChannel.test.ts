import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase/database', () => ({
  ref: (_db: unknown, path: string) => ({ path }),
  set: vi.fn(() => Promise.resolve()),
  remove: vi.fn(() => Promise.resolve()),
  onChildAdded: (_ref: unknown, cb: (snap: { key: string | null; val: () => unknown }) => void) => {
    (globalThis as { __kanePeerOrders?: typeof cb }).__kanePeerOrders = cb;
    return vi.fn();
  },
  onValue: vi.fn(() => vi.fn()),
}));

import { createMatchChannel } from './matchChannel';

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
