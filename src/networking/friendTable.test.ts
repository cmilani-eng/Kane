import { onChildAdded, set } from 'firebase/database';
import { expect, it, vi } from 'vitest';
import { sitDown } from './friendTable';
import { startWebrtcPeer } from './webrtcPeer';

vi.mock('firebase/database', () => ({
  ref: (_db: unknown, path: string) => path,
  set: vi.fn(async () => {}),
  onChildAdded: vi.fn(() => () => {}),
  onChildChanged: vi.fn(() => () => {}),
}));
vi.mock('./lobbySingleton', () => ({
  getLobbySession: () => ({
    subscribe: () => () => {},
    peek: () => ({ status: 'hosted', code: 'ABC234', peerUid: 'ben' }),
    release: () => {},
    leave: async () => {},
  }),
}));
vi.mock('./matchDatabase', () => ({ getMatchDatabase: () => ({}) }));
vi.mock('./matchPresence', () => ({ announcePresence: () => ({ stop: () => {} }), watchPresence: () => () => {} }));
vi.mock('./iceServers', () => ({ resolveIceServers: async () => [] }));
vi.mock('./webrtcPeer', () => ({ startWebrtcPeer: vi.fn() }));
vi.mock('../social/social', () => ({ currentUid: async () => 'ann', getPlayer: async () => ({ name: 'Ben' }) }));

const paths = (): unknown[] => vi.mocked(set).mock.calls.map(([path, text]) => [path, text]);

it('streams by the direct link once it is open, and through the database before and after', async () => {
  let hear = (_event: { data: unknown }): void => {};
  let lose = (): void => {};
  const link = {
    readyState: 'open',
    bufferedAmount: 0,
    send: vi.fn(),
    addEventListener: (_type: string, listener: typeof hear) => (hear = listener),
  };
  let open = (_link: typeof link): void => {};
  vi.mocked(startWebrtcPeer).mockReturnValue({
    whenOpen: new Promise((resolve) => (open = resolve as typeof open)),
    onLost: (listener: typeof lose) => (lose = listener),
    usesRelay: async () => false,
    close: vi.fn(),
  } as never);
  const events = { seated: vi.fn(), failed: vi.fn(), message: vi.fn(), present: vi.fn() };
  const table = sitDown(null, events, true);
  await vi.waitFor(() => expect(startWebrtcPeer).toHaveBeenCalledOnce());
  expect(events.seated).toHaveBeenCalledWith('Ben', true);
  expect(onChildAdded).toHaveBeenCalledWith('matches/ABC234/cmd/ben', expect.any(Function));

  for (let i = 0; i < 17; i++) table.stream(`a${i}`);
  const written = paths().map((call) => (call as string[])[0]);
  expect(new Set(written).size).toBe(16); // the oldest has made room
  expect(written[16]).toBe(written[0]);

  open(link);
  await vi.waitFor(() => expect(table.isDirect()).toBe(true));
  vi.mocked(set).mockClear();
  table.stream('b');
  expect(link.send).toHaveBeenCalledWith('b');
  hear({ data: 'from ben' });
  expect(events.message).toHaveBeenCalledWith('from ben');
  link.bufferedAmount = 1e6;
  table.stream('too much');
  expect(link.send).toHaveBeenCalledOnce();
  table.send('kept');
  expect(paths()).toEqual([['matches/ABC234/cmd/ann/0', 'kept']]);

  lose();
  table.stream('c');
  expect(paths().at(-1)).toEqual([written[1], 'c']);
});
