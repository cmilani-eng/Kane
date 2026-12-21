/**
 * Ragdoll Physics — which dummies there are to choose from: six plain colours and three characters.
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

/** `mix` gives each new dummy the next plain colour; a number is always that skin. */
export type DummyChoice = 'mix' | number;

export const DUMMY_CHOICES: readonly DummyChoice[] = [
  'mix',
  ...Array.from({ length: COLOURS }, (_, i) => i),
  THROWER_SKIN,
  SOLDIER_SKIN,
  BOSS_SKIN,
];

/** The white dummy throws others, the soldier takes on the hostile ones, the boss eats everyone. */
export type Role = 'plain' | 'thrower' | 'soldier' | 'boss';

export const roleOf = (skin: number): Role =>
  skin === THROWER_SKIN ? 'thrower' : skin === SOLDIER_SKIN ? 'soldier' : skin === BOSS_SKIN ? 'boss' : 'plain';

export const isHostile = (skin: number): boolean => skin === THROWER_SKIN || skin === BOSS_SKIN;

/** Health to begin with. A plain dummy's 100 is HEALTH.full. */
export const FULL_HEALTH: Record<Role, number> = { plain: 100, thrower: 100, soldier: 300, boss: 1000 };

/**
 * How many times as tall as a plain dummy. The boss has five times the bulk (its width times its
 * height, and so its weight): five times as tall would be taller than the room.
 */
export const SIZE: Record<Role, number> = { plain: 1, thrower: 1, soldier: 1, boss: Math.sqrt(5) };
