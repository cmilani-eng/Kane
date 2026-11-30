/**
 * ICE server list for WebRTC lockstep. Always includes public STUN; optional TURN
 * from Vite env so restrictive NATs can still open a data channel.
 *
 * TURN credentials are visible in the client bundle — use short-lived / rotateable
 * values when deploying (or swap to a Function-minted credential later).
 */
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
