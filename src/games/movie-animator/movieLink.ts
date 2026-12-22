/**
 * Movie Animator — a whole movie packed into a link, so it can be shared with no server.
 * The link is not trusted on the way back in: it is size-capped and every field is re-checked.
 *
 * Called by: MovieAnimatorScene.ts, movieExport.ts
 * Tested by: movieLink.test.ts
 */
import type { Movie } from './movieRules';
import { cleanMovie } from './movieStore';

const HASH = '#movie=';
/** The longest code read from a link, and the most text it may unpack to. */
const MAX_CODE = 60_000;
const MAX_JSON = 300_000;

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, cap: number): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  void writer.write(bytes as BufferSource).then(() => writer.close()).catch(() => undefined);
  const reader = stream.readable.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    // A small link must not unpack into something huge.
    if (size > cap) throw new Error('too big');
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code: string): Uint8Array {
  const text = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(text, (ch) => ch.charCodeAt(0));
}

/** The movie as a short code. Recorded voices stay on the device, so they are left out. */
export async function encodeMovie(movie: Movie): Promise<string> {
  const lean = {
    ...movie,
    actors: movie.actors.map((actor) => ({ ...actor, keys: actor.keys.map(({ voice: _voice, ...key }) => key) })),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(lean));
  return toBase64Url(await pipe(bytes, new CompressionStream('deflate-raw'), MAX_JSON));
}

/** The movie a code holds, checked field by field; null when it is not a movie. */
export async function decodeMovie(code: string): Promise<Movie | null> {
  if (!code || code.length > MAX_CODE || !/^[A-Za-z0-9_-]+$/.test(code)) return null;
  try {
    const bytes = await pipe(fromBase64Url(code), new DecompressionStream('deflate-raw'), MAX_JSON);
    return cleanMovie(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}

/** A link to this page that opens the movie. */
export async function movieLink(movie: Movie, href: string): Promise<string> {
  const url = new URL(href);
  // The games page drops `?game=` from the address once a game is open, so it is put back.
  url.searchParams.set('game', 'movie-animator');
  url.hash = `${HASH}${await encodeMovie(movie)}`;
  return url.href;
}

/** The movie code in a page address, or null when there is none. */
export function linkCode(hash: string): string | null {
  return hash.startsWith(HASH) ? hash.slice(HASH.length) : null;
}
