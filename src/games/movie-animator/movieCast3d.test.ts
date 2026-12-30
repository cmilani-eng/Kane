import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyPose, makeCharacter } from './movieCast3d';
import { BODY_TYPES, POSES, STAR_CAST } from './movieRules';

const heightOf = (type: Parameters<typeof makeCharacter>[0]): number =>
  new THREE.Box3().setFromObject(makeCharacter(type)).getSize(new THREE.Vector3()).y;

describe('movieCast3d', () => {
  it('builds and poses every 3D character', () => {
    for (const variant of [...BODY_TYPES, ...STAR_CAST]) {
      const group = makeCharacter(variant);
      for (const pose of POSES) {
        applyPose(group, { id: 'a', kind: 'character', variant, x: 0.5, y: 0.7, pose, phase: 0.3 });
        const size = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
        expect([size.x, size.y, size.z].every((n) => Number.isFinite(n) && n > 0), `${variant} ${pose}`).toBe(true);
      }
    }
  });

  it('makes the tall one tower over a normal build', () => {
    expect(heightOf('tall')).toBeGreaterThan(heightOf('normal') * 1.15);
  });
});
