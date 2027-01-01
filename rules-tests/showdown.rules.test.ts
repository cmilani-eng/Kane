import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

// Squad Showdown's rooms of up to ten friends, under showdown/<code>. Paths: src/games/squad-showdown/showdownNet.ts.

let env: RulesTestEnvironment;
const ROOM = 'showdown/ABC234';
const meta = (more: object = {}) => ({ host: 'ann', mode: '2v1', state: 'lobby', round: 0, ...more });
const seat = (more: object = {}) => ({ n: 'Ann', t: 0, w: 'sword', ...more });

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
    await admin.database().ref(ROOM).set({ meta: meta(), p: { ann: seat(), ben: seat({ n: 'Ben', t: 1 }) } });
  });
});

const as = (uid: string) => env.authenticatedContext(uid).database();
const write = (uid: string, path: string, value: unknown) => as(uid).ref(path).set(value);

describe('a room', () => {
  it('is opened by its host, under a code, and read by anybody signed in', async () => {
    await assertSucceeds(write('cat', 'showdown/XYZ789/meta', meta({ host: 'cat' })));
    await assertFails(write('cat', 'showdown/QRS456/meta', meta())); // in somebody else's name
    await assertFails(write('cat', 'showdown/lower1/meta', meta({ host: 'cat' })));
    await assertFails(write('cat', `${ROOM}/meta`, meta({ host: 'cat' }))); // taken
    await assertSucceeds(as('cat').ref(ROOM).once('value'));
    await assertFails(env.unauthenticatedContext().database().ref(ROOM).once('value'));
  });

  it('has its team sizes, its map and its matches set by the host alone', async () => {
    await assertSucceeds(as('ann').ref(ROOM).update({ 'meta/mode': '5v5' }));
    await assertSucceeds(as('ann').ref(ROOM).update({ 'meta/map': 'castle' }));
    await assertFails(as('ben').ref(ROOM).update({ 'meta/map': 'ship' }));
    await assertFails(as('ann').ref(ROOM).update({ 'meta/map': 'moon' }));
    await assertSucceeds(as('ann').ref(ROOM).update({ 'meta/state': 'play', 'meta/round': 1, shots: null, s: null }));
    await assertFails(as('ben').ref(ROOM).update({ 'meta/mode': '1v1' }));
    await assertFails(as('ann').ref(ROOM).update({ 'meta/mode': '9v9' }));
    await assertFails(as('ann').ref(ROOM).update({ 'meta/state': 'won' }));
    await assertFails(as('ann').ref(ROOM).update({ 'meta/host': 'ben' }));
  });

  it('is closed by its host alone', async () => {
    await assertFails(as('ben').ref(ROOM).remove());
    await assertSucceeds(as('ann').ref(ROOM).remove());
  });
});

describe('a seat', () => {
  it('is taken, changed and left by its own player, in a room that exists', async () => {
    await assertSucceeds(write('cat', `${ROOM}/p/cat`, seat({ n: 'Cat', w: 'minigun' })));
    await assertSucceeds(write('cat', `${ROOM}/p/cat`, seat({ n: 'Cat', t: 1, w: 'rpg' })));
    await assertSucceeds(write('cat', `${ROOM}/p/cat`, seat({ n: 'Cat', t: 1, w: 'rpg', s: 'katana' })));
    await assertSucceeds(as('cat').ref(`${ROOM}/p/cat`).remove());
    await assertFails(write('cat', `${ROOM}/p/ben`, seat()));
    await assertFails(write('cat', 'showdown/NQRS22/p/cat', seat()));
  });

  it.each([
    ['a weapon the game does not have', seat({ w: 'laser' })],
    ['a side weapon the game does not have', seat({ s: 'spoon' })],
    ['a third team', seat({ t: 2 })],
    ['a long name', seat({ n: 'x'.repeat(21) })],
    ['something extra', seat({ admin: true })],
    ['no weapon', { n: 'Cat', t: 0 }],
  ])('refuses %s', async (_what, value) => {
    await assertFails(write('cat', `${ROOM}/p/cat`, value));
  });

  it('is refused to a banned player', async () => {
    await env.withSecurityRulesDisabled((admin) => admin.database().ref('bans/cat').set({ on: true, at: 1 }));
    await assertFails(write('cat', `${ROOM}/p/cat`, seat()));
    await assertFails(write('cat', 'showdown/XYZ789/meta', meta({ host: 'cat' })));
  });
});

describe('a match', () => {
  it("takes a seated player's own place and shots", async () => {
    await assertSucceeds(write('ben', `${ROOM}/s/ben`, '120,500,-314,100,2,1'));
    // With how high it has jumped, since there is jumping.
    await assertSucceeds(write('ben', `${ROOM}/s/ben`, '120,500,-314,100,2,1,73'));
    await assertSucceeds(write('ben', `${ROOM}/shots/x1`, { u: 'ben', d: '1,120,500,-157' }));
    await assertFails(write('ben', `${ROOM}/s/ann`, '120,500,0,100,0,1'));
    await assertFails(write('ben', `${ROOM}/shots/x2`, { u: 'ann', d: '1,120,500,0' }));
    await assertFails(write('ben', `${ROOM}/shots/x1`, { u: 'ben', d: '1,1,1,1' })); // a shot is sent once
    await assertFails(write('cat', `${ROOM}/s/cat`, '120,500,0,100,0,1')); // not in the room
    await assertFails(write('cat', `${ROOM}/shots/x3`, { u: 'cat', d: '1,120,500,0' }));
  });

  it.each(['', 'hello', '1,2,3', '1,2,3,4,5,6,7,8', '1.5,2,3,4,5,6', '123456,2,3,4,5,6', `${'1,'.repeat(5)}<script>`])(
    'refuses a place of %j',
    async (text) => {
      await assertFails(write('ben', `${ROOM}/s/ben`, text));
    },
  );

  it.each(['', 'rpg,1,2,3', '12,1,2,3', '1,2,3', '1,2,3,4,5'])('refuses a shot of %j', async (text) => {
    await assertFails(write('ben', `${ROOM}/shots/x9`, { u: 'ben', d: text }));
  });
});
