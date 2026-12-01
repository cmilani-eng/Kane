import { describe, expect, it } from 'vitest';
import { createScoreboard, VISIT_KEY, type ScoreboardDeps } from './scoreboard';
import type { RemoteResult, ScoreboardRemote } from './scoreboardRemote';

const ok: RemoteResult<null> = { ok: true, value: null };
const refused = { ok: false, reason: 'refused' } as const;
const failed = { ok: false, reason: 'failed' } as const;

/** A database that remembers every request and can be told how to answer. */
function fakeRemote(answers: { read?: RemoteResult<unknown>; write?: RemoteResult<null> } = {}) {
  const calls: string[] = [];
  const remote: ScoreboardRemote = {
    read: async (path = '') => {
      calls.push(`read ${path}`.trim());
      return answers.read ?? { ok: true, value: null };
    },
    addOne: async (path) => {
      calls.push(`add ${path}`);
      return answers.write ?? ok;
    },
    set: async (path, value) => {
      calls.push(`set ${path} ${value}`);
      return answers.write ?? ok;
    },
  };
  return { remote, calls };
}

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

function board(overrides: Partial<ScoreboardDeps> = {}, answers: Parameters<typeof fakeRemote>[0] = {}) {
  const { remote, calls } = fakeRemote(answers);
  const storage = memoryStorage();
  const scoreboard = createScoreboard({ remote, storage, mayReport: true, testData: false, ...overrides });
  return { scoreboard, calls, storage };
}

describe('visitors', () => {
  it('counts a browser once, and remembers that it did', async () => {
    const { scoreboard, calls, storage } = board();
    await scoreboard.reportVisit();
    await scoreboard.reportVisit();
    expect(calls).toEqual(['add visitors']);
    expect([...storage.data]).toEqual([[VISIT_KEY, 'counted']]);
  });

  it('does not count a browser that was counted on an earlier visit', async () => {
    const { scoreboard, calls, storage } = board();
    storage.data.set(VISIT_KEY, 'counted');
    await scoreboard.reportVisit();
    expect(calls).toEqual([]);
  });

  it('counts only once when two calls arrive together', async () => {
    const { scoreboard, calls } = board();
    await Promise.all([scoreboard.reportVisit(), scoreboard.reportVisit()]);
    expect(calls).toEqual(['add visitors']);
  });

  it.each([refused, failed])('keeps nothing and tries again next time when the write is $reason', async (write) => {
    const { scoreboard, calls, storage } = board({}, { write });
    await scoreboard.reportVisit();
    expect(storage.data.size).toBe(0);
    await scoreboard.reportVisit();
    expect(calls).toEqual(['add visitors', 'add visitors']);
  });

  it('tries again if the page closed before it heard the answer', async () => {
    const { scoreboard, calls, storage } = board();
    storage.data.set(VISIT_KEY, 'sending');
    await scoreboard.reportVisit();
    expect(calls).toEqual(['add visitors']);
  });

  // Without a memory, every reload would count as another visitor.
  it('does not count a browser that cannot remember it was counted', async () => {
    const blocked = {
      getItem: () => null,
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => undefined,
    };
    for (const storage of [blocked, null]) {
      const { scoreboard, calls } = board({ storage });
      await scoreboard.reportVisit();
      expect(calls).toEqual([]);
    }
  });
});

describe('plays', () => {
  it('adds one to that game, every time', async () => {
    const { scoreboard, calls, storage } = board();
    await scoreboard.reportPlay('kane');
    await scoreboard.reportPlay('kane');
    await scoreboard.reportPlay('sats-quest');
    expect(calls).toEqual(['add plays/kane', 'add plays/kane', 'add plays/sats-quest']);
    expect(storage.data.size).toBe(0);
  });
});

describe('win/loss records', () => {
  it('adds one win or loss for a Blob map', async () => {
    const { scoreboard, calls } = board();
    await scoreboard.reportResult('blob-evolution', 'dark', 'losses');
    await scoreboard.reportResult('blob-evolution', 'chase', 'wins');
    expect(calls).toEqual([
      'add record/blob-evolution/dark/losses',
      'add record/blob-evolution/chase/wins',
    ]);
  });

  it.each([
    ['blob-evolution', 'unknown', 'wins'],
    ['kane', 'dark', 'wins'],
    ['blob-evolution', 'dark', 'draw'],
  ] as const)('sends nothing for %s / %s / %s', async (game, map, outcome) => {
    const { scoreboard, calls } = board();
    await scoreboard.reportResult(game, map, outcome as 'wins');
    expect(calls).toEqual([]);
  });
});

describe('top scores', () => {
  it('stores a score that beats the one there', async () => {
    const { scoreboard, calls } = board({}, { read: { ok: true, value: 500 } });
    await scoreboard.reportScore('skate-rush', 'hard', 812.7);
    expect(calls).toEqual(['read best/skate-rush/hard', 'set best/skate-rush/hard 812']);
  });

  it('stores the first score', async () => {
    const { scoreboard, calls } = board();
    await scoreboard.reportScore('skate-rush', 'easy', 40);
    expect(calls).toEqual(['read best/skate-rush/easy', 'set best/skate-rush/easy 40']);
  });

  it.each([812, 900])('writes nothing when the top score is already %i', async (top) => {
    const { scoreboard, calls } = board({}, { read: { ok: true, value: top } });
    await scoreboard.reportScore('skate-rush', 'hard', 812);
    expect(calls).toEqual(['read best/skate-rush/hard']);
  });

  it('still writes when it cannot read the top score', async () => {
    const { scoreboard, calls } = board({}, { read: refused });
    await scoreboard.reportScore('skate-rush', 'hard', 812);
    expect(calls).toEqual(['read best/skate-rush/hard', 'set best/skate-rush/hard 812']);
  });

  it.each([
    ['skate-rush', 'hard', 0],
    ['skate-rush', 'hard', Number.NaN],
    ['skate-rush', 'unknown', 50],
    ['sats-quest', 'easy', 50],
    ['kane', 'easy', 50],
  ] as const)('sends nothing for %s / %s / %s', async (game, level, score) => {
    const { scoreboard, calls } = board();
    await scoreboard.reportScore(game, level, score);
    expect(calls).toEqual([]);
  });
});

describe('a browser that may not report', () => {
  it('sends no visit, play, score or result, but can still read', async () => {
    const { scoreboard, calls, storage } = board({ mayReport: false });
    await scoreboard.reportVisit();
    await scoreboard.reportPlay('kane');
    await scoreboard.reportScore('skate-rush', 'easy', 10);
    await scoreboard.reportResult('blob-evolution', 'dark', 'losses');
    expect(calls).toEqual([]);
    expect(storage.data.size).toBe(0);
    expect((await scoreboard.load()).kind).toBe('ready');
    expect(calls).toEqual(['read']);
  });
});

describe('loading', () => {
  it('returns the totals', async () => {
    const { scoreboard } = board({}, { read: { ok: true, value: { visitors: 4 } } });
    const state = await scoreboard.load();
    expect(state.kind === 'ready' && state.totals.visitors).toBe(4);
    expect(state.kind === 'ready' && state.testData).toBe(false);
  });

  it('marks totals from a local emulator as test data', async () => {
    const { scoreboard } = board({ testData: true });
    const state = await scoreboard.load();
    expect(state.kind === 'ready' && state.testData).toBe(true);
  });

  it('is off without a database', async () => {
    const { scoreboard } = board({ remote: null });
    expect(await scoreboard.load()).toEqual({ kind: 'off' });
  });

  it('is off, not zero, while the database refuses to be read', async () => {
    const { scoreboard } = board({}, { read: refused });
    expect(await scoreboard.load()).toEqual({ kind: 'off' });
  });

  it('is an error, not zero, when the database cannot be reached', async () => {
    const { scoreboard } = board({}, { read: failed });
    expect(await scoreboard.load()).toEqual({ kind: 'error' });
  });
});

// A scoreboard problem must never interrupt a game.
describe('when something throws', () => {
  const broken: ScoreboardRemote = {
    read: () => Promise.reject(new Error('boom')),
    addOne: () => {
      throw new Error('boom');
    },
    set: () => Promise.reject(new Error('boom')),
  };

  it('keeps it to itself', async () => {
    const { scoreboard, storage } = board({ remote: broken });
    await expect(scoreboard.reportVisit()).resolves.toBeUndefined();
    await expect(scoreboard.reportPlay('kane')).resolves.toBeUndefined();
    await expect(scoreboard.reportScore('skate-rush', 'easy', 5)).resolves.toBeUndefined();
    await expect(scoreboard.load()).resolves.toEqual({ kind: 'error' });
    expect(storage.data.size).toBe(0);
  });
});
