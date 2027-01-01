/**
 * Movie Animator — the "Others' movies" board: posted movies that every visitor can watch.
 *
 * Each posted movie is one small record on the Realtime Database, sent and read with plain
 * `fetch`. Like everything on the database but the scoreboard it needs sign-in, so a visitor
 * with no account is signed in as a guest the first time they post or open the board. A record holds the
 * same packed code a share link carries, so nothing from the board is trusted: every movie read
 * back goes through `decodeMovie`, which checks it and re-runs the word filter on typed lines.
 *
 * The board works only once the `movieBoard` rules in database.rules.json are deployed.
 *
 * A record names the account that posted it (an id, not a name), so that account can take it
 * down. Anyone signed in can report a movie: the report is filed for the site owner and the movie
 * is hidden on the reporter's own device.
 *
 * The site owner is any account listed under `movieOwners`, which only the Firebase console can
 * write. The owner picks posts for the For you shelf, has their own posts listed on the Owner's
 * videos shelf, and can ban a post: it is removed for everyone and its maker can post no more.
 * The rules enforce all of it; the game only hides the owner's keys from everyone else.
 *
 * shortcut: a report hides the movie only for the reporter, and a guest can post as often as they
 * like; the owner reads `movieReports` and removes records in the Firebase console. Hide a movie
 * for everyone after a few reports if the board gets real traffic.
 *
 * Called by: MovieAnimatorScene.ts
 * Tested by: movieBoard.test.ts; rules-tests/movieBoard.rules.test.ts runs the rules.
 */
import { decodeMovie, encodeMovie } from './movieLink';
import { deviceStorage, loadJson, type StorageLike } from '../../storage/deviceJsonStore';
import type { Movie } from './movieRules';

/** The longest packed movie the board takes; database.rules.json holds the same number. */
export const BOARD_CODE_MAX = 16_000;
/** How many of the newest movies one read asks for; the rules refuse a bigger ask. */
export const BOARD_READ = 24;

const TIMEOUT_MS = 8000;

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface BoardEntry {
  /** The record's name on the board; later posts sort after earlier ones. */
  readonly key: string;
  readonly movie: Movie;
  /** Posted from this account, so it can be deleted from here. */
  readonly mine: boolean;
  /** The account that posted it (an id, not a name): what the owner's ban blocks. */
  readonly uid: string;
}

/** The owner's two lists of posts: the ones picked for everyone, and the owner's own. */
export type Shelf = 'forYou' | 'owner';

/** Who is using the board: a sign-in token and the account's id. */
export interface BoardUser {
  readonly token: string;
  readonly uid: string;
  /** A guest account, made on this device, rather than one signed in to with an email. */
  readonly guest?: boolean;
}

/** Movies this device reported, which it no longer shows. */
export const HIDDEN_KEY = 'kane.movieAnimator.hidden.v1';
const KEY_SHAPE = /^[-_A-Za-z0-9]{20}$/;

function hiddenKeys(storage: StorageLike | null): string[] {
  return loadJson<string[]>(
    HIDDEN_KEY,
    () => [],
    (raw) => (Array.isArray(raw) ? raw.filter((k): k is string => typeof k === 'string' && KEY_SHAPE.test(k)) : []),
    storage,
  );
}

/** Movies from this device that really reached the board, which can then only be watched, named and posted again. */
export const ON_BOARD_KEY = 'kane.movieAnimator.onBoard.v1';

function onBoardIds(storage: StorageLike | null): string[] {
  return loadJson<string[]>(
    ON_BOARD_KEY,
    () => [],
    (raw) => (Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []),
    storage,
  );
}

export function isOnBoard(movieId: string, storage: StorageLike | null = deviceStorage()): boolean {
  return onBoardIds(storage).includes(movieId);
}

export function markOnBoard(movieId: string, storage: StorageLike | null = deviceStorage()): void {
  try {
    storage?.setItem(ON_BOARD_KEY, JSON.stringify([movieId, ...onBoardIds(storage).filter((id) => id !== movieId)].slice(0, 100)));
  } catch {
    // A full or blocked store: Post it is simply offered again.
  }
}

export type PostResult = 'posted' | 'tooBig' | 'failed';

/** Signs in for the board: the player's own account, or a guest one made on the spot. */
export async function boardSignIn(): Promise<BoardUser | null> {
  try {
    // Loaded on demand: making a movie needs none of the sign-in code.
    const [{ getFirebaseAuth }, { signInAsGuest }] = await Promise.all([
      import('../../firebase/app'),
      import('../../firebase/auth'),
    ]);
    const auth = getFirebaseAuth();
    if (!auth) return null;
    await auth.authStateReady();
    if (!auth.currentUser) await signInAsGuest();
    const user = auth.currentUser;
    return user ? { token: await user.getIdToken(), uid: user.uid, guest: user.isAnonymous } : null;
  } catch {
    return null;
  }
}

/** The address of the board (`path` empty), of one record on it, or of another list beside it. */
export function boardUrl(databaseUrl: string, query: Record<string, string> = {}, path = 'movieBoard'): string {
  const url = new URL(databaseUrl);
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/${path}.json`;
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
  return url.toString();
}

async function send(fetchFn: FetchLike, url: string, init: RequestInit): Promise<Response | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await fetchFn(url, {
      ...init,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: abort.signal,
    });
    return response.ok ? response : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Puts a movie on the board. Recorded voices are left behind, as in a share link. `before` is the
 * copy this device posted earlier, if any: the new post takes its place.
 */
export async function postToBoard(
  databaseUrl: string,
  user: BoardUser,
  movie: Movie,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
  before: Movie | null = null,
): Promise<PostResult> {
  const code = await encodeMovie(movie).catch(() => '');
  if (!code) return 'failed';
  if (code.length > BOARD_CODE_MAX) return 'tooBig';
  const response = await send(fetchFn, boardUrl(databaseUrl, { auth: user.token }), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // The server stamps the time, so a post cannot claim to be from another day.
    body: JSON.stringify({ c: code, t: { '.sv': 'timestamp' }, u: user.uid }),
  });
  if (!response) return 'failed';
  // The owner's own posts are also listed on the Owner's videos shelf.
  const posted = (await response.json().catch(() => null)) as { name?: unknown } | null;
  if (typeof posted?.name !== 'string') return 'posted';
  if (await isBoardOwner(databaseUrl, user, fetchFn)) await setOnShelf(databaseUrl, user, 'owner', posted.name, true, fetchFn);
  if (before) await dropOlderPosts(databaseUrl, user, before, posted.name, fetchFn);
  return 'posted';
}

/**
 * Takes the earlier posts of a movie down, now that `newest` is up. A post from another account
 * counts only when it is the very movie this device posted (as a guest, before the owner logged
 * in); the rules then let only the owner remove it.
 */
async function dropOlderPosts(databaseUrl: string, user: BoardUser, before: Movie, newest: string, fetchFn: FetchLike): Promise<void> {
  // shortcut: only the newest posts the board reads are looked at, keep each post's key on the device if older ones must go too.
  const board = (await readBoard(databaseUrl, user, fetchFn, null)) ?? [];
  const code = await encodeMovie(before);
  const older = await Promise.all(
    board.map(async ({ key, mine, movie }) => key !== newest && (mine ? movie.id === before.id : (await encodeMovie(movie)) === code)),
  );
  await Promise.all(board.filter((_, n) => older[n]).map(({ key }) => deleteFromBoard(databaseUrl, user, key, fetchFn)));
}

/** One record read off the board as an entry, or null when it is hidden here or not a sound movie. */
async function entryOf(key: string, value: unknown, user: BoardUser, hidden: ReadonlySet<string>): Promise<BoardEntry | null> {
  const record = value as { c?: unknown; u?: unknown } | null;
  const code = record?.c;
  if (hidden.has(key) || typeof code !== 'string' || code.length > BOARD_CODE_MAX) return null;
  const movie = await decodeMovie(code);
  return movie ? { key, movie, mine: record?.u === user.uid, uid: typeof record?.u === 'string' ? record.u : '' } : null;
}

/** True for the site owner: an account listed under `movieOwners`, which only the Firebase console can write. */
export async function isBoardOwner(
  databaseUrl: string,
  user: BoardUser,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
): Promise<boolean> {
  const response = await send(fetchFn, boardUrl(databaseUrl, { auth: user.token }, `movieOwners/${user.uid}`), { method: 'GET' });
  return response !== null && (await response.json().catch(() => null)) === true;
}

/** The posts on one of the owner's shelves, newest first, or the next ones older than the post `before`; null when it cannot be reached. */
export async function readShelf(
  databaseUrl: string,
  user: BoardUser,
  shelf: Shelf,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
  storage: StorageLike | null = deviceStorage(),
  before?: string,
): Promise<BoardEntry[] | null> {
  const list = await send(fetchFn, boardUrl(databaseUrl, { auth: user.token }, `movieShelf/${shelf}`), { method: 'GET' });
  if (!list) return null;
  const ids: unknown = await list.json().catch(() => undefined);
  if (ids === undefined) return null;
  // Twice a board's worth is asked for, so posts since deleted do not leave the shelf short.
  const keys = Object.keys(ids && typeof ids === 'object' ? ids : {})
    .filter((key) => KEY_SHAPE.test(key) && (!before || key < before))
    .sort()
    .reverse()
    .slice(0, BOARD_READ * 2);
  const hidden = new Set(hiddenKeys(storage));
  const entries = await Promise.all(
    keys.map(async (key) => {
      const response = await send(fetchFn, boardUrl(databaseUrl, { auth: user.token }, `movieBoard/${key}`), { method: 'GET' });
      return response ? entryOf(key, await response.json().catch(() => null), user, hidden) : null;
    }),
  );
  return entries.filter((entry): entry is BoardEntry => entry !== null).slice(0, BOARD_READ);
}

/** Owner only: puts a post on a shelf or takes it off. False when it could not be done. */
export async function setOnShelf(
  databaseUrl: string,
  user: BoardUser,
  shelf: Shelf,
  key: string,
  on: boolean,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
): Promise<boolean> {
  if (!KEY_SHAPE.test(key)) return false;
  const url = boardUrl(databaseUrl, { auth: user.token }, `movieShelf/${shelf}/${key}`);
  const init = on ? { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: 'true' } : { method: 'DELETE' };
  return (await send(fetchFn, url, init)) !== null;
}

/**
 * Owner only: takes a post off the board for everyone and stops the account that made it from
 * posting again. False when the post could not be removed.
 *
 * shortcut: the maker's other posts stay up until each is banned or deleted; sweep them here if
 * one account floods the board.
 */
export async function banFromBoard(
  databaseUrl: string,
  user: BoardUser,
  entry: Pick<BoardEntry, 'key' | 'uid'>,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
): Promise<boolean> {
  if (/^[A-Za-z0-9]{1,128}$/.test(entry.uid)) {
    await send(fetchFn, boardUrl(databaseUrl, { auth: user.token }, `movieBanned/${entry.uid}`), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: 'true',
    });
  }
  // Off the shelves first: once the post is gone the rules no longer let it be listed, only unlisted.
  await Promise.all((['forYou', 'owner'] as const).map((shelf) => setOnShelf(databaseUrl, user, shelf, entry.key, false, fetchFn)));
  return deleteFromBoard(databaseUrl, user, entry.key, fetchFn);
}

/** The newest movies on the board, newest first, or the next ones older than the post `before`; null when the board cannot be reached. */
export async function readBoard(
  databaseUrl: string,
  user: BoardUser,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
  storage: StorageLike | null = deviceStorage(),
  before?: string,
): Promise<BoardEntry[] | null> {
  const response = await send(
    fetchFn,
    boardUrl(databaseUrl, {
      auth: user.token,
      orderBy: '"$key"',
      limitToLast: String(BOARD_READ),
      ...(before && { endAt: JSON.stringify(before) }),
    }),
    { method: 'GET' },
  );
  if (!response) return null;
  const data: unknown = await response.json().catch(() => undefined);
  if (data === undefined) return null;
  const hidden = new Set(hiddenKeys(storage));
  const entries: BoardEntry[] = [];
  for (const [key, value] of Object.entries(data && typeof data === 'object' ? data : {})) {
    // `endAt` hands back the post it is given as well.
    const entry = key === before ? null : await entryOf(key, value, user, hidden);
    if (entry) entries.push(entry);
  }
  return entries.sort((a, b) => (a.key < b.key ? 1 : -1));
}

/**
 * Owner only: lists on the Owner's videos shelf the owner's own posts that it lacks, such as the
 * ones posted before the account was made the owner. `shelved` is what the shelf holds now, and
 * `posted` the movies this device saved as posted, some perhaps from a guest account it had
 * before the owner logged in. Returns how many it added.
 */
export async function shelveOwnPosts(
  databaseUrl: string,
  user: BoardUser,
  shelved: readonly BoardEntry[],
  posted: readonly Movie[],
  fetchFn: FetchLike = (url, init) => fetch(url, init),
): Promise<number> {
  // shortcut: only the newest posts the board reads are looked at, read further back if the owner's older posts must be found.
  const board = (await readBoard(databaseUrl, user, fetchFn, null)) ?? [];
  // Compared whole, never by id: ids can be read off the board, and a copied one would list a stranger's movie.
  const ours = new Set(await Promise.all(posted.map((movie) => encodeMovie(movie))));
  const own = await Promise.all(board.map(async (entry) => entry.mine || ours.has(await encodeMovie(entry.movie))));
  const missing = board.filter((entry, n) => own[n] && !shelved.some((one) => one.key === entry.key));
  const added = await Promise.all(missing.map((entry) => setOnShelf(databaseUrl, user, 'owner', entry.key, true, fetchFn)));
  return added.filter(Boolean).length;
}

/** Takes one of the player's own movies off the board (the owner: anyone's). False when it could not be done. */
export async function deleteFromBoard(
  databaseUrl: string,
  user: BoardUser,
  key: string,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
): Promise<boolean> {
  if (!KEY_SHAPE.test(key)) return false;
  const url = boardUrl(databaseUrl, { auth: user.token }, `movieBoard/${key}`);
  return (await send(fetchFn, url, { method: 'DELETE' })) !== null;
}

/**
 * Reports a movie to the site owner and stops showing it on this device. The movie is hidden
 * here even when the report cannot be sent; false then, so the player can be told.
 */
export async function reportOnBoard(
  databaseUrl: string,
  user: BoardUser,
  key: string,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
  storage: StorageLike | null = deviceStorage(),
): Promise<boolean> {
  if (!KEY_SHAPE.test(key)) return false;
  try {
    // Newest first, and no more than a couple of boards' worth.
    storage?.setItem(HIDDEN_KEY, JSON.stringify([key, ...hiddenKeys(storage).filter((k) => k !== key)].slice(0, 100)));
  } catch {
    // A full or blocked store: the report still goes out.
  }
  const url = boardUrl(databaseUrl, { auth: user.token }, `movieReports/${key}/${user.uid}`);
  const sent = await send(fetchFn, url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: 'true',
  });
  return sent !== null;
}
