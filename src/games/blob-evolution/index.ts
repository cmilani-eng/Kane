/**
 * Blob Evolution entry — exports and registers the scene for lazy load.
 */
import type Phaser from 'phaser';
import { ensureScenes } from '../registerScenes';
import { BlobEvolutionScene } from './BlobEvolutionScene';

export { BlobEvolutionScene };

export function registerScenes(game: Phaser.Game): void {
  ensureScenes(game, [['BlobEvolution', BlobEvolutionScene]]);
}
