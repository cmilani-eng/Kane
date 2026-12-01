import { describe, expect, it, vi } from 'vitest';
import { createScoreboardRemote, scoreboardUrl, type FetchLike } from './scoreboardRemote';

const LIVE = 'https://example-default-rtdb.europe-west1.firebasedatabase.app';

interface Sent {
  url: string;
  init: RequestInit;
}

/** A `fetch` that records each request and answers with `reply`. */
function fakeFetch(reply: () => Response | Promise<Response>) {
  const sent: Sent[] = [];
  const fetchFn: FetchLike = async (url, init) => {
    sent.push({ url, init });
    return reply();
  };
  return { fetchFn, sent };
}

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const empty = (status: number) => () => new Response(null, { status });

describe('scoreboardUrl', () => {
  it('addresses the scoreboard and a total under it', () => {
    expect(scoreboardUrl(LIVE)).toBe(`${LIVE}/scoreboard.json`);
    expect(scoreboardUrl(`${LIVE}/`, 'plays/kane')).toBe(`${LIVE}/scoreboard/plays/kane.json`);
  });

  it('keeps the namespace an emulator address carries', () => {
    expect(scoreboardUrl('http://127.0.0.1:9000?ns=kane-rts-game', 'visitors')).toBe(
      'http://127.0.0.1:9000/scoreboard/visitors.json?ns=kane-rts-game',
    );
  });
});

describe('reading', () => {
  it('returns what the database holds', async () => {
    const { fetchFn, sent } = fakeFetch(json({ visitors: 3 }));
    expect(await createScoreboardRemote(LIVE, fetchFn).read()).toEqual({ ok: true, value: { visitors: 3 } });
    expect(sent[0]!.url.startsWith(`${LIVE}/scoreboard.json?_=`)).toBe(true);
    expect(sent[0]!.init.method).toBe('GET');
  });

  it('reads one total', async () => {
    const { fetchFn, sent } = fakeFetch(json(null));
    expect(await createScoreboardRemote(LIVE, fetchFn).read('best/skate-rush/easy')).toEqual({ ok: true, value: null });
    expect(sent[0]!.url.startsWith(`${LIVE}/scoreboard/best/skate-rush/easy.json?_=`)).toBe(true);
  });

  // 401 is what the live database answers while its rules do not allow the scoreboard.
  it.each([401, 403, 404, 423])('says "refused" for HTTP %i', async (status) => {
    const { fetchFn } = fakeFetch(json({ error: 'Permission denied' }, status));
    expect(await createScoreboardRemote(LIVE, fetchFn).read()).toEqual({ ok: false, reason: 'refused' });
  });

  it.each([400, 429, 500, 503])('says "failed" for HTTP %i', async (status) => {
    const { fetchFn } = fakeFetch(json({ error: 'x' }, status));
    expect(await createScoreboardRemote(LIVE, fetchFn).read()).toEqual({ ok: false, reason: 'failed' });
  });

  it('says "failed" when there is no network', async () => {
    const fetchFn: FetchLike = () => Promise.reject(new TypeError('Failed to fetch'));
    expect(await createScoreboardRemote(LIVE, fetchFn).read()).toEqual({ ok: false, reason: 'failed' });
  });

  it('says "failed" for an answer that is not JSON', async () => {
    const { fetchFn } = fakeFetch(() => new Response('<html>portal</html>', { status: 200 }));
    expect(await createScoreboardRemote(LIVE, fetchFn).read()).toEqual({ ok: false, reason: 'failed' });
  });

  it('gives up on a database that does not answer', async () => {
    vi.useFakeTimers();
    try {
      const fetchFn: FetchLike = (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        });
      const reading = createScoreboardRemote(LIVE, fetchFn, 1000).read();
      await vi.advanceTimersByTimeAsync(1001);
      expect(await reading).toEqual({ ok: false, reason: 'failed' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('writing', () => {
  it('asks the server to add one, so two browsers cannot overwrite each other', async () => {
    const { fetchFn, sent } = fakeFetch(empty(204));
    expect(await createScoreboardRemote(LIVE, fetchFn).addOne('plays/kane')).toEqual({ ok: true, value: null });
    expect(sent[0]!.url).toBe(`${LIVE}/scoreboard/plays/kane.json?print=silent`);
    expect(sent[0]!.init.method).toBe('PUT');
    expect(JSON.parse(sent[0]!.init.body as string)).toEqual({ '.sv': { increment: 1 } });
  });

  it('stores a score as a plain number', async () => {
    const { fetchFn, sent } = fakeFetch(empty(204));
    await createScoreboardRemote(LIVE, fetchFn).set('best/skate-rush/hard', 812);
    expect(sent[0]!.init.method).toBe('PUT');
    expect(sent[0]!.init.body).toBe('812');
  });

  it('reports a refused write', async () => {
    const { fetchFn } = fakeFetch(json({ error: 'Permission denied' }, 401));
    expect(await createScoreboardRemote(LIVE, fetchFn).addOne('visitors')).toEqual({ ok: false, reason: 'refused' });
  });

  // No cookies, no sign-in and no page address go with any request.
  it('sends nothing that says who is asking', async () => {
    const { fetchFn, sent } = fakeFetch(json(null));
    const remote = createScoreboardRemote(LIVE, fetchFn);
    await remote.read();
    await remote.addOne('visitors');
    await remote.set('best/skate-rush/easy', 5);
    for (const { url, init } of sent) {
      expect(init.credentials).toBe('omit');
      expect(init.referrerPolicy).toBe('no-referrer');
      expect(init.headers).toBeUndefined();
      expect(url).not.toContain('auth=');
    }
  });

  it('lets a write finish after the page is closed', async () => {
    const { fetchFn, sent } = fakeFetch(empty(204));
    await createScoreboardRemote(LIVE, fetchFn).addOne('visitors');
    expect(sent[0]!.init.keepalive).toBe(true);
  });
});
