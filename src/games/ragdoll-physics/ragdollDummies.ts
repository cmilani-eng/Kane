/**
 * Ragdoll Physics — which dummies there are to choose from, in three sections: the normal ones
 * (plain colours, the clown, the footballer and the DJ), the hostile ones and the heroes. What they do is in ragdollCharacters.ts. Pure.
 *
 * Called by: ragdollCharacters.ts, ragdollWorld.ts, ragdollView.ts, ragdollIcons.ts, ragdollHands.ts,
 * ragdollLayout.ts, ragdollHud.ts, RagdollPhysicsScene.ts
 * Tested by: ragdollCharacters.test.ts, ragdollHands.test.ts
 */
/** The plain colours are skins 0 to 8; the characters come after them. */
export const COLOURS = 9;

/** The characters in the order of their skins, with the health they begin with. A plain dummy has 100. */
const CHARACTERS = {
  thrower: 100,
  soldier: 300,
  boss: 1000,
  medic: 100,
  clown: 100,
  footballer: 100,
  dj: 100,
  ninja: 120,
  zombie: 100,
  wizard: 100,
  robot: 300,
  vampire: 150,
  knight: 500,
  superhero: 250,
  ice: 100,
  firefighter: 100,
  scientist: 100,
  cowboy: 100,
  wrestler: 250,
  butcher: 2000,
};
export type Character = keyof typeof CHARACTERS;
export type Role = 'plain' | Character;
const NAMES = Object.keys(CHARACTERS) as Character[];

export const roleOf = (skin: number): Role => NAMES[skin - COLOURS] ?? 'plain';
export const skinOf = (role: Character): number => COLOURS + NAMES.indexOf(role);
export const fullHealth = (role: Role): number => (role === 'plain' ? 100 : CHARACTERS[role]);

export const THROWER_SKIN = skinOf('thrower');
export const SOLDIER_SKIN = skinOf('soldier');
export const BOSS_SKIN = skinOf('boss');
export const MEDIC_SKIN = skinOf('medic');
export const CLOWN_SKIN = skinOf('clown');
export const FOOTBALLER_SKIN = skinOf('footballer');
export const DJ_SKIN = skinOf('dj');

/** `mix` gives each new dummy the next plain colour; a number is always that skin. */
export type DummyChoice = 'mix' | number;

const HOSTILE: readonly Character[] = ['thrower', 'boss', 'ninja', 'zombie', 'wizard', 'robot', 'vampire'];
/** On nobody's side: just there for fun. */
const NEUTRAL: readonly Character[] = ['clown', 'footballer', 'dj'];

/** What there is to choose from, section by section. */
export const SECTIONS = {
  hostile: HOSTILE.map(skinOf),
  heroes: NAMES.filter((name) => !HOSTILE.includes(name) && !NEUTRAL.includes(name)).map(skinOf),
  normal: ['mix', ...Array.from({ length: COLOURS }, (_, i) => i), ...NEUTRAL.map(skinOf)],
} satisfies Record<string, readonly DummyChoice[]>;
export type Section = keyof typeof SECTIONS;
export const SECTION_IDS = Object.keys(SECTIONS) as Section[];

export const isHostile = (skin: number): boolean => SECTIONS.hostile.includes(skin);
export const isHero = (skin: number): boolean => SECTIONS.heroes.includes(skin);

/**
 * How many times as tall as a plain dummy. The boss has five times the bulk (its width times its
 * height, and so its weight): five times as tall would be taller than the room.
 */
export const sizeOf = (skin: number): number => (roleOf(skin) === 'boss' ? Math.sqrt(5) : 1);
