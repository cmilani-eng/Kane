import { describe, expect, it } from 'vitest';
import {
  BOARD_CODE_MAX,
  BOARD_READ,
  boardUrl,
  isOnBoard,
  markOnBoard,
  banFromBoard,
  deleteFromBoard,
  isBoardOwner,
  readShelf,
  setOnShelf,
  shelveOwnPosts,
  postToBoard,
  readBoard,
  reportOnBoard,
  type FetchLike,
} from './movieBoard';
import { encodeMovie } from './movieLink';
import { addActor, emptyMovie, setActorSpeech, setVisibility, type Movie } from './movieRules';
import { emptyLibrary, loadLibrary, postMovie, saveLibrary } from './movieStore';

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

  it('hands out a long board and a long shelf a page at a time, each post once', async () => {
    const code = await encodeMovie(movie('hi'));
    const keys = Array.from({ length: BOARD_READ + 6 }, (_, n) => `-${String(n).padStart(19, '0')}`);
    const fetchFn: FetchLike = async (url) => {
      const { pathname, searchParams: query } = new URL(url);
      const post = { c: code, t: 1, u: 'me' };
      if (pathname.startsWith('/movieBoard/')) return new Response(JSON.stringify(post));
      const end = query.get('endAt');
      const some = keys.filter((key) => !end || key <= (JSON.parse(end) as string)).slice(-Number(query.get('limitToLast') ?? keys.length));
      return new Response(JSON.stringify(Object.fromEntries(some.map((key) => [key, pathname.startsWith('/movieShelf') ? true : post]))));
    };
    const newestFirst = [...keys].reverse();
    for (const read of [
      (before?: string) => readBoard(DB, ME, fetchFn, null, before),
      (before?: string) => readShelf(DB, ME, 'owner', fetchFn, null, before),
    ]) {
      const first = (await read())!.map((e) => e.key);
      const second = (await read(first.at(-1)))!.map((e) => e.key);
      expect(first).toHaveLength(BOARD_READ);
      expect([...first, ...second]).toEqual(newestFirst);
      expect(await read(second.at(-1))).toEqual([]);
    }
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

describe('the owner\'s shelves and ban', () => {
  const K1 = '-Aaaaaaaaaaaaaaaaaa1';
  const K2 = '-Aaaaaaaaaaaaaaaaaa2';
  /** A tiny database: paths to values, answering GET, PUT, POST and DELETE like the real one. */
  function fakeDb(owner: boolean): { data: Record<string, unknown>; fetchFn: FetchLike; calls: string[] } {
    const data: Record<string, unknown> = owner ? { 'movieOwners/me': true } : {};
    const calls: string[] = [];
    const fetchFn: FetchLike = async (url, init) => {
      const path = new URL(url).pathname.replace(/^\/|\.json$/g, '');
      calls.push(`${init.method} ${path}`);
      if (init.method === 'PUT') data[path] = JSON.parse(String(init.body));
      if (init.method === 'DELETE') delete data[path];
      if (init.method === 'POST') {
        data[`${path}/${K1}`] = JSON.parse(String(init.body));
        return new Response(JSON.stringify({ name: K1 }));
      }
      const under = Object.entries(data).filter(([key]) => key.startsWith(`${path}/`));
      const value = path in data ? data[path] : under.length ? Object.fromEntries(under.map(([key, v]) => [key.slice(path.length + 1), v])) : null;
      return new Response(JSON.stringify(value));
    };
    return { data, fetchFn, calls };
  }

  it('lists the owner\'s own posts on the Owner\'s videos shelf, and nobody else\'s', async () => {
    const mine = fakeDb(true);
    expect(await isBoardOwner(DB, ME, mine.fetchFn)).toBe(true);
    await postToBoard(DB, ME, movie('from the owner'), mine.fetchFn);
    expect(mine.data[`movieShelf/owner/${K1}`]).toBe(true);
    const shelf = await readShelf(DB, ME, 'owner', mine.fetchFn, null);
    expect(shelf?.map((e) => [e.key, e.mine, e.uid])).toEqual([[K1, true, 'me']]);

    const guest = fakeDb(false);
    await postToBoard(DB, ME, movie('from a guest'), guest.fetchFn);
    expect(Object.keys(guest.data).some((key) => key.startsWith('movieShelf'))).toBe(false);
  });

  it('shelves what the owner posted before being made the owner, once, and nobody else\'s posts', async () => {
    const db = fakeDb(false);
    await postToBoard(DB, ME, movie('posted as a guest'), db.fetchFn);
    db.data[`movieBoard/${K2}`] = { ...(db.data[`movieBoard/${K1}`] as object), u: 'them' };
    db.data['movieOwners/me'] = true;
    expect(await shelveOwnPosts(DB, ME, [], [], db.fetchFn)).toBe(1);
    expect(db.data[`movieShelf/owner/${K1}`]).toBe(true);
    expect(`movieShelf/owner/${K2}` in db.data).toBe(false);
    const shelf = (await readShelf(DB, ME, 'owner', db.fetchFn, null))!;
    expect(shelf.map((e) => e.key)).toEqual([K1]);
    expect(await shelveOwnPosts(DB, ME, shelf, [], db.fetchFn)).toBe(0);
  });

  it('shelves what the owner posted from this device as a guest, but not a stranger\'s movie with a copied id', async () => {
    const db = fakeDb(true);
    const posted = setVisibility(movie('posted as a guest'), 'posted');
    await postToBoard(DB, { token: 'token', uid: 'guest' }, posted, db.fetchFn);
    const saved = new Map<string, string>();
    const storage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) };
    saveLibrary(postMovie(emptyLibrary(), posted), storage);
    db.data[`movieBoard/${K2}`] = { c: await encodeMovie({ ...posted, title: 'not the owner' }), t: 1, u: 'them' };
    expect(await shelveOwnPosts(DB, ME, [], loadLibrary(storage).postedMovies, db.fetchFn)).toBe(1);
    expect(db.data[`movieShelf/owner/${K1}`]).toBe(true);
    expect(`movieShelf/owner/${K2}` in db.data).toBe(false);
  });

  it('replaces the player\'s earlier post of a movie when it is posted again, and nothing else', async () => {
    const db = fakeDb(true);
    const first = setVisibility(movie('the king arrives'), 'posted');
    const post = async (m: Movie, u: string) => ({ c: await encodeMovie(m), t: 1, u });
    const key = (n: number) => `movieBoard/-Bbbbbbbbbbbbbbbbbb${n}`;
    db.data[key(1)] = await post(first, 'me');
    // Posted from this device as a guest, before the owner logged in.
    db.data[key(2)] = await post(first, 'guest');
    // A stranger's movie with a copied id, and another movie of the player's own.
    db.data[key(3)] = await post({ ...first, title: 'not the owner' }, 'them');
    db.data[key(4)] = await post(movie('another one'), 'me');
    const left = () => Object.keys(db.data).filter((path) => path.startsWith('movieBoard/')).sort();

    const down: FetchLike = async (url, init) => (init.method === 'POST' ? new Response('', { status: 503 }) : db.fetchFn(url, init));
    expect(await postToBoard(DB, ME, { ...first, title: 'New name' }, down, first)).toBe('failed');
    expect(left()).toHaveLength(4);

    expect(await postToBoard(DB, ME, { ...first, title: 'New name' }, db.fetchFn, first)).toBe('posted');
    expect(left()).toEqual([`movieBoard/${K1}`, key(3), key(4)]);
    expect((await readShelf(DB, ME, 'owner', db.fetchFn, null))?.map((e) => e.movie.title)).toEqual(['New name']);
  });

  it('skips shelf entries whose post is gone, and bans a post and its maker', async () => {
    const db = fakeDb(true);
    await postToBoard(DB, { token: 'token', uid: 'them' }, movie('clickbait'), db.fetchFn);
    await setOnShelf(DB, ME, 'forYou', K1, true, db.fetchFn);
    await setOnShelf(DB, ME, 'forYou', K2, true, db.fetchFn);
    const [entry] = (await readShelf(DB, ME, 'forYou', db.fetchFn, null))!;
    expect(entry?.uid).toBe('them');
    expect(await banFromBoard(DB, ME, entry!, db.fetchFn)).toBe(true);
    expect(db.data['movieBanned/them']).toBe(true);
    expect(`movieBoard/${K1}` in db.data).toBe(false);
    expect(`movieShelf/forYou/${K1}` in db.data).toBe(false);
    expect(await readShelf(DB, ME, 'forYou', db.fetchFn, null)).toEqual([]);
    expect(await setOnShelf(DB, ME, 'forYou', 'bad key', true, db.fetchFn)).toBe(false);
  });
});
