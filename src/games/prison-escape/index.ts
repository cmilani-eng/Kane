/**
 * Prison Escape entry — exports and registers the scene for lazy load.
 */
import type Phaser from 'phaser';
import { ensureScenes } from '../registerScenes';
import { PrisonEscapeScene } from './PrisonEscapeScene';

export { PrisonEscapeScene };

export function registerScenes(game: Phaser.Game): void {
  ensureScenes(game, [['PrisonEscape', PrisonEscapeScene]]);
}
