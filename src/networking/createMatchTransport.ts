/**
 * Picks a lockstep transport for a two-player match: WebRTC data channel when both
 * peers open one and exchange an in-band hello for this sessionId; otherwise the
 * RTDB match channel. Lobby setup and presence stay on RTDB either way.
 *
 * Transport agreement does not trust RTDB `dcOpen` flags (those can be stale or
 * spoofed). The host only publishes `transport: webrtc` after a real data-channel
 * hello from the peer for the current sessionId.
 */
import type { Database } from 'firebase/database';
import { flags } from '../config/flags';
import { createDataChannelTransport, type DataChannelLike } from './dataChannelTransport';
import { createMatchChannel } from './matchChannel';
import type { LockstepTransport } from './lockstep';
import {
  clearMatchSignal,
  watchSignalSessionId,
  watchSignalTransport,
  writeSignalSessionId,
  writeSignalTransport,
  type SignalTransportMode,
} from './matchSignal';
import { startWebrtcPeer } from './webrtcPeer';

/** How long each side waits for its own data channel. */
export const WEBRTC_OPEN_TIMEOUT_MS = 4000;
/** How long to wait for a peer hello on an open data channel. */
export const WEBRTC_HELLO_TIMEOUT_MS = 2000;

export interface MatchTransportOptions {
  db: Database;
  code: string;
  role: 'host' | 'guest';
  uid: string;
  peerUid: string;
  sessionId: string;
  openTimeoutMs?: number;
  helloTimeoutMs?: number;
}

export interface MatchTransportHandle {
  transport: LockstepTransport;
  mode: SignalTransportMode;
  stop(): void;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** In-band readiness proof: both peers must see each other's hello for this session. */
export function waitForPeerHello(
  channel: DataChannelLike,
  sessionId: string,
  timeoutMs: number,
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      channel.removeEventListener('message', onMessage);
      resolve(ok);
    };
    const onMessage = (ev: { data: unknown }): void => {
      if (typeof ev.data !== 'string') return;
      try {
        const parsed = JSON.parse(ev.data) as { k?: unknown; s?: unknown };
        if (parsed.k === 'hello' && parsed.s === sessionId) finish(true);
      } catch {
        /* ignore non-JSON while negotiating */
      }
    };
    channel.addEventListener('message', onMessage);
    try {
      if (channel.readyState === 'open') {
        channel.send(JSON.stringify({ k: 'hello', s: sessionId }));
      }
    } catch {
      finish(false);
      return;
    }
    void delay(timeoutMs).then(() => finish(false));
  });
}

function waitForMatchingSessionId(
  db: Database,
  code: string,
  sessionId: string,
  timeoutMs: number,
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const stop = watchSignalSessionId(db, code, (value) => {
      if (settled) return;
      if (value !== sessionId) return;
      settled = true;
      stop();
      resolve(true);
    });
    void delay(timeoutMs).then(() => {
      if (settled) return;
      settled = true;
      stop();
      resolve(false);
    });
  });
}

function waitForTransportMode(db: Database, code: string, timeoutMs: number): Promise<SignalTransportMode> {
  return new Promise((resolve) => {
    let settled = false;
    const stop = watchSignalTransport(db, code, (mode) => {
      if (settled) return;
      settled = true;
      stop();
      resolve(mode);
    });
    void delay(timeoutMs).then(() => {
      if (settled) return;
      settled = true;
      stop();
      resolve('rtdb');
    });
  });
}

async function openOwnDataChannel(
  options: MatchTransportOptions,
  openTimeoutMs: number,
): Promise<{ channel: RTCDataChannel | null; closePeer: () => void }> {
  const peer = startWebrtcPeer({
    db: options.db,
    code: options.code,
    role: options.role,
    uid: options.uid,
    peerUid: options.peerUid,
    sessionId: options.sessionId,
  });
  const channel = await Promise.race([
    peer.whenOpen.then((dc) => dc as RTCDataChannel | null),
    delay(openTimeoutMs).then(() => null),
  ]).catch(() => null);
  if (!channel) {
    peer.close();
    return { channel: null, closePeer: () => undefined };
  }
  return { channel, closePeer: () => peer.close() };
}

/**
 * Negotiates WebRTC when the feature flag is on. Host clears prior signaling, then
 * publishes `transport` only after an in-band hello proves the peer data channel works.
 */
export async function createMatchTransport(
  options: MatchTransportOptions,
): Promise<MatchTransportHandle> {
  const openTimeoutMs = options.openTimeoutMs ?? WEBRTC_OPEN_TIMEOUT_MS;
  const helloTimeoutMs = options.helloTimeoutMs ?? WEBRTC_HELLO_TIMEOUT_MS;
  const stops: Array<() => void> = [];

  const useRtdb = (): MatchTransportHandle => {
    const transport = createMatchChannel(options.db, options.code, options.uid, options.peerUid);
    return {
      transport,
      mode: 'rtdb',
      stop() {
        for (const stop of stops) stop();
        void clearMatchSignal(options.db, options.code);
      },
    };
  };

  if (!flags.webrtcLockstep) return useRtdb();

  if (options.role === 'host') {
    // Clear stale transport/offer before publishing the new sessionId so the guest
    // never accepts a leftover webrtc/rtdb decision from the previous match.
    await clearMatchSignal(options.db, options.code);
    await writeSignalSessionId(options.db, options.code, options.sessionId);
  } else {
    const sessionReady = await waitForMatchingSessionId(
      options.db,
      options.code,
      options.sessionId,
      openTimeoutMs + helloTimeoutMs,
    );
    if (!sessionReady) return useRtdb();
  }

  const { channel, closePeer } = await openOwnDataChannel(options, openTimeoutMs);
  stops.push(closePeer);

  const peerHello = channel
    ? await waitForPeerHello(channel, options.sessionId, helloTimeoutMs)
    : false;

  if (options.role === 'host') {
    const mode: SignalTransportMode = channel && peerHello ? 'webrtc' : 'rtdb';
    await writeSignalTransport(options.db, options.code, mode);
    if (mode === 'webrtc' && channel) {
      return {
        transport: createDataChannelTransport(channel),
        mode: 'webrtc',
        stop() {
          for (const stop of stops) stop();
          void clearMatchSignal(options.db, options.code);
        },
      };
    }
    closePeer();
    return useRtdb();
  }

  // Guest: only listen for transport after the host published this sessionId (stale
  // transport from a prior match was cleared or is ignored until then).
  const mode = await waitForTransportMode(
    options.db,
    options.code,
    openTimeoutMs + helloTimeoutMs + 1000,
  );
  if (mode === 'webrtc' && channel && peerHello) {
    return {
      transport: createDataChannelTransport(channel),
      mode: 'webrtc',
      stop() {
        for (const stop of stops) stop();
        void clearMatchSignal(options.db, options.code);
      },
    };
  }
  closePeer();
  return useRtdb();
}
