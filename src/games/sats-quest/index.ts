/**
 * SATs Quest entry — exports and registers the scene for lazy load.
 */
import type Phaser from 'phaser';
import { ensureScenes } from '../registerScenes';
import { SatsQuestScene } from './SatsQuestScene';

export { SatsQuestScene };

export function registerScenes(game: Phaser.Game): void {
  ensureScenes(game, [['SatsQuest', SatsQuestScene]]);
}
