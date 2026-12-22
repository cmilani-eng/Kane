import { beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
  currentUser: null as { uid: string } | null,
  saved: null as { uid: string } | null,
  hosts: [] as string[],
  signInAsGuest: vi.fn(async () => ({ uid: 'new-guest' })),
}));

vi.mock('../firebase/app', () => ({
  getFirebaseAuth: () => ({
    // The saved session is only known once Firebase has finished starting up.
    authStateReady: async () => {
      fake.currentUser = fake.saved;
    },
    get currentUser() {
      return fake.currentUser;
    },
  }),
}));
vi.mock('../firebase/auth', () => ({ signInAsGuest: fake.signInAsGuest }));
vi.mock('../firebase/foundation', () => ({ getFirebaseFoundation: () => ({}) }));
vi.mock('./lobbyRealtime', () => ({
  getRealtimeLobbies: () => ({
    create: async (_code: string, uid: string) => {
      fake.hosts.push(uid);
      return true;
    },
    watch: () => () => undefined,
  }),
}));

import { getLobbySession } from './lobbySingleton';

beforeEach(() => {
  fake.currentUser = null;
  fake.saved = null;
  fake.hosts = [];
  fake.signInAsGuest.mockClear();
});

describe('hosting a friend lobby', () => {
  it('keeps the account that is already signed in', async () => {
    fake.saved = { uid: 'email-user' };
    await getLobbySession().host();
    expect(fake.hosts).toEqual(['email-user']);
    expect(fake.signInAsGuest).not.toHaveBeenCalled();
  });

  it('signs in as a guest when nobody is signed in', async () => {
    await getLobbySession().host();
    expect(fake.hosts).toEqual(['new-guest']);
  });
});
