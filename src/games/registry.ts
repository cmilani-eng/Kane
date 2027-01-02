/**
 * Game Registry — Manifest-driven game registration.
 *
 * The picker (GamePickerScene) imports ONLY this file — no gameplay code.
 * Each game's `dynamicImport` loads its module; the picker then calls
 * `registerScenes(game)` so Phaser gets the scene classes before `scene.start`.
 * First paint only boots GamePickerScene (see `src/main.ts`).
 */

import type Phaser from 'phaser';
import type { MessageKey } from '../i18n';

/** Module shape every game `index.ts` must export for lazy load. */
export interface GameModule {
  registerScenes(game: Phaser.Game): void;
}

export interface GameManifest {
  /** Unique id — used for URL path, asset prefixes, and scene keys. */
  readonly id: string;
  /** Display title, short tagline and one-line description, as translation keys. */
  readonly title: MessageKey;
  readonly tagline: MessageKey;
  readonly blurb: MessageKey;
  /** Shown in red on the card's picture, for a game that is not for everyone. */
  readonly warning?: MessageKey;
  /** Card border and PLAY key colour, and the darker edge under the key. */
  readonly accent: string;
  readonly edge: string;
  /** Release status. */
  readonly status: 'live' | 'experimental';
  /** True when the game needs a tablet or computer; its card cannot start on a phone. */
  readonly bigScreenOnly?: boolean;
  /**
   * True when friends play this game together: only these can be invited to. Its first scene must open
   * the lobby for a `?join=<code>`, and the one an invite sheet has opened already.
   */
  readonly friendLobby?: boolean;
  /**
   * For a `friendLobby` game with a room of its own instead of Kane's two-player lobby: opens the
   * room and returns its code, for the invite to carry. The game's first scene then opens that room.
   */
  readonly hostRoom?: () => Promise<string>;
  /** Card picture: a file under `public/`, relative to the site root (e.g. `covers/kane.webp`). */
  readonly cover?: string;
  /** Phaser scene key to start (the game's first scene). */
  readonly sceneKey: string;
  /** Lazy-load the game's scene module (registerScenes + scene classes). */
  readonly dynamicImport: () => Promise<GameModule>;
}

/**
 * Registry of all games. Imported by GamePickerScene.
 * A new game also needs its translations, Hosting redirects and scoreboard rules: see games/PATHS.md.
 */
export const GAME_REGISTRY: readonly GameManifest[] = [
  {
    id: 'kane',
    title: 'hub.kane.title',
    tagline: 'hub.kane.tagline',
    blurb: 'hub.kane.blurb',
    accent: '#ffd23f',
    edge: '#a8791a',
    status: 'live',
    bigScreenOnly: true,
    friendLobby: true,
    cover: 'covers/kane.webp',
    sceneKey: 'KaneBoot',
    dynamicImport: () => import('./kane/index.ts'),
  },
  {
    id: 'blob-evolution',
    title: 'hub.blob.title',
    tagline: 'hub.blob.tagline',
    blurb: 'hub.blob.blurb',
    accent: '#9dff6a',
    edge: '#4a9a2c',
    status: 'live',
    cover: 'covers/blob-evolution.webp',
    sceneKey: 'BlobEvolution',
    dynamicImport: () => import('./blob-evolution/index.ts'),
  },
  {
    id: 'skate-rush',
    title: 'hub.skate.title',
    tagline: 'hub.skate.tagline',
    blurb: 'hub.skate.blurb',
    accent: '#ff7ac8',
    edge: '#a3306f',
    status: 'live',
    cover: 'covers/skate-rush.webp',
    sceneKey: 'SkateRush',
    dynamicImport: () => import('./skate-rush/index.ts'),
  },
  {
    id: 'sats-quest',
    title: 'hub.sats.title',
    tagline: 'hub.sats.tagline',
    blurb: 'hub.sats.blurb',
    accent: '#c9a7ff',
    edge: '#7a52c7',
    status: 'experimental',
    cover: 'covers/sats-quest.svg',
    sceneKey: 'SatsQuest',
    dynamicImport: () => import('./sats-quest/index.ts'),
  },
  {
    id: 'chess-masters',
    title: 'hub.chess.title',
    tagline: 'hub.chess.tagline',
    blurb: 'hub.chess.blurb',
    accent: '#ffa24d',
    edge: '#b0601c',
    status: 'live',
    friendLobby: true,
    cover: 'covers/chess-masters.svg',
    sceneKey: 'ChessMasters',
    dynamicImport: () => import('./chess-masters/index.ts'),
  },
  {
    id: 'ragdoll-physics',
    title: 'hub.ragdoll.title',
    tagline: 'hub.ragdoll.tagline',
    blurb: 'hub.ragdoll.blurb',
    accent: '#4dedc4',
    edge: '#1c9478',
    status: 'live',
    cover: 'covers/ragdoll-physics.svg',
    sceneKey: 'RagdollPhysics',
    dynamicImport: () => import('./ragdoll-physics/index.ts'),
  },
  {
    id: 'zombie-run',
    title: 'hub.zombie.title',
    tagline: 'hub.zombie.tagline',
    blurb: 'hub.zombie.blurb',
    accent: '#ff7a6b',
    edge: '#a83a30',
    status: 'experimental',
    cover: 'covers/zombie-run.svg',
    sceneKey: 'ZombieRun',
    dynamicImport: () => import('./zombie-run/index.ts'),
  },
  {
    id: 'on-the-run',
    title: 'hub.run.title',
    tagline: 'hub.run.tagline',
    blurb: 'hub.run.blurb',
    accent: '#6fa8ff',
    edge: '#2f5fb5',
    status: 'experimental',
    cover: 'covers/on-the-run.svg',
    sceneKey: 'OnTheRun',
    dynamicImport: () => import('./on-the-run/index.ts'),
  },
  {
    id: 'movie-animator',
    title: 'hub.movie.title',
    tagline: 'hub.movie.tagline',
    blurb: 'hub.movie.blurb',
    accent: '#ff9f43',
    edge: '#b85c12',
    status: 'experimental',
    cover: 'covers/movie-animator.svg',
    sceneKey: 'MovieAnimator',
    dynamicImport: () => import('./movie-animator/index.ts'),
  },
  {
    id: 'horror-hub',
    title: 'hub.horror.title',
    tagline: 'hub.horror.tagline',
    blurb: 'hub.horror.blurb',
    warning: 'hub.horror.warning',
    accent: '#b9a3ff',
    edge: '#5b3fae',
    status: 'experimental',
    cover: 'covers/horror-hub.webp',
    sceneKey: 'HorrorHub',
    dynamicImport: () => import('./horror-hub/index.ts'),
  },
  {
    id: 'fighter-heroes',
    title: 'hub.fighter.title',
    tagline: 'hub.fighter.tagline',
    blurb: 'hub.fighter.blurb',
    accent: '#ffb84d',
    edge: '#b3431a',
    status: 'experimental',
    friendLobby: true,
    cover: 'covers/fighter-heroes.webp',
    sceneKey: 'FighterHeroes',
    dynamicImport: () => import('./fighter-heroes/index.ts'),
  },
  {
    id: 'squad-showdown',
    title: 'hub.showdown.title',
    tagline: 'hub.showdown.tagline',
    blurb: 'hub.showdown.blurb',
    accent: '#7be0ff',
    edge: '#2a7f9c',
    status: 'experimental',
    friendLobby: true,
    hostRoom: () => import('./squad-showdown/showdownNet.ts').then((net) => net.hostRoom()),
    cover: 'covers/squad-showdown.svg',
    sceneKey: 'SquadShowdown',
    dynamicImport: () => import('./squad-showdown/index.ts'),
  },
  {
    id: 'prison-escape',
    title: 'hub.prison.title',
    tagline: 'hub.prison.tagline',
    blurb: 'hub.prison.blurb',
    accent: '#ff9a4d',
    edge: '#a8481a',
    status: 'experimental',
    cover: 'covers/prison-escape.webp',
    sceneKey: 'PrisonEscape',
    dynamicImport: () => import('./prison-escape/index.ts'),
  },
] as const;

/** Helper to find a game by id. */
export function getGameManifest(id: string): GameManifest | undefined {
  return GAME_REGISTRY.find((g) => g.id === id);
}
