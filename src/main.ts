/**
 * KANE ENGINE bootstrap — Phaser 4 + TypeScript.
 * Single entry point for all games. GamePickerScene is the first scene.
 * Scenes are registered eagerly today (see GAME_REGISTRY for the catalog).
 */
import './styles.css';
import Phaser from 'phaser';
import { BRAND } from './config/brand';
import { applyDocumentLanguage } from './i18n';
import { KaneBootScene } from './games/kane/KaneBootScene';
import { KaneMenuScene } from './games/kane/KaneMenuScene';
import { KaneBattlefieldScene } from './games/kane/KaneBattlefieldScene';
import { BlobEvolutionScene } from './games/blob-evolution/BlobEvolutionScene';
import { SkateRushScene } from './games/skate-rush/SkateRushScene';
import { SatsQuestScene } from './games/sats-quest/SatsQuestScene';
import { ChessMastersScene } from './games/chess-masters/ChessMastersScene';
import { RagdollPhysicsScene } from './games/ragdoll-physics/RagdollPhysicsScene';
import { MovieAnimatorScene } from './games/movie-animator/MovieAnimatorScene';
import { GamePickerScene } from './presentation/scenes/GamePickerScene';
import { releaseKeyCapturesBetweenScenes } from './presentation/input/keyCaptures';
import { reportVisit } from './scoreboard/scoreboard';

const parent = document.getElementById('app');
if (!parent) {
  throw new Error('#app root missing');
}

document.title = 'KANE · Game picker';
applyDocumentLanguage();
reportVisit(); // counts this browser once for the site scoreboard; never blocks the page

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
  // GamePicker (hub) first → Kane scenes eagerly registered for direct scene.start() transitions
  scene: [GamePickerScene, KaneBootScene, KaneMenuScene, KaneBattlefieldScene, BlobEvolutionScene, SkateRushScene, SatsQuestScene, ChessMastersScene, RagdollPhysicsScene, MovieAnimatorScene],
};

const game = new Phaser.Game(config);
releaseKeyCapturesBetweenScenes(game);

// Ensure Phaser canvas renders on top of Three.js canvas (used by BlobEvolution)
const phaserCanvas = game.canvas as HTMLCanvasElement;
phaserCanvas.style.position = 'absolute';
phaserCanvas.style.zIndex = '1';
phaserCanvas.style.top = '0';
phaserCanvas.style.left = '0';

// Dev/test hook — not a public API.
(globalThis as unknown as { __KANE_GAME?: Phaser.Game }).__KANE_GAME = game;

console.info(`[${BRAND.name}] Phaser ${Phaser.VERSION} · single-engine · GamePicker first`);