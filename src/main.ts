/**
 * KANE ENGINE bootstrap — Phaser 4 + TypeScript.
 * Single entry point for all games. GamePickerScene is the first scene.
 * Game scenes are registered lazily via GAME_REGISTRY dynamicImport + registerScenes.
 */
import './styles.css';
import Phaser from 'phaser';
import { BRAND } from './config/brand';
import { applyDocumentLanguage, applyPickerDocumentChrome, getLocale, loadLocale } from './i18n';
import { GamePickerScene } from './presentation/scenes/GamePickerScene';
import { showCrashScreen } from './presentation/ui/crashScreen';
import { reportVisit } from './scoreboard/scoreboard';

const parent = document.getElementById('app');
if (!parent) {
  throw new Error('#app root missing');
}

// t() is synchronous: the saved locale's catalog must be in before anything draws.
await loadLocale(getLocale());
applyDocumentLanguage();
applyPickerDocumentChrome();
reportVisit(); // counts this browser once for the site scoreboard; never blocks the page

/** Firebase keeps a sign-in in this database, so a visitor who never had an account loads none of its code. */
async function hasAccountHere(): Promise<boolean> {
  if (!indexedDB.databases) return true; // an old browser cannot say, so look
  return (await indexedDB.databases()).some((db) => db.name === 'firebaseLocalStorageDb');
}
void hasAccountHere()
  .then(async (has) => has && (await import('./social/accountWatch')).startAccountWatch())
  .catch((error: unknown) => console.warn('[KANE] account watch did not start', error));

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent,
  title: BRAND.name,
  // The canvas is transparent so a 3D game (Blob Evolution draws Three.js on a canvas behind
  // this one) shows through. The page behind it is the same navy Kane always used (#app in
  // index.html), and each 2D scene that wants a different backdrop paints its own.
  transparent: true,
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  input: {
    activePointers: 3,
    keyboard: true,
    mouse: true,
  },
  // Only the picker boots with the engine; each game registers its scenes on first open.
  scene: [GamePickerScene],
};

/** Phaser's frame loop ends for good at the first error a game throws, which froze the whole site. */
class KaneGame extends Phaser.Game {
  override step(time: number, delta: number): void {
    try {
      super.step(time, delta);
    } catch (error) {
      this.crash();
      throw error; // still reported as uncaught, so the console and the smoke test see it
    }
  }

  crash(): void {
    if (this.isPaused) return;
    this.pause(); // or the broken scene would run again when the player returns to this tab
    showCrashScreen();
  }
}

const game = new KaneGame(config);

// After a preload, Phaser calls create() from the download callback, where step() cannot catch it.
// A scene still marked CREATING when an error is reported is one whose create() threw.
window.addEventListener('error', () => {
  if (game.scene.scenes.some((scene) => scene.sys.settings.status === Phaser.Scenes.CREATING)) game.crash();
});

// Ensure Phaser canvas renders on top of Three.js canvas (used by BlobEvolution)
const phaserCanvas = game.canvas as HTMLCanvasElement;
phaserCanvas.style.position = 'absolute';
phaserCanvas.style.zIndex = '1';
phaserCanvas.style.top = '0';
phaserCanvas.style.left = '0';

// Dev/test hook — not a public API.
(globalThis as unknown as { __KANE_GAME?: Phaser.Game }).__KANE_GAME = game;

console.info(`[${BRAND.name}] Phaser ${Phaser.VERSION} · single-engine · GamePicker first · lazy games`);
