import { describe, expect, it } from 'vitest';
import { BOARD_CODE_MAX, boardUrl, postToBoard, readBoard, type FetchLike } from './movieBoard';
import { addActor, emptyMovie, setActorSpeech } from './movieRules';

const DB = 'https://example-db.test/';
const movie = (line: string) =>
  setActorSpeech(addActor(emptyMovie('2d'), 'character', 'blue', 0.5, 0.7, 'c0')!, 'c0', 0, { text: line });

describe('movie board', () => {
  it('posts a movie and reads it back, newest first, with the word filter applied', async () => {
    const store: Record<string, unknown> = {};
    const fetchFn: FetchLike = async (url, init) => {
      expect(url.split('?')[0]).toBe(boardUrl(DB));
      expect(new URL(url).searchParams.get('auth')).toBe('token');
      if (init.method === 'POST') store[`k${Object.keys(store).length}`] = JSON.parse(String(init.body));
      return new Response(JSON.stringify(store));
    };
    expect(await postToBoard(DB, 'token', movie('hello there'), fetchFn)).toBe('posted');
    expect(await postToBoard(DB, 'token', movie('second one'), fetchFn)).toBe('posted');
    // Records nobody could have posted through the game: junk, and a phone number packed by hand.
    store.k2 = { c: 'not-a-movie' };
    store.k3 = 7;
    const rude = { ...movie('x'), actors: movie('x').actors.map((a) => ({ ...a, keys: a.keys.map((k) => ({ ...k, text: 'call me on 07700900123' })) })) };
    await postToBoard(DB, 'token', rude, fetchFn);

    const board = await readBoard(DB, 'token', fetchFn);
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
    expect(await postToBoard(DB, 'token', big, fetchFn)).toBe('tooBig');
    expect(sent).toBe(0);
    expect(BOARD_CODE_MAX).toBe(16_000);
    // An emulator's address carries its own query, which has to survive.
    expect(boardUrl('http://127.0.0.1:9000/?ns=demo', { limitToLast: '24' })).toBe(
      'http://127.0.0.1:9000/movieBoard.json?ns=demo&limitToLast=24',
    );
  });

  it('says so when the board cannot be reached', async () => {
    const down: FetchLike = async () => new Response('denied', { status: 401 });
    expect(await postToBoard(DB, 'token', movie('hi'), down)).toBe('failed');
    expect(await readBoard(DB, 'token', down)).toBeNull();
  });
});
