/**
 * ICE server list for WebRTC lockstep. Always includes public STUN; optional TURN
 * from Vite env so restrictive NATs can still open a data channel.
 *
 * With `VITE_TURN_FUNCTION=true`, `resolveIceServers()` adds short-lived relay credentials
 * from the `turnCredentials` Cloud Function. Off by default, so a build without a deployed
 * function makes no failing request. The other `VITE_TURN_*` values are
 * for a relay of your own: they are visible in the client bundle, so use short-lived /
 * rotateable values there.
 */
import { fetchTurnIceServers } from './turnCredentials';
import { DEFAULT_ICE_SERVERS } from './webrtcPeer';

function env(key: keyof ImportMetaEnv): string {
  const value = import.meta.env[key];
  return typeof value === 'string' ? value.trim() : '';
}

/** Parses comma-separated TURN URLs from `VITE_TURN_URLS`. */
export function parseTurnUrls(raw: string): string[] {
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/**
 * STUN defaults plus optional TURN from `VITE_TURN_URLS` (+ username/credential).
 * Returns a fresh array so callers can mutate safely.
 */
export function loadIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = DEFAULT_ICE_SERVERS.map((server) => ({ ...server }));
  const urls = parseTurnUrls(env('VITE_TURN_URLS'));
  if (urls.length === 0) return servers;
  const username = env('VITE_TURN_USERNAME');
  const credential = env('VITE_TURN_CREDENTIAL');
  const turn: RTCIceServer = { urls };
  if (username) turn.username = username;
  if (credential) turn.credential = credential;
  servers.push(turn);
  return servers;
}

/** Asks the `turnCredentials` function only when the build turns it on. */
function lookupRelay(): Promise<RTCIceServer[] | null> {
  return env('VITE_TURN_FUNCTION') === 'true' ? fetchTurnIceServers() : Promise.resolve(null);
}

/** How long a match start waits for relay credentials before going on without them. */
export const TURN_WAIT_MS = 2500;

/**
 * The full list for a match: `loadIceServers()` plus the relay servers from the
 * `turnCredentials` function when it answers in time. Never rejects, and never waits
 * longer than `waitMs`: without a relay the match still has STUN and the database path.
 */
export async function resolveIceServers(
  fetchRelay: () => Promise<RTCIceServer[] | null> = lookupRelay,
  waitMs = TURN_WAIT_MS,
): Promise<RTCIceServer[]> {
  const servers = loadIceServers();
  const relay = await Promise.race([
    fetchRelay().catch(() => null),
    new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), waitMs);
    }),
  ]);
  return relay ? [...servers, ...relay] : servers;
}

/** Asks for relay credentials ahead of the match, so starting it does not wait for them. */
export function prewarmIceServers(): void {
  void lookupRelay().catch(() => null);
}
