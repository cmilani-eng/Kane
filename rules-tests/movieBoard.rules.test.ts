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

const ME = 'guest-1';
const as = (uid: string) => env.authenticatedContext(uid).database();
const board = () => as(ME).ref('movieBoard');
const signedOut = () => env.unauthenticatedContext().database().ref('movieBoard');

describe('the movie board', () => {
  it('takes a packed movie stamped with the server time', async () => {
    await assertSucceeds(board().push({ c: 'abc_DEF-123', t: TIME, u: ME }));
    await assertSucceeds(board().push({ c: 'x'.repeat(BOARD_CODE_MAX), t: TIME, u: ME }));
  });

  it('refuses anything else', async () => {
    await assertFails(board().push({ c: 'x'.repeat(BOARD_CODE_MAX + 1), t: TIME, u: ME }));
    await assertFails(board().push({ c: 'not packed <b>', t: TIME, u: ME }));
    await assertFails(board().push({ c: '', t: TIME, u: ME }));
    await assertFails(board().push({ c: 'abc' }));
    await assertFails(board().push({ c: 'abc', t: 1, u: ME }));
    await assertFails(board().push({ c: 'abc', t: TIME, u: ME, extra: 'x' }));
    await assertFails(board().push('abc'));
    await assertFails(board().push({ c: 'abc', t: TIME }));
    // Nobody posts in another account's name.
    await assertFails(board().push({ c: 'abc', t: TIME, u: 'guest-2' }));
    // A name of the poster's choosing could pin a movie to the top of the board for good.
    await assertFails(board().child('zzzz').set({ c: 'abc', t: TIME, u: ME }));
  });

  it('needs sign-in to post or to look', async () => {
    await assertFails(signedOut().push({ c: 'abc', t: TIME, u: ME }));
    await assertFails(signedOut().orderByKey().limitToLast(BOARD_READ).once('value'));
  });

  it('lets nobody change a post, and only its poster remove it', async () => {
    const post = board().push();
    await assertSucceeds(post.set({ c: 'abc', t: TIME, u: ME }));
    await assertFails(post.set({ c: 'other', t: TIME, u: ME }));
    await assertFails(post.child('c').set('other'));
    await assertFails(board().remove());
    await assertFails(as('guest-2').ref(`movieBoard/${post.key}`).remove());
    await assertFails(signedOut().child(post.key!).remove());
    await assertSucceeds(post.remove());
  });

  it('files a report under the reporter, for a movie that is there, and shows it to nobody', async () => {
    const post = board().push();
    await assertSucceeds(post.set({ c: 'abc', t: TIME, u: ME }));
    const report = (uid: string, by = uid) => as(by).ref(`movieReports/${post.key}/${uid}`);
    await assertSucceeds(report('guest-2').set(true));
    await assertSucceeds(report('guest-2').set(true));
    await assertFails(report('guest-3', 'guest-2').set(true));
    await assertFails(report('guest-2').set('rude words here'));
    await assertFails(report('guest-2').remove());
    await assertFails(as('guest-2').ref('movieReports/no-such-movie/guest-2').set(true));
    await assertFails(env.unauthenticatedContext().database().ref(`movieReports/${post.key}/x`).set(true));
    await assertFails(as('guest-2').ref('movieReports').once('value'));
    await assertFails(report('guest-2').once('value'));
  });

  it('hands out the newest few, never the whole board', async () => {
    await assertSucceeds(board().push({ c: 'abc', t: TIME, u: ME }));
    const newest = await assertSucceeds(board().orderByKey().limitToLast(BOARD_READ).once('value'));
    expect(newest.numChildren()).toBe(1);
    await assertFails(board().once('value'));
    await assertFails(board().orderByKey().limitToLast(BOARD_READ + 1).once('value'));
  });
});
