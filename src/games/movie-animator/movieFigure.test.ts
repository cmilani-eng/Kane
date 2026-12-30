import { describe, expect, it } from 'vitest';
import { figureShapes, objectShapes } from './movieFigure';
import { OBJECT_KINDS, POSES, STAR_CAST, STICK_COLORS } from './movieRules';
import type { Shape } from './movieShapes';

const CAST = [...STICK_COLORS, ...STAR_CAST];

function numbers(shapes: readonly Shape[]): number[] {
  const out: number[] = [];
  const walk = (value: unknown): void => {
    if (typeof value === 'number') out.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(shapes);
  return out;
}

describe('movieFigure', () => {
  it('draws every pose of every character with real numbers', () => {
    for (const variant of CAST) {
      for (const pose of POSES) {
        for (const phase of [0, 0.25, 0.6]) {
          const shapes = figureShapes(100, 100, 60, { variant, pose, phase });
          expect(shapes.length, `${variant} ${pose}`).toBeGreaterThan(8);
          expect(numbers(shapes).every(Number.isFinite), `${variant} ${pose}`).toBe(true);
        }
      }
    }
  });

  it('gives each character a look of its own', () => {
    const looks = CAST.map((variant) => JSON.stringify(figureShapes(0, 0, 60, { variant, pose: 'idle', phase: 0 })));
    expect(new Set(looks).size).toBe(CAST.length);
  });

  it('stands the tall one on the same ground, head and shoulders above the rest', () => {
    const ys = (variant: string): number[] =>
      figureShapes(0, 0, 100, { variant, pose: 'idle', phase: 0 }).flatMap((s) => (s.k === 'line' ? s.p.filter((_, i) => i % 2) : []));
    expect(Math.max(...ys('tall'))).toBeCloseTo(Math.max(...ys('blue')));
    expect(Math.min(...ys('tall'))).toBeLessThan(Math.min(...ys('blue')) - 20);
  });

  it('mirrors a figure that faces the other way', () => {
    const right = figureShapes(100, 100, 60, { variant: 'blue', pose: 'point', phase: 0, facing: 1 });
    const left = figureShapes(100, 100, 60, { variant: 'blue', pose: 'point', phase: 0, facing: -1 });
    expect(left).not.toEqual(right);
  });

  it('can leave the shadow off, for an icon', () => {
    const withShadow = figureShapes(0, 0, 60, { variant: 'red', pose: 'idle', phase: 0 });
    const without = figureShapes(0, 0, 60, { variant: 'red', pose: 'idle', phase: 0, noShadow: true });
    expect(without.length).toBeLessThan(withShadow.length);
  });

  it('draws every prop', () => {
    for (const kind of OBJECT_KINDS) {
      const shapes = objectShapes(kind, 50, 50, 60);
      expect(shapes.length, kind).toBeGreaterThan(2);
      expect(numbers(shapes).every(Number.isFinite), kind).toBe(true);
    }
  });

  it('moves the lively props through a cycle and leaves furniture alone', () => {
    const at = (kind: (typeof OBJECT_KINDS)[number], phase?: number): string =>
      JSON.stringify(objectShapes(kind, 50, 50, 60, 1, false, phase));
    for (const kind of ['ball', 'balloon', 'star', 'dog', 'tree', 'rocket', 'cake'] as const) {
      expect(at(kind, 0.25), kind).not.toBe(at(kind, 0.6));
    }
    for (const kind of ['crate', 'bench', 'house'] as const) {
      expect(at(kind, 0.25), kind).toBe(at(kind));
    }
    for (const kind of OBJECT_KINDS) {
      for (const phase of [0, 0.3, 0.77]) {
        expect(numbers(objectShapes(kind, 50, 50, 60, 1, false, phase)).every(Number.isFinite), kind).toBe(true);
      }
    }
  });
});

describe('a turned figure', () => {
  it('is drawn side-on, towards the way it faces', () => {
    const look = { variant: 'blue', pose: 'idle', phase: 0 } as const;
    const plain = figureShapes(100, 100, 60, look);
    const right = figureShapes(100, 100, 60, { ...look, turned: true });
    const left = figureShapes(100, 100, 60, { ...look, turned: true, facing: -1 });
    // One more shape (the nose), past the head on the side it faces.
    expect(right).toHaveLength(plain.length + 1);
    const edge = (shapes: Shape[], dir: 1 | -1): number =>
      Math.max(...shapes.flatMap((s) => (s.k === 'disc' && s.y < 80 ? [dir * (s.x - 100)] : [])));
    expect(edge(right, 1)).toBeGreaterThan(edge(plain, 1));
    expect(edge(left, -1)).toBeCloseTo(edge(right, 1));
  });
});
