/**
 * Site scoreboard — the totals on the Realtime Database, over its REST interface.
 *
 * Plain `fetch` rather than the Firebase SDK, on purpose: nothing signs in, nothing is kept in
 * the browser, no connection stays open (so counting visitors cannot use up the connections
 * two-player KANE needs), and no cookie or page address goes with a request.
 *
 * Called by: ./scoreboard.ts
 * Tested by: ./scoreboardRemote.test.ts; rules-tests/scoreboard.rules.test.ts runs it against
 * the database emulator.
 */

export type RemoteResult<T> =
  | { readonly ok: true; readonly value: T }
  /** `refused`: the database's rules say no, or there is no database. `failed`: try later. */
  | { readonly ok: false; readonly reason: 'refused' | 'failed' };

export interface ScoreboardRemote {
  /** The whole scoreboard, or the total at `path` under it. */
  read(path?: string): Promise<RemoteResult<unknown>>;
  /** Add one to a total. The server does the sum, so simultaneous visitors all count. */
  addOne(path: string): Promise<RemoteResult<null>>;
  set(path: string, value: number): Promise<RemoteResult<null>>;
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 8000;
const REFUSED = new Set([401, 403, 404, 423]);

export function scoreboardUrl(
  databaseUrl: string,
  path = '',
  silent = false,
  /** Bust intermediary caches so a freshly reported total shows on the next open/poll. */
  bustCache = false,
): string {
  const url = new URL(databaseUrl);
  const base = url.pathname.replace(/\/+$/, '');
  url.pathname = `${base}/scoreboard${path ? `/${path}` : ''}.json`;
  // `print=silent` answers a write with an empty 204, which saves download allowance.
  if (silent) url.searchParams.set('print', 'silent');
  if (bustCache) url.searchParams.set('_', String(Date.now()));
  return url.toString();
}

export function createScoreboardRemote(
  databaseUrl: string,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
  timeoutMs = TIMEOUT_MS,
): ScoreboardRemote {
  async function send<T>(url: string, init: RequestInit, parse: (response: Response) => Promise<T>) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    try {
      const response = await fetchFn(url, {
        ...init,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        signal: abort.signal,
      });
      if (!response.ok) {
        return { ok: false, reason: REFUSED.has(response.status) ? 'refused' : 'failed' } as const;
      }
      return { ok: true, value: await parse(response) } as const;
    } catch {
      return { ok: false, reason: 'failed' } as const;
    } finally {
      clearTimeout(timer);
    }
  }

  const put = (path: string, body: unknown) =>
    send(
      scoreboardUrl(databaseUrl, path, true),
      { method: 'PUT', body: JSON.stringify(body), keepalive: true },
      async () => null,
    );

  return {
    read: (path) =>
      send(
        scoreboardUrl(databaseUrl, path, false, true),
        { method: 'GET' },
        (response) => response.json() as Promise<unknown>,
      ),
    addOne: (path) => put(path, { '.sv': { increment: 1 } }),
    set: (path, value) => put(path, value),
  };
}
