/**
 * TURN relay credentials for Kane's two-player matches.
 *
 * Two browsers that cannot reach each other directly (some mobile and office networks)
 * need a relay to keep a direct-style link. The relay is Cloudflare Realtime TURN. Its
 * key stays in Secret Manager; this function trades it for short-lived credentials that
 * are safe to hand to a signed-in browser.
 */

/** How long handed-out credentials last, in seconds. Longer than any match. */
export const TURN_TTL_SECONDS = 3 * 60 * 60;

export const TURN_CREDENTIALS_URL = (keyId: string): string =>
  `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`;

export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

const MAX_SERVERS = 4;
const MAX_URLS = 8;
const URL_PATTERN = /^(stun|stuns|turn|turns):[A-Za-z0-9.-]+(:\d{1,5})?(\?transport=(udp|tcp))?$/;

/** Browsers refuse or time out on port 53, so those URLs only slow the connection down. */
function usable(url: unknown): url is string {
  return typeof url === 'string' && url.length <= 200 && URL_PATTERN.test(url) && !/:53(\?|$)/.test(url);
}

/**
 * Reads the relay's answer into a list a browser can pass to RTCPeerConnection.
 * Accepts the list form and the older single-object form. Returns null if nothing
 * usable is in it, so the caller reports a failure instead of an empty list.
 */
export function readIceServers(body: unknown): IceServer[] | null {
  if (!body || typeof body !== 'object') return null;
  const raw = (body as { iceServers?: unknown }).iceServers;
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? [raw] : [];
  const servers: IceServer[] = [];
  for (const entry of list.slice(0, MAX_SERVERS)) {
    if (!entry || typeof entry !== 'object') continue;
    const { urls, username, credential } = entry as { urls?: unknown; username?: unknown; credential?: unknown };
    const kept = (Array.isArray(urls) ? urls : [urls]).filter(usable).slice(0, MAX_URLS);
    if (kept.length === 0) continue;
    const server: IceServer = { urls: kept };
    if (typeof username === 'string' && username.length <= 256) server.username = username;
    if (typeof credential === 'string' && credential.length <= 256) server.credential = credential;
    // A relay URL without its credentials cannot be used.
    const needsLogin = kept.some((url) => url.startsWith('turn'));
    if (needsLogin && (!server.username || !server.credential)) continue;
    servers.push(server);
  }
  return servers.length > 0 ? servers : null;
}

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Asks the relay for credentials. Throws with a short reason; never includes the key. */
export async function requestIceServers(
  keyId: string,
  keySecret: string,
  fetcher: FetchLike,
  timeoutMs = 6000,
): Promise<IceServer[]> {
  if (!keyId || !keySecret) throw new Error('turn key not configured');
  const response = await fetcher(TURN_CREDENTIALS_URL(keyId), {
    method: 'POST',
    headers: { Authorization: `Bearer ${keySecret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl: TURN_TTL_SECONDS }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`turn relay answered ${response.status}`);
  const servers = readIceServers(await response.json());
  if (!servers) throw new Error('turn relay answer had no usable servers');
  return servers;
}
