/**
 * The database side of a two-player match, keyed by the lobby code. Each player writes
 * only their own orders and hashes; both can read the match. The host writes the
 * setup (seed, map, difficulty, host species); the guest writes their species.
 *
 * Idle ticks do not create command children. A single `ready/{uid}` value holds
 * `{ t, c }`: the frontier tick and the ticks in that window that carry commands.
 * All match writes on this channel are serialized so ready never races ahead of a
 * command child on the wire.
 */
import { onChildAdded, onValue, ref, remove, set, type Database } from 'firebase/database';
import type { BattleCommand } from '../gameplay/battlefield/battlefieldCommands';
import type { LockstepReady, LockstepTransport } from './lockstep';

export interface MatchSetup {
  seed: number;
  mapId: string;
  difficulty: string;
  hostSpecies: string;
  startedAt: number;
}

function parseReady(value: unknown): LockstepReady | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Older clients wrote a bare tick; treat as empty-command frontier.
    return { t: value, c: [] };
  }
  if (!value || typeof value !== 'object') return null;
  const record = value as { t?: unknown; c?: unknown };
  if (typeof record.t !== 'number' || !Number.isFinite(record.t)) return null;
  const c = Array.isArray(record.c)
    ? record.c.filter((tick): tick is number => typeof tick === 'number' && Number.isFinite(tick))
    : [];
  return { t: record.t, c };
}

/** Lockstep transport over the match's paths: each side writes its own orders and hashes. */
export function createMatchChannel(
  db: Database,
  code: string,
  me: string,
  peer: string,
): LockstepTransport {
  const base = `matches/${code}`;
  const readyPath = `${base}/ready/${me}`;
  const peerReadyPath = `${base}/ready/${peer}`;
  const myCmd = `${base}/cmd/${me}`;
  const myHash = `${base}/hash/${me}`;

  /** Serializes cmd/ready writes so ready cannot commit before an earlier command. */
  let writeChain: Promise<void> = Promise.resolve();
  /** Command ticks not yet included in a flushed ready payload. */
  let pendingCmdTicks: number[] = [];
  let readySent = -1;
  /** Highest tick whose local cmd/hash children have already been removed. */
  let prunedThrough = -1;

  const enqueue = (work: () => Promise<void>): void => {
    writeChain = writeChain.then(work).catch((error: unknown) => {
      console.warn(`[KANE] match write failed`, error);
    });
  };

  const flushReady = (tick: number): Promise<void> => {
    if (tick < readySent) return Promise.resolve();
    const c = pendingCmdTicks.filter((t) => t <= tick);
    pendingCmdTicks = pendingCmdTicks.filter((t) => t > tick);
    readySent = tick;
    return set(ref(db, readyPath), { t: tick, c });
  };

  return {
    sendOrders(tick, commands) {
      enqueue(async () => {
        await set(ref(db, `${myCmd}/${tick}`), JSON.stringify(commands));
        pendingCmdTicks.push(tick);
        await flushReady(tick);
      });
    },
    onPeerOrders(listener) {
      return onChildAdded(ref(db, `${base}/cmd/${peer}`), (snap) => {
        const tick = Number(snap.key);
        if (!Number.isFinite(tick)) return;
        try {
          const parsed: unknown = JSON.parse(String(snap.val()));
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
      });
    },
    sendReady(ready) {
      enqueue(async () => {
        await flushReady(ready.t);
      });
    },
    onPeerReady(listener) {
      return onValue(ref(db, peerReadyPath), (snap) => {
        const ready = parseReady(snap.val());
        if (ready) listener(ready);
      });
    },
    sendHash(tick, hash) {
      set(ref(db, `${myHash}/${tick}`), hash).catch((error: unknown) => {
        console.warn(`[KANE] match write failed at ${myHash}/${tick}`, error);
      });
    },
    onPeerHash(listener) {
      return onChildAdded(ref(db, `${base}/hash/${peer}`), (snap) => {
        listener(Number(snap.key), String(snap.val()));
      });
    },
    pruneThrough(tick) {
      const from = prunedThrough + 1;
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
