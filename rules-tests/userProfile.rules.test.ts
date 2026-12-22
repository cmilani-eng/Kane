import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootstrapCloudAccount, maybeSyncCosmetics, maybeSyncPrefs } from '../src/firebase/cloudProgression';
import { getUserProfile } from '../src/firebase/firestore/users';
import type { KaneAuthUser } from '../src/firebase/types';

// The real profile code against the real rules, on the Firestore emulator (`npm run test:rules`).

const guest: KaneAuthUser = { uid: 'gina', displayName: 'Guest', email: null, isAnonymous: true, provider: 'anonymous' };

let env: RulesTestEnvironment;
let db: unknown;
let user: KaneAuthUser | null;
vi.mock('../src/firebase/app', () => ({ getFirestoreDb: () => db }));
vi.mock('../src/firebase/auth', () => ({
  getCurrentAuthUser: () => user,
  isCloudAccount: (u: KaneAuthUser | null) => u !== null,
}));

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-kane-profile',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
  db = env.authenticatedContext('gina').firestore();
});
afterAll(async () => {
  await env?.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
  user = guest;
});
afterEach(() => vi.unstubAllGlobals());

describe('a guest who signed in through the friend lobby', () => {
  it('gets a profile when their faction and level are saved', async () => {
    await maybeSyncPrefs('weirdos', 'hard');
    expect(await getUserProfile('gina')).toMatchObject({
      displayName: 'Guest',
      prefs: { species: 'weirdos', difficulty: 'hard' },
    });
  });

  it('keeps later choices when saves overlap', async () => {
    await Promise.all([maybeSyncPrefs('brutes', 'easy'), maybeSyncCosmetics()]);
    await maybeSyncPrefs('nobles', 'hard');
    expect((await getUserProfile('gina'))?.prefs).toEqual({ species: 'nobles', difficulty: 'hard' });
  });

  it('gets the skins they already chose on this device', async () => {
    const equipped = { brutes: 'skin_weirdos_prism', nobles: 'skin_brutes_scrap', weirdos: 'skin_brutes_scrap' };
    vi.stubGlobal('localStorage', { getItem: (key: string) => (key.includes('cosmetics') ? JSON.stringify({ equipped }) : null) });
    await maybeSyncPrefs('nobles', 'normal');
    expect((await getUserProfile('gina'))?.cosmetics.equipped).toEqual(equipped);
  });

  it('takes their new name when they sign up, and keeps the rest', async () => {
    await maybeSyncPrefs('weirdos', 'hard');
    await bootstrapCloudAccount({ ...guest, displayName: 'Gina', email: 'gina@example.com', isAnonymous: false, provider: 'email' });
    expect(await getUserProfile('gina')).toMatchObject({
      displayName: 'Gina',
      prefs: { species: 'weirdos', difficulty: 'hard' },
    });
  });

  it('writes nothing for a player who is not signed in', async () => {
    user = null;
    await maybeSyncPrefs('nobles', 'normal');
    await maybeSyncCosmetics();
    expect(await getUserProfile('gina')).toBeNull();
  });
});
