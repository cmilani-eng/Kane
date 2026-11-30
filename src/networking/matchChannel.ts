/**
 * The database side of a two-player match, keyed by the lobby code. Each player writes
 * only their own orders and hashes; both can read the match. The host writes the
 * setup (seed, map, difficulty, host species); the guest writes their species.
 *
 * Idle ticks do not create command children. A single `ready/{uid}` value is the
 * frontier of ticks this player has fully published; anything at or below it without
 * a command child is an empty order list. Command writes chain the ready update so a
 * peer cannot observe ready before the matching command payload.
 */
import { onChildAdded, onValue, ref, remove, set, type Database } from 'firebase/database';
import type { BattleCommand } from '../gameplay/battlefield/battlefieldCommands';
import type { LockstepTransport } from './lockstep';

export interface MatchSetup {
  seed: number;
  mapId: string;
  difficulty: string;
  hostSpecies: string;
  startedAt: number;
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

  const write = (path: string, value: string | number): void => {
    set(ref(db, path), value).catch((error: unknown) => {
      console.warn(`[KANE] match write failed at ${path}`, error);
    });
  };

  const writeReady = (tick: number): Promise<void> =>
    set(ref(db, readyPath), tick).catch((error: unknown) => {
      console.warn(`[KANE] match write failed at ${readyPath}`, error);
    });

  /** Highest tick whose local cmd/hash children have already been removed. */
  let prunedThrough = -1;

  return {
    sendOrders(tick, commands) {
      // Non-empty only. Ready advances after the command child exists so the peer
      // never runs this tick as empty while the payload is still in flight.
      set(ref(db, `${myCmd}/${tick}`), JSON.stringify(commands))
        .then(() => writeReady(tick))
        .catch((error: unknown) => {
          console.warn(`[KANE] match write failed at ${myCmd}/${tick}`, error);
        });
    },
    onPeerOrders(listener) {
      return onChildAdded(ref(db, `${base}/cmd/${peer}`), (snap) => {
        listener(Number(snap.key), JSON.parse(String(snap.val())) as BattleCommand[]);
      });
    },
    sendReady(tick) {
      write(readyPath, tick);
    },
    onPeerReady(listener) {
      return onValue(ref(db, peerReadyPath), (snap) => {
        const value = snap.val();
        if (typeof value === 'number' && Number.isFinite(value)) listener(value);
      });
    },
    sendHash(tick, hash) {
      write(`${myHash}/${tick}`, hash);
    },
    onPeerHash(listener) {
      return onChildAdded(ref(db, `${base}/hash/${peer}`), (snap) => {
        listener(Number(snap.key), String(snap.val()));
      });
    },
    pruneThrough(tick) {
      const from = prunedThrough + 1;
      if (tick < from) return;
      // Drop applied command and hash children so long matches do not grow forever.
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
