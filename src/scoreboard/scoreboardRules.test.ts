import { describe, expect, it } from 'vitest';
import databaseRules from '../../database.rules.json';
import { LEVEL_IDS } from '../games/skate-rush/skateLevels';
import { GAME_REGISTRY } from '../games/registry';
import {
  cleanScore,
  hasBoard,
  isLoopbackUrl,
  MAX_SCORE,
  mayReport,
  readTotals,
  scoreRows,
  SCORE_GAME_IDS,
  SCORES,
  type ReportEnvironment,
} from './scoreboardRules';

describe('score definitions', () => {
  // A new game must decide what its score is (or that it has none) before it can ship.
  it('cover exactly the games in the registry', () => {
    expect([...SCORE_GAME_IDS].sort()).toEqual(GAME_REGISTRY.map((game) => game.id).sort());
  });

  it('give a top score only to Skate Rush, one for each of its levels', () => {
    const withScore = SCORE_GAME_IDS.filter((id) => SCORES[id].kind === 'best');
    expect(withScore).toEqual(['skate-rush']);
    const skate = SCORES['skate-rush'];
    expect(skate.kind === 'best' && skate.boards.map((board) => board.id)).toEqual([...LEVEL_IDS]);
  });

  it('keeps a win/loss record for Blob Evolution per Easy / Medium / Hard and Speed Chase', () => {
    const blob = SCORES['blob-evolution'];
    expect(blob.kind).toBe('record');
    expect(blob.kind === 'record' && blob.boards.map((board) => board.id)).toEqual([
      'dark',
      'playground',
      'castle',
      'chase',
    ]);
  });

  it('never show a score for SATs Quest, which is for children', () => {
    expect(SCORES['sats-quest']).toEqual({ kind: 'none', why: 'board.why.sats' });
  });

  it('knows which boards a game has', () => {
    expect(hasBoard('skate-rush', 'extreme')).toBe(true);
    expect(hasBoard('skate-rush', 'impossible')).toBe(false);
    expect(hasBoard('kane', 'easy')).toBe(false);
  });
});

describe('cleanScore', () => {
  it('drops the fraction, as the game does on screen', () => {
    expect(cleanScore(1234.9)).toBe(1234);
  });

  it.each([0, 0.9, -5, Number.NaN, Number.POSITIVE_INFINITY, MAX_SCORE + 1])('refuses %s', (score) => {
    expect(cleanScore(score)).toBeNull();
  });

  it('accepts the limits', () => {
    expect(cleanScore(1)).toBe(1);
    expect(cleanScore(MAX_SCORE)).toBe(MAX_SCORE);
  });
});

describe('readTotals', () => {
  it('reads an empty database as all zeros and no scores', () => {
    const totals = readTotals(null);
    expect(totals.visitors).toBe(0);
    expect(totals.plays['skate-rush']).toBe(0);
    expect(totals.best).toEqual({});
    expect(totals.record['blob-evolution']?.dark).toEqual({ wins: 0, losses: 0 });
  });

  it('reads stored totals', () => {
    const totals = readTotals({
      visitors: 12,
      plays: { kane: 3, 'skate-rush': 40 },
      best: { 'skate-rush': { easy: 900, extreme: 55 } },
      record: { 'blob-evolution': { dark: { wins: 0, losses: 2 }, chase: { wins: 1, losses: 0 } } },
    });
    expect(totals.visitors).toBe(12);
    expect(totals.plays.kane).toBe(3);
    expect(totals.plays['skate-rush']).toBe(40);
    expect(totals.plays['chess-masters']).toBe(0);
    expect(totals.best['skate-rush']).toEqual({ easy: 900, extreme: 55 });
    expect(totals.record['blob-evolution']).toEqual({
      dark: { wins: 0, losses: 2 },
      playground: { wins: 0, losses: 0 },
      castle: { wins: 0, losses: 0 },
      chase: { wins: 1, losses: 0 },
    });
  });

  it('ignores anything that is not a total, so text can never reach the page', () => {
    const totals = readTotals({
      visitors: 'lots',
      names: { first: 'someone' },
      plays: { kane: -1, 'blob-evolution': 2.5, 'skate-rush': '9', other: 4 },
      best: {
        'skate-rush': { easy: 'top', medium: MAX_SCORE + 1, hard: 10.5, extreme: 0, other: 5 },
        kane: { easy: 5 },
      },
    });
    expect(totals.visitors).toBe(0);
    expect(Object.values(totals.plays).every((n) => n === 0)).toBe(true);
    expect(Object.keys(totals.plays).sort()).toEqual([...SCORE_GAME_IDS].sort());
    expect(totals.best).toEqual({});
  });

  it.each([7, 'text', true, []])('survives a root that is %s', (raw) => {
    expect(readTotals(raw).visitors).toBe(0);
  });
});

describe('mayReport', () => {
  const live: ReportEnvironment = {
    databaseUrl: 'https://kane-rts-game-default-rtdb.europe-west1.firebasedatabase.app',
    pageHost: 'kane-rts-game.web.app',
    userAgent: 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
    automated: false,
  };

  it('counts a person on the live site', () => {
    expect(mayReport(live)).toBe(true);
    expect(mayReport({ ...live, pageHost: 'kane-rts-game.firebaseapp.com' })).toBe(true);
    expect(mayReport({ ...live, pageHost: 'kane.games' })).toBe(true);
  });

  // Development and previews must never add test numbers to the live totals.
  it.each(['localhost', '127.0.0.1', '192.168.1.20', 'kane-rts-game--kane-preview-abc.web.app', ''])(
    'counts nothing from "%s" against a live database',
    (pageHost) => {
      expect(mayReport({ ...live, pageHost })).toBe(false);
    },
  );

  it('counts against a local emulator from any page', () => {
    const local = { ...live, databaseUrl: 'http://127.0.0.1:9000?ns=kane-rts-game', pageHost: 'localhost' };
    expect(mayReport(local)).toBe(true);
    expect(mayReport({ ...local, automated: true })).toBe(true);
  });

  it('counts nothing without a database address', () => {
    expect(mayReport({ ...live, databaseUrl: '' })).toBe(false);
  });

  it.each([
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    'Mozilla/5.0 (compatible; AhrefsBot/7.0)',
    'Mozilla/5.0 AppleWebKit/537.36 HeadlessChrome/140.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Linux; Android 11) Chrome/140.0 Mobile Safari/537.36 Chrome-Lighthouse',
  ])('does not count the robot %s', (userAgent) => {
    expect(mayReport({ ...live, userAgent })).toBe(false);
  });

  it('does not mistake a phone make for a robot', () => {
    expect(mayReport({ ...live, userAgent: 'Mozilla/5.0 (Linux; Android 11; CUBOT NOTE 20) Chrome/140.0' })).toBe(true);
  });

  it('does not count a browser driven by a script', () => {
    expect(mayReport({ ...live, automated: true })).toBe(false);
  });
});

describe('isLoopbackUrl', () => {
  it.each(['http://127.0.0.1:9000?ns=x', 'http://localhost:9000', 'http://[::1]:9000'])('%s is local', (url) => {
    expect(isLoopbackUrl(url)).toBe(true);
  });

  it.each(['https://127.0.0.1.example.com', 'https://localhost.example.com', 'not a url', ''])(
    '"%s" is not',
    (url) => {
      expect(isLoopbackUrl(url)).toBe(false);
    },
  );
});

describe('scoreRows', () => {
  const totals = readTotals({ plays: { kane: 2, 'skate-rush': 9 }, best: { 'skate-rush': { medium: 431 } } });
  const rows = scoreRows(GAME_REGISTRY, totals);

  it('lists every game, in the order and by the names the picker uses', () => {
    expect(rows.map((row) => [row.game, row.title])).toEqual(GAME_REGISTRY.map((game) => [game.id, game.title]));
  });

  it('shows plays for every game, including SATs Quest', () => {
    expect(rows.map((row) => row.plays)).toEqual([2, 0, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('gives a game with a score one line per level, empty until somebody has one', () => {
    const skate = rows.find((row) => row.game === 'skate-rush');
    expect(skate?.why).toBeNull();
    expect(skate?.boards).toEqual([
      { label: 'skate.level.easy', best: null },
      { label: 'skate.level.medium', best: 431 },
      { label: 'skate.level.hard', best: null },
      { label: 'skate.level.extreme', best: null },
    ]);
  });

  it('gives Blob Evolution a win/loss line per Easy / Medium / Hard and Speed Chase', () => {
    const blob = rows.find((row) => row.game === 'blob-evolution');
    expect(blob?.why).toBeNull();
    expect(blob?.boards).toBeNull();
    expect(blob?.records).toEqual([
      { label: 'board.blob.easy', wins: 0, losses: 0 },
      { label: 'board.blob.medium', wins: 0, losses: 0 },
      { label: 'board.blob.hard', wins: 0, losses: 0 },
      { label: 'board.blob.chase', wins: 0, losses: 0 },
    ]);
  });

  it('gives a game without a score the reason, never a number', () => {
    for (const row of rows.filter((entry) => entry.game !== 'skate-rush' && entry.game !== 'blob-evolution')) {
      expect(row.boards).toBeNull();
      expect(row.records).toBeNull();
      expect(row.why).toMatch(/^board\.why\./);
    }
  });

  it('leaves out a game it has no definition for', () => {
    expect(scoreRows([{ id: 'new-game', title: 'hub.kane.title' }], totals)).toEqual([]);
  });
});

// The server enforces what this module assumes. If a game or level is added here, the
// database rules must learn it too, or its totals would be refused without any sign.
describe('database.rules.json', () => {
  const board = databaseRules.rules.scoreboard;

  it('accepts plays for exactly these games', () => {
    const pattern = /\$game\.matches\(\/\^\(([^)]*)\)\$\/\)/.exec(board.plays.$game['.validate'])?.[1];
    expect(pattern?.split('|').sort()).toEqual([...SCORE_GAME_IDS].sort());
  });

  it('accepts scores for exactly the Skate Rush levels, up to the same limit', () => {
    const rule = board.best['skate-rush'].$level['.validate'];
    const pattern = /\$level\.matches\(\/\^\(([^)]*)\)\$\/\)/.exec(rule)?.[1];
    expect(pattern?.split('|')).toEqual([...LEVEL_IDS]);
    expect(rule).toContain(`newData.val() <= ${MAX_SCORE}`);
    expect(Object.keys(board.best)).toEqual(['skate-rush', '$other']);
  });

  it('accepts Blob Evolution win/loss counters per Easy / Medium / Hard and Speed Chase', () => {
    const rule = board.record.$game.$board.$outcome['.validate'];
    const games = /\$game\.matches\(\/\^\(([^)]*)\)\$\/\)/.exec(rule)?.[1];
    const boards = /\$board\.matches\(\/\^\(([^)]*)\)\$\/\)/.exec(rule)?.[1];
    const outcomes = /\$outcome\.matches\(\/\^\(([^)]*)\)\$\/\)/.exec(rule)?.[1];
    expect(games).toBe('blob-evolution');
    expect(boards?.split('|')).toEqual(['dark', 'playground', 'castle', 'chase']);
    expect(outcomes?.split('|').sort()).toEqual(['losses', 'wins']);
  });

  // `.validate` applies whichever rule granted the write, so these hold even if the live
  // database were ever given a wider write rule higher up.
  it('refuses anything else that might be put in the scoreboard', () => {
    expect(board.$other).toEqual({ '.validate': false });
    expect(board.best.$other).toEqual({ '.validate': false });
  });
});
