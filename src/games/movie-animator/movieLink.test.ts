import { describe, expect, it } from 'vitest';
import { decodeMovie, encodeMovie, linkCode, movieLink } from './movieLink';
import { addActor, emptyMovie, setActorSpeech, setSceneAt } from './movieRules';

describe('movie links', () => {
  it('carries a movie through a link and back', async () => {
    let movie = addActor(emptyMovie('2d', 'space'), 'character', 'pink', 0.3, 0.6, 'a')!;
    movie = setActorSpeech(movie, 'a', 1, { text: 'To the moon' });
    movie = setActorSpeech(movie, 'a', 4, { voice: 'v-1' });
    movie = setSceneAt(movie, 3, 'sea')!;
    const link = await movieLink(movie, 'https://example.test/play#old');
    expect(link.startsWith('https://example.test/play?game=movie-animator#movie=')).toBe(true);
    const back = await decodeMovie(linkCode(new URL(link).hash)!);
    expect(back?.scene).toBe('space');
    expect(back?.cuts).toEqual([{ t: 3, scene: 'sea' }]);
    expect(back?.actors[0]?.keys.some((k) => k.text === 'To the moon')).toBe(true);
    // A recorded voice never leaves the device.
    expect(back?.actors[0]?.keys.some((k) => k.voice)).toBe(false);
  });

  it('refuses rubbish and re-checks typed lines', async () => {
    expect(linkCode('#other')).toBeNull();
    expect(await decodeMovie('')).toBeNull();
    expect(await decodeMovie('not a code!')).toBeNull();
    expect(await decodeMovie('AAAA')).toBeNull();
    expect(await decodeMovie('A'.repeat(70_000))).toBeNull();
    const movie = addActor(emptyMovie('2d'), 'character', 'ink', 0.5, 0.5, 'a')!;
    const rude = { ...movie, actors: movie.actors.map((a) => ({ ...a, keys: a.keys.map((k) => ({ ...k, text: 'shit' })) })) };
    const back = await decodeMovie(await encodeMovie(rude));
    expect(back?.actors[0]?.keys[0]?.text).toBeUndefined();
  });
});
