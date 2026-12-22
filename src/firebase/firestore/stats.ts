/**
 * Firestore users/{uid}/statistics/overview — client-trusted match counters.
 */
import { doc, getDoc, runTransaction } from 'firebase/firestore';
import type { SpeciesId } from '../../data/speciesStub';
import { getFirestoreDb } from '../app';
import {
  emptyStatsOverview,
  type SpeciesStatDoc,
  type StatsOverviewDoc,
} from '../types';

function overviewRef(uid: string) {
  const db = getFirestoreDb();
  if (!db) return null;
  return doc(db, 'users', uid, 'statistics', 'overview');
}

/**
 * Adds to the counters in a transaction, so saves that overlap (a rematch, two tabs)
 * cannot erase each other. Not `increment()`: after a refused write the SDK resends
 * the queued ones, and that counts a game twice. Transactions skip that queue.
 */
async function addToOverview(
  uid: string,
  species: SpeciesId,
  add: Partial<SpeciesStatDoc>,
): Promise<void> {
  const ref = overviewRef(uid);
  if (!ref) return;
  const { started = 0, wins = 0, losses = 0 } = add;
  await runTransaction(ref.firestore, async (tx) => {
    const snap = await tx.get(ref);
    const now = snap.exists() ? (snap.data() as StatsOverviewDoc) : emptyStatsOverview();
    const row = now.bySpecies[species];
    tx.set(ref, {
      ...now,
      gamesStarted: now.gamesStarted + started,
      wins: now.wins + wins,
      losses: now.losses + losses,
      bySpecies: {
        ...now.bySpecies,
        [species]: {
          started: row.started + started,
          wins: row.wins + wins,
          losses: row.losses + losses,
        },
      },
      updatedAtMs: Date.now(),
    });
  });
}

/** Creates the empty counters for a new account; leaves existing ones as they are. */
export async function ensureStatsOverview(uid: string): Promise<void> {
  const ref = overviewRef(uid);
  if (!ref) return;
  await runTransaction(ref.firestore, async (tx) => {
    if (!(await tx.get(ref)).exists()) tx.set(ref, emptyStatsOverview());
  });
}

export async function getStatsOverview(
  uid: string,
): Promise<StatsOverviewDoc | null> {
  const ref = overviewRef(uid);
  if (!ref) return null;
  const snap = await getDoc(ref);
  if (!snap.exists()) return emptyStatsOverview();
  return snap.data() as StatsOverviewDoc;
}

/** Count a finished match. */
export async function applyMatchToOverview(
  uid: string,
  opts: { species: SpeciesId; won: boolean },
): Promise<void> {
  await addToOverview(uid, opts.species, opts.won ? { wins: 1 } : { losses: 1 });
}

/** Record match start on cloud (signed-in Play). */
export async function recordCloudGameStarted(
  uid: string,
  species: SpeciesId,
): Promise<void> {
  await addToOverview(uid, species, { started: 1 });
}
