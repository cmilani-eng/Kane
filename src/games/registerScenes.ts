/**
 * Register Phaser scene classes after a game's dynamic import.
 * Safe to call more than once — already-registered keys are skipped.
 */
import type Phaser from 'phaser';

type SceneClass = new (...args: never[]) => Phaser.Scene;

/** True when the key is already in the scene manager. */
export function hasScene(game: Phaser.Game, key: string): boolean {
  return game.scene.getScene(key) !== null;
}

/**
 * Add each scene class under `key` if it is not already present.
 * Does not start scenes — the caller uses `scene.start(key)`.
 */
export function ensureScenes(
  game: Phaser.Game,
  scenes: ReadonlyArray<readonly [key: string, SceneClass]>,
): void {
  for (const [key, Scene] of scenes) {
    if (hasScene(game, key)) continue;
    game.scene.add(key, Scene, false);
  }
}

/** Scene keys each game module must register. */
export const GAME_SCENE_KEYS = {
  kane: ['KaneBoot', 'KaneMenu', 'KaneBattlefield'],
  'blob-evolution': ['BlobEvolution'],
  'skate-rush': ['SkateRush'],
  'sats-quest': ['SatsQuest'],
  'chess-masters': ['ChessMasters'],
  'ragdoll-physics': ['RagdollPhysics'],
  'zombie-run': ['ZombieRun'],
  'on-the-run': ['OnTheRun'],
  'movie-animator': ['MovieAnimator'],
} as const;
