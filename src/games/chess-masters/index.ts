/**
 * Chess Masters entry — exports and registers the scene for lazy load.
 */
import type Phaser from 'phaser';
import { ensureScenes } from '../registerScenes';
import { ChessMastersScene } from './ChessMastersScene';

export { ChessMastersScene };

export function registerScenes(game: Phaser.Game): void {
  ensureScenes(game, [['ChessMasters', ChessMastersScene]]);
}
