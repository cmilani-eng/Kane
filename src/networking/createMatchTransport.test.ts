import { describe, expect, it, vi } from 'vitest';
import { RTDB_FALLBACK_DELAY_TICKS, waitForPeerHello } from './createMatchTransport';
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
  watchSignalDelayTicks: () => () => undefined,
  readSignalDelayTicks: vi.fn(async () => null),
  writeSignalSessionId: vi.fn(async () => undefined),
  writeSignalTransport: vi.fn(async () => undefined),
  writeSignalDelayTicks: vi.fn(async () => undefined),
  writeSignalTransportDecision: vi.fn(async () => undefined),
}));

vi.mock('./iceServers', () => ({
  loadIceServers: () => [{ urls: 'stun:test' }],
  resolveIceServers: async () => [{ urls: 'stun:test' }],
}));

vi.mock('./matchMetrics', () => ({
  logMatchMetric: vi.fn(),
}));

import { createMatchTransport } from './createMatchTransport';
import { clearMatchSignal, writeSignalDelayTicks } from './matchSignal';
import { flags } from '../config/flags';
import { LOCKSTEP_DELAY_TICKS } from './lockstep';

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
    expect(handle.delayTicks).toBe(LOCKSTEP_DELAY_TICKS);
    expect(writeSignalDelayTicks).toHaveBeenCalledWith({}, 'ABCD', LOCKSTEP_DELAY_TICKS);
    handle.stop();
  });

  it('starts on the database channel when negotiation throws, instead of rejecting', async () => {
    const mutable = flags as unknown as { webrtcLockstep: boolean };
    mutable.webrtcLockstep = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(clearMatchSignal).mockRejectedValueOnce(new Error('permission denied'));
    try {
      const handle = await createMatchTransport({
        db: {} as never,
        code: 'ABCD',
        role: 'host',
        uid: 'alice',
        peerUid: 'bob',
        sessionId: 's1',
      });
      expect(handle.mode).toBe('rtdb');
      expect(handle.delayTicks).toBe(RTDB_FALLBACK_DELAY_TICKS);
      expect(handle.currentMode()).toBe('rtdb');
      expect(handle.liveRttMs()).toBeNull();
      handle.stop();
    } finally {
      mutable.webrtcLockstep = false;
      warn.mockRestore();
    }
  });

  it('starts on the database channel when the browser has no WebRTC', async () => {
    const mutable = flags as unknown as { webrtcLockstep: boolean };
    mutable.webrtcLockstep = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      // No RTCPeerConnection in this test environment: opening the peer throws.
      const handle = await createMatchTransport({
        db: {} as never,
        code: 'ABCD',
        role: 'host',
        uid: 'alice',
        peerUid: 'bob',
        sessionId: 's1',
        openTimeoutMs: 20,
        helloTimeoutMs: 20,
      });
      expect(handle.mode).toBe('rtdb');
      expect(handle.delayTicks).toBe(RTDB_FALLBACK_DELAY_TICKS);
      handle.stop();
    } finally {
      mutable.webrtcLockstep = false;
      warn.mockRestore();
    }
  });
});

describe('waitForPeerHello', () => {
  it('resolves ok when the peer sends hello for this session', async () => {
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
      listener({ data: JSON.stringify({ k: 'hello', s: 's1', t: 10 }) });
    }
    await expect(pending).resolves.toEqual({ ok: true, rttMs: null });
  });

  it('measures RTT from hello-ack echo', async () => {
    const listeners = new Set<(ev: { data: unknown }) => void>();
    let sentT = 0;
    const channel: DataChannelLike = {
      readyState: 'open',
      send(data) {
        const parsed = JSON.parse(String(data)) as { k?: string; t?: number };
        if (parsed.k === 'hello' && typeof parsed.t === 'number') sentT = parsed.t;
      },
      addEventListener(_type, listener) {
        listeners.add(listener);
      },
      removeEventListener(_type, listener) {
        listeners.delete(listener);
      },
    };
    const pending = waitForPeerHello(channel, 's1', 500);
    // Peer hello + ack of our hello timestamp.
    for (const listener of listeners) {
      listener({ data: JSON.stringify({ k: 'hello', s: 's1', t: 1 }) });
      listener({ data: JSON.stringify({ k: 'hello-ack', s: 's1', echo: sentT }) });
    }
    const result = await pending;
    expect(result.ok).toBe(true);
    expect(result.rttMs).not.toBeNull();
    expect(result.rttMs!).toBeGreaterThanOrEqual(0);
  });

  it('ignores hello-ack that does not echo our hello timestamp', async () => {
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
    const pending = waitForPeerHello(channel, 's1', 80);
    for (const listener of listeners) {
      listener({ data: JSON.stringify({ k: 'hello', s: 's1', t: 1 }) });
      listener({ data: JSON.stringify({ k: 'hello-ack', s: 's1', echo: 1 }) });
    }
    const result = await pending;
    expect(result.ok).toBe(true);
    expect(result.rttMs).toBeNull();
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
    await expect(pending).resolves.toEqual({ ok: false, rttMs: null });
  });
});
