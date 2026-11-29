import { describe, expect, it } from 'vitest';
import { CUTSCENE, type CameraPose, cutsceneFrame } from './blobCutscene';

const DEVIL = { x: 0, z: -18 };
const HOME: CameraPose = { camera: { x: 2, y: 20, z: 34 }, look: { x: 0, y: 0, z: 9 } };
const at = (time: number) => cutsceneFrame(time, DEVIL, HOME);
const frames = Array.from({ length: Math.round(CUTSCENE.end * 60) + 1 }, (_, i) => i / 60);
const gap = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('the opening cutscene', () => {
  it('tells its story in order, in a few seconds', () => {
    const beats = [0, CUTSCENE.omen, CUTSCENE.fall, CUTSCENE.land, CUTSCENE.roar, CUTSCENE.rules, CUTSCENE.end];
    for (let i = 1; i < beats.length; i++) expect(beats[i]).toBeGreaterThan(beats[i - 1]);
    expect(CUTSCENE.end).toBeGreaterThanOrEqual(6);
    expect(CUTSCENE.end).toBeLessThanOrEqual(12);
  });

  it('starts as a calm night, which turns to dread before the devil arrives', () => {
    expect(at(0).dread).toBe(0);
    expect(at(0).devilShown).toBe(false);
    expect(at(CUTSCENE.land).dread).toBeCloseTo(1);
    expect(at(CUTSCENE.fall - 0.05).shadow).toBeGreaterThan(0);
  });

  it('drops the massive devil out of the sky onto its spot', () => {
    expect(at(CUTSCENE.fall + 0.01).devilShown).toBe(true);
    expect(at(CUTSCENE.fall + 0.01).devilHeight).toBeGreaterThan(20);
    let last = Infinity;
    for (const t of frames.filter((f) => f > CUTSCENE.fall && f <= CUTSCENE.land)) {
      const { devilHeight } = at(t);
      expect(devilHeight).toBeLessThanOrEqual(last);
      last = devilHeight;
    }
    for (const t of frames.filter((f) => f >= CUTSCENE.land)) {
      expect(at(t).devilHeight).toBe(0);
      expect(at(t).devilShown).toBe(true);
    }
  });

  it('shakes hardest as it lands', () => {
    const hardest = frames.reduce((best, t) => (at(t).shake > at(best).shake ? t : best), 0);
    expect(Math.abs(hardest - CUTSCENE.land)).toBeLessThan(0.1);
    expect(at(0).shake).toBe(0);
    expect(at(CUTSCENE.end).shake).toBe(0);
  });

  it('closes in on the devil as it roars and shows the title', () => {
    const roaring = at((CUTSCENE.roar + CUTSCENE.rules) / 2);
    expect(roaring.mouth).toBeGreaterThan(0.8);
    expect(roaring.title).toBeCloseTo(1);
    expect(gap(roaring.camera, { x: DEVIL.x, y: 3, z: DEVIL.z })).toBeLessThan(20);
  });

  it('explains the game in captions', () => {
    expect(at(0.5).caption).toBe('calm');
    expect(at(CUTSCENE.omen + 0.3).caption).toBe('omen');
    expect(at(CUTSCENE.rules + 0.5).caption).toBe('rules');
  });

  it('moves the camera without a jump and hands over exactly where play begins', () => {
    let camera = { ...at(0).camera };
    let look = { ...at(0).look };
    for (const t of frames.slice(1)) {
      const frame = at(t);
      expect(gap(frame.camera, camera)).toBeLessThan(2);
      expect(gap(frame.look, look)).toBeLessThan(2);
      camera = { ...frame.camera };
      look = { ...frame.look };
    }
    expect(at(CUTSCENE.end).camera).toEqual(HOME.camera);
    expect(at(CUTSCENE.end).look).toEqual(HOME.look);
    expect(at(CUTSCENE.end + 5).camera).toEqual(HOME.camera);
  });
});
