/**
 * Fighter Heroes — which key does what, for one player and for two at one keyboard. By letter, not by
 * place on the keyboard: A must be A on a French keyboard too.
 *
 * Called by: FighterHeroesScene.ts
 * Tested by: fightKeys.test.ts
 */
import type { Action } from './fightRules';

type Keys = Readonly<Record<string, Action>>;

export const KEYS: Keys = { p: 'punch', k: 'kick', c: 'carry', a: 'parry', s: 'special', j: 'jump', h: 'pull', r: 'swap', t: 'tail' };

/** Player 1 walks with W A S D and player 2 with the arrows, each with the letters next to those. A letter keeps what it does alone where it can. */
export const PAIR_KEYS: readonly [Keys, Keys] = [
  { f: 'punch', g: 'kick', c: 'carry', v: 'parry', b: 'special', y: 'jump', h: 'pull', r: 'swap', t: 'tail' },
  { p: 'punch', k: 'kick', l: 'carry', o: 'parry', i: 'special', j: 'jump', m: 'pull', u: 'swap', n: 'tail' },
];
