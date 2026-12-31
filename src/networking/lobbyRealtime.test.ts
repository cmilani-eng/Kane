import type { Database } from 'firebase/database';
import { expect, it, vi } from 'vitest';

const refusal = vi.hoisted(() => ({ message: '' }));
vi.mock('firebase/database', () => ({
  ref: vi.fn(),
  runTransaction: () => Promise.reject(new Error(refusal.message)),
}));
import { createRealtimeLobbies } from './lobbyRealtime';

it('says why when the database refuses to show the lobby, instead of throwing', async () => {
  const lobbies = createRealtimeLobbies({} as Database);
  refusal.message = 'permission_denied';
  expect(await lobbies.join('ABC234', 'guest')).toEqual({ ok: false, reason: 'gone' });
  refusal.message = 'disconnect';
  expect(await lobbies.join('ABC234', 'guest')).toEqual({ ok: false, reason: 'failed' });
});
