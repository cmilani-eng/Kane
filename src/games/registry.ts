/**
 * Game Registry — Manifest-driven game registration.
 *
 * The picker (GamePickerScene) imports ONLY this file — no gameplay code.
 * Each game's `dynamicImport` loads its module; the picker then calls
 * `registerScenes(game)` so Phaser gets the scene classes before `scene.start`.
 * First paint only boots GamePickerScene (see `src/main.ts`).
 */

import type Phaser from 'phaser';

/** Module shape every game `index.ts` must export for lazy load. */
export interface GameModule {
  registerScenes(game: Phaser.Game): void;
}

export interface GameManifest {
  /** Unique id — used for URL path, asset prefixes, and scene keys. */
  readonly id: string;
  /** Display title. */
  readonly title: string;
  /** Short tagline. */
  readonly tagline: string;
  /** One-line description. */
  readonly description: string;
  /** Release status. */
  readonly status: 'live' | 'experimental';
  /** True when the game needs a tablet or computer; its card cannot start on a phone. */
  readonly bigScreenOnly?: boolean;
  /** Card picture: a file under `public/`, relative to the site root (e.g. `covers/kane.webp`). */
  readonly cover?: string;
  /** Phaser scene key to start (the game's first scene). */
  readonly sceneKey: string;
  /** Lazy-load the game's scene module (registerScenes + scene classes). */
  readonly dynamicImport: () => Promise<GameModule>;
}

/**
 * Registry of all games. Imported by GamePickerScene.
 * Add new games here — no other config changes needed.
 */
export const GAME_REGISTRY: readonly GameManifest[] = [
  {
    id: 'kane',
    title: 'KANE',
    tagline: 'BUILD. COMMAND. CONQUER.',
    description: 'Fantasy real-time strategy. Pick a species, build a base and crush the enemy.',
    status: 'live',
    bigScreenOnly: true,
    cover: 'covers/kane.webp',
    sceneKey: 'KaneBoot',
    dynamicImport: () => import('./kane/index.ts'),
  },
  {
    id: 'blob-evolution',
    title: 'Blob Evolution 3D',
    tagline: 'Eat. Evolve. Ascend.',
    description: 'Start as a tiny blob and eat your way up the chain to become the Angel.',
    status: 'live',
    cover: 'covers/blob-evolution.webp',
    sceneKey: 'BlobEvolution',
    dynamicImport: () => import('./blob-evolution/index.ts'),
  },
  {
    id: 'skate-rush',
    title: 'Skate Rush 2D',
    tagline: 'Skate. Flip. Survive.',
    description: 'Endless skating across four worlds. Collect coins, upgrade your deck, flip and survive.',
    status: 'live',
    cover: 'covers/skate-rush.webp',
    sceneKey: 'SkateRush',
    dynamicImport: () => import('./skate-rush/index.ts'),
  },
  {
    id: 'sats-quest',
    title: 'SATs Quest',
    tagline: 'Learn. Quest. Beat the clock.',
    description: 'A fairy-tale quest that turns Year 6 SATs practice into boss battles against the clock.',
    status: 'experimental',
    cover: 'covers/sats-quest.svg',
    sceneKey: 'SatsQuest',
    dynamicImport: () => import('./sats-quest/index.ts'),
  },
  {
    id: 'chess-masters',
    title: 'Chess Masters',
    tagline: 'Think. Power up. Checkmate.',
    description: 'Chess with a twist: grab power-ups, upgrade your pieces and pick your mode.',
    status: 'live',
    cover: 'covers/chess-masters.svg',
    sceneKey: 'ChessMasters',
    dynamicImport: () => import('./chess-masters/index.ts'),
  },
  {
    id: 'ragdoll-physics',
    title: 'Ragdoll Physics',
    tagline: 'Drop. Fling. Experiment.',
    description: 'Drop toy dummies into the lab, set up gadgets and run your own silly experiments.',
    status: 'live',
    cover: 'covers/ragdoll-physics.svg',
    sceneKey: 'RagdollPhysics',
    dynamicImport: () => import('./ragdoll-physics/index.ts'),
  },
  {
    id: 'zombie-run',
    title: 'Zombie Run',
    tagline: 'Aim. Pop. Survive.',
    description: 'Hold the fence with your sniper rifle as a new kind of zombie joins every wave. Grab power-ups and train on the practice range.',
    status: 'experimental',
    cover: 'covers/zombie-run.svg',
    sceneKey: 'ZombieRun',
    dynamicImport: () => import('./zombie-run/index.ts'),
  },
  {
    id: 'on-the-run',
    title: 'On the Run',
    tagline: 'Dash. Dodge. Escape.',
    description: 'Grab the loot and leg it! Dodge crates across three lanes, jump the barriers and snap up power-ups in three getaways: Shop, Electronics and Crown Jewels.',
    status: 'experimental',
    cover: 'covers/on-the-run.svg',
    sceneKey: 'OnTheRun',
    dynamicImport: () => import('./on-the-run/index.ts'),
  },
  {
    id: 'movie-animator',
    title: 'Movie Animator',
    tagline: 'Direct. Animate. Share.',
    description: 'Pick 2D stickmen or 3D characters, build a short movie with scenes and objects, then post it or keep it private.',
    status: 'experimental',
    cover: 'covers/movie-animator.svg',
    sceneKey: 'MovieAnimator',
    dynamicImport: () => import('./movie-animator/index.ts'),
  },
] as const;

/** Helper to find a game by id. */
export function getGameManifest(id: string): GameManifest | undefined {
  return GAME_REGISTRY.find((g) => g.id === id);
}
