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
import { createChannelPing, type ChannelPing } from './channelPing';
import { createDataChannelTransport, type DataChannelLike } from './dataChannelTransport';
import { createFailoverTransport } from './failoverTransport';
import { resolveIceServers } from './iceServers';
import { createMatchChannel } from './matchChannel';
import {
  delayTicksFromRttMs,
  LOCKSTEP_DELAY_TICKS,
  LOCKSTEP_READY_HEARTBEAT_TICKS,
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
import { startWebrtcPeer, type WebrtcPeerHandle } from './webrtcPeer';

/**
 * How long each side waits for its own data channel. Signaling goes through the
 * database and ICE may need a relay, so a phone on mobile data can take a few seconds.
 */
export const WEBRTC_OPEN_TIMEOUT_MS = 6000;
/** Extra time the guest allows the host for timing the link before it decides. */
const HOST_DECISION_SLACK_MS = 2000;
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
  /**
   * This page was reloaded mid-match. The friend's side has no fresh offer to answer, so
   * the match carries on over the database channel, where both sides already listen.
   */
  rejoin?: boolean;
}

export interface MatchTransportHandle {
  transport: LockstepTransport;
  mode: SignalTransportMode;
  /** Agreed lockstep delay both peers must use. */
  delayTicks: number;
  /** Measured data-channel RTT in ms when WebRTC succeeded; null otherwise. */
  rttMs: number | null;
  /** How often lockstep should refresh its ready frontier on this transport, in ticks. */
  readyEveryTicks: number;
  /** The transport carrying orders right now: `rtdb` after a direct link was lost mid-match. */
  currentMode(): SignalTransportMode;
  /** The latest round-trip reading on the direct link, or null when there is none. */
  liveRttMs(): number | null;
  /** True while the direct link runs through a TURN relay server, not browser to browser. */
  viaTurn(): boolean;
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
): Promise<{ channel: RTCDataChannel | null; peer: WebrtcPeerHandle | null }> {
  // Relay credentials were asked for when the lobby opened, so this is usually instant.
  const iceServers = await resolveIceServers();
  let peer: WebrtcPeerHandle;
  try {
    peer = startWebrtcPeer({
      db: options.db,
      code: options.code,
      role: options.role,
      uid: options.uid,
      peerUid: options.peerUid,
      sessionId: options.sessionId,
      iceServers,
    });
  } catch (error) {
    // No WebRTC in this browser (or it is blocked): the database carries the match.
    console.warn('[KANE] WebRTC is not available; using the database for this match', error);
    return { channel: null, peer: null };
  }
  const channel = await Promise.race([
    peer.whenOpen.then((dc) => dc as RTCDataChannel | null),
    delay(openTimeoutMs).then(() => null),
  ]).catch(() => null);
  if (!channel) {
    peer.close();
    return { channel: null, peer: null };
  }
  return { channel, peer };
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
 *
 * Never rejects: whatever goes wrong while negotiating, the match starts on the
 * database channel instead of leaving both players on the waiting banner.
 */
export async function createMatchTransport(
  options: MatchTransportOptions,
): Promise<MatchTransportHandle> {
  const openTimeoutMs = options.openTimeoutMs ?? WEBRTC_OPEN_TIMEOUT_MS;
  const helloTimeoutMs = options.helloTimeoutMs ?? WEBRTC_HELLO_TIMEOUT_MS;
  const stops: Array<() => void> = [];
  let stopped = false;
  const stopAll = (): void => {
    if (stopped) return;
    stopped = true;
    for (const stop of stops.splice(0)) stop();
    void clearMatchSignal(options.db, options.code).catch(() => undefined);
  };

  const rtdbChannel = (): LockstepTransport =>
    createMatchChannel(options.db, options.code, options.uid, options.peerUid, options.sessionId);

  const useRtdb = (delayTicks: number, rttMs: number | null = null): MatchTransportHandle => {
    logTransportReady(options, 'rtdb', delayTicks, rttMs);
    return {
      transport: rtdbChannel(),
      mode: 'rtdb',
      delayTicks,
      rttMs,
      readyEveryTicks: LOCKSTEP_READY_HEARTBEAT_TICKS,
      currentMode: () => 'rtdb',
      liveRttMs: () => null,
      viaTurn: () => false,
      stop: stopAll,
    };
  };

  /** The direct link, backed by the database channel if the link is lost mid-match. */
  const useWebrtc = (
    direct: LockstepTransport,
    peer: WebrtcPeerHandle,
    ping: ChannelPing,
    delayTicks: number,
    rttMs: number | null,
  ): MatchTransportHandle => {
    logTransportReady(options, 'webrtc', delayTicks, rttMs);
    const transport = createFailoverTransport(
      direct,
      rtdbChannel(),
      (reason) => {
        logMatchMetric('failover', { reason, role: options.role, code: options.code });
      },
    );
    peer.onLost((reason) => {
      if (!stopped) transport.failover(reason);
    });
    stops.push(() => transport.stop());
    ping.startProbe();
    // The pair in use can change after the link opens, so keep asking.
    let turn = false;
    const readTurn = (): void => void peer.usesRelay().then((relay) => (turn = relay));
    readTurn();
    const turnTimer = setInterval(readTurn, 2000);
    stops.push(() => clearInterval(turnTimer));
    return {
      transport,
      mode: 'webrtc',
      delayTicks,
      rttMs,
      // A data channel message is cheap: refresh every tick for one more tick of slack.
      readyEveryTicks: 1,
      currentMode: () => (transport.onBackup() ? 'rtdb' : 'webrtc'),
      liveRttMs: () => (transport.onBackup() ? null : ping.rttMs()),
      viaTurn: () => turn && !transport.onBackup(),
      stop: stopAll,
    };
  };

  // shortcut: a rejoined match stays on the database path; renegotiate WebRTC if that proves too slow.
  if (options.rejoin) return useRtdb(RTDB_FALLBACK_DELAY_TICKS);

  if (!flags.webrtcLockstep) {
    if (options.role === 'host') {
      await writeSignalDelayTicks(options.db, options.code, LOCKSTEP_DELAY_TICKS).catch(() => undefined);
    }
    return useRtdb(LOCKSTEP_DELAY_TICKS);
  }

  try {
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

    const { channel, peer } = await openOwnDataChannel(options, openTimeoutMs);
    if (peer) stops.push(() => peer.close());
    // Answer the friend's pings from the moment the channel is open.
    const ping = channel ? createChannelPing(channel, options.sessionId) : null;
    if (ping) stops.push(() => ping.stop());
    // Listen for lockstep messages now: the friend may start sending before this side is done.
    const wire = channel ? createDataChannelTransport(channel) : null;

    const hello = channel
      ? await waitForPeerHello(channel, options.sessionId, helloTimeoutMs)
      : { ok: false, rttMs: null };
    const direct = wire !== null && peer !== null && ping !== null && hello.ok;

    if (options.role === 'host') {
      // Several pings, fastest kept: the hello sample alone is inflated by scene start-up.
      const measured = direct ? await ping.measure() : null;
      const rttMs = measured ?? hello.rttMs;
      const mode: SignalTransportMode = direct ? 'webrtc' : 'rtdb';
      const delayTicks = direct ? delayTicksFromRttMs(rttMs ?? 200) : RTDB_FALLBACK_DELAY_TICKS;
      try {
        await writeSignalTransportDecision(options.db, options.code, mode, delayTicks);
      } catch (error) {
        // The guest never hears the decision and falls back to the database default.
        console.warn('[KANE] could not publish the transport decision', error);
        peer?.close();
        return useRtdb(RTDB_FALLBACK_DELAY_TICKS, rttMs);
      }
      if (direct) return useWebrtc(wire, peer, ping, delayTicks, rttMs);
      peer?.close();
      return useRtdb(delayTicks, rttMs);
    }

    // Guest: only listen for transport after the host published this sessionId (stale
    // transport from a prior match was cleared or is ignored until then).
    const decisionWaitMs = openTimeoutMs + helloTimeoutMs + HOST_DECISION_SLACK_MS;
    const mode = await waitForTransportMode(options.db, options.code, decisionWaitMs);
    // Host writes delayTicks with transport; require the host value (no local guess).
    let agreedDelay = await waitForDelayTicks(options.db, options.code, decisionWaitMs);
    if (agreedDelay === null) {
      agreedDelay = await readSignalDelayTicks(options.db, options.code);
    }

    if (mode === 'webrtc' && direct && agreedDelay !== null) {
      return useWebrtc(wire, peer, ping, agreedDelay, ping.rttMs() ?? hello.rttMs);
    }
    peer?.close();
    // Prefer host-published delay even on RTDB fallback; never invent a conflicting value.
    return useRtdb(agreedDelay ?? RTDB_FALLBACK_DELAY_TICKS, hello.rttMs);
  } catch (error) {
    console.warn('[KANE] transport negotiation failed; using the database for this match', error);
    for (const stop of stops.splice(0)) stop();
    return useRtdb(RTDB_FALLBACK_DELAY_TICKS);
  }
}
