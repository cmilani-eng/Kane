/**
 * Round-trip timing on the lockstep data channel. Each side answers the other's pings,
 * and can send its own to learn how long a message takes to come back.
 *
 * The first sample after a channel opens is taken while the battle scene is still
 * being built, so it mostly measures a busy main thread. Taking several and keeping
 * the fastest gives the link's own round-trip, which is what the lockstep delay needs.
 */
import type { DataChannelLike } from './dataChannelTransport';

export const PING_SAMPLES = 5;
export const PING_GAP_MS = 60;
export const PING_TIMEOUT_MS = 900;
/** How often the live probe pings during a match. */
export const PING_PROBE_EVERY_MS = 2000;
/** The live reading is the fastest of this many recent probes. */
const PROBE_WINDOW = 4;

type PingWire = { k: 'ping' | 'pong'; s: string; n: number };

function parsePing(raw: unknown, sessionId: string): PingWire | null {
  if (typeof raw !== 'string' || raw.length > 200) return null;
  try {
    const msg = JSON.parse(raw) as { k?: unknown; s?: unknown; n?: unknown };
    if (msg.s !== sessionId) return null;
    if (msg.k !== 'ping' && msg.k !== 'pong') return null;
    if (typeof msg.n !== 'number' || !Number.isFinite(msg.n)) return null;
    return { k: msg.k, s: sessionId, n: msg.n };
  } catch {
    return null;
  }
}

export interface ChannelPing {
  /** Sends a burst of pings and resolves with the fastest round-trip, or null if none came back. */
  measure(samples?: number, gapMs?: number, timeoutMs?: number): Promise<number | null>;
  /** Starts pinging at a steady pace so `rttMs()` stays current during the match. */
  startProbe(everyMs?: number): void;
  /** The latest round-trip reading in ms, or null before the first answer. */
  rttMs(): number | null;
  stop(): void;
}

export function createChannelPing(
  channel: DataChannelLike,
  sessionId: string,
  now: () => number = () => performance.now(),
): ChannelPing {
  /** Send time of each ping still waiting for its pong. */
  const sentAt = new Map<number, number>();
  const waiting = new Map<number, (rtt: number) => void>();
  const recent: number[] = [];
  let nextId = 1;
  let latest: number | null = null;
  let probe: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  const send = (wire: PingWire): boolean => {
    if (stopped || channel.readyState !== 'open') return false;
    try {
      channel.send(JSON.stringify(wire));
      return true;
    } catch {
      return false;
    }
  };

  const onMessage = (ev: { data: unknown }): void => {
    const msg = parsePing(ev.data, sessionId);
    if (!msg) return;
    if (msg.k === 'ping') {
      send({ k: 'pong', s: sessionId, n: msg.n });
      return;
    }
    // Only a pong for a ping this side sent counts, and only once.
    const at = sentAt.get(msg.n);
    if (at === undefined) return;
    sentAt.delete(msg.n);
    const rtt = Math.max(0, now() - at);
    const resolve = waiting.get(msg.n);
    waiting.delete(msg.n);
    resolve?.(rtt);
  };
  channel.addEventListener('message', onMessage);

  const pingOnce = (onRtt: (rtt: number) => void): void => {
    const id = nextId++;
    sentAt.set(id, now());
    waiting.set(id, onRtt);
    if (!send({ k: 'ping', s: sessionId, n: id })) {
      sentAt.delete(id);
      waiting.delete(id);
    }
  };

  return {
    measure(samples = PING_SAMPLES, gapMs = PING_GAP_MS, timeoutMs = PING_TIMEOUT_MS) {
      return new Promise((resolve) => {
        let best: number | null = null;
        let answered = 0;
        let settled = false;
        const timers: Array<ReturnType<typeof setTimeout>> = [];
        const finish = (): void => {
          if (settled) return;
          settled = true;
          for (const timer of timers) clearTimeout(timer);
          if (best !== null) latest = best;
          resolve(best);
        };
        for (let i = 0; i < samples; i++) {
          timers.push(
            setTimeout(() => {
              pingOnce((rtt) => {
                if (best === null || rtt < best) best = rtt;
                answered++;
                if (answered >= samples) finish();
              });
            }, i * gapMs),
          );
        }
        timers.push(setTimeout(finish, timeoutMs));
      });
    },
    startProbe(everyMs = PING_PROBE_EVERY_MS) {
      if (probe !== null || stopped) return;
      probe = setInterval(() => {
        // Forget pings that never came back, so the maps cannot grow on a dead link.
        if (sentAt.size > 8) {
          sentAt.clear();
          waiting.clear();
        }
        pingOnce((rtt) => {
          recent.push(rtt);
          if (recent.length > PROBE_WINDOW) recent.shift();
          latest = Math.min(...recent);
        });
      }, everyMs);
    },
    rttMs: () => latest,
    stop() {
      stopped = true;
      if (probe !== null) clearInterval(probe);
      probe = null;
      sentAt.clear();
      waiting.clear();
      channel.removeEventListener('message', onMessage);
    },
  };
}
