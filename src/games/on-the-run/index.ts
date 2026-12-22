/**
 * On the Run entry — exports and registers the scene for lazy load.
 */
import type Phaser from 'phaser';
import { ensureScenes } from '../registerScenes';
import { OnTheRunScene } from './OnTheRunScene';

export { OnTheRunScene };

export function registerScenes(game: Phaser.Game): void {
  ensureScenes(game, [['OnTheRun', OnTheRunScene]]);
}
