import { expect, it } from 'vitest';
import type { Face } from '../../social/faces';
import { someoneToInvite } from './inviteKey';

const face = (online: boolean, me = false): Face => ({
  uid: 'x',
  me,
  name: '',
  online,
  avatar: '',
  picture: {} as HTMLCanvasElement,
});

it('needs a friend who is online, not only this player', () => {
  expect(someoneToInvite([])).toBe(false);
  expect(someoneToInvite([face(true, true), face(false)])).toBe(false);
  expect(someoneToInvite([face(true, true), face(false), face(true)])).toBe(true);
});
