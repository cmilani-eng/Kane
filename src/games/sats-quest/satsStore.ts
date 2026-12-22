/**
 * SATs Quest persistence. A signed-in child's progress lives in Firestore under their own
 * account (users/{uid}/sats/progress, users/{uid}/satsSessions/{id}); a copy is kept on the
 * device so play survives a dropped connection. Without Firebase (local dev, or a local
 * guest) progress stays on the device only.
 *
 * Called by: satsController.ts
 */
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, writeBatch } from 'firebase/firestore';
import { getFirestoreDb } from '../../firebase/app';
import { isCloudAccount } from '../../firebase/auth';
import type { KaneAuthUser } from '../../firebase/types';
import { loadJson, removeJson, saveJson } from '../../storage/deviceJsonStore';
import { mergeProgress, newProgress, sanitiseProgress, type SatsProgress, type SatsSessionDoc } from './satsSave';

export interface SatsStore {
  /** `cloud` saves to Firestore (with a device copy); `device` only saves in this browser. */
  readonly kind: 'cloud' | 'device';
  load(): Promise<SatsProgress>;
  /** Resolves false when only the device copy could be saved. */
  save(progress: SatsProgress): Promise<boolean>;
  addSession(session: SatsSessionDoc): Promise<boolean>;
  /** Removes all SATs Quest data for this account and this device. */
  deleteAll(): Promise<boolean>;
}

const CLOUD_TIMEOUT_MS = 8_000;
const localKey = (owner: string): string => `kane.satsQuest.v1.${owner}`;

function readLocal(owner: string): unknown {
  return loadJson<unknown | null>(localKey(owner), () => null, (raw) => raw);
}

function writeLocal(owner: string, progress: SatsProgress): void {
  saveJson(localKey(owner), progress);
}

function clearLocal(owner: string): void {
  removeJson(localKey(owner));
}

/** Firestore waits for the server when offline; give up waiting after a few seconds. */
function withTimeout<T>(work: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), CLOUD_TIMEOUT_MS);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

function deviceStore(owner: string): SatsStore {
  return {
    kind: 'device',
    load: async () => sanitiseProgress(readLocal(owner), Date.now()),
    save: async (progress) => {
      writeLocal(owner, progress);
      return false;
    },
    addSession: async () => false,
    deleteAll: async () => {
      clearLocal(owner);
      return true;
    },
  };
}

/**
 * Deletes still running, by account. Until one ends, that account saves nothing and loads wait,
 * so leaving or reopening the game cannot bring the deleted progress back.
 */
const deletions = new Map<string, Promise<boolean>>();

function cloudStore(uid: string): SatsStore {
  const db = getFirestoreDb()!;
  const progressRef = doc(db, 'users', uid, 'sats', 'progress');
  const sessions = collection(db, 'users', uid, 'satsSessions');

  /**
   * Saves never write over the account's copy blindly: they read it first and keep the best of
   * both (see mergeProgress). If the account's copy cannot be read, nothing is written to the
   * cloud at all, because a stale or brand-new local copy would otherwise replace real progress.
   * One save at a time, so two quick saves cannot interleave their read and write.
   */
  async function saveMerged(progress: SatsProgress): Promise<boolean> {
    try {
      const snap = await withTimeout(getDoc(progressRef));
      const merged = snap.exists() ? mergeProgress(sanitiseProgress(snap.data(), Date.now()), progress) : progress;
      await withTimeout(setDoc(progressRef, merged));
      // The device copy now holds the account's progress too, plus anything saved while this ran.
      writeLocal(uid, latest ? mergeProgress(merged, latest) : merged);
      return true;
    } catch (err) {
      console.warn('[SATs Quest] cloud save failed; kept on this device', err);
      return false;
    }
  }
  let saving: Promise<unknown> = Promise.resolve();
  let latest: SatsProgress | null = null;

  function save(progress: SatsProgress): Promise<boolean> {
    if (deletions.has(uid)) return Promise.resolve(false);
    // The device copy is written straight away, so closing the tab mid-save loses nothing.
    latest = progress;
    writeLocal(uid, progress);
    const next = saving.then(() => saveMerged(progress));
    saving = next;
    return next;
  }

  async function deleteEverything(): Promise<boolean> {
    await saving; // a save already running would write the progress back
    clearLocal(uid);
    try {
      const snap = await withTimeout(getDocs(sessions));
      for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = writeBatch(db);
        for (const d of snap.docs.slice(i, i + 400)) batch.delete(d.ref);
        await withTimeout(batch.commit());
      }
      await withTimeout(deleteDoc(progressRef));
      return true;
    } catch (err) {
      console.warn('[SATs Quest] delete failed', err);
      return false;
    }
  }

  return {
    kind: 'cloud',
    load: async () => {
      await deletions.get(uid);
      const local = readLocal(uid);
      const device = local ? sanitiseProgress(local, Date.now()) : null;
      try {
        const snap = await withTimeout(getDoc(progressRef));
        if (snap.exists()) {
          const cloud = sanitiseProgress(snap.data(), Date.now());
          if (!device) return cloud;
          // Progress made offline or on another device is kept alongside the account's copy,
          // and sent up now if the account does not have it yet.
          const merged = mergeProgress(cloud, device);
          if (JSON.stringify(merged) !== JSON.stringify(cloud)) void save(merged);
          return merged;
        }
      } catch (err) {
        console.warn('[SATs Quest] cloud load failed; using this device', err);
      }
      return device ?? newProgress(Date.now());
    },
    save,
    addSession: async (session) => {
      try {
        await withTimeout(setDoc(doc(sessions), session));
        return true;
      } catch (err) {
        console.warn('[SATs Quest] session save failed', err);
        return false;
      }
    },
    deleteAll: () => {
      const deletion = deleteEverything().finally(() => deletions.delete(uid));
      deletions.set(uid, deletion);
      return deletion;
    },
  };
}

export function createSatsStore(user: KaneAuthUser | null): SatsStore {
  if (user && isCloudAccount(user) && getFirestoreDb()) return cloudStore(user.uid);
  return deviceStore(user?.uid ?? 'device');
}
