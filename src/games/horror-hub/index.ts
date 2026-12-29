/**
 * Horror Hub entry — exports and registers the scene for lazy load.
 */
import type Phaser from 'phaser';
import { ensureScenes } from '../registerScenes';
import { HorrorHubScene } from './HorrorHubScene';

export { HorrorHubScene };

export function registerScenes(game: Phaser.Game): void {
  ensureScenes(game, [['HorrorHub', HorrorHubScene]]);
}
