import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BOARD_CODE_MAX, BOARD_READ } from '../src/games/movie-animator/movieBoard';

// The Movie Animator's "Others' movies" board takes posts from anyone signed in, a guest
// included. These tests pin down what such a request can and cannot do. Runs against the Realtime Database emulator:
// `npm run test:rules` (needs Java 21).

const PROJECT = 'demo-kane-rules';
const TIME = { '.sv': 'timestamp' };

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

const board = () => env.authenticatedContext('guest-1').database().ref('movieBoard');
const signedOut = () => env.unauthenticatedContext().database().ref('movieBoard');

describe('the movie board', () => {
  it('takes a packed movie stamped with the server time', async () => {
    await assertSucceeds(board().push({ c: 'abc_DEF-123', t: TIME }));
    await assertSucceeds(board().push({ c: 'x'.repeat(BOARD_CODE_MAX), t: TIME }));
  });

  it('refuses anything else', async () => {
    await assertFails(board().push({ c: 'x'.repeat(BOARD_CODE_MAX + 1), t: TIME }));
    await assertFails(board().push({ c: 'not packed <b>', t: TIME }));
    await assertFails(board().push({ c: '', t: TIME }));
    await assertFails(board().push({ c: 'abc' }));
    await assertFails(board().push({ c: 'abc', t: 1 }));
    await assertFails(board().push({ c: 'abc', t: TIME, extra: 'x' }));
    await assertFails(board().push('abc'));
    // A name of the poster's choosing could pin a movie to the top of the board for good.
    await assertFails(board().child('zzzz').set({ c: 'abc', t: TIME }));
  });

  it('needs sign-in to post or to look', async () => {
    await assertFails(signedOut().push({ c: 'abc', t: TIME }));
    await assertFails(signedOut().orderByKey().limitToLast(BOARD_READ).once('value'));
  });

  it('lets nobody change or remove a post', async () => {
    const post = board().push();
    await assertSucceeds(post.set({ c: 'abc', t: TIME }));
    await assertFails(post.set({ c: 'other', t: TIME }));
    await assertFails(post.child('c').set('other'));
    await assertFails(post.remove());
    await assertFails(board().remove());
  });

  it('hands out the newest few, never the whole board', async () => {
    await assertSucceeds(board().push({ c: 'abc', t: TIME }));
    const newest = await assertSucceeds(board().orderByKey().limitToLast(BOARD_READ).once('value'));
    expect(newest.numChildren()).toBe(1);
    await assertFails(board().once('value'));
    await assertFails(board().orderByKey().limitToLast(BOARD_READ + 1).once('value'));
  });
});
