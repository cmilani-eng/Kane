/** Saved progress survives bad data and keeps points honest. */
import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEY,
  buyUpgrade,
  claimPoints,
  emptyProgress,
  finishGame,
  loadProgress,
  refundUpgrades,
  saveProgress,
  upgradesInUse,
} from './chessStore';
import { START_POINTS } from './chessUpgrades';

function memory(initial?: string): { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void } {
  const data = new Map<string, string>(initial === undefined ? [] : [[STORAGE_KEY, initial]]);
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('chess progress', () => {
  it('uses the versioned key', () => {
    expect(STORAGE_KEY).toBe('kane.chessMasters.v1');
  });

  it('starts with a few points and no upgrades', () => {
    expect(loadProgress(memory())).toEqual(emptyProgress());
    expect(emptyProgress()).toMatchObject({ points: START_POINTS, owned: [] });
    expect(loadProgress(null)).toEqual(emptyProgress());
  });

  it('round-trips', () => {
    const storage = memory();
    const saved = { ...emptyProgress(), points: 21, owned: ['trot' as const], playAs: 'black' as const, blitz: '5+0' as const };
    saveProgress(saved, storage);
    expect(loadProgress(storage)).toEqual(saved);
  });

  it.each(['not json', 'null', '7', '"text"', '[]'])('survives %s', (text) => {
    expect(loadProgress(memory(text))).toEqual(emptyProgress());
  });

  it('drops anything that makes no sense', () => {
    const bad = JSON.stringify({
      points: -4,
      owned: ['amazon', 'flying', 'amazon', 7],
      wins: 2.9,
      losses: 'many',
      draws: 1e12,
      playAs: 'green',
      blitz: '99+99',
      level: 'impossible',
    });
    expect(loadProgress(memory(bad))).toEqual({ ...emptyProgress(), owned: ['amazon'], wins: 2, draws: 9999 });
  });

  it('copes with storage that refuses to work', () => {
    const broken = {
      getItem: () => {
        throw new Error('no');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    expect(loadProgress(broken)).toEqual(emptyProgress());
    expect(() => saveProgress(emptyProgress(), broken)).not.toThrow();
  });

  it('buys, then refunds in full', () => {
    const rich = { ...emptyProgress(), points: 10 };
    const bought = buyUpgrade(rich, 'amazon');
    expect(bought.result).toBe('bought');
    expect(bought.progress.points).toBe(2);
    expect(buyUpgrade(bought.progress, 'spearhead').result).toBe('short');
    expect(refundUpgrades(bought.progress)).toMatchObject({ points: 10, owned: [] });
  });

  it('records results, and pays points for every game', () => {
    const start = emptyProgress();
    const won = finishGame(start, { level: 'easy', result: 'win', captured: [5] });
    expect(won.earned).toBe(9);
    expect(won.progress).toMatchObject({ points: START_POINTS + 9, wins: 1 });
    const lost = finishGame(start, { level: 'hard', result: 'loss', captured: [5] });
    expect(lost.earned).toBe(5);
    expect(lost.progress).toMatchObject({ points: START_POINTS + 5, losses: 1 });
    expect(finishGame(start, { level: 'medium', result: 'draw', captured: [] }).progress.draws).toBe(1);
  });

  it('lets a win by checkmate claim 1, 5 or 10 points more, and no other end', () => {
    const start = emptyProgress();
    const mate = { result: 'win' as const, captured: [], checkmate: true };
    expect((['easy', 'medium', 'hard'] as const).map((level) => finishGame(start, { ...mate, level }).claim)).toEqual([1, 5, 10]);
    expect(finishGame(start, { ...mate, level: 'hard', handPicked: true }).claim).toBe(1);
    expect(finishGame(start, { ...mate, level: 'hard', result: 'loss' }).claim).toBe(0);
    expect(finishGame(start, { ...mate, level: 'hard', checkmate: false }).claim).toBe(0);
    expect(claimPoints(start, 10).points).toBe(START_POINTS + 10);
    expect(claimPoints({ ...start, points: 9995 }, 10).points).toBe(9999);
  });
});

describe('the choices of upgrades', () => {
  it('starts with everything bought switched on, and the computer choosing for itself', () => {
    expect(emptyProgress()).toMatchObject({ benched: [], foePicks: null });
  });

  it('reads progress saved before there was a choice', () => {
    const old = JSON.stringify({ points: 3, owned: ['trot'] });
    expect(loadProgress(memory(old))).toMatchObject({ points: 3, owned: ['trot'], benched: [], foePicks: null });
  });

  it('round-trips both choices, including "no upgrades at all" for the computer', () => {
    const storage = memory();
    const saved = { ...emptyProgress(), owned: ['trot' as const], benched: ['trot' as const], foePicks: [] };
    saveProgress(saved, storage);
    expect(loadProgress(storage)).toEqual(saved);
  });

  it('drops switched-off upgrades that were never bought, and computer picks that make no sense', () => {
    const bad = JSON.stringify({ owned: ['trot', 'amazon'], benched: ['amazon', 'vault', 'flying'], foePicks: ['tunnel', 'tunnel', 7] });
    expect(loadProgress(memory(bad))).toMatchObject({ benched: ['amazon'], foePicks: ['tunnel'] });
    expect(loadProgress(memory(JSON.stringify({ foePicks: 'amazon' }))).foePicks).toBeNull();
  });

  it('uses what is bought and not switched off', () => {
    expect(upgradesInUse({ ...emptyProgress(), owned: ['trot', 'amazon'], benched: ['trot'] })).toEqual(['amazon']);
  });

  it('forgets what was switched off after a refund, so buying again switches it on', () => {
    const refunded = refundUpgrades({ ...emptyProgress(), points: 0, owned: ['amazon'], benched: ['amazon'] });
    expect(refunded.benched).toEqual([]);
    expect(upgradesInUse(buyUpgrade(refunded, 'amazon').progress)).toEqual(['amazon']);
  });

  it('pays as Easy does when the computer’s upgrades were hand-picked', () => {
    const game = { level: 'hard' as const, result: 'win' as const, captured: [5 as const] };
    const done = finishGame(emptyProgress(), { ...game, handPicked: true });
    expect(done.earned).toBe(9);
    expect(done.progress).toMatchObject({ points: START_POINTS + 9, wins: 1 });
  });
});
