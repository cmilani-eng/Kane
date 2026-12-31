/**
 * Squad Showdown entry — exports and registers the scene for lazy load.
 */
import type Phaser from 'phaser';
import { ensureScenes } from '../registerScenes';
import { ShowdownScene } from './ShowdownScene';

export { ShowdownScene };

export function registerScenes(game: Phaser.Game): void {
  ensureScenes(game, [['SquadShowdown', ShowdownScene]]);
}
