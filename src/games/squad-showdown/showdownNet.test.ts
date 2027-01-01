import { set } from 'firebase/database';
import { expect, it, vi } from 'vitest';
import { getPlayer } from '../../social/social';
import { joinRoom } from './showdownNet';

vi.mock('firebase/database', () => {
  const room: Record<string, unknown> = {
    'showdown/ABC234/meta': { host: 'ann', mode: '1v1', state: 'lobby', round: 0 },
    'showdown/ABC234/p': { ann: { n: 'Ann', t: 0, w: 'sword' } },
  };
  return {
    ref: (_db: unknown, path: string) => path,
    child: (base: string, path: string) => `${base}/${path}`,
    get: async (path: string) => ({ val: () => room[path] ?? null }),
    set: vi.fn(async () => {}),
    push: () => ({ key: 'k' }),
    onDisconnect: () => ({ remove: async () => {} }),
    ...Object.fromEntries(['onValue', 'onChildAdded', 'onChildChanged', 'orderByKey', 'query', 'startAt'].map((name) => [name, vi.fn()])),
  };
});
vi.mock('../../firebase/app', () => ({ isFirebaseSdkReady: () => true }));
vi.mock('../../firebase/auth', () => ({}));
vi.mock('../../networking/matchDatabase', () => ({ getMatchDatabase: () => ({}) }));
vi.mock('../../social/social', () => ({ currentUid: async () => 'ben', getPlayer: vi.fn() }));

it('seats a player under their profile name, and without a name when there is none to read', async () => {
  const seatedAs = async () => {
    await joinRoom('ABC234', 'sniper', { room: vi.fn(), state: vi.fn(), fire: vi.fn() });
    return vi.mocked(set).mock.lastCall;
  };
  vi.mocked(getPlayer).mockResolvedValueOnce({ name: 'Ben', avatar: '', code: '', at: 0 });
  expect(await seatedAs()).toEqual(['showdown/ABC234/p/ben', { n: 'Ben', t: 1, w: 'sniper', s: 'grenade' }]);
  vi.mocked(getPlayer).mockResolvedValueOnce(null);
  expect(await seatedAs()).toEqual(['showdown/ABC234/p/ben', { n: '', t: 1, w: 'sniper', s: 'grenade' }]);
  vi.mocked(getPlayer).mockRejectedValueOnce(new Error('disconnect'));
  expect(await seatedAs()).toEqual(['showdown/ABC234/p/ben', { n: '', t: 1, w: 'sniper', s: 'grenade' }]);
});
