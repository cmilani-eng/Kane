/**
 * Zombie Run — a stand-in canvas for the picture tests: it draws nothing and notes what it was
 * asked to write, so a test can ask "is this word on the picture?" without a browser.
 */
export interface Noted {
  /** Every string written, in order. */
  readonly words: string[];
  /** Radius of every circle drawn. */
  readonly circles: number[];
  /** How many times the canvas was clipped (once for each scope). */
  clips: number;
}

export function standInCanvas(): { ctx: CanvasRenderingContext2D; noted: Noted } {
  const noted: Noted = { words: [], circles: [], clips: 0 };
  const record: Record<string, unknown> = {
    fillText: (text: string) => void noted.words.push(text),
    strokeText: () => undefined,
    arc: (_x: number, _y: number, radius: number) => void noted.circles.push(radius),
    clip: () => void noted.clips++,
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    measureText: (text: string) => ({ width: text.length * 8 }),
  };
  const ctx = new Proxy(record, {
    get: (target, key: string) => target[key] ?? (() => undefined),
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, noted };
}
