import { describe, expect, it } from 'vitest';
import { hitTestActors, sceneColors, stageToNorm, type StageRect } from './movieArt';
import type { ActorSample } from './movieRules';

const stage: StageRect = { x: 100, y: 50, w: 400, h: 300 };

describe('movieArt', () => {
  it('gives every scene its own sky and ground colours', () => {
    expect(sceneColors('park').ground).not.toBe(sceneColors('city').ground);
    expect(sceneColors('beach').sky).toBeTruthy();
    expect(sceneColors('studio').accent).toBeTruthy();
    expect(sceneColors('castle').sky).toBeTruthy();
  });

  it('converts stage pixels into normalised coordinates', () => {
    const mid = stageToNorm(stage, 300, 200);
    expect(mid.x).toBeCloseTo(0.5, 5);
    expect(mid.y).toBeCloseTo(0.5, 5);
  });

  it('hits the topmost actor under a point', () => {
    const samples: ActorSample[] = [
      { id: 'a', kind: 'character', variant: 'ink', x: 0.2, y: 0.5, pose: 'idle', phase: 0 },
      { id: 'b', kind: 'object', variant: 'ball', x: 0.8, y: 0.5, pose: 'idle', phase: 0 },
    ];
    const ax = stage.x + 0.2 * stage.w;
    const ay = stage.y + 0.5 * stage.h;
    expect(hitTestActors(stage, samples, ax, ay)).toBe('a');
    expect(hitTestActors(stage, samples, stage.x + 10, stage.y + 10)).toBeNull();
  });
});
