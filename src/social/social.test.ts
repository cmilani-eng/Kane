import { describe, expect, it } from 'vitest';
import rules from '../../database.rules.json';
import { newLobbyCode } from '../networking/lobbyStore';
import { DEFAULT_AVATAR } from './avatar';
import { cleanName, IDEA_MAX, NAME_MAX, readPlayer } from './social';

describe('names other players see', () => {
  it('trims a name and refuses an empty, rude or contact one', () => {
    expect(cleanName('  Star Fox  ')).toBe('Star Fox');
    expect(cleanName('   ')).toBeNull();
    expect(cleanName('fuck')).toBeNull();
    expect(cleanName('me@example.com')).toBeNull();
    expect(cleanName(undefined)).toBeNull();
    expect(cleanName('x'.repeat(NAME_MAX + 5))!.length).toBeLessThanOrEqual(NAME_MAX);
  });

  it('checks a stored profile again, so a record written past the form shows no rude name', () => {
    expect(readPlayer(null)).toBeNull();
    expect(readPlayer({ name: 'fuck', avatar: 5, code: null })).toEqual({ name: '', avatar: DEFAULT_AVATAR, code: '', at: 0 });
  });
});

describe('database.rules.json holds the same limits', () => {
  it('for names and suggestions', () => {
    expect(rules.rules.players.$uid.name['.validate']).toContain(`length <= ${NAME_MAX}`);
    expect(rules.rules.ideas.$id.text['.validate']).toContain(`length <= ${IDEA_MAX}`);
  });

  it('for friend codes', () => {
    const shape = /matches\(\/(.+?)\/\)/.exec(rules.rules.friendCodes.$code['.validate'])![1]!;
    for (let i = 0; i < 200; i += 1) expect(newLobbyCode()).toMatch(new RegExp(shape));
  });
});
