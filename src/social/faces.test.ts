import { expect, it } from 'vitest';
import { getFaces, setFaces, type Face } from './faces';

const face = (name: string, online: boolean, me = false): Face => ({
  uid: name,
  me,
  name,
  online,
  avatar: '',
  picture: {} as HTMLCanvasElement,
});

it('puts you first, then the friends who are online, then the rest by name', () => {
  setFaces([face('Zed', false), face('Ben', true), face('Amy', false), face('Me', false, true), face('Al', true)]);
  expect(getFaces().map((f) => f.name)).toEqual(['Me', 'Al', 'Ben', 'Amy', 'Zed']);
});
