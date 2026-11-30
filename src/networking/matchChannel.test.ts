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
  it('delivers empty commands when peer JSON is garbage', () => {
    const listener = vi.fn();
    createMatchChannel({} as never, 'ABCD', 'alice', 'bob').onPeerOrders(listener);
    const deliver = (globalThis as { __kanePeerOrders?: (snap: { key: string | null; val: () => unknown }) => void })
      .__kanePeerOrders;
    deliver?.({ key: '3', val: () => 'not-json{' });
    expect(listener).toHaveBeenCalledWith(3, []);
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
