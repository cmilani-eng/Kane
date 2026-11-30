import { describe, expect, it, vi } from 'vitest';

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
  watchSignalDcOpen: () => () => undefined,
  watchSignalTransport: () => () => undefined,
  writeSignalDcOpen: vi.fn(async () => undefined),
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
