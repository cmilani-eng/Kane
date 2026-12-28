import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { rulesStamp } from '../scripts/checkRules.mjs';
import { createScoreboard } from '../src/scoreboard/scoreboard';
import { createScoreboardRemote } from '../src/scoreboard/scoreboardRemote';
import { MAX_SCORE, SCORE_GAME_IDS } from '../src/scoreboard/scoreboardRules';

// The site scoreboard is the one part of the database that works without sign-in
// (docs/scoreboard.md). These tests pin down what such a request can and cannot do.
// Runs against the Realtime Database emulator: `npm run test:rules` (needs Java 21).

const PROJECT = 'demo-kane-rules';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT,
    database: { rules: readFileSync('database.rules.json', 'utf8') },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearDatabase();
});

const signedOut = () => env.unauthenticatedContext().database();
const at = (path: string) => signedOut().ref(`scoreboard/${path}`);

/** Puts a value there without the rules, as the owner could from the console. */
const seed = (path: string, value: unknown) =>
  env.withSecurityRulesDisabled(async (context) => {
    await context.database().ref(`scoreboard/${path}`).set(value);
  });

describe('reading', () => {
  it('lets anyone read the totals', async () => {
    await assertSucceeds(signedOut().ref('scoreboard').once('value'));
  });

  it('opens nothing else', async () => {
    await assertFails(signedOut().ref('/').once('value'));
    await assertFails(signedOut().ref('profiles/alice').once('value'));
  });

  it('answers for the stamp of these rules only, where nobody can store anything', async () => {
    const stamp = rulesStamp(JSON.parse(readFileSync('database.rules.json', 'utf8')));
    await assertSucceeds(signedOut().ref(`rulesStamp/${stamp}`).once('value'));
    await assertFails(signedOut().ref('rulesStamp/not-a-stamp').once('value'));
    await assertFails(signedOut().ref('rulesStamp').once('value'));
    await assertFails(signedOut().ref(`rulesStamp/${stamp}`).set(1));
    await assertFails(env.authenticatedContext('alice').database().ref(`rulesStamp/${stamp}/x`).set(1));
  });
});

describe.each(['visitors', 'plays/kane'])('the %s counter', (path) => {
  it('starts at one and goes up one at a time', async () => {
    await assertSucceeds(at(path).set(1));
    await assertSucceeds(at(path).set(2));
    await assertSucceeds(at(path).set(3));
  });

  it.each([0, 2, 1000, -1, 1.5])('cannot start at %s', async (value) => {
    await assertFails(at(path).set(value));
  });

  it.each([5, 6, 8, 9, 1000, 1, 0])('cannot go from 6 to %s', async (value) => {
    await seed(path, 6);
    await assertFails(at(path).set(value));
  });

  it.each([null, 'seven', true, { name: 'someone' }])('cannot become %j', async (value) => {
    await seed(path, 6);
    await assertFails(at(path).set(value));
  });

  it('cannot be deleted', async () => {
    await seed(path, 6);
    await assertFails(at(path).remove());
  });

  // No free text may be stored anywhere in the scoreboard, not even beside a number.
  it('takes no text underneath it or as its priority', async () => {
    await seed(path, 6);
    await assertFails(at(`${path}/name`).set('someone'));
    await assertFails(at(path).setWithPriority(7, 'a message'));
    await assertFails(at(path).setPriority('a message', () => undefined));
  });
});

describe('plays', () => {
  it.each(SCORE_GAME_IDS)('are accepted for %s', async (game) => {
    await assertSucceeds(at(`plays/${game}`).set(1));
  });

  it('are refused for a game the site does not have', async () => {
    await assertFails(at('plays/tetris').set(1));
    await assertFails(at('plays/kane-2').set(1));
  });
});

describe('Blob Evolution win/loss records', () => {
  it.each(['dark', 'playground', 'castle', 'chase'] as const)('count wins and losses for %s', async (board) => {
    await assertSucceeds(at(`record/blob-evolution/${board}/wins`).set(1));
    await assertSucceeds(at(`record/blob-evolution/${board}/losses`).set(1));
    await assertSucceeds(at(`record/blob-evolution/${board}/losses`).set(2));
  });

  it('refuses unknown maps and outcomes', async () => {
    await assertFails(at('record/blob-evolution/easy/wins').set(1));
    await assertFails(at('record/blob-evolution/dark/draws').set(1));
    await assertFails(at('record/kane/dark/wins').set(1));
  });
});

describe('top scores', () => {
  const easy = 'best/skate-rush/easy';

  it.each(['easy', 'medium', 'hard', 'extreme'])('are kept for the %s level', async (level) => {
    await assertSucceeds(at(`best/skate-rush/${level}`).set(40));
  });

  it('only ever rise', async () => {
    await assertSucceeds(at(easy).set(40));
    await assertSucceeds(at(easy).set(500));
    await assertFails(at(easy).set(500));
    await assertFails(at(easy).set(499));
    await assertFails(at(easy).remove());
  });

  it('stop at the limit', async () => {
    await assertFails(at(easy).set(MAX_SCORE + 1));
    await assertSucceeds(at(easy).set(MAX_SCORE));
  });

  it.each([0, -5, 12.5, '900', true, { score: 900 }])('cannot be %j', async (value) => {
    await assertFails(at(easy).set(value));
  });

  it('exist only for Skate Rush levels', async () => {
    await assertFails(at('best/skate-rush/impossible').set(5));
    await assertFails(at('best/sats-quest/easy').set(5));
    await assertFails(at('best/kane/easy').set(5));
  });

  it('take no names', async () => {
    await seed(easy, 40);
    await assertFails(at(`${easy}/name`).set('someone'));
    await assertFails(at(easy).setWithPriority(41, 'someone'));
  });
});

describe('the rest of the scoreboard', () => {
  it('cannot be written, replaced or wiped', async () => {
    await seed('visitors', 6);
    await assertFails(signedOut().ref('scoreboard').remove());
    await assertFails(signedOut().ref('scoreboard').set({ visitors: 7 }));
    await assertFails(at('plays').set({ kane: 1 }));
    await assertFails(at('best').remove());
    await assertFails(at('names').set(['someone']));
    await assertFails(at('message').set('hello'));
  });

  it('gives a signed-in user no extra power', async () => {
    const alice = env.authenticatedContext('alice').database();
    await seed('visitors', 6);
    await assertFails(alice.ref('scoreboard/visitors').set(600));
    await assertFails(alice.ref('scoreboard').remove());
  });
});

// The same code the site runs, over the REST interface it uses, with no sign-in.
describe('the site’s own requests', () => {
  const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? '127.0.0.1:9000';
  const remote = createScoreboardRemote(`http://${host}?ns=${PROJECT}`);

  it('are accepted by these rules', async () => {
    expect(await remote.addOne('visitors')).toEqual({ ok: true, value: null });
    expect(await remote.addOne('visitors')).toEqual({ ok: true, value: null });
    expect(await remote.read('visitors')).toEqual({ ok: true, value: 2 });
  });

  it('are told "refused" when they would break the rules', async () => {
    await seed('best/skate-rush/hard', 500);
    expect(await remote.set('best/skate-rush/hard', 400)).toEqual({ ok: false, reason: 'refused' });
    expect(await remote.addOne('plays/tetris')).toEqual({ ok: false, reason: 'refused' });
  });

  it('add up to what the scoreboard shows', async () => {
    const stored = new Map<string, string>();
    const scoreboard = createScoreboard({
      remote,
      mayReport: true,
      testData: true,
      storage: {
        getItem: (key) => stored.get(key) ?? null,
        setItem: (key, value) => void stored.set(key, value),
        removeItem: (key) => void stored.delete(key),
      },
    });
    await scoreboard.reportVisit();
    await scoreboard.reportVisit();
    await Promise.all([scoreboard.reportPlay('skate-rush'), scoreboard.reportPlay('skate-rush')]);
    await scoreboard.reportScore('skate-rush', 'extreme', 321.6);
    await scoreboard.reportScore('skate-rush', 'extreme', 100);

    const state = await scoreboard.load();
    expect(state.kind).toBe('ready');
    if (state.kind !== 'ready') return;
    expect(state.totals.visitors).toBe(1);
    expect(state.totals.plays['skate-rush']).toBe(2);
    expect(state.totals.best['skate-rush']).toEqual({ extreme: 321 });
  });
});
