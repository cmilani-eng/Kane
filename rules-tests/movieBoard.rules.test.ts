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

  it('hands out a few at a time, never the whole board', async () => {
    await assertSucceeds(board().push({ c: 'abc', t: TIME, u: ME }));
    const newest = await assertSucceeds(board().orderByKey().limitToLast(BOARD_READ).once('value'));
    expect(newest.numChildren()).toBe(1);
    // Scrolling further back asks for the ones up to a post already shown, and no more at a time.
    const last = Object.keys(newest.val() as object)[0]!;
    await assertSucceeds(board().orderByKey().endAt(last).limitToLast(BOARD_READ).once('value'));
    await assertFails(board().orderByKey().endAt(last).limitToLast(BOARD_READ + 1).once('value'));
    await assertFails(board().once('value'));
    await assertFails(board().orderByKey().limitToLast(BOARD_READ + 1).once('value'));
  });
});

describe('the site owner', () => {
  const OWNER = 'owner-1';
  let post: string;

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.database().ref(`movieOwners/${OWNER}`).set(true);
    });
    post = (await board().push({ c: 'abc', t: TIME, u: ME })).key!;
  });

  it('is named only from the console, and each account sees only whether it is the owner', async () => {
    await assertFails(as(ME).ref(`movieOwners/${ME}`).set(true));
    await assertFails(as(OWNER).ref('movieOwners/guest-2').set(true));
    await assertFails(as(ME).ref('movieOwners').get());
    await assertFails(as(ME).ref(`movieOwners/${OWNER}`).get());
    expect((await as(OWNER).ref(`movieOwners/${OWNER}`).get()).val()).toBe(true);
    expect((await as(ME).ref(`movieOwners/${ME}`).get()).val()).toBeNull();
  });

  it('alone picks what goes on a shelf, and only posts that are there', async () => {
    const shelf = (uid: string) => as(uid).ref(`movieShelf/forYou/${post}`);
    await assertFails(shelf(ME).set(true));
    await assertSucceeds(shelf(OWNER).set(true));
    await assertFails(as(OWNER).ref('movieShelf/forYou/-NoSuchPost000000000').set(true));
    await assertFails(as(OWNER).ref(`movieShelf/other/${post}`).set(true));
    await assertFails(shelf(OWNER).set('yes'));
    // Everyone signed in reads a shelf and the posts on it; nobody signed out does.
    expect(Object.keys((await as(ME).ref('movieShelf/forYou').get()).val())).toEqual([post]);
    expect((await as('guest-2').ref(`movieBoard/${post}`).get()).val().c).toBe('abc');
    await assertFails(env.unauthenticatedContext().database().ref('movieShelf/forYou').get());
    await assertFails(env.unauthenticatedContext().database().ref(`movieBoard/${post}`).get());
    await assertFails(shelf(ME).remove());
    await assertSucceeds(shelf(OWNER).remove());
  });

  it('alone bans: the post goes for everyone and its maker cannot post again', async () => {
    await assertFails(as('guest-2').ref(`movieBanned/${ME}`).set(true));
    await assertFails(as('guest-2').ref(`movieBoard/${post}`).remove());
    await assertSucceeds(as(OWNER).ref(`movieBanned/${ME}`).set(true));
    await assertSucceeds(as(OWNER).ref(`movieBoard/${post}`).remove());
    await assertFails(board().push({ c: 'abc', t: TIME, u: ME }));
    await assertSucceeds(as('guest-2').ref('movieBoard').push({ c: 'abc', t: TIME, u: 'guest-2' }));
    // The owner still cannot rewrite anyone's post, and nobody reads the ban list.
    const other = (await as('guest-2').ref('movieBoard').push({ c: 'abc', t: TIME, u: 'guest-2' })).key!;
    await assertFails(as(OWNER).ref(`movieBoard/${other}/c`).set('changed'));
    await assertFails(as(ME).ref(`movieBanned/${ME}`).get());
  });
});
