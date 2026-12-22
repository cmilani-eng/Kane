import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { KaneAuthUser } from '../../firebase/types';

const firestore = vi.hoisted(() => ({
  stored: null as unknown,
  getFails: false,
  setFails: false,
  sets: [] as unknown[],
}));

vi.mock('firebase/firestore', () => ({
  collection: () => ({}),
  deleteDoc: async () => {
    firestore.stored = null;
  },
  doc: () => ({}),
  getDoc: async () => {
    if (firestore.getFails) throw new Error('offline');
    const data = firestore.stored;
    return { exists: () => data !== null, data: () => data };
  },
  getDocs: async () => ({ docs: [] }),
  setDoc: async (_ref: unknown, value: unknown) => {
    if (firestore.setFails) throw new Error('write failed');
    firestore.sets.push(value);
    firestore.stored = value;
  },
  writeBatch: () => ({ delete: () => undefined, commit: async () => undefined }),
}));
vi.mock('../../firebase/app', () => ({ getFirestoreDb: () => ({}) }));
vi.mock('../../firebase/auth', () => ({ isCloudAccount: () => true }));

import { createSatsStore } from './satsStore';
import { applyPlacement, applyRaid, newProgress, type SatsProgress } from './satsSave';

const NOW = 1_800_000_000_000;
const user = { uid: 'kid-1' } as KaneAuthUser;
const answers = [{ key: 'R1', code: 'R1', correct: true, marks: 1, marksAvailable: 1, ms: 1000 }];

/** A child with a placed reading realm and a few cleared chapters, as saved in the account. */
function realProgress(): SatsProgress {
  const placed = applyPlacement({ ...newProgress(NOW), hero: 'knight' }, 'reading', 0.5, answers, NOW + 10);
  return applyRaid(applyRaid(placed, 'reading', 1, 3, 4, answers, NOW + 20), 'reading', 2, 3, 4, answers, NOW + 30);
}

const memory = new Map<string, string>();

beforeEach(() => {
  firestore.stored = null;
  firestore.getFails = false;
  firestore.setFails = false;
  firestore.sets = [];
  memory.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
    removeItem: (k: string) => void memory.delete(k),
  });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('SATs Quest cloud store', () => {
  it('does not overwrite the account when the cloud could not be read at load time', async () => {
    const real = realProgress();
    firestore.stored = real;
    firestore.getFails = true;

    const store = createSatsStore(user);
    const loaded = await store.load();
    expect(loaded.hero).toBeNull(); // nothing on this device, so a blank start

    // The child picks a hero and play continues while the connection is still down...
    const saved = await store.save({ ...loaded, hero: 'fairy', updatedAtMs: NOW + 5_000 });
    expect(saved).toBe(false);
    expect(firestore.sets).toEqual([]);

    // ...and when the connection returns, the account keeps everything it had.
    firestore.getFails = false;
    expect(await store.save({ ...loaded, hero: 'fairy', updatedAtMs: NOW + 6_000 })).toBe(true);
    const after = firestore.stored as SatsProgress;
    expect(after.realms.reading.stars.slice(0, 2)).toEqual([3, 3]);
    expect(after.xp).toBe(real.xp);
    expect(after.realms.reading.placed).toBe(true);
  });

  it('does not lose the account progress when a stale device copy saves later', async () => {
    const real = realProgress();
    firestore.stored = real;
    const store = createSatsStore(user);
    const stale = { ...newProgress(NOW), hero: 'wizard' as const, updatedAtMs: NOW + 9_000 };
    expect(await store.save(stale)).toBe(true);
    const after = firestore.stored as SatsProgress;
    expect(after.realms.reading.unlocked).toBe(real.realms.reading.unlocked);
    expect(after.xp).toBe(real.xp);
    expect(after.hero).toBe('wizard'); // the most recent choice still wins
  });

  it('merges a device copy made offline with the account when loading', async () => {
    const real = realProgress();
    firestore.stored = real;
    memory.set('kane.satsQuest.v1.kid-1', JSON.stringify(applyPlacement({ ...newProgress(NOW), hero: 'knight' }, 'arithmetic', 0.2, answers, NOW + 500)));
    const loaded = await createSatsStore(user).load();
    expect(loaded.realms.reading.placed).toBe(true);
    expect(loaded.realms.arithmetic.placed).toBe(true);
    // What only the device had is sent to the account straight away.
    await vi.waitFor(() => expect((firestore.stored as SatsProgress).realms.arithmetic.placed).toBe(true));
    expect((firestore.stored as SatsProgress).realms.reading.stars.slice(0, 2)).toEqual([3, 3]);
  });

  it('does not rewrite the account on load when the device has nothing new', async () => {
    const real = realProgress();
    firestore.stored = real;
    memory.set('kane.satsQuest.v1.kid-1', JSON.stringify(real));
    await createSatsStore(user).load();
    expect(firestore.sets).toEqual([]);
  });

  it('keeps the device copy and reports a failed save when the write fails', async () => {
    firestore.setFails = true;
    const store = createSatsStore(user);
    const mine = realProgress();
    expect(await store.save(mine)).toBe(false);
    expect(JSON.parse(memory.get('kane.satsQuest.v1.kid-1')!).xp).toBe(mine.xp);
  });

  it('writes a first save to an empty account as it is', async () => {
    const store = createSatsStore(user);
    const mine = realProgress();
    expect(await store.save(mine)).toBe(true);
    expect(firestore.stored).toEqual(mine);
  });

  it('runs overlapping saves one after another so the newest progress ends up in the account', async () => {
    const store = createSatsStore(user);
    const first = realProgress();
    const second = applyRaid(first, 'reading', 3, 3, 4, answers, NOW + 40);
    await Promise.all([store.save(first), store.save(second)]);
    expect((firestore.stored as SatsProgress).realms.reading.stars[2]).toBe(3);
  });

  it('keeps deleted progress deleted when a save is running or the child leaves meanwhile', async () => {
    const store = createSatsStore(user);
    const mine = realProgress();
    void store.save(mine); // still running when the delete starts
    const deleted = store.deleteAll();
    void store.save(mine); // Back saves the progress once more
    const reopened = createSatsStore(user).load();
    expect(await deleted).toBe(true);
    expect((await reopened).xp).toBe(0);
    expect(firestore.stored).toBeNull();
    expect(memory.size).toBe(0);

    // A fresh start after the delete saves as usual.
    expect(await store.save(mine)).toBe(true);
  });
});
