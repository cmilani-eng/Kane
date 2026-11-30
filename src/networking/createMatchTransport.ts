/**
 * Picks a lockstep transport for a two-player match: WebRTC data channel when both
 * peers open one and exchange an in-band hello for this sessionId; otherwise the
 * RTDB match channel. Lobby setup and presence stay on RTDB either way.
 *
 * Transport agreement does not trust RTDB `dcOpen` flags (those can be stale or
 * spoofed). The host only publishes `transport: webrtc` after a real data-channel
 * hello from the peer for the current sessionId. The host also publishes
 * `delayTicks` from measured RTT so both peers share one adaptive lockstep delay.
 */
import type { Database } from 'firebase/database';
import { flags } from '../config/flags';
import { createDataChannelTransport, type DataChannelLike } from './dataChannelTransport';
import { loadIceServers } from './iceServers';
import { createMatchChannel } from './matchChannel';
import {
  delayTicksFromRttMs,
  LOCKSTEP_DELAY_TICKS,
  type LockstepTransport,
} from './lockstep';
import { logMatchMetric } from './matchMetrics';
import {
  clearMatchSignal,
  readSignalDelayTicks,
  watchSignalDelayTicks,
  watchSignalSessionId,
  watchSignalTransport,
  writeSignalDelayTicks,
  writeSignalSessionId,
  writeSignalTransportDecision,
  type SignalTransportMode,
} from './matchSignal';
import { startWebrtcPeer } from './webrtcPeer';

/** How long each side waits for its own data channel. */
export const WEBRTC_OPEN_TIMEOUT_MS = 4000;
/** How long to wait for a peer hello on an open data channel. */
export const WEBRTC_HELLO_TIMEOUT_MS = 2000;
/** Default delay when falling back to RTDB (no measured RTT). */
export const RTDB_FALLBACK_DELAY_TICKS = 8;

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
  /** Agreed lockstep delay both peers must use. */
  delayTicks: number;
  /** Measured data-channel RTT in ms when WebRTC succeeded; null otherwise. */
  rttMs: number | null;
  stop(): void;
}

export interface PeerHelloResult {
  ok: boolean;
  /** Round-trip from hello send to hello-ack, when measured. */
  rttMs: number | null;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * In-band readiness proof + optional RTT sample. Both peers send `{ k:'hello', s, t }`;
 * each replies with `{ k:'hello-ack', s, echo }` so the initiator can compute RTT.
 */
export function waitForPeerHello(
  channel: DataChannelLike,
  sessionId: string,
  timeoutMs: number,
): Promise<PeerHelloResult> {
  return new Promise((resolve) => {
    let settled = false;
    let sawHello = false;
    let rttMs: number | null = null;
    const sentAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const finish = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      channel.removeEventListener('message', onMessage);
      resolve({ ok, rttMs: ok ? rttMs : null });
    };

    const tryFinish = (): void => {
      // Prefer finishing with an RTT sample; otherwise accept hello alone near timeout.
      if (sawHello && rttMs !== null) finish(true);
    };

    const onMessage = (ev: { data: unknown }): void => {
      if (typeof ev.data !== 'string') return;
      try {
        const parsed = JSON.parse(ev.data) as {
          k?: unknown;
          s?: unknown;
          t?: unknown;
          echo?: unknown;
        };
        if (parsed.s !== sessionId) return;
        if (parsed.k === 'hello') {
          sawHello = true;
          const peerT = typeof parsed.t === 'number' ? parsed.t : null;
          try {
            channel.send(
              JSON.stringify({
                k: 'hello-ack',
                s: sessionId,
                echo: peerT,
              }),
            );
          } catch {
            finish(false);
            return;
          }
          tryFinish();
        } else if (parsed.k === 'hello-ack' && typeof parsed.echo === 'number') {
          // Reject spoofed acks that do not echo our hello timestamp.
          if (Math.abs(parsed.echo - sentAt) > 0.5) return;
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
          rttMs = Math.max(0, now - parsed.echo);
          tryFinish();
        }
      } catch {
        /* ignore non-JSON while negotiating */
      }
    };

    channel.addEventListener('message', onMessage);
    try {
      if (channel.readyState === 'open') {
        channel.send(JSON.stringify({ k: 'hello', s: sessionId, t: sentAt }));
      }
    } catch {
      finish(false);
      return;
    }
    void delay(timeoutMs).then(() => {
      if (sawHello) finish(true);
      else finish(false);
    });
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

function waitForDelayTicks(db: Database, code: string, timeoutMs: number): Promise<number | null> {
  return new Promise((resolve) => {
    let settled = false;
    const stop = watchSignalDelayTicks(db, code, (value) => {
      if (settled) return;
      settled = true;
      stop();
      resolve(value);
    });
    void delay(timeoutMs).then(() => {
      if (settled) return;
      settled = true;
      stop();
      resolve(null);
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
    iceServers: loadIceServers(),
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

function logTransportReady(
  options: MatchTransportOptions,
  mode: SignalTransportMode,
  delayTicks: number,
  rttMs: number | null,
): void {
  logMatchMetric('transport', {
    mode,
    role: options.role,
    code: options.code,
    delayTicks,
    rttMs,
  });
  if (rttMs !== null) {
    logMatchMetric('rtt', { ms: Math.round(rttMs), role: options.role, code: options.code });
  }
  logMatchMetric('delay', { ticks: delayTicks, role: options.role, code: options.code, mode });
}

/**
 * Negotiates WebRTC when the feature flag is on. Host clears prior signaling, then
 * publishes `transport` and `delayTicks` only after an in-band hello proves the peer
 * data channel works (or RTDB fallback with a safer default delay).
 */
export async function createMatchTransport(
  options: MatchTransportOptions,
): Promise<MatchTransportHandle> {
  const openTimeoutMs = options.openTimeoutMs ?? WEBRTC_OPEN_TIMEOUT_MS;
  const helloTimeoutMs = options.helloTimeoutMs ?? WEBRTC_HELLO_TIMEOUT_MS;
  const stops: Array<() => void> = [];

  const useRtdb = (delayTicks: number, rttMs: number | null = null): MatchTransportHandle => {
    const transport = createMatchChannel(options.db, options.code, options.uid, options.peerUid);
    logTransportReady(options, 'rtdb', delayTicks, rttMs);
    return {
      transport,
      mode: 'rtdb',
      delayTicks,
      rttMs,
      stop() {
        for (const stop of stops) stop();
        void clearMatchSignal(options.db, options.code);
      },
    };
  };

  if (!flags.webrtcLockstep) {
    if (options.role === 'host') {
      await writeSignalDelayTicks(options.db, options.code, LOCKSTEP_DELAY_TICKS);
    }
    return useRtdb(LOCKSTEP_DELAY_TICKS);
  }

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
    if (!sessionReady) return useRtdb(RTDB_FALLBACK_DELAY_TICKS);
  }

  const { channel, closePeer } = await openOwnDataChannel(options, openTimeoutMs);
  stops.push(closePeer);

  const hello = channel
    ? await waitForPeerHello(channel, options.sessionId, helloTimeoutMs)
    : { ok: false, rttMs: null };

  if (options.role === 'host') {
    const mode: SignalTransportMode = channel && hello.ok ? 'webrtc' : 'rtdb';
    const delayTicks =
      mode === 'webrtc'
        ? delayTicksFromRttMs(hello.rttMs ?? 200)
        : RTDB_FALLBACK_DELAY_TICKS;
    await writeSignalTransportDecision(options.db, options.code, mode, delayTicks);
    if (mode === 'webrtc' && channel) {
      logTransportReady(options, 'webrtc', delayTicks, hello.rttMs);
      return {
        transport: createDataChannelTransport(channel),
        mode: 'webrtc',
        delayTicks,
        rttMs: hello.rttMs,
        stop() {
          for (const stop of stops) stop();
          void clearMatchSignal(options.db, options.code);
        },
      };
    }
    closePeer();
    return useRtdb(delayTicks, hello.rttMs);
  }

  // Guest: only listen for transport after the host published this sessionId (stale
  // transport from a prior match was cleared or is ignored until then).
  const mode = await waitForTransportMode(
    options.db,
    options.code,
    openTimeoutMs + helloTimeoutMs + 1000,
  );
  // Host writes delayTicks with transport; require the host value (no local guess).
  let agreedDelay = await waitForDelayTicks(
    options.db,
    options.code,
    openTimeoutMs + helloTimeoutMs + 1000,
  );
  if (agreedDelay === null) {
    agreedDelay = await readSignalDelayTicks(options.db, options.code);
  }

  if (mode === 'webrtc' && channel && hello.ok && agreedDelay !== null) {
    logTransportReady(options, 'webrtc', agreedDelay, hello.rttMs);
    return {
      transport: createDataChannelTransport(channel),
      mode: 'webrtc',
      delayTicks: agreedDelay,
      rttMs: hello.rttMs,
      stop() {
        for (const stop of stops) stop();
        void clearMatchSignal(options.db, options.code);
      },
    };
  }
  closePeer();
  // Prefer host-published delay even on RTDB fallback; never invent a conflicting value.
  return useRtdb(agreedDelay ?? RTDB_FALLBACK_DELAY_TICKS, hello.rttMs);
}
