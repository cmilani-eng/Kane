/**
 * Starting a two-player match from a lobby. The host picks the seed and the map, and
 * writes them as the match setup; the guest writes their species and waits for the
 * setup. Both then launch the battle scene with the same seed, map and difficulty.
 */
import { get, ref, type Database } from 'firebase/database';
import { loadMatchPrefs } from '../database/matchPrefs';
import {
  watchGuestSpecies,
  watchMatchSetup,
  writeGuestSpecies,
  writeMatchSetup,
  type MatchSetup,
} from './matchChannel';
import { getMatchDatabase } from './matchDatabase';

export interface PvpLaunch {
  code: string;
  role: 'host' | 'guest';
  uid: string;
  peerUid: string;
  seed: number;
  mapId: string;
  difficulty: string;
  hostSpecies: string;
  guestSpecies: string;
  /** Scopes WebRTC signaling so rematches do not reuse stale SDP. */
  sessionId: string;
}

const GUEST_SPECIES_WAIT_MS = 8_000;

/** Wait until the guest has written their species, or time out with null. */
export function waitForGuestSpecies(
  db: Database,
  code: string,
  timeoutMs = GUEST_SPECIES_WAIT_MS,
): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: string | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stop();
      resolve(value);
    };
    const stop = watchGuestSpecies(db, code, (species) => finish(species));
    const timer = setTimeout(() => finish(null), timeoutMs);
    void get(ref(db, `matches/${code}/guestSpecies`)).then((snap) => {
      if (typeof snap.val() === 'string') finish(snap.val() as string);
    });
  });
}

/**
 * The host starts: writes the setup and waits for the guest's species.
 * Null when offline or the guest never wrote a species (fail closed — no silent host-species fallback).
 */
export async function startAsHost(code: string, hostUid: string, guestUid: string): Promise<PvpLaunch | null> {
  const db = getMatchDatabase();
  if (!db) return null;
  const prefs = loadMatchPrefs();
  const seed = Math.floor(Math.random() * 0x100000000);
  const setup: MatchSetup = {
    seed,
    mapId: prefs.mapId,
    difficulty: prefs.difficulty,
    hostSpecies: prefs.species,
    startedAt: Date.now(),
  };
  await writeMatchSetup(db, code, setup);
  const guestSpecies = await waitForGuestSpecies(db, code);
  if (!guestSpecies) {
    console.warn('[KANE] PvP start aborted: guest species never arrived');
    return null;
  }
  return {
    code,
    role: 'host',
    uid: hostUid,
    peerUid: guestUid,
    seed,
    mapId: setup.mapId,
    difficulty: setup.difficulty,
    hostSpecies: setup.hostSpecies,
    guestSpecies,
    sessionId: String(setup.startedAt),
  };
}

/**
 * The guest joins: writes their species, then calls `onStart` once the host's setup
 * arrives. Returns the stop function. Without a database there is no match to join.
 */
export function joinAsGuest(
  code: string,
  hostUid: string,
  guestUid: string,
  onStart: (launch: PvpLaunch) => void,
): () => void {
  const db = getMatchDatabase();
  if (!db) return () => undefined;
  const prefs = loadMatchPrefs();
  void writeGuestSpecies(db, code, prefs.species);
  let started = false;
  return watchMatchSetup(db, code, (setup) => {
    if (started) return;
    started = true;
    onStart({
      code,
      role: 'guest',
      uid: guestUid,
      peerUid: hostUid,
      seed: setup.seed,
      mapId: setup.mapId,
      difficulty: setup.difficulty,
      hostSpecies: setup.hostSpecies,
      guestSpecies: prefs.species,
      sessionId: String(setup.startedAt),
    });
  });
}
