import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

// Profiles, friends, who is online, invites, bans, suggestions and walking in a lobby. Paths: docs/players.md.

let env: RulesTestEnvironment;
const NOW = { '.sv': 'timestamp' };
const CODES: Record<string, string> = { ann: 'AAAAAA', ben: 'BBBBBB', cat: 'CCCCCC', boss: 'DDDDDD' };
const profile = (uid: string, more: object = {}) => ({ name: uid, avatar: 'blue-pink', code: CODES[uid], at: NOW, ...more });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-kane-rules',
    database: { rules: readFileSync('database.rules.json', 'utf8') },
  });
});
afterAll(async () => {
  await env?.cleanup();
});
beforeEach(async () => {
  await env.clearDatabase();
  await env.withSecurityRulesDisabled(async (admin) => {
    await admin.database().ref().set({
      movieOwners: { boss: true },
      friendCodes: { AAAAAA: 'ann', BBBBBB: 'ben', DDDDDD: 'boss' },
      players: { ann: profile('ann'), ben: profile('ben') },
    });
  });
});

const signedOut = () => env.unauthenticatedContext().database();
const as = (uid: string) => env.authenticatedContext(uid).database();
const read = (uid: string, path: string) => as(uid).ref(path).once('value');
const write = (uid: string, path: string, value: unknown) => as(uid).ref(path).set(value);
const ban = (uid: string, on = true) => write('boss', `bans/${uid}`, { on, at: NOW });

describe('profiles', () => {
  it('saves your own, once you hold its friend code', async () => {
    await assertFails(write('cat', 'players/cat', profile('cat')));
    await assertSucceeds(write('cat', 'friendCodes/CCCCCC', 'cat'));
    await assertSucceeds(write('cat', 'players/cat', profile('cat')));
    await assertFails(write('cat', 'players/cat', profile('cat', { code: 'AAAAAA' })));
  });

  it('is read one at a time by anybody signed in, and whole by the owner', async () => {
    await assertSucceeds(read('ben', 'players/ann'));
    await assertFails(read('ben', 'players'));
    await assertSucceeds(read('boss', 'players'));
    await assertFails(signedOut().ref('players/ann').once('value'));
  });

  it.each([
    ['somebody else', 'ben', profile('ann')],
    ['a long name', 'ann', profile('ann', { name: 'x'.repeat(21) })],
    ['an empty name', 'ann', profile('ann', { name: '' })],
    ['an unknown character', 'ann', profile('ann', { avatar: 'https://example.com/a.png' })],
    ['an extra field', 'ann', profile('ann', { email: 'a@example.com' })],
    ['a made-up time', 'ann', profile('ann', { at: 5 })],
  ])('refuses %s', async (_label, uid, value) => {
    await assertFails(write(uid, 'players/ann', value));
  });

  it("gives the owner's character to the owner only", async () => {
    await assertFails(write('ann', 'players/ann', profile('ann', { avatar: 'owner' })));
    await assertSucceeds(write('boss', 'players/boss', profile('boss', { avatar: 'owner' })));
  });

  it('keeps friend codes: no taking over, no second one', async () => {
    await assertFails(write('cat', 'friendCodes/AAAAAA', 'cat'));
    await assertFails(write('cat', 'friendCodes/CCCCCC', 'ann'));
    await assertFails(write('ann', 'friendCodes/CCCCCC', 'ann'));
    await assertFails(read('ann', 'friendCodes'));
    await assertSucceeds(read('ann', 'friendCodes/BBBBBB'));
  });
});

describe('friends', () => {
  const both = (state: string | null) => ({ 'ann/ben': state, 'ben/ann': state });
  const update = (uid: string, value: object) => as(uid).ref('friends').update(value);

  it('asks, accepts on both sides, and removes', async () => {
    await assertSucceeds(write('ben', 'friends/ann/ben', 'asked'));
    await assertSucceeds(update('ann', both('yes')));
    await assertSucceeds(update('ben', both(null)));
  });

  it('nobody becomes a friend without being accepted', async () => {
    await assertFails(write('ben', 'friends/ann/ben', 'yes'));
    await assertFails(update('ben', both('yes')));
    await assertSucceeds(write('ben', 'friends/ann/ben', 'asked'));
    await assertFails(update('ben', both('yes')));
  });

  it('a refusal sticks: they cannot ask again or clear it, but the refuser can ask', async () => {
    await assertSucceeds(write('ben', 'friends/ann/ben', 'asked'));
    await assertSucceeds(write('ann', 'friends/ann/ben', 'no'));
    await assertFails(write('ben', 'friends/ann/ben', 'asked'));
    await assertFails(write('ben', 'friends/ann/ben', null));
    await assertSucceeds(write('ann', 'friends/ben/ann', 'asked'));
    await assertSucceeds(update('ben', both('yes')));
  });

  it('lists are private, and need a profile on both sides', async () => {
    await assertSucceeds(read('ann', 'friends/ann'));
    await assertFails(read('ben', 'friends/ann'));
    await assertFails(read('boss', 'friends/ann'));
    await assertFails(write('cat', 'friends/ann/cat', 'asked'));
    await assertFails(write('ann', 'friends/ann/ann', 'asked'));
  });
});

describe('who is online', () => {
  const PAGE = '-Oabcdefghijklmnopqr';
  const befriend = (state: string) =>
    env.withSecurityRulesDisabled((admin) => admin.database().ref('friends').set({ ann: { ben: state }, ben: { ann: 'yes' } }));

  it('is for the player and the friends they accepted, not even the owner', async () => {
    await assertSucceeds(write('ann', `online/ann/${PAGE}`, true));
    await assertSucceeds(read('ann', 'online/ann'));
    await assertFails(read('ben', 'online/ann'));
    await assertFails(read('boss', 'online/ann'));
    await assertFails(read('boss', 'online'));
    await assertFails(signedOut().ref('online/ann').once('value'));
    for (const state of ['asked', 'no']) {
      await befriend(state);
      await assertFails(read('ben', 'online/ann'));
    }
    await befriend('yes');
    await assertSucceeds(read('ben', 'online/ann'));
  });

  it('is written by the player only, once they have a profile and while not banned', async () => {
    await assertFails(write('ben', `online/ann/${PAGE}`, true));
    await assertFails(write('cat', `online/cat/${PAGE}`, true));
    await assertFails(write('ann', `online/ann/${PAGE}`, 'at school'));
    await assertFails(write('ann', 'online/ann/hello', true));
    await assertFails(write('ann', 'online/ann', true));
    await ban('ann');
    await assertFails(write('ann', `online/ann/${PAGE}`, true));
  });

  it('can be cleared after logging out, one page at a time', async () => {
    await assertSucceeds(write('ann', `online/ann/${PAGE}`, true));
    await assertFails(signedOut().ref('online/ann').remove());
    await assertSucceeds(signedOut().ref(`online/ann/${PAGE}`).remove());
  });
});

describe('invites', () => {
  const befriend = (state: string) =>
    env.withSecurityRulesDisabled((admin) => admin.database().ref('friends').set({ ben: { ann: state } }));
  const chess = { game: 'chess-masters' };

  it('come only from a friend the player accepted, in their own name', async () => {
    await assertFails(write('ann', 'invites/ben/ann', chess));
    for (const state of ['asked', 'no']) {
      await befriend(state);
      await assertFails(write('ann', 'invites/ben/ann', chess));
    }
    await befriend('yes');
    await assertSucceeds(write('ann', 'invites/ben/ann', chess));
    await assertSucceeds(write('ann', 'invites/ben/ann', { game: 'kane', code: 'ABC234' }));
    await assertFails(write('boss', 'invites/ben/ann', chess));
    await assertFails(write('ben', 'invites/ben/ann', chess));
    await assertFails(signedOut().ref('invites/ben/ann').set(chess));
    await ban('ann');
    await assertFails(write('ann', 'invites/ben/ann', chess));
  });

  it('hold a game and a lobby code, nothing else', async () => {
    await befriend('yes');
    for (const value of [
      'chess-masters',
      { code: 'ABC234' },
      { game: 'Come to my house' },
      { game: 'kane', code: '0OI1' },
      { ...chess, text: 'hello' },
    ]) {
      await assertFails(write('ann', 'invites/ben/ann', value));
    }
  });

  it('are read by the invited player only, and cleared by either of the two', async () => {
    await befriend('yes');
    await assertSucceeds(write('ann', 'invites/ben/ann', chess));
    await assertSucceeds(read('ben', 'invites/ben'));
    await assertFails(read('ann', 'invites/ben'));
    await assertFails(read('boss', 'invites/ben'));
    await assertFails(read('boss', 'invites'));
    await assertFails(write('boss', 'invites/ben/ann', null));
    await assertSucceeds(write('ben', 'invites/ben/ann', null));
    await assertSucceeds(write('ann', 'invites/ben/ann', chess));
    await assertSucceeds(write('ann', 'invites/ben/ann', null));
  });
});

describe('free Fighter Heroes fighters', () => {
  it('only the owner gives them and takes them back', async () => {
    await assertFails(write('ann', 'freeFighters/ann', true));
    await assertFails(write('ann', 'freeFighters/ben', true));
    await assertFails(signedOut().ref('freeFighters/ann').set(true));
    await assertSucceeds(write('boss', 'freeFighters/ann', true));
    await assertFails(write('boss', 'freeFighters/ann', 'yes'));
    await assertFails(write('ann', 'freeFighters/ann', null));
    await assertSucceeds(write('boss', 'freeFighters/ann', null));
  });

  it('a player reads their own, and the owner the whole list', async () => {
    await assertSucceeds(read('ann', 'freeFighters/ann'));
    await assertFails(read('ann', 'freeFighters/ben'));
    await assertFails(read('ann', 'freeFighters'));
    await assertSucceeds(read('boss', 'freeFighters'));
  });
});

describe('bans', () => {
  it('only the owner bans, and nobody can make themselves the owner', async () => {
    await assertFails(write('ann', 'bans/ben', { on: true, at: NOW }));
    await assertFails(write('ann', 'movieOwners/ann', true));
    await assertFails(write('boss', 'movieOwners/ann', true));
    await assertFails(read('ann', 'bans'));
    await assertSucceeds(ban('ben'));
    await assertSucceeds(read('boss', 'bans'));
    await assertSucceeds(read('ben', 'bans/ben'));
    await assertFails(read('ann', 'bans/ben'));
    await assertFails(ban('boss')); // an owner cannot be banned, even by mistake
  });

  it('stops a banned player writing anything others see, until the owner lets them back', async () => {
    const tries: [string, unknown][] = [
      ['players/ben', profile('ben')],
      ['friends/ann/ben', 'asked'],
      ['ideas/-Oabcdefghijklmnopqr', { text: 'hello', from: 'ben', at: NOW }],
      ['lobbies/ZZZZ', { hostUid: 'ben', createdAt: Date.now() - 60_000, status: 'open' }],
      ['matches/ZZZZ/walk/ben', { x: 0.5, y: 0.5 }],
      ['movieBoard/-Oabcdefghijklmnopqr', { c: 'abc', t: NOW, u: 'ben' }],
    ];
    await assertSucceeds(ban('ben'));
    for (const [path, value] of tries) await assertFails(write('ben', path, value));
    await assertSucceeds(ban('ben', false));
    for (const [path, value] of tries) await assertSucceeds(write('ben', path, value));
  });

  it('a banned player cannot lift the ban, only clear the note that it is over', async () => {
    await assertSucceeds(ban('ben'));
    await assertFails(write('ben', 'bans/ben', null));
    await assertFails(write('ben', 'bans/ben', { on: false, at: NOW }));
    await assertSucceeds(ban('ben', false));
    await assertSucceeds(write('ben', 'bans/ben', null));
  });
});

describe('suggestions', () => {
  const path = 'ideas/-Oabcdefghijklmnopqr';
  const idea = { text: 'More games', from: 'ann', at: NOW };

  it('anybody signed in sends one; only the owner reads and deletes them', async () => {
    await assertFails(signedOut().ref(path).set(idea));
    await assertSucceeds(write('ann', path, idea));
    await assertFails(read('ann', path));
    await assertFails(write('ann', path, { ...idea, text: 'changed' }));
    await assertFails(write('ann', path, null));
    await assertSucceeds(read('boss', 'ideas'));
    await assertSucceeds(write('boss', path, null));
  });

  it.each([
    ['in another name', { ...idea, from: 'ben' }],
    ['too long', { ...idea, text: 'x'.repeat(501) }],
    ['empty', { ...idea, text: '' }],
    ['with extras', { ...idea, email: 'a@example.com' }],
  ])('refuses one %s', async (_label, value) => {
    await assertFails(write('ann', path, value));
  });
});

describe('walking in a lobby', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (admin) => {
      await admin.database().ref('lobbies/ROOM').set({ hostUid: 'ann', guestUid: 'ben', createdAt: 1, status: 'full' });
    });
  });

  it('both players move their own character, inside the room', async () => {
    await assertSucceeds(write('ann', 'matches/ROOM/walk/ann', { x: 0, y: 1 }));
    await assertSucceeds(write('ben', 'matches/ROOM/walk/ben', { x: 0.25, y: 0.5 }));
    await assertSucceeds(read('ben', 'matches/ROOM/walk'));
    await assertFails(write('ann', 'matches/ROOM/walk/ben', { x: 0, y: 0 }));
    await assertFails(write('ann', 'matches/ROOM/walk/ann', { x: 1.1, y: 0 }));
    await assertFails(write('ann', 'matches/ROOM/walk/ann', { x: 0, y: 0, z: 1 }));
    await assertFails(write('cat', 'matches/ROOM/walk/cat', { x: 0, y: 0 }));
    await assertFails(read('cat', 'matches/ROOM/walk'));
    await assertSucceeds(write('ann', 'matches/ROOM/walk/ann', null));
  });

  it('a banned player leaves the room and the match, though the friend is still there', async () => {
    await assertSucceeds(write('ann', 'matches/ROOM/walk/ann', { x: 0, y: 1 }));
    await assertSucceeds(write('ben', 'matches/ROOM/walk/ben', { x: 0, y: 1 }));
    await assertSucceeds(ban('ben'));
    await assertFails(write('ben', 'matches/ROOM/walk/ben', { x: 1, y: 1 }));
    // Their browser's connection does these two when it drops.
    await assertSucceeds(write('ben', 'matches/ROOM/walk/ben', null));
    await assertSucceeds(write('ben', 'matches/ROOM/presence/ben', 'away'));
  });
});
