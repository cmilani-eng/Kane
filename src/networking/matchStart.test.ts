import { describe, expect, it, vi } from 'vitest';

const { getMock, watchGuestSpeciesMock, writeMatchSetupMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  watchGuestSpeciesMock: vi.fn(),
  writeMatchSetupMock: vi.fn(() => Promise.resolve()),
}));

vi.mock('firebase/database', () => ({
  get: getMock,
  ref: (_db: unknown, path: string) => ({ path }),
}));

vi.mock('../database/matchPrefs', () => ({
  loadMatchPrefs: () => ({
    species: 'brutes',
    difficulty: 'normal',
    mapId: 'crossing',
  }),
}));

vi.mock('./matchDatabase', () => ({
  getMatchDatabase: () => ({}),
}));

vi.mock('./matchChannel', () => ({
  writeMatchSetup: writeMatchSetupMock,
  watchGuestSpecies: watchGuestSpeciesMock,
  watchMatchSetup: vi.fn(() => vi.fn()),
  writeGuestSpecies: vi.fn(() => Promise.resolve()),
}));

import { startAsHost, waitForGuestSpecies } from './matchStart';

describe('waitForGuestSpecies', () => {
  it('resolves immediately when the species is already written', async () => {
    getMock.mockResolvedValueOnce({ val: () => 'nobles' });
    watchGuestSpeciesMock.mockImplementation(() => () => undefined);
    await expect(waitForGuestSpecies({} as never, 'ABCD', 50)).resolves.toBe('nobles');
  });

  it('times out with null when the guest never writes', async () => {
    getMock.mockResolvedValueOnce({ val: () => null });
    watchGuestSpeciesMock.mockImplementation(() => () => undefined);
    await expect(waitForGuestSpecies({} as never, 'ABCD', 30)).resolves.toBeNull();
  });
});

describe('startAsHost', () => {
  it('returns null when guest species never arrives', async () => {
    vi.useFakeTimers();
    getMock.mockResolvedValue({ val: () => null });
    watchGuestSpeciesMock.mockImplementation(() => () => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const pending = startAsHost('ABCD', 'alice', 'bob');
    await vi.runAllTimersAsync();
    await expect(pending).resolves.toBeNull();
    expect(writeMatchSetupMock).toHaveBeenCalled();
    warn.mockRestore();
    vi.useRealTimers();
  });
});
