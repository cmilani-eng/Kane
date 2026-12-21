/**
 * Ragdoll Physics — which dummies there are to choose from: six plain colours, and the white one
 * with the red headband, which throws the others across the room (see ragdollThrower.ts). Pure.
 *
 * Called by: ragdollArt.ts, ragdollHands.ts, ragdollHud.ts, ragdollThrower.ts, RagdollPhysicsScene.ts
 * Tested by: ragdollThrower.test.ts, ragdollHands.test.ts
 */
/** The plain colours are skins 0 to 5; the thrower comes after them. */
export const COLOURS = 6;
export const THROWER_SKIN = COLOURS;

/** `mix` gives each new dummy the next plain colour; a number is always that skin. */
export type DummyChoice = 'mix' | number;

export const DUMMY_CHOICES: readonly DummyChoice[] = ['mix', ...Array.from({ length: COLOURS }, (_, i) => i), THROWER_SKIN];
