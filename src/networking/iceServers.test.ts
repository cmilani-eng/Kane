import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadIceServers, parseTurnUrls } from './iceServers';
import { DEFAULT_ICE_SERVERS } from './webrtcPeer';

describe('parseTurnUrls', () => {
  it('splits and trims comma-separated URLs', () => {
    expect(parseTurnUrls(' turn:a:3478 , turns:b:5349 ')).toEqual([
      'turn:a:3478',
      'turns:b:5349',
    ]);
  });

  it('returns empty for blank input', () => {
    expect(parseTurnUrls('')).toEqual([]);
    expect(parseTurnUrls('  ,  ')).toEqual([]);
  });
});

describe('loadIceServers', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns STUN defaults when TURN env is unset', () => {
    vi.stubEnv('VITE_TURN_URLS', '');
    const servers = loadIceServers();
    expect(servers).toHaveLength(DEFAULT_ICE_SERVERS.length);
    expect(servers[0]?.urls).toBe(DEFAULT_ICE_SERVERS[0]?.urls);
  });

  it('appends TURN with credentials when configured', () => {
    vi.stubEnv('VITE_TURN_URLS', 'turn:example.com:3478,turns:example.com:5349');
    vi.stubEnv('VITE_TURN_USERNAME', 'kane');
    vi.stubEnv('VITE_TURN_CREDENTIAL', 'secret');
    const servers = loadIceServers();
    expect(servers).toHaveLength(DEFAULT_ICE_SERVERS.length + 1);
    expect(servers.at(-1)).toEqual({
      urls: ['turn:example.com:3478', 'turns:example.com:5349'],
      username: 'kane',
      credential: 'secret',
    });
  });
});
