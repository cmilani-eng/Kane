import { describe, expect, it, vi } from 'vitest';
import { waitForPeerHello } from './createMatchTransport';
import type { DataChannelLike } from './dataChannelTransport';

vi.mock('../config/flags', () => ({
  flags: {
    webrtcLockstep: false,
  },
}));

vi.mock('./matchChannel', () => ({
  createMatchChannel: () => ({
    sendOrders() {},
    onPeerOrders() {
      return () => undefined;
    },
    sendReady() {},
    onPeerReady() {
      return () => undefined;
    },
    sendHash() {},
    onPeerHash() {
      return () => undefined;
    },
  }),
}));

vi.mock('./matchSignal', () => ({
  clearMatchSignal: vi.fn(async () => undefined),
  watchSignalSessionId: () => () => undefined,
  watchSignalTransport: () => () => undefined,
  writeSignalSessionId: vi.fn(async () => undefined),
  writeSignalTransport: vi.fn(async () => undefined),
}));

import { createMatchTransport } from './createMatchTransport';

describe('createMatchTransport', () => {
  it('uses the RTDB channel when the WebRTC feature flag is off', async () => {
    const handle = await createMatchTransport({
      db: {} as never,
      code: 'ABCD',
      role: 'host',
      uid: 'alice',
      peerUid: 'bob',
      sessionId: 's1',
    });
    expect(handle.mode).toBe('rtdb');
    handle.stop();
  });
});

describe('waitForPeerHello', () => {
  it('resolves true when the peer sends hello for this session', async () => {
    const listeners = new Set<(ev: { data: unknown }) => void>();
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
    const pending = waitForPeerHello(channel, 's1', 500);
    for (const listener of listeners) {
      listener({ data: JSON.stringify({ k: 'hello', s: 's1' }) });
    }
    await expect(pending).resolves.toBe(true);
  });

  it('ignores hello for a different session and times out', async () => {
    const listeners = new Set<(ev: { data: unknown }) => void>();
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
    const pending = waitForPeerHello(channel, 's1', 50);
    for (const listener of listeners) {
      listener({ data: JSON.stringify({ k: 'hello', s: 'other' }) });
    }
    await expect(pending).resolves.toBe(false);
  });
});
