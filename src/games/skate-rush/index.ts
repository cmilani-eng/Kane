/**
 * Skate Rush 2D entry — exports and registers the scene for lazy load.
 */
import type Phaser from 'phaser';
import { ensureScenes } from '../registerScenes';
import { SkateRushScene } from './SkateRushScene';

export { SkateRushScene };

export function registerScenes(game: Phaser.Game): void {
  ensureScenes(game, [['SkateRush', SkateRushScene]]);
}
