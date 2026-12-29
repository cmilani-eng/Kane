import { describe, expect, it } from 'vitest';
import { STICK_COLORS } from '../games/movie-animator/movieRules';
import rules from '../../database.rules.json';
import { avatarParts, avatarShapes, DEFAULT_AVATAR, OWNER_AVATAR } from './avatar';

describe('avatars', () => {
  it('reads the hair and the colour, and falls back when it cannot', () => {
    expect(avatarParts('pink-green')).toEqual({ hair: 'pink', color: 'green' });
    expect(avatarParts('<img>-green')).toEqual({ hair: 'blue', color: 'green' });
    expect(avatarParts('')).toEqual(avatarParts(DEFAULT_AVATAR));
  });

  it('draws the owner with more than any other character has', () => {
    const drawn = (avatar: string): number => avatarShapes(avatar, 0, 0, 100).length;
    for (const hair of STICK_COLORS) expect(drawn(OWNER_AVATAR)).toBeGreaterThan(drawn(`${hair}-yellow`));
  });

  it('offers exactly the colours the database accepts', () => {
    const any = STICK_COLORS.join('|');
    expect(rules.rules.players.$uid.avatar['.validate']).toContain(`/^(${any})-(${any})$/`);
  });
});
