import { describe, expect, it } from 'vitest';
import { SPEECH_TEXT_MAX } from './movieRules';
import { cleanLine, isRude } from './movieWords';

describe('movieWords', () => {
  it('lets ordinary lines through, tidied and cut to bubble length', () => {
    expect(cleanLine('Hello there!')).toBe('Hello there!');
    expect(cleanLine('  hi   there  ')).toBe('hi there');
    expect(cleanLine('Olá, tudo bem?')).toBe('Olá, tudo bem?');
    expect(cleanLine('x'.repeat(600))).toHaveLength(SPEECH_TEXT_MAX);
  });

  it('turns away an empty line or anything that is not text', () => {
    expect(cleanLine('   ')).toBeNull();
    expect(cleanLine(42)).toBeNull();
    expect(cleanLine(undefined)).toBeNull();
  });

  it('blocks rude words in each language', () => {
    for (const line of ['shit', 'merda', 'mierda', 'what the SHIT!']) {
      expect(isRude(line), line).toBe(true);
      expect(cleanLine(line), line).toBeNull();
    }
  });

  it('sees through the usual disguises', () => {
    for (const line of ['sh1t', 'shiiiit', 's h i t', 'S.H.I.T']) {
      expect(cleanLine(line), line).toBeNull();
    }
  });

  it('does not trip over innocent words that hold a rude one', () => {
    for (const line of ['class', 'assassin', 'grape', 'pass the ball', 'computador', 'disputa', 'cocktail', 'night', 'Essex']) {
      expect(cleanLine(line), line).toBe(line);
    }
  });

  it('blocks contact details', () => {
    for (const line of ['call 07123456789', 'me@x.com', 'www.site.com', 'https://a.b']) {
      expect(cleanLine(line), line).toBeNull();
    }
    expect(cleanLine('I am 10')).toBe('I am 10');
  });

  it('strips markup characters', () => {
    expect(cleanLine('<b>hi</b>')).not.toMatch(/[<>]/);
  });
});
