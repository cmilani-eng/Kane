import { describe, expect, it } from 'vitest';
import { poseRig } from './moviePose';
import { POSES } from './movieRules';

describe('poseRig', () => {
  it('gives every pose a rig', () => {
    for (const pose of POSES) {
      const rig = poseRig(pose, 0.25);
      expect(Number.isFinite(rig.armL)).toBe(true);
      expect(Number.isFinite(rig.legR)).toBe(true);
      expect(Number.isFinite(rig.lift)).toBe(true);
    }
  });

  it('leaves an idle figure still and lifts a jumping one', () => {
    const idle = poseRig('idle', 0.5);
    expect(idle.lift).toBe(0);
    expect(poseRig('jump', 0.5).lift).toBeLessThan(0);
    expect(poseRig('sit', 0.5).lift).toBeGreaterThan(0);
  });

  it('swings walking limbs through the cycle', () => {
    const early = poseRig('walk', 0.1);
    const late = poseRig('walk', 0.6);
    expect(early.legL).not.toBeCloseTo(late.legL, 5);
    expect(poseRig('run', 0.1).lean).toBeGreaterThan(0);
  });

  it('tips a bow and crouches a sneak', () => {
    expect(poseRig('bow', 0).lean).toBeGreaterThan(0.3);
    expect(poseRig('sneak', 0).lift).toBeGreaterThan(0);
    expect(poseRig('cheer', 0.25).armLY).toBeLessThan(0);
    expect(poseRig('point', 0).armR).toBeGreaterThan(0.4);
  });
});
