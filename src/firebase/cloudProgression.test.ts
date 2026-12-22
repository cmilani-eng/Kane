import { afterEach, describe, expect, it, vi } from 'vitest';
import { rebuildDailyRollupFromSummaries } from '../database/dailyStatsRollup';
import { maybeWriteCloudMatch } from './cloudProgression';
import { writeUserMatch } from './firestore/matches';
import { applyMatchToOverview } from './firestore/stats';

vi.mock('./auth', () => ({ getCurrentAuthUser: () => ({ uid: 'alice' }), isCloudAccount: () => true }));
vi.mock('./firestore/matches', () => ({ writeUserMatch: vi.fn(async () => undefined) }));
vi.mock('./firestore/stats', () => ({ applyMatchToOverview: vi.fn(async () => undefined), recordCloudGameStarted: vi.fn() }));
vi.mock('./firestore/users', () => ({}));

const match = {
  id: 'm1',
  endedAtMs: 1_700_000_000_000,
  durationMs: 60_000,
  result: 'victory',
  won: true,
  species: 'nobles',
  difficulty: 'normal',
  playerUnitsLeft: 3,
  enemyUnitsLeft: 0,
  playerBuildingsLeft: 2,
  enemyBuildingsLeft: 0,
} as const;

afterEach(() => vi.clearAllMocks());

describe('saving a finished match', () => {
  it.each(['pvp', 'sp_ai'] as const)('saves a %s match as that kind', async (mode) => {
    expect(await maybeWriteCloudMatch({ ...match, mode })).toBe(true);
    expect(writeUserMatch).toHaveBeenCalledWith('alice', 'm1', expect.objectContaining({ mode }));
  });

  it('still counts the win when the match record is refused', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(writeUserMatch).mockRejectedValueOnce(new Error('permission-denied'));
    expect(await maybeWriteCloudMatch({ ...match, mode: 'pvp' })).toBe(false);
    expect(applyMatchToOverview).toHaveBeenCalledTimes(1);
  });

  it('counts a friend match in the daily totals but not under a computer level', () => {
    const base = { ...match, version: 1, sink: 'function-stub' } as const;
    const [day] = rebuildDailyRollupFromSummaries([{ ...base, mode: 'pvp' }, base]).days;
    expect(day!.matches).toBe(2);
    expect(day!.byDifficulty).toEqual({ normal: 1 });
  });
});
