import { describe, expect, it, beforeEach } from 'vitest';
import {
  POSES,
  SPEECH_HOLD,
  SPEECH_IDS,
  SPEECH_MUTE,
  addActor,
  canFinish,
  characterVariantFor,
  defaultTitle,
  emptyMovie,
  makeKeyframe,
  movieKeyframeTimes,
  removeActor,
  resetActorSerialForTests,
  sampleActor,
  sampleMovie,
  setActorAt,
  setActorPose,
  setActorSpeech,
  setDuration,
  setScene,
  setTitle,
  setVisibility,
  MAX_KEYFRAMES,
} from './movieRules';

beforeEach(() => {
  resetActorSerialForTests();
});

describe('movieRules', () => {
  it('starts an empty draft movie for each mode', () => {
    const two = emptyMovie('2d', 'park');
    const three = emptyMovie('3d', 'city');
    expect(two.mode).toBe('2d');
    expect(three.mode).toBe('3d');
    expect(two.actors).toEqual([]);
    expect(canFinish(two)).toBe(false);
    expect(three.scene).toBe('city');
  });

  it('places stickmen and body-type characters with the right variants', () => {
    expect(characterVariantFor('2d', 'blue')).toBe('blue');
    expect(characterVariantFor('2d', 'nope')).toBe('ink');
    expect(characterVariantFor('3d', 'strong')).toBe('strong');
    expect(characterVariantFor('3d', 'nope')).toBe('normal');

    let movie = emptyMovie('2d');
    movie = addActor(movie, 'character', 'red', 0.2, 0.7, 'c1')!;
    movie = addActor(movie, 'object', 'ball', 0.5, 0.8, 'o1')!;
    expect(movie.actors).toHaveLength(2);
    expect(movie.actors[0]!.variant).toBe('red');
    expect(canFinish(movie)).toBe(true);
  });

  it('lerps between keyframes and keeps poses', () => {
    let movie = emptyMovie('3d');
    movie = addActor(movie, 'character', 'fat', 0, 0.5, 'hero')!;
    movie = setActorAt(movie, 'hero', 4, 1, 0.5, 'walk');
    const mid = sampleActor(movie.actors[0]!, 2);
    expect(mid.x).toBeCloseTo(0.5, 5);
    expect(mid.pose).toBe('walk');
    const early = sampleActor(movie.actors[0]!, 1);
    expect(early.pose).toBe('idle');
    const late = sampleActor(movie.actors[0]!, 3.5);
    expect(late.pose).toBe('walk');
  });

  it('drives pose phase from time even with a single keyframe', () => {
    let movie = emptyMovie('2d');
    movie = addActor(movie, 'character', 'ink', 0.4, 0.7, 'solo')!;
    movie = setActorPose(movie, 'solo', 0, 'walk');
    const a = sampleActor(movie.actors[0]!, 0.2);
    const b = sampleActor(movie.actors[0]!, 0.6);
    expect(a.pose).toBe('walk');
    expect(b.pose).toBe('walk');
    expect(a.phase).not.toBeCloseTo(b.phase, 5);
  });

  it('samples the whole cast and supports pose / scene / title edits', () => {
    let movie = emptyMovie('2d', 'beach');
    movie = addActor(movie, 'character', 'green', 0.3, 0.6, 'a')!;
    movie = setActorPose(movie, 'a', 0, 'wave');
    movie = setScene(movie, 'castle');
    movie = setTitle(movie, '  Castle wave  ');
    movie = setVisibility(movie, 'posted');
    expect(movie.scene).toBe('castle');
    expect(movie.title).toBe('Castle wave');
    expect(movie.visibility).toBe('posted');
    expect(defaultTitle(movie)).toBe('Castle wave');
    expect(sampleMovie(movie, 0)[0]!.pose).toBe('wave');
    movie = removeActor(movie, 'a');
    expect(movie.actors).toHaveLength(0);
  });

  it('builds a keyframe with clamped coordinates', () => {
    const key = makeKeyframe(-1, 2, -3, 'jump');
    expect(key.t).toBe(0);
    expect(key.x).toBe(1);
    expect(key.y).toBe(0);
    expect(key.pose).toBe('jump');
  });

  it('supports longer durations and lists keyframe markers', () => {
    expect(POSES).toContain('dance');
    expect(POSES).toContain('run');
    expect(POSES).toContain('cheer');
    expect(POSES).toContain('sneak');
    let movie = emptyMovie('2d');
    movie = setDuration(movie, 24);
    movie = addActor(movie, 'character', 'ink', 0.2, 0.7, 'a')!;
    movie = setActorAt(movie, 'a', 20, 0.8, 0.7, 'dance');
    expect(movie.duration).toBe(24);
    expect(movieKeyframeTimes(movie)).toEqual([0, 20]);
    movie = setDuration(movie, 8);
    expect(movie.duration).toBe(8);
    expect(movie.actors[0]!.keys.every((k) => k.t <= 8)).toBe(true);
    expect(movieKeyframeTimes(movie)).toEqual([0, 8]);
  });

  it('lets a character speak for a short window, then goes quiet', () => {
    expect(SPEECH_IDS).toContain('hi');
    let movie = emptyMovie('2d');
    movie = addActor(movie, 'character', 'blue', 0.4, 0.7, 'talker')!;
    movie = setActorSpeech(movie, 'talker', 1, 'hi');
    expect(sampleActor(movie.actors[0]!, 1.2).say).toBe('hi');
    expect(sampleActor(movie.actors[0]!, 1 + SPEECH_HOLD + 0.05).say).toBeUndefined();
    movie = setActorSpeech(movie, 'talker', 1.2, SPEECH_MUTE);
    expect(sampleActor(movie.actors[0]!, 1.2).say).toBeUndefined();
  });

  it('keeps speech when the actor is dragged', () => {
    let movie = emptyMovie('3d');
    movie = addActor(movie, 'character', 'normal', 0.3, 0.6, 'hero')!;
    movie = setActorSpeech(movie, 'hero', 0, 'wow');
    movie = setActorAt(movie, 'hero', 0, 0.7, 0.6);
    expect(movie.actors[0]!.keys[0]!.say).toBe('wow');
    expect(sampleActor(movie.actors[0]!, 0.5).say).toBe('wow');
  });

  it('trims a long movie to where the action was at the new end, without stacking keyframes', () => {
    let movie = setDuration(emptyMovie('2d'), 24);
    movie = addActor(movie, 'character', 'ink', 0, 0.5, 'a')!;
    movie = setActorAt(movie, 'a', 16, 1, 0.5, 'walk');
    movie = setActorAt(movie, 'a', 24, 0.5, 0.5, 'idle');
    // In the 24s cut the actor is halfway across at 8s.
    expect(sampleActor(movie.actors[0]!, 8).x).toBeCloseTo(0.5, 5);

    movie = setDuration(movie, 8);
    const keys = movie.actors[0]!.keys;
    expect(keys.map((k) => k.t)).toEqual([0, 8]);
    expect(sampleActor(movie.actors[0]!, 8).x).toBeCloseTo(0.5, 5);
  });

  it('leaves a movie alone when it is made longer or already fits', () => {
    let movie = emptyMovie('2d');
    movie = addActor(movie, 'character', 'ink', 0.2, 0.5, 'a')!;
    movie = setActorAt(movie, 'a', 4, 0.8, 0.5, 'run');
    const longer = setDuration(movie, 24);
    expect(longer.actors[0]!.keys).toEqual(movie.actors[0]!.keys);
    const same = setDuration(longer, 24);
    expect(same.actors[0]!.keys).toEqual(movie.actors[0]!.keys);
  });

  it('never lets an actor exceed the keyframe cap when trimming', () => {
    let movie = setDuration(emptyMovie('2d'), 24);
    movie = addActor(movie, 'character', 'ink', 0, 0.5, 'a')!;
    for (let i = 1; i < MAX_KEYFRAMES; i++) {
      movie = setActorAt(movie, 'a', i * 0.5, i / MAX_KEYFRAMES, 0.5);
    }
    expect(movie.actors[0]!.keys.length).toBeLessThanOrEqual(MAX_KEYFRAMES);
    movie = setDuration(movie, 8);
    expect(movie.actors[0]!.keys.length).toBeLessThanOrEqual(MAX_KEYFRAMES);
    expect(movie.actors[0]!.keys.every((k) => k.t <= 8)).toBe(true);
  });
});
