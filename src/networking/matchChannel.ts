/**
 * The database side of a two-player match, keyed by the lobby code. Each player writes
 * only their own orders and hashes; both can read the match. The host writes the
 * setup (seed, map, difficulty, host species); the guest writes their species.
 *
 * Idle ticks do not create command children. A single `ready/{uid}` value holds
 * `{ t, c }`: the frontier tick and the ticks in that window that carry commands.
 *
 * Writes are sent in call order and are not awaited. The database client sends its
 * writes over one connection in the order they were made and the server applies and
 * broadcasts them in that order, so ready cannot reach the friend before the command
 * it lists. Waiting for each acknowledgement before sending the next write capped the
 * match at one write per round-trip, which ran the battle slower than real time.
 *
 * A lobby code is re-used for rematches, and nothing clears the previous match's
 * nodes. So every value carries a short stamp of the match session, and a value with
 * another stamp is ignored: an old ready frontier or hash cannot leak into a new match.
 */
import { onChildAdded, onChildChanged, onValue, ref, remove, set, type Database } from 'firebase/database';
import type { BattleCommand } from '../gameplay/battlefield/battlefieldCommands';
import type { LockstepReady, LockstepTransport } from './lockstep';

export interface MatchSetup {
  seed: number;
  mapId: string;
  difficulty: string;
  hostSpecies: string;
  startedAt: number;
}

/** A short stamp for a match session: 6 hex characters, so a stamped hash stays within 16. */
export function sessionStamp(sessionId: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < sessionId.length; i++) {
    hash ^= sessionId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0').slice(0, 6);
}

function parseReady(value: unknown, stamp: string | null): LockstepReady | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Older clients wrote a bare tick; treat as empty-command frontier.
    return stamp === null ? { t: value, c: [] } : null;
  }
  if (!value || typeof value !== 'object') return null;
  const record = value as { t?: unknown; c?: unknown; s?: unknown };
  if (stamp !== null && record.s !== stamp) return null;
  if (typeof record.t !== 'number' || !Number.isFinite(record.t)) return null;
  const c = Array.isArray(record.c)
    ? record.c.filter((tick): tick is number => typeof tick === 'number' && Number.isFinite(tick))
    : [];
  return { t: record.t, c };
}

/**
 * Lockstep transport over the match's paths: each side writes its own orders and hashes.
 * Pass the match's `sessionId` so values left by an earlier match on this code are ignored.
 */
export function createMatchChannel(
  db: Database,
  code: string,
  me: string,
  peer: string,
  sessionId?: string,
): LockstepTransport {
  const stamp = sessionId === undefined ? null : sessionStamp(sessionId);
  const base = `matches/${code}`;
  const readyPath = `${base}/ready/${me}`;
  const peerReadyPath = `${base}/ready/${peer}`;
  const myCmd = `${base}/cmd/${me}`;
  const myHash = `${base}/hash/${me}`;

  /** Command ticks not yet included in a flushed ready payload. */
  let pendingCmdTicks: number[] = [];
  let readySent = -1;
  /** Highest tick whose local cmd/hash children have already been removed. */
  let prunedThrough = -1;

  const send = (write: Promise<void>, path: string): void => {
    write.catch((error: unknown) => {
      console.warn(`[KANE] match write failed at ${path}`, error);
    });
  };

  const flushReady = (tick: number): void => {
    if (tick < readySent) return;
    const c = pendingCmdTicks.filter((t) => t <= tick);
    pendingCmdTicks = pendingCmdTicks.filter((t) => t > tick);
    readySent = tick;
    send(set(ref(db, readyPath), stamp === null ? { t: tick, c } : { t: tick, c, s: stamp }), readyPath);
  };

  /** The frontier may only move forward, so the one an earlier match left has to go first. */
  let readyCleared = stamp === null;
  const clearOldReady = (): void => {
    if (readyCleared) return;
    readyCleared = true;
    send(remove(ref(db, readyPath)), readyPath);
  };

  return {
    sendOrders(tick, commands) {
      clearOldReady();
      const payload = stamp === null ? JSON.stringify(commands) : JSON.stringify({ s: stamp, c: commands });
      send(set(ref(db, `${myCmd}/${tick}`), payload), `${myCmd}/${tick}`);
      pendingCmdTicks.push(tick);
      flushReady(tick);
    },
    onPeerOrders(listener) {
      const deliver = (snap: { key: string | null; val: () => unknown }): void => {
        const tick = Number(snap.key);
        if (!Number.isFinite(tick)) return;
        try {
          let parsed: unknown = JSON.parse(String(snap.val()));
          if (stamp !== null) {
            // A bare list or another stamp is what an earlier match left behind.
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
            const record = parsed as { s?: unknown; c?: unknown };
            if (record.s !== stamp) return;
            parsed = record.c;
          }
          // Cmd children are only written for non-empty batches — garbage or [] is corrupt.
          if (!Array.isArray(parsed) || parsed.length === 0) {
            console.warn(`[KANE] bad peer orders at tick ${tick}: not a non-empty array`);
            listener(tick, null);
            return;
          }
          listener(tick, parsed as BattleCommand[]);
        } catch (error) {
          console.warn(`[KANE] bad peer orders at tick ${tick}`, error);
          listener(tick, null);
        }
      };
      const peerCmd = ref(db, `${base}/cmd/${peer}`);
      const stopAdded = onChildAdded(peerCmd, deliver);
      // A tick an earlier match left behind is overwritten, not added.
      const stopChanged = onChildChanged(peerCmd, deliver);
      return () => {
        stopAdded();
        stopChanged();
      };
    },
    sendReady(ready) {
      clearOldReady();
      flushReady(ready.t);
    },
    onPeerReady(listener) {
      return onValue(ref(db, peerReadyPath), (snap) => {
        const ready = parseReady(snap.val(), stamp);
        if (ready) listener(ready);
      });
    },
    sendHash(tick, hash) {
      const value = stamp === null ? hash : `${hash}:${stamp}`;
      send(set(ref(db, `${myHash}/${tick}`), value), `${myHash}/${tick}`);
    },
    onPeerHash(listener) {
      const deliver = (snap: { key: string | null; val: () => unknown }): void => {
        const value = String(snap.val());
        if (stamp === null) {
          listener(Number(snap.key), value);
          return;
        }
        const [hash, theirs] = value.split(':');
        if (theirs === stamp && hash) listener(Number(snap.key), hash);
      };
      const peerHash = ref(db, `${base}/hash/${peer}`);
      const stopAdded = onChildAdded(peerHash, deliver);
      const stopChanged = onChildChanged(peerHash, deliver);
      return () => {
        stopAdded();
        stopChanged();
      };
    },
    pruneThrough(tick) {
      // A page that rejoined mid-match starts here with nothing pruned: skip the old ticks
      // (stale nodes are ignored anyway) so it does not send thousands of removes at once.
      const from = Math.max(prunedThrough + 1, tick - 400);
      if (tick < from) return;
      for (let t = from; t <= tick; t++) {
        remove(ref(db, `${myCmd}/${t}`)).catch(() => {
          /* already gone */
        });
        remove(ref(db, `${myHash}/${t}`)).catch(() => {
          /* already gone */
        });
      }
      prunedThrough = tick;
    },
  };
}

/** The host writes this once; the guest reads it to start on the same seed and map. */
export function writeMatchSetup(db: Database, code: string, setup: MatchSetup): Promise<void> {
  return set(ref(db, `matches/${code}/setup`), setup);
}

/** Calls `onSetup` when the host has written the setup. Returns the stop function. */
export function watchMatchSetup(
  db: Database,
  code: string,
  onSetup: (setup: MatchSetup) => void,
): () => void {
  return onValue(ref(db, `matches/${code}/setup`), (snap) => {
    if (snap.exists()) onSetup(snap.val() as MatchSetup);
  });
}

/** The guest writes their own species once they have joined. */
export function writeGuestSpecies(db: Database, code: string, species: string): Promise<void> {
  return set(ref(db, `matches/${code}/guestSpecies`), species);
}

/** Calls `onSpecies` when the guest has written their species. Returns the stop function. */
export function watchGuestSpecies(
  db: Database,
  code: string,
  onSpecies: (species: string) => void,
): () => void {
  return onValue(ref(db, `matches/${code}/guestSpecies`), (snap) => {
    if (typeof snap.val() === 'string') onSpecies(snap.val() as string);
  });
}
