/**
 * Ragdoll Physics — which dummies there are to choose from: six plain colours and seven characters.
 * What the characters do is in ragdollCharacters.ts. Pure.
 *
 * Called by: ragdollCharacters.ts, ragdollWorld.ts, ragdollView.ts, ragdollIcons.ts, ragdollHands.ts,
 * ragdollLayout.ts, ragdollHud.ts, RagdollPhysicsScene.ts
 * Tested by: ragdollCharacters.test.ts, ragdollHands.test.ts
 */
/** The plain colours are skins 0 to 5; the characters come after them. */
export const COLOURS = 6;
export const THROWER_SKIN = 6;
export const SOLDIER_SKIN = 7;
export const BOSS_SKIN = 8;
export const MEDIC_SKIN = 9;
export const CLOWN_SKIN = 10;
export const FOOTBALLER_SKIN = 11;
export const DJ_SKIN = 12;

/** `mix` gives each new dummy the next plain colour; a number is always that skin. */
export type DummyChoice = 'mix' | number;

export const DUMMY_CHOICES: readonly DummyChoice[] = [
  'mix',
  ...Array.from({ length: COLOURS }, (_, i) => i),
  THROWER_SKIN,
  SOLDIER_SKIN,
  BOSS_SKIN,
  MEDIC_SKIN,
  CLOWN_SKIN,
  FOOTBALLER_SKIN,
  DJ_SKIN,
];

/** The characters in the order of their skins, from THROWER_SKIN on. */
const CHARACTERS = ['thrower', 'soldier', 'boss', 'medic', 'clown', 'footballer', 'dj'] as const;
export type Role = 'plain' | (typeof CHARACTERS)[number];

export const roleOf = (skin: number): Role => CHARACTERS[skin - COLOURS] ?? 'plain';

export const isHostile = (skin: number): boolean => skin === THROWER_SKIN || skin === BOSS_SKIN;

/** Health to begin with. A plain dummy's 100 is HEALTH.full. */
export const FULL_HEALTH: Record<Role, number> = {
  plain: 100,
  thrower: 100,
  soldier: 300,
  boss: 1000,
  medic: 100,
  clown: 100,
  footballer: 100,
  dj: 100,
};

/**
 * How many times as tall as a plain dummy. The boss has five times the bulk (its width times its
 * height, and so its weight): five times as tall would be taller than the room.
 */
export const sizeOf = (skin: number): number => (roleOf(skin) === 'boss' ? Math.sqrt(5) : 1);
