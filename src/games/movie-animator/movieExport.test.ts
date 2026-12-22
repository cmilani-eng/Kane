import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  movieFileName,
  movieToJson,
  paintMovieFrame,
  pickRecorderMime,
  recordMovieWebm,
  shareMovie,
  videoFileKind,
} from './movieExport';
import { addActor, emptyMovie, setActorAt, setActorSpeech, setDuration, setTitle } from './movieRules';

describe('movieExport', () => {
  it('names files from the movie title', () => {
    let movie = emptyMovie('2d', 'park');
    movie = setTitle(movie, 'Blue Stroll!!');
    expect(movieFileName(movie, 'json')).toBe('blue-stroll.json');
    expect(movieFileName(movie, 'webm')).toBe('blue-stroll.webm');
  });

  it('round-trips movie JSON with actors and duration', () => {
    let movie = emptyMovie('3d', 'city');
    movie = setDuration(movie, 16);
    movie = addActor(movie, 'character', 'strong', 0.2, 0.7, 'h1')!;
    movie = setActorAt(movie, 'h1', 4, 0.8, 0.7, 'run');
    movie = setTitle(movie, 'Strong dash');
    const parsed = JSON.parse(movieToJson(movie));
    expect(parsed.duration).toBe(16);
    expect(parsed.actors[0].keys).toHaveLength(2);
    expect(parsed.actors[0].keys[1].pose).toBe('run');
  });

  it('paints a frame onto a stand-in canvas without throwing', () => {
    let movie = emptyMovie('2d', 'beach');
    movie = addActor(movie, 'character', 'blue', 0.4, 0.7, 's1')!;
    movie = addActor(movie, 'object', 'ball', 0.6, 0.8, 'o1')!;
    // A canvas that takes any call and any setting, and notes what was called.
    const calls: string[] = [];
    const gradient = { addColorStop: () => undefined };
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, key: string) => {
        if (key in target) return target[key];
        if (key === 'measureText') return () => ({ width: 10 });
        return (..._args: unknown[]) => {
          calls.push(key);
          return key.startsWith('create') ? gradient : undefined;
        };
      },
      set: (target, key: string, value) => {
        target[key] = value;
        return true;
      },
    });
    paintMovieFrame(ctx as unknown as CanvasRenderingContext2D, movie, 0.5, 320, 180);
    expect(calls).toContain('fillRect');
    expect(calls).toContain('fill');
    expect(calls).toContain('arc');
  });

  it('treats share AbortError as cancelled, not shared', async () => {
    const movie = emptyMovie('2d', 'park');
    const share = vi.fn(async () => {
      throw new DOMException('share cancelled', 'AbortError');
    });
    vi.stubGlobal('navigator', { share, canShare: () => true, clipboard: undefined });
    try {
      await expect(shareMovie(movie)).resolves.toBe('cancelled');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

/** A 2D context that accepts every call, remembers the words drawn, and measures text as 6px a letter. */
function recordingContext(spoken: string[]): CanvasRenderingContext2D {
  const handler: ProxyHandler<object> = {
    get(target, prop) {
      if (prop === 'fillText') return (text: string) => spoken.push(text);
      if (prop === 'measureText') return (text: string) => ({ width: text.length * 6 });
      if (prop in target) return (target as Record<string | symbol, unknown>)[prop];
      return () => proxy;
    },
  };
  const proxy: object = new Proxy({}, handler);
  return proxy as CanvasRenderingContext2D;
}

class FakeRecorder {
  static isTypeSupported(): boolean {
    return true;
  }
  static failOnStart = false;
  mimeType = 'video/webm';
  state = 'inactive';
  ondataavailable: ((ev: { data: { size: number } }) => void) | null = null;
  onerror: (() => void) | null = null;
  onstop: (() => void) | null = null;
  start(): void {
    if (FakeRecorder.failOnStart) throw new DOMException('cannot record', 'NotSupportedError');
    this.state = 'recording';
  }
  stop(): void {
    if (this.state !== 'recording') throw new DOMException('not recording', 'InvalidStateError');
    this.state = 'inactive';
    this.ondataavailable?.({ data: { size: 1 } });
    this.onstop?.();
  }
}

function stubRecordingBrowser(spoken: string[]): void {
  const stream = { getTracks: () => [{ stop: () => undefined }] };
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => recordingContext(spoken),
      captureStream: () => stream,
    }),
  });
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('Blob', class {
    constructor(readonly parts: unknown[], readonly opts: unknown) {}
  });
}

describe('recordMovieWebm', () => {
  afterEach(() => {
    FakeRecorder.failOnStart = false;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function record(
    movie: ReturnType<typeof emptyMovie>,
    opts: Parameters<typeof recordMovieWebm>[1],
  ): Promise<Blob | null> {
    vi.useFakeTimers();
    const pending = recordMovieWebm(movie, { fps: 4, ...opts });
    pending.catch(() => undefined); // judged below; keeps the rejection from being "unhandled" meanwhile
    await vi.runAllTimersAsync();
    return pending;
  }

  function talkingMovie() {
    let movie = emptyMovie('2d', 'park');
    movie = addActor(movie, 'character', 'blue', 0.4, 0.7, 'talker')!;
    return setActorSpeech(movie, 'talker', 0, 'hi');
  }

  it('speaks in the language the player chose, not always English', async () => {
    const spoken: string[] = [];
    stubRecordingBrowser(spoken);
    const blob = await record(talkingMovie(), { speechText: (id) => (id === 'hi' ? 'Oi!' : null) });
    expect(blob).not.toBeNull();
    expect(spoken).toContain('Oi!');
    expect(spoken).not.toContain('Hi!');
  });

  it('still falls back to English lines when no translator is given', async () => {
    const spoken: string[] = [];
    stubRecordingBrowser(spoken);
    await record(talkingMovie(), {});
    expect(spoken).toContain('Hi!');
  });

  it('gives up with null, instead of throwing, when the recorder refuses to start', async () => {
    stubRecordingBrowser([]);
    FakeRecorder.failOnStart = true;
    await expect(record(talkingMovie(), {})).resolves.toBeNull();
  });
});

describe('the video format', () => {
  it('records H.264 where the browser can and saves it as .mov, else WebM', () => {
    const chrome = pickRecorderMime(() => true);
    expect(chrome).toMatch(/^video\/mp4;codecs=avc1/);
    expect(videoFileKind(chrome)).toBe('mov');
    const firefox = pickRecorderMime((type) => type.startsWith('video/webm'));
    expect(videoFileKind(firefox)).toBe('webm');
    // A browser offering only VP9 inside MP4 gets WebM: QuickTime could not open that as a .mov.
    expect(pickRecorderMime((type) => !type.includes('avc1'))).toMatch(/^video\/webm/);
    expect(pickRecorderMime(() => false)).toBe('video/webm');
    expect(videoFileKind('video/mp4')).toBe('mov');
    expect(videoFileKind('')).toBe('webm');
  });
});
