/**
 * Kane Game Entry Point — exports scenes and registers them for lazy load.
 */
import type Phaser from 'phaser';
import { ensureScenes } from '../registerScenes';
import { KaneBootScene } from './KaneBootScene';
import { KaneMenuScene } from './KaneMenuScene';
import { KaneBattlefieldScene } from './KaneBattlefieldScene';

export { KaneBootScene, KaneMenuScene, KaneBattlefieldScene };

/** Register Kane's Boot → Menu → Battlefield chain on the shared Phaser game. */
export function registerScenes(game: Phaser.Game): void {
  ensureScenes(game, [
    ['KaneBoot', KaneBootScene],
    ['KaneMenu', KaneMenuScene],
    ['KaneBattlefield', KaneBattlefieldScene],
  ]);
}
