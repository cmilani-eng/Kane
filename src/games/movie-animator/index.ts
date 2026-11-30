/**
 * Movie Animator entry — exports and registers the scene for lazy load.
 */
import type Phaser from 'phaser';
import { ensureScenes } from '../registerScenes';
import { MovieAnimatorScene } from './MovieAnimatorScene';

export { MovieAnimatorScene };

export function registerScenes(game: Phaser.Game): void {
  ensureScenes(game, [['MovieAnimator', MovieAnimatorScene]]);
}
