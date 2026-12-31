/**
 * Fighter Heroes entry — exports and registers the scene for lazy load.
 */
import type Phaser from 'phaser';
import { ensureScenes } from '../registerScenes';
import { FighterHeroesScene } from './FighterHeroesScene';

export { FighterHeroesScene };

export function registerScenes(game: Phaser.Game): void {
  ensureScenes(game, [['FighterHeroes', FighterHeroesScene]]);
}
