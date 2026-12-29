import { describe, expect, it } from 'vitest';
import type { Player } from '../../social/social';
import { findPlayers } from './adminPanel';

const player = (name: string, code: string, at: number): Player => ({ name, avatar: 'blue-blue', code, at });
const ann = 'annAnnAnnAnnAnnAnnAnnAnn1234';
const ben = 'benBenBenBenBenBenBenBen1234';
const players = { [ann]: player('Ann', 'AAAAAA', 1), [ben]: player('Ben', 'BBBBBB', 2) };

describe('finding a player to ban', () => {
  it('lists the newest first and searches names, friend codes and IDs', () => {
    expect(findPlayers(players, '')).toEqual([ben, ann]);
    expect(findPlayers(players, ' an ')).toEqual([ann]);
    expect(findPlayers(players, 'bbbbbb')).toEqual([ben]);
    expect(findPlayers(players, ann)).toEqual([ann]);
    expect(findPlayers(players, 'nobody')).toEqual([]);
  });

  it('offers an ID without a profile, so somebody who only posted a movie can be banned', () => {
    const stranger = 'zzzzzzzzzzzzzzzzzzzzzzzzzzzz';
    expect(findPlayers(players, stranger)).toEqual([stranger]);
  });
});
