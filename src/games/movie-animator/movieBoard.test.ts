import { describe, expect, it } from 'vitest';
import {
  BOARD_CODE_MAX,
  boardUrl,
  isOnBoard,
  markOnBoard,
  deleteFromBoard,
  postToBoard,
  readBoard,
  reportOnBoard,
  type FetchLike,
} from './movieBoard';
import { addActor, emptyMovie, setActorSpeech } from './movieRules';

const DB = 'https://example-db.test/';
const ME = { token: 'token', uid: 'me' };
const movie = (line: string) =>
  setActorSpeech(addActor(emptyMovie('2d'), 'character', 'blue', 0.5, 0.7, 'c0')!, 'c0', 0, { text: line });

describe('movie board', () => {
  it('posts a movie and reads it back, newest first, with the word filter applied', async () => {
    const store: Record<string, unknown> = {};
    const fetchFn: FetchLike = async (url, init) => {
      expect(new URL(url).searchParams.get('auth')).toBe('token');
      if (init.method === 'POST') store[`k${Object.keys(store).length}`] = JSON.parse(String(init.body));
      return new Response(JSON.stringify(store));
    };
    expect(await postToBoard(DB, ME, movie('hello there'), fetchFn)).toBe('posted');
    expect(await postToBoard(DB, ME, movie('second one'), fetchFn)).toBe('posted');
    // Records nobody could have posted through the game: junk, and a phone number packed by hand.
    store.k2 = { c: 'not-a-movie' };
    store.k3 = 7;
    const rude = { ...movie('x'), actors: movie('x').actors.map((a) => ({ ...a, keys: a.keys.map((k) => ({ ...k, text: 'call me on 07700900123' })) })) };
    await postToBoard(DB, ME, rude, fetchFn);

    const board = await readBoard(DB, ME, fetchFn, null);
    const lines = board?.map((e) => e.movie.actors[0]?.keys.find((k) => k.text)?.text);
    expect(lines).toEqual([undefined, 'second one', 'hello there']);
  });

  it('refuses a movie too big for the board without sending it', async () => {
    let sent = 0;
    const fetchFn: FetchLike = async () => {
      sent += 1;
      return new Response('{}');
    };
    // Unlike text never repeats, so it does not pack small.
    let state = 12345;
    const unlike = () =>
      Array.from({ length: 500 }, () => {
        state = (state * 48271) % 2147483647;
        return String.fromCharCode(97 + (state % 26));
      }).join('');
    const base = movie('x');
    const big = {
      ...base,
      actors: base.actors.map((a) => ({
        ...a,
        keys: Array.from({ length: 60 }, (_, k) => ({ ...a.keys[0]!, t: k * 0.2, text: unlike() })),
      })),
    };
    expect(await postToBoard(DB, ME, big, fetchFn)).toBe('tooBig');
    expect(sent).toBe(0);
    expect(BOARD_CODE_MAX).toBe(16_000);
    // An emulator's address carries its own query, which has to survive.
    expect(boardUrl('http://127.0.0.1:9000/?ns=demo', { limitToLast: '24' })).toBe(
      'http://127.0.0.1:9000/movieBoard.json?ns=demo&limitToLast=24',
    );
  });

  it('says so when the board cannot be reached', async () => {
    const down: FetchLike = async () => new Response('denied', { status: 401 });
    expect(await postToBoard(DB, ME, movie('hi'), down)).toBe('failed');
    expect(await readBoard(DB, ME, down, null)).toBeNull();
  });

  it('marks the player\'s own posts, deletes one, and hides a reported one on this device', async () => {
    const keyA = 'A'.repeat(20);
    const keyB = 'B'.repeat(20);
    const code = (JSON.parse(await (async () => {
      let body = '';
      await postToBoard(DB, ME, movie('mine'), async (_url, init) => { body = String(init.body); return new Response('{}'); });
      return body;
    })()) as { c: string; u: string });
    expect(code.u).toBe('me');
    const calls: string[] = [];
    const fetchFn: FetchLike = async (url, init) => {
      calls.push(`${init.method} ${new URL(url).pathname} ${init.body ?? ''}`.trim());
      return new Response(JSON.stringify({ [keyA]: code, [keyB]: { ...code, u: 'someone-else' } }));
    };
    const items = new Map<string, string>();
    const storage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };

    const board = await readBoard(DB, ME, fetchFn, storage);
    expect(board?.map((e) => [e.key, e.mine])).toEqual([[keyB, false], [keyA, true]]);

    expect(await deleteFromBoard(DB, ME, keyA, fetchFn)).toBe(true);
    expect(await reportOnBoard(DB, ME, keyB, fetchFn, storage)).toBe(true);
    expect(calls.slice(1)).toEqual([`DELETE /movieBoard/${keyA}.json`, `PUT /movieReports/${keyB}/me.json true`]);
    expect((await readBoard(DB, ME, fetchFn, storage))?.map((e) => e.key)).toEqual([keyA]);
    // A name that is not a record's never reaches the address.
    expect(await deleteFromBoard(DB, ME, '../scoreboard', fetchFn)).toBe(false);
    expect(await reportOnBoard(DB, ME, 'x/y', fetchFn, storage)).toBe(false);
  });

  it('remembers which movies reached the board', () => {
    const items = new Map<string, string>();
    const storage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };
    expect(isOnBoard('m1', storage)).toBe(false);
    markOnBoard('m1', storage);
    expect(isOnBoard('m1', storage)).toBe(true);
    expect(isOnBoard('m2', storage)).toBe(false);
    expect(isOnBoard('m1', null)).toBe(false);
  });
});
