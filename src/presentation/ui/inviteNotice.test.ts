import { expect, it } from 'vitest';
import { getGameManifest } from '../../games/registry';
import type { Face } from '../../social/faces';
import { inviteHref, inviteToShow } from './inviteNotice';

const face = (uid: string, online = true, me = false): Face => ({
  uid,
  me,
  name: uid,
  online,
  avatar: '',
  picture: {} as HTMLCanvasElement,
});
const chess = { game: 'chess-masters', code: 'QRS567' };

it('shows one invite, from a friend who is online, to a game this site has', () => {
  const faces = [face('me', true, true), face('ann'), face('ben'), face('cat', false)];
  expect(inviteToShow({ ben: chess }, faces)).toMatchObject({ from: { uid: 'ben' }, game: { id: 'chess-masters' } });
  expect(inviteToShow({ ben: chess, ann: { game: 'kane', code: 'ABC234' } }, faces)).toMatchObject({
    from: { uid: 'ann' },
    code: 'ABC234',
  });
  for (const from of ['cat', 'stranger', 'me']) expect(inviteToShow({ [from]: chess }, faces)).toBeNull();
  for (const game of ['gone', 'skate-rush']) expect(inviteToShow({ ann: { game, code: 'ABC234' } }, faces)).toBeNull();
  expect(inviteToShow({ ann: { game: 'chess-masters' } }, faces)).toBeNull();
  expect(inviteToShow({}, faces)).toBeNull();
});

it('leads to the lobby the friend opened', () => {
  const kane = getGameManifest('kane')!;
  expect(inviteHref({ game: kane, code: 'ABC234' })).toBe('/?game=kane&join=ABC234');
  expect(inviteHref({ game: kane, code: 'A&game=x' })).toBe('/?game=kane&join=A%26game%3Dx');
});
