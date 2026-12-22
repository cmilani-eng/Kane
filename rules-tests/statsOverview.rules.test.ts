import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyMatchToOverview,
  ensureStatsOverview,
  getStatsOverview,
  recordCloudGameStarted,
} from '../src/firebase/firestore/stats';

// The real counter code against the real rules, on the Firestore emulator (`npm run test:rules`).

let env: RulesTestEnvironment;
let db: unknown;
vi.mock('../src/firebase/app', () => ({ getFirestoreDb: () => db }));

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-kane-stats',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
  db = env.authenticatedContext('alice').firestore();
});
afterAll(async () => {
  await env?.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
});

const zero = { started: 0, wins: 0, losses: 0 };

describe('win and loss counters', () => {
  it('keeps every game when saves overlap', async () => {
    // A first sign-in, then rematches: each saves the finished match and the new start together.
    await Promise.all([ensureStatsOverview('alice'), recordCloudGameStarted('alice', 'nobles')]);
    for (let rematch = 0; rematch < 4; rematch++) {
      await Promise.all([
        applyMatchToOverview('alice', { species: 'nobles', won: rematch % 2 === 0 }),
        recordCloudGameStarted('alice', 'nobles'),
      ]);
    }
    const nobles = { started: 5, wins: 2, losses: 2 };
    expect(await getStatsOverview('alice')).toMatchObject({
      gamesStarted: 5,
      wins: 2,
      losses: 2,
      bySpecies: { nobles, brutes: zero, weirdos: zero },
    });
  });

  it('adds to the totals a player already has', async () => {
    const saved = {
      gamesStarted: 10,
      wins: 6,
      losses: 3,
      bySpecies: { brutes: { started: 10, wins: 6, losses: 3 }, nobles: zero, weirdos: zero },
      updatedAtMs: 1,
    };
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc('users/alice/statistics/overview').set(saved);
    });
    await ensureStatsOverview('alice');
    await applyMatchToOverview('alice', { species: 'brutes', won: false });
    expect(await getStatsOverview('alice')).toMatchObject({
      gamesStarted: 10,
      wins: 6,
      losses: 4,
      bySpecies: { brutes: { started: 10, wins: 6, losses: 4 }, nobles: zero },
    });
  });
});
