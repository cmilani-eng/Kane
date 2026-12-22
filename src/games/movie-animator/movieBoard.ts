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
}

/** Who is using the board: a sign-in token and the account's id. */
export interface BoardUser {
  readonly token: string;
  readonly uid: string;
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

/** Movies from this device that really reached the board, so Post it is offered until one has. */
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
    return user ? { token: await user.getIdToken(), uid: user.uid } : null;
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

/** Puts a movie on the board. Recorded voices are left behind, as in a share link. */
export async function postToBoard(
  databaseUrl: string,
  user: BoardUser,
  movie: Movie,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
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
  return response ? 'posted' : 'failed';
}

/** The newest movies on the board, newest first; null when the board cannot be reached. */
export async function readBoard(
  databaseUrl: string,
  user: BoardUser,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
  storage: StorageLike | null = deviceStorage(),
): Promise<BoardEntry[] | null> {
  const response = await send(
    fetchFn,
    boardUrl(databaseUrl, { auth: user.token, orderBy: '"$key"', limitToLast: String(BOARD_READ) }),
    { method: 'GET' },
  );
  if (!response) return null;
  const data: unknown = await response.json().catch(() => undefined);
  if (data === undefined) return null;
  const hidden = new Set(hiddenKeys(storage));
  const entries: BoardEntry[] = [];
  for (const [key, value] of Object.entries(data && typeof data === 'object' ? data : {})) {
    const record = value as { c?: unknown; u?: unknown } | null;
    const code = record?.c;
    if (hidden.has(key) || typeof code !== 'string' || code.length > BOARD_CODE_MAX) continue;
    const movie = await decodeMovie(code);
    if (movie) entries.push({ key, movie, mine: record?.u === user.uid });
  }
  return entries.sort((a, b) => (a.key < b.key ? 1 : -1));
}

/** Takes one of the player's own movies off the board. False when it could not be done. */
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
