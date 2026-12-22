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
 * shortcut: a record does not say who posted it, so nobody can take their own post down and a
 * guest can post as often as they like; the owner removes records in the Firebase console. Store
 * the poster and add a report button if the board gets real traffic.
 *
 * Called by: MovieAnimatorScene.ts
 * Tested by: movieBoard.test.ts; rules-tests/movieBoard.rules.test.ts runs the rules.
 */
import { decodeMovie, encodeMovie } from './movieLink';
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
}

export type PostResult = 'posted' | 'tooBig' | 'failed';

/** A sign-in token for the board: the player's own account, or a guest one made on the spot. */
export async function boardToken(): Promise<string | null> {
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
    return (await auth.currentUser?.getIdToken()) ?? null;
  } catch {
    return null;
  }
}

export function boardUrl(databaseUrl: string, query: Record<string, string> = {}): string {
  const url = new URL(databaseUrl);
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/movieBoard.json`;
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
  token: string,
  movie: Movie,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
): Promise<PostResult> {
  const code = await encodeMovie(movie).catch(() => '');
  if (!code) return 'failed';
  if (code.length > BOARD_CODE_MAX) return 'tooBig';
  const response = await send(fetchFn, boardUrl(databaseUrl, { auth: token }), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // The server stamps the time, so a post cannot claim to be from another day.
    body: JSON.stringify({ c: code, t: { '.sv': 'timestamp' } }),
  });
  return response ? 'posted' : 'failed';
}

/** The newest movies on the board, newest first; null when the board cannot be reached. */
export async function readBoard(
  databaseUrl: string,
  token: string,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
): Promise<BoardEntry[] | null> {
  const response = await send(
    fetchFn,
    boardUrl(databaseUrl, { auth: token, orderBy: '"$key"', limitToLast: String(BOARD_READ) }),
    { method: 'GET' },
  );
  if (!response) return null;
  const data: unknown = await response.json().catch(() => undefined);
  if (data === undefined) return null;
  const entries: BoardEntry[] = [];
  for (const [key, value] of Object.entries(data && typeof data === 'object' ? data : {})) {
    const code = (value as { c?: unknown } | null)?.c;
    if (typeof code !== 'string' || code.length > BOARD_CODE_MAX) continue;
    const movie = await decodeMovie(code);
    if (movie) entries.push({ key, movie });
  }
  return entries.sort((a, b) => (a.key < b.key ? 1 : -1));
}
