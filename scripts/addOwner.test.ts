import { expect, it } from 'vitest';
import { isPlayerId } from './addOwner.mjs';

it('takes only a whole Player ID, so it can never write over the owner list', () => {
  expect(isPlayerId('aB3'.repeat(9) + 'z')).toBe(true);
  for (const bad of [undefined, '', 'aB3', 'a'.repeat(29), `${'a'.repeat(27)}/`, `${'a'.repeat(28)}\n`, '<Player ID>']) {
    expect(isPlayerId(bad), String(bad)).toBe(false);
  }
});
