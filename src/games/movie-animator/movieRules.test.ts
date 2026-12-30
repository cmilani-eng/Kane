import { describe, expect, it, beforeEach } from 'vitest';
import {
  POSES,
  SPEECH_HOLD,
  SPEECH_IDS,
  SPEECH_MUTE,
  addActor,
  canFinish,
  STAR_CAST,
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
  setSceneAt,
  sceneAt,
  MAX_CUTS,
  setTitle,
  setVisibility,
  MAX_KEYFRAMES,
  EFFECT_SECONDS,
  MAX_CUES,
  MUSIC_BPM,
  MUSIC_NONE,
  POSE_TEMPO,
  SPEECH_TEXT_MAX,
  activeCues,
  addCue,
  clearCuesAt,
  cuesBetween,
  movieCues,
  poseTempo,
  setMusic,
  spokenLine,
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
    for (const star of STAR_CAST) {
      expect(characterVariantFor('2d', star)).toBe(star);
      expect(characterVariantFor('3d', star)).toBe(star);
    }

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

  it('eases between keyframes: slow away, quick in the middle, slow to a stop', () => {
    let movie = emptyMovie('2d', 'park');
    movie = addActor(movie, 'character', 'blue', 0.2, 0.7, 'e1')!;
    movie = setActorAt(movie, 'e1', 4, 0.8, 0.7, 'walk');
    const actor = movie.actors[0]!;
    const early = sampleActor(actor, 0.4).x - 0.2;
    const middle = sampleActor(actor, 2.2).x - sampleActor(actor, 1.8).x;
    expect(early).toBeLessThan(middle);
    expect(sampleActor(actor, 2).x).toBeCloseTo(0.5, 2);
    // It never overshoots the spots it was given.
    for (let t = 0; t <= 4; t += 0.1) {
      const x = sampleActor(actor, t).x;
      expect(x).toBeGreaterThanOrEqual(0.2 - 1e-9);
      expect(x).toBeLessThanOrEqual(0.8 + 1e-9);
    }
  });

  it('turns an actor to face the way it travels and stretches it at speed', () => {
    let movie = emptyMovie('2d', 'park');
    movie = addActor(movie, 'character', 'blue', 0.8, 0.7, 'f1')!;
    movie = setActorAt(movie, 'f1', 1, 0.2, 0.7, 'run');
    const moving = sampleActor(movie.actors[0]!, 0.5);
    expect(moving.facing).toBe(-1);
    expect(moving.stretch ?? 1).toBeGreaterThan(1);
    const still = sampleActor(movie.actors[0]!, 3);
    expect(still.facing).toBe(-1);
  });

  it('lets a character say a typed line, and a phrase replaces it', () => {
    let movie = emptyMovie('2d', 'park');
    movie = addActor(movie, 'character', 'red', 0.3, 0.7, 't1')!;
    movie = setActorSpeech(movie, 't1', 0, { text: 'Pizza time' });
    const sample = sampleActor(movie.actors[0]!, 0.5);
    expect(sample.text).toBe('Pizza time');
    expect(spokenLine(sample, () => 'unused')).toBe('Pizza time');
    movie = setActorSpeech(movie, 't1', 0, 'hey');
    const after = sampleActor(movie.actors[0]!, 0.5);
    expect(after.text).toBeUndefined();
    expect(spokenLine(after, (id) => `phrase:${id}`)).toBe('phrase:hey');
  });

  it('cuts a typed line to bubble length', () => {
    const key = makeKeyframe(0, 0.5, 0.5, 'idle', { text: 'x'.repeat(600) });
    expect(key.text).toHaveLength(SPEECH_TEXT_MAX);
  });

  it('sets and clears the music, and dances in time with it', () => {
    let movie = emptyMovie('2d', 'park');
    expect(poseTempo(movie)).toBe(POSE_TEMPO);
    movie = setMusic(movie, 'chase');
    expect(movie.music).toBe('chase');
    expect(poseTempo(movie)).toBeCloseTo(MUSIC_BPM.chase / 120);
    movie = setMusic(movie, MUSIC_NONE);
    expect(movie.music).toBeUndefined();
  });

  it('stamps effects on the timeline, in order, up to a cap', () => {
    let movie = emptyMovie('2d', 'park');
    movie = addCue(movie, 'boom', 3, 0.5, 0.5)!;
    movie = addCue(movie, 'confetti', 1, 2, -1)!;
    expect(movieCues(movie).map((cue) => cue.fx)).toEqual(['confetti', 'boom']);
    expect(movieCues(movie)[0]).toMatchObject({ x: 1, y: 0 });
    for (let i = movieCues(movie).length; i < MAX_CUES; i++) movie = addCue(movie, 'pow', 0, 0.5, 0.5)!;
    expect(addCue(movie, 'pow', 0, 0.5, 0.5)).toBeNull();
  });

  it('knows which effects are live, fires each once, and clears the live ones', () => {
    let movie = emptyMovie('2d', 'park');
    movie = addCue(movie, 'boom', 1, 0.5, 0.5)!;
    movie = addCue(movie, 'hearts', 5, 0.5, 0.5)!;
    expect(activeCues(movie, 0.5)).toHaveLength(0);
    const live = activeCues(movie, 1.2);
    expect(live).toHaveLength(1);
    expect(live[0]!.age).toBeCloseTo(0.2);
    expect(activeCues(movie, 1 + EFFECT_SECONDS.boom + 0.01)).toHaveLength(0);
    // Windows that meet end to end fire a cue exactly once.
    expect(cuesBetween(movie, 0.9, 1)).toHaveLength(0);
    expect(cuesBetween(movie, 1, 1.1)).toHaveLength(1);
    const cleared = clearCuesAt(movie, 1.2);
    expect(movieCues(cleared).map((cue) => cue.fx)).toEqual(['hearts']);
    expect(clearCuesAt(movie, 3)).toBe(movie);
  });

  it('drops effects that fall off the end when a movie is shortened', () => {
    let movie = setDuration(emptyMovie('2d', 'park'), 16);
    movie = addCue(movie, 'boom', 2, 0.5, 0.5)!;
    movie = addCue(movie, 'zap', 14, 0.5, 0.5)!;
    movie = setDuration(movie, 8);
    expect(movieCues(movie).map((cue) => cue.fx)).toEqual(['boom']);
  });

  it('cuts between scenes along the timeline', () => {
    let movie = emptyMovie('2d', 'park');
    movie = setSceneAt(movie, 3, 'space')!;
    movie = setSceneAt(movie, 6, 'beach')!;
    expect([0, 2.9, 3, 5, 6, 8].map((t) => sceneAt(movie, t))).toEqual(['park', 'park', 'space', 'space', 'beach', 'beach']);
    // At the start, the opening scene changes and the cuts stay.
    movie = setSceneAt(movie, 0, 'city')!;
    expect(sceneAt(movie, 1)).toBe('city');
    expect(movie.cuts).toHaveLength(2);
    // Inside a shot, a new pick cuts again; on the cut itself, it changes that cut.
    expect(setSceneAt(movie, 3.1, 'snow')!.cuts).toEqual([{ t: 3, scene: 'snow' }, { t: 6, scene: 'beach' }]);
    // Picking the scene from before a cut removes the cut.
    expect(setSceneAt(movie, 3.1, 'city')!.cuts).toEqual([{ t: 6, scene: 'beach' }]);
    // A shorter movie drops the cuts past its end.
    expect(setDuration({ ...movie, duration: 16, cuts: [{ t: 12, scene: 'sea' }] }, 8).cuts).toBeUndefined();
  });

  it('stops at the most cuts a movie may hold', () => {
    let movie = { ...emptyMovie('2d', 'park'), duration: 24 };
    for (let i = 1; i <= MAX_CUTS; i++) movie = setSceneAt(movie, i * 2, i % 2 ? 'space' : 'park')!;
    expect(movie.cuts).toHaveLength(MAX_CUTS);
    expect(setSceneAt(movie, 20, 'sea')).toBeNull();
  });
});

describe('turning a character', () => {
  it('faces the other way from the playhead on, and walks backwards if told to', async () => {
    const R = await import('./movieRules');
    let movie = R.addActor(R.emptyMovie('2d'), 'character', 'blue', 0.2, 0.7, 'c0')!;
    const facing = (t: number): number | undefined => R.sampleActor(movie.actors[0]!, t).facing;
    expect(facing(1)).toBe(1);
    movie = R.turnActor(movie, 'c0', 1);
    expect(facing(0.5)).toBe(1);
    expect(facing(1)).toBe(-1);
    expect(facing(3)).toBe(-1);
    // Turning again at the same moment turns it back.
    expect(R.sampleActor(R.turnActor(movie, 'c0', 1).actors[0]!, 2).facing).toBe(1);
    // A walk to the right from the turned keyframe keeps the turn; the walk after it faces its own way.
    movie = R.setActorAt(R.setActorAt(movie, 'c0', 2, 0.6, 0.7), 'c0', 3, 0.9, 0.7);
    expect(facing(1.5)).toBe(-1);
    expect(facing(2.5)).toBe(1);
    // Moving or posing the turned keyframe keeps its turn, and so does saving.
    movie = R.setActorPose(R.setActorAt(movie, 'c0', 1, 0.3, 0.6), 'c0', 1, 'wave');
    expect(facing(1.2)).toBe(-1);
    const { cleanMovie } = await import('./movieStore');
    expect(R.sampleActor(cleanMovie(JSON.parse(JSON.stringify(movie)))!.actors[0]!, 1.2).facing).toBe(-1);
    // Props do not turn.
    const prop = R.addActor(movie, 'object', 'ball', 0.5, 0.5, 'o0')!;
    expect(R.turnActor(prop, 'o0', 1)).toBe(prop);
  });
});
