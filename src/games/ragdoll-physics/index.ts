/**
 * Ragdoll Physics entry — exports and registers the scene for lazy load.
 */
import type Phaser from 'phaser';
import { ensureScenes } from '../registerScenes';
import { RagdollPhysicsScene } from './RagdollPhysicsScene';

export { RagdollPhysicsScene };

export function registerScenes(game: Phaser.Game): void {
  ensureScenes(game, [['RagdollPhysics', RagdollPhysicsScene]]);
}
