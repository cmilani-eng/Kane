import { describe, expect, it } from 'vitest';
import { STICK_COLORS } from '../games/movie-animator/movieRules';
import rules from '../../database.rules.json';
import { avatarParts, DEFAULT_AVATAR, OWNER_AVATAR, PEOPLE } from './avatar';

describe('avatars', () => {
  it('reads the person and the colour, and falls back when it cannot', () => {
    expect(avatarParts('pink-green')).toEqual({ person: 'pink', color: 'green' });
    expect(avatarParts('<img>-green')).toEqual({ person: 'blue', color: 'green' });
    expect(avatarParts('')).toEqual(avatarParts(DEFAULT_AVATAR));
  });

  it('has a portrait and a walk for every person, and for the owner', () => {
    const wanted = [...STICK_COLORS, OWNER_AVATAR].flatMap((who) => [`./people/${who}-face.webp`, `./people/${who}-walk.webp`]);
    expect(Object.keys(PEOPLE).sort()).toEqual(wanted.sort());
  });

  it('offers exactly the colours the database accepts', () => {
    const any = STICK_COLORS.join('|');
    expect(rules.rules.players.$uid.avatar['.validate']).toContain(`/^(${any})-(${any})$/`);
  });
});
