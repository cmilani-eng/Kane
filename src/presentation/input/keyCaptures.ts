/**
 * Stops one game's keys from staying locked after the player leaves it.
 *
 * Phaser keeps ONE list of "captured" keys for the whole game and calls preventDefault on each
 * of them, even while the player types in a text box. addKey(), addKeys() and createCursorKeys()
 * add to that list, but a scene shutting down removes only its Key objects, never the captures.
 * So after Blob Evolution or a Kane battle, nobody could type a, w, s, d or a space anywhere
 * (SATs Quest answers, the sign-in boxes) until the page was reloaded.
 *
 * The fix empties the list whenever a game's scene shuts down; a game that needs keys adds them
 * again in create(). This relies on one scene running at a time (every change here uses
 * scene.start). If two ever run together, the one left still receives its keys, but the browser
 * reacts to them too.
 *
 * Called by: src/games/registerScenes.ts, for every game scene as it is loaded
 */
import type Phaser from 'phaser';

export function releaseKeyCapturesOnShutdown(scene: Phaser.Scene): void {
  // The event name is written out so that this module needs no runtime import of Phaser, which
  // cannot load without a browser.
  scene.sys.events.on('shutdown', () => scene.sys.game.input.keyboard?.clearCaptures());
}
