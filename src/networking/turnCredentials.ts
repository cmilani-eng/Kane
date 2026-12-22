/**
 * Short-lived TURN relay credentials for a two-player match, from the `turnCredentials`
 * Cloud Function. A relay lets two browsers keep a direct-style link when their networks
 * will not let them reach each other. The relay's key never reaches the browser.
 *
 * Any failure (function not deployed, offline, signed out) gives null, and the match
 * carries on with STUN only, as it did before there was a relay.
 */
import { connectFunctionsEmulator, getFunctions, httpsCallable, type Functions } from 'firebase/functions';
import { getFirebaseApp } from '../firebase/app';
import { EMULATOR_ENDPOINTS } from '../firebase/emulatorConfig';
import { envWantsEmulators } from '../firebase/publicConfig';

const REGION = 'europe-west2';
const FUNCTIONS_EMULATOR_PORT = 5001;
const CALL_TIMEOUT_MS = 5000;
/** Credentials are re-used for this long; the server makes them last far longer. */
const REUSE_MS = 30 * 60 * 1000;
/** After a failure, do not ask again for this long: a missing function should not slow every match. */
const RETRY_AFTER_MS = 5 * 60 * 1000;

const URL_PATTERN = /^(stun|stuns|turn|turns):[A-Za-z0-9.-]+(:\d{1,5})?(\?transport=(udp|tcp))?$/;

/** Defence in depth: the server already checked the list, but check its shape again here. */
export function readTurnAnswer(data: unknown): RTCIceServer[] | null {
  if (!data || typeof data !== 'object') return null;
  const raw = (data as { iceServers?: unknown }).iceServers;
  if (!Array.isArray(raw)) return null;
  const servers: RTCIceServer[] = [];
  for (const entry of raw.slice(0, 4)) {
    if (!entry || typeof entry !== 'object') continue;
    const { urls, username, credential } = entry as { urls?: unknown; username?: unknown; credential?: unknown };
    if (!Array.isArray(urls)) continue;
    const kept = urls.filter((url): url is string => typeof url === 'string' && URL_PATTERN.test(url)).slice(0, 8);
    if (kept.length === 0) continue;
    const server: RTCIceServer = { urls: kept };
    if (typeof username === 'string') server.username = username;
    if (typeof credential === 'string') server.credential = credential;
    if (kept.some((url) => url.startsWith('turn')) && (!server.username || !server.credential)) continue;
    servers.push(server);
  }
  return servers.length > 0 ? servers : null;
}

export type TurnCall = () => Promise<unknown>;

/** A cache around one way of asking, so tests can pass their own. */
export function createTurnCredentials(call: TurnCall, now: () => number = () => Date.now()) {
  let cached: { servers: RTCIceServer[]; until: number } | null = null;
  let retryAt = 0;
  let pending: Promise<RTCIceServer[] | null> | null = null;

  return {
    /** The relay servers, or null when there are none to be had right now. Never rejects. */
    get(): Promise<RTCIceServer[] | null> {
      if (cached && now() < cached.until) return Promise.resolve(cached.servers);
      if (now() < retryAt) return Promise.resolve(null);
      pending ??= call()
        .then((data) => {
          const servers = readTurnAnswer(data);
          if (!servers) throw new Error('no usable relay servers');
          cached = { servers, until: now() + REUSE_MS };
          return servers;
        })
        .catch(() => {
          retryAt = now() + RETRY_AFTER_MS;
          return null;
        })
        .finally(() => {
          pending = null;
        });
      return pending;
    },
  };
}

let functions: Functions | null = null;

function turnFunctions(): Functions | null {
  if (functions) return functions;
  const app = getFirebaseApp();
  if (!app) return null;
  functions = getFunctions(app, REGION);
  if (envWantsEmulators()) connectFunctionsEmulator(functions, EMULATOR_ENDPOINTS.firestoreHost, FUNCTIONS_EMULATOR_PORT);
  return functions;
}

const live = createTurnCredentials(async () => {
  const fns = turnFunctions();
  if (!fns) throw new Error('no connection');
  const result = await httpsCallable(fns, 'turnCredentials', { timeout: CALL_TIMEOUT_MS })();
  return result.data;
});

/** Relay servers for this player, re-used between matches. Null when unavailable. */
export function fetchTurnIceServers(): Promise<RTCIceServer[] | null> {
  return live.get();
}
