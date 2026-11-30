import { describe, expect, it, vi } from 'vitest';
import { movieFileName, movieToJson, paintMovieFrame, shareMovie } from './movieExport';
import { addActor, emptyMovie, setActorAt, setDuration, setTitle } from './movieRules';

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
    const calls: string[] = [];
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      lineCap: 'butt',
      fillRect: (..._args: number[]) => {
        calls.push('fillRect');
      },
      beginPath: () => {
        calls.push('beginPath');
      },
      arc: (..._args: number[]) => {
        calls.push('arc');
      },
      moveTo: (..._args: number[]) => {
        calls.push('moveTo');
      },
      lineTo: (..._args: number[]) => {
        calls.push('lineTo');
      },
      closePath: () => {
        calls.push('closePath');
      },
      stroke: () => {
        calls.push('stroke');
      },
      fill: () => {
        calls.push('fill');
      },
    };
    paintMovieFrame(ctx as unknown as CanvasRenderingContext2D, movie, 0.5, 320, 180);
    expect(calls).toContain('fillRect');
    expect(calls).toContain('stroke');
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
