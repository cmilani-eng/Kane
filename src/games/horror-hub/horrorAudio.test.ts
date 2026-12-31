import { describe, expect, it } from 'vitest';
import { LULLABY, NOTES } from './horrorAudio';

describe('the lullaby', () => {
  it.each(Object.entries(LULLABY))('has a syllable for every note in %s', (_locale, words) => {
    expect(words.split(' ')).toHaveLength(NOTES.length);
  });
});
