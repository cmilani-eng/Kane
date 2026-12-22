import { describe, expect, it, vi } from 'vitest';
import { readIceServers, requestIceServers, TURN_TTL_SECONDS, type FetchLike } from './turnCore';

const answer = {
  iceServers: [
    { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:53'] },
    {
      urls: [
        'turn:turn.cloudflare.com:3478?transport=udp',
        'turn:turn.cloudflare.com:53?transport=udp',
        'turns:turn.cloudflare.com:443?transport=tcp',
      ],
      username: 'user',
      credential: 'pass',
    },
  ],
};

describe('readIceServers', () => {
  it('keeps STUN and TURN servers and drops port 53', () => {
    expect(readIceServers(answer)).toEqual([
      { urls: ['stun:stun.cloudflare.com:3478'] },
      {
        urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'],
        username: 'user',
        credential: 'pass',
      },
    ]);
  });

  it('reads the older single-object form', () => {
    expect(
      readIceServers({ iceServers: { urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'u', credential: 'c' } }),
    ).toEqual([{ urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'u', credential: 'c' }]);
  });

  it('drops a relay without credentials and anything that is not a STUN or TURN URL', () => {
    expect(readIceServers({ iceServers: [{ urls: ['turn:turn.cloudflare.com:3478'] }] })).toBeNull();
    expect(readIceServers({ iceServers: [{ urls: ['https://example.com', 'javascript:alert(1)'] }] })).toBeNull();
    expect(readIceServers({})).toBeNull();
    expect(readIceServers(null)).toBeNull();
  });
});

describe('requestIceServers', () => {
  it('posts the TTL with the key as bearer token and returns the servers', async () => {
    const fetcher = vi.fn<FetchLike>(async () => ({ ok: true, status: 201, json: async () => answer }));
    const servers = await requestIceServers('key-id', 'key-secret', fetcher);
    expect(servers).toHaveLength(2);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe('https://rtc.live.cloudflare.com/v1/turn/keys/key-id/credentials/generate-ice-servers');
    expect(init.headers.Authorization).toBe('Bearer key-secret');
    expect(JSON.parse(init.body)).toEqual({ ttl: TURN_TTL_SECONDS });
  });

  it('fails without a key, on an error status, and on an empty answer, without leaking the key', async () => {
    const never = vi.fn<FetchLike>();
    await expect(requestIceServers('', '', never)).rejects.toThrow('not configured');
    expect(never).not.toHaveBeenCalled();
    const denied: FetchLike = async () => ({ ok: false, status: 401, json: async () => ({}) });
    await expect(requestIceServers('id', 'top-secret', denied)).rejects.toThrow('answered 401');
    await expect(requestIceServers('id', 'top-secret', denied)).rejects.not.toThrow('top-secret');
    const empty: FetchLike = async () => ({ ok: true, status: 201, json: async () => ({ iceServers: [] }) });
    await expect(requestIceServers('id', 'top-secret', empty)).rejects.toThrow('no usable servers');
  });
});
