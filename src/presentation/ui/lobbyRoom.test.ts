import { describe, expect, it } from 'vitest';
import { spotFromCanvas, spotOnCanvas, stepTowards } from './lobbyRoom';

describe('walking in the lobby room', () => {
  it('goes straight there and stops exactly on the spot', () => {
    let at = { x: 0, y: 0 };
    const to = { x: 0.3, y: 0.4 };
    at = stepTowards(at, to, 0.1);
    expect(at.x).toBeCloseTo(0.06);
    expect(at.y).toBeCloseTo(0.08);
    for (let i = 0; i < 5; i += 1) at = stepTowards(at, to, 0.1);
    expect(at).toEqual(to);
    // Standing still, no division by zero. A first frame can be stamped before the room opened: a step below nought.
    for (const reach of [0, -0.001]) expect(stepTowards(to, to, reach)).toEqual(to);
  });

  it('turns a tap into the spot drawn there, and a tap in the sky into the nearest ground', () => {
    const spot = spotFromCanvas(spotOnCanvas({ x: 0.2, y: 0.7 }));
    expect(spot.x).toBeCloseTo(0.2);
    expect(spot.y).toBeCloseTo(0.7);
    expect(spotFromCanvas({ x: -50, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(spotFromCanvas({ x: 9999, y: 9999 })).toEqual({ x: 1, y: 1 });
  });
});
