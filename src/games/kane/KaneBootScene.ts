/**
 * Kane Boot Scene — generates the placeholder textures, then opens the Kane menu.
 * There is no splash: the game opens straight on the menu.
 * Asset keys are prefixed with 'kane_' to avoid collisions in the single-engine build.
 *
 * Called by: Kane registerScenes → GamePickerScene.startGame('kane')
 * Replaces: src/presentation/scenes/BootScene.ts (for Kane-specific boot)
 * Reads: generateTilesetTexture (prefix parameter)
 */
import Phaser from 'phaser';
import { hideDomHud } from '../../presentation/ui/domHud';
import { generateTilesetTexture } from '../../presentation/maps/tilesetAssets';

export class KaneBootScene extends Phaser.Scene {
  constructor() {
    super('KaneBoot');
  }

  create(): void {
    hideDomHud();

    // The battlefield draws units and props with Graphics; only the tileset is a texture.
    generateTilesetTexture(this, 'kane_');

    this.scene.start('KaneMenu');
  }
}
