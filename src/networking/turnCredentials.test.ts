import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase/functions', () => ({
  connectFunctionsEmulator: vi.fn(),
  getFunctions: vi.fn(),
  httpsCallable: vi.fn(),
}));
vi.mock('../firebase/app', () => ({ getFirebaseApp: () => null }));

import { resolveIceServers } from './iceServers';
import { createTurnCredentials, fetchTurnIceServers, readTurnAnswer } from './turnCredentials';

const relay = { urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'u', credential: 'c' };
const answer = { iceServers: [{ urls: ['stun:stun.cloudflare.com:3478'] }, relay], ttlSeconds: 10800 };

describe('readTurnAnswer', () => {
  it('accepts STUN and TURN servers and rejects anything else', () => {
    expect(readTurnAnswer(answer)).toEqual([{ urls: ['stun:stun.cloudflare.com:3478'] }, relay]);
    expect(readTurnAnswer({ iceServers: [{ urls: ['https://example.com'] }] })).toBeNull();
    expect(readTurnAnswer({ iceServers: [{ urls: ['turn:turn.cloudflare.com:3478'] }] })).toBeNull();
    expect(readTurnAnswer({ iceServers: 'nope' })).toBeNull();
    expect(readTurnAnswer(undefined)).toBeNull();
  });
});

describe('createTurnCredentials', () => {
  it('asks once and re-uses the answer until it is old', async () => {
    const clock = { now: 0 };
    const call = vi.fn(async () => answer);
    const turn = createTurnCredentials(call, () => clock.now);
    const [a, b] = await Promise.all([turn.get(), turn.get()]);
    expect(a).toEqual(b);
    expect(a).toHaveLength(2);
    await turn.get();
    expect(call).toHaveBeenCalledTimes(1);
    clock.now = 31 * 60 * 1000;
    await turn.get();
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('gives null on a failure and does not ask again straight away', async () => {
    const clock = { now: 0 };
    const call = vi.fn(async () => {
      throw new Error('functions/not-found');
    });
    const turn = createTurnCredentials(call, () => clock.now);
    await expect(turn.get()).resolves.toBeNull();
    await expect(turn.get()).resolves.toBeNull();
    expect(call).toHaveBeenCalledTimes(1);
    clock.now = 6 * 60 * 1000;
    await turn.get();
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('is null without Firebase', async () => {
    await expect(fetchTurnIceServers()).resolves.toBeNull();
  });
});

describe('resolveIceServers', () => {
  it('adds the relay to the STUN list', async () => {
    const servers = await resolveIceServers(async () => [relay]);
    expect(servers.at(-1)).toEqual(relay);
    expect(servers.length).toBeGreaterThan(1);
  });

  it('goes on with STUN when the relay fails or is slow', async () => {
    const stunOnly = await resolveIceServers(async () => null);
    expect(await resolveIceServers(() => Promise.reject(new Error('down')))).toEqual(stunOnly);
    expect(await resolveIceServers(() => new Promise(() => undefined), 20)).toEqual(stunOnly);
    expect(JSON.stringify(stunOnly)).not.toContain('turn:');
  });
});
