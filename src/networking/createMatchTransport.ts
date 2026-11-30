/**
 * Picks a lockstep transport for a two-player match: WebRTC data channel when both
 * peers open one in time, otherwise the existing RTDB match channel. Lobby setup and
 * presence stay on RTDB either way.
 */
import type { Database } from 'firebase/database';
import { flags } from '../config/flags';
import { createDataChannelTransport } from './dataChannelTransport';
import { createMatchChannel } from './matchChannel';
import type { LockstepTransport } from './lockstep';
import {
  clearMatchSignal,
  watchSignalDcOpen,
  watchSignalTransport,
  writeSignalDcOpen,
  writeSignalTransport,
  type SignalTransportMode,
} from './matchSignal';
import { startWebrtcPeer } from './webrtcPeer';

/** How long each side waits for its own data channel before marking dcOpen false. */
export const WEBRTC_OPEN_TIMEOUT_MS = 4000;
/** Extra time the host waits for the guest's dcOpen flag before choosing RTDB. */
export const WEBRTC_PEER_OPEN_TIMEOUT_MS = 2000;

export interface MatchTransportOptions {
  db: Database;
  code: string;
  role: 'host' | 'guest';
  uid: string;
  peerUid: string;
  sessionId: string;
  openTimeoutMs?: number;
  peerOpenTimeoutMs?: number;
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

function waitForPeerDcOpen(
  db: Database,
  code: string,
  peerUid: string,
  timeoutMs: number,
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const stop = watchSignalDcOpen(db, code, peerUid, (open) => {
      if (settled) return;
      // Guest may write false on timeout; only treat true as success.
      if (!open) return;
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
 * Negotiates WebRTC when the feature flag is on. Host writes the chosen transport
 * mode once both sides report (or time out). Guests wait for that decision.
 */
export async function createMatchTransport(
  options: MatchTransportOptions,
): Promise<MatchTransportHandle> {
  const openTimeoutMs = options.openTimeoutMs ?? WEBRTC_OPEN_TIMEOUT_MS;
  const peerOpenTimeoutMs = options.peerOpenTimeoutMs ?? WEBRTC_PEER_OPEN_TIMEOUT_MS;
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

  const { channel, closePeer } = await openOwnDataChannel(options, openTimeoutMs);
  stops.push(closePeer);
  await writeSignalDcOpen(options.db, options.code, options.uid, channel !== null);

  if (options.role === 'host') {
    const peerOpen = channel
      ? await waitForPeerDcOpen(options.db, options.code, options.peerUid, peerOpenTimeoutMs)
      : false;
    const mode: SignalTransportMode = channel && peerOpen ? 'webrtc' : 'rtdb';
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

  const mode = await waitForTransportMode(
    options.db,
    options.code,
    openTimeoutMs + peerOpenTimeoutMs + 1000,
  );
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
