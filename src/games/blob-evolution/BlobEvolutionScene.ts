/**
 * BlobEvolutionScene — Phaser wrapper for the Three.js Blob Evolution game.
 * The Three.js game runs in a canvas, Phaser handles the UI overlay.
 * Two ways to play: classic (eat and evolve on one of three maps) and Speed Chase, which
 * blobSpeedChase.ts runs.
 *
 * Called by: GamePickerScene after lazy registerScenes('BlobEvolution').
 * Replaces: games/blob-evolution/main.js (DOM-based entry)
 * Reads: Three.js game logic ported to TypeScript
 */
import Phaser from 'phaser';
import * as THREE from 'three';
import { t } from '../../i18n';
import { ensureAmbientBgm } from '../../presentation/audio/bgm';
import { playSfx } from '../../presentation/audio/sfx';
import { bindClearKeysOnBlur } from '../../presentation/input/clearKeysOnBlur';
import {
  blobChain,
  blobChaseEnd,
  blobChaseHud,
  blobChoiceLabel,
  blobEaten,
  blobEndPill,
  blobHazardLose,
  blobHazardNote,
  blobHudHint,
  blobHudLine,
  blobMapLabel,
  blobRpsLose,
  blobRpsLoseTitle,
  blobRpsOpen,
  blobRpsTie,
  blobRpsWin,
  blobWin,
} from '../../../games/blob-evolution/blobCopy';
import {
  type AngelAscension,
  clearAscension,
  disposeBlob,
  disposeBlobArt,
  followCamera,
  makeBlob,
  poseBlob,
  startAscension,
  updateAscension,
} from './blobArt';
import { type ArenaScenery, buildArena } from './blobMapArt';
import { BlobObstacleField } from './blobObstacleField';
import { ChaseHud } from './blobChaseHud';
import { type ChaseCue, SpeedChase } from './blobSpeedChase';
import {
  type HazardKind,
  applySuction,
  bounceOffTrees,
  deadlyHazardFor,
  hazardMayTake,
  puddleSpeedFactor,
  steerAroundObstacles,
} from './blobObstacles';
import { GamePanel, type GamePanelSpec, createBackPill } from '../../presentation/ui/gamePanel';
import {
  ANGEL_STAGE,
  BOT_CHASE_RANGE,
  BOT_THINK_MIN,
  BOT_THINK_SPREAD,
  BOT_WANDER_CHANCE,
  MAPS,
  MAP_IDS,
  type MapId,
  PLAYER_START_STAGE,
  RAINBOW_STAGE,
  RPS_CHOICES,
  type RpsChoice,
  STAGES,
  botStagePlan,
  canEat,
  findChaseTarget,
  rpsOutcome,
  spawnPoint,
  stepBot,
  stepPlayer,
  wanderTarget,
} from './blobRules';
import { reportPlay, reportResult } from '../../scoreboard/scoreboard';

/** The sound for each thing that happens in a chase. */
const CHASE_SOUNDS: Partial<Record<ChaseCue, Parameters<typeof playSfx>[0]>> = {
  omen: 'alert',
  land: 'attack',
  devilRoar: 'hero',
  go: 'ability',
  roar: 'alert',
  hunt: 'attack',
  rest: 'select',
  hid: 'deposit',
  caught: 'gather',
  won: 'victory',
  lost: 'defeat',
};
/** The cutscene ignores skip keys this long, so the press that began it cannot end it. */
const CHASE_SKIP_AFTER = 0.5;

interface Bot {
  stage: number;
  radius: number;
  /** Top speed in arena units per second. */
  speed: number;
  x: number;
  z: number;
  /** Velocity in arena units per second. */
  vx: number;
  vz: number;
  tx: number;
  tz: number;
  /** Seconds until a bot next decides where to go. */
  think: number;
  /** Heading in radians, so the blob faces where it is going. */
  facing: number;
  /** Offsets the idle bob so bots do not wobble in unison. */
  phase: number;
  alive: boolean;
  group: THREE.Group;
}

export class BlobEvolutionScene extends Phaser.Scene {
  private threeCanvas: HTMLCanvasElement | null = null;
  private threeScene: THREE.Scene | null = null;
  private threeCamera: THREE.PerspectiveCamera | null = null;
  private threeRenderer: THREE.WebGLRenderer | null = null;
  private threeClock: THREE.Clock | null = null;

  private player: Bot | null = null;
  private bots: Bot[] = [];
  private running = false;
  private duelBot: Bot | null = null;
  private duelBusy = false;
  private playerGroup: THREE.Group | null = null;
  private lastHud = 0;

  private hudText: Phaser.GameObjects.Text | null = null;
  private hintText: Phaser.GameObjects.Text | null = null;
  private touchHelpText: Phaser.GameObjects.Text | null = null;

  private panel: GamePanel | null = null;
  private obstacles: BlobObstacleField | null = null;
  /** The map being played, or the last one chosen. Phaser reuses the scene, so it is remembered. */
  private mapId: MapId = 'dark';
  private arena: ArenaScenery | null = null;
  /** Which map's scenery is standing. A chase always stands the night arena. */
  private sceneryId: MapId = 'dark';
  /** The Speed Chase in progress or just ended, with its words on screen. */
  private chase: SpeedChase | null = null;
  private chaseHud: ChaseHud | null = null;
  /** The last way of playing started, which Enter starts again from the first panel. */
  private lastStart: 'map' | 'chase' = 'map';
  /** The way a bot is about to head, reused every frame. */
  private readonly steer = { x: 0, z: 0 };
  private ascension: AngelAscension | null = null;
  /** Blocks a second click on a rock-paper-scissors key while a win is being shown. */
  private rpsLocked = false;

  private keys: Phaser.Types.Input.Keyboard.CursorKeys | null = null;
  private wasdKeys: { W: Phaser.Input.Keyboard.Key; A: Phaser.Input.Keyboard.Key; S: Phaser.Input.Keyboard.Key; D: Phaser.Input.Keyboard.Key } | null = null;
  /** Unsubscribe for blur → clear stuck isDown keys. */
  private unbindBlurKeys: (() => void) | null = null;

  // Touch stick
  private stickActive = false;
  private stickKnob: Phaser.GameObjects.Graphics | null = null;
  private stickBase: Phaser.GameObjects.Graphics | null = null;
  private touchId: number | null = null;

  constructor() {
    super('BlobEvolution');
  }

  create(): void {
    this.createThreeCanvas();
    this.createThreeScene();
    this.createPhaserUI();
    this.setupInput();
    this.scale.on('resize', this.onResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);

    if (!this.threeRenderer) {
      this.showNoWebglPanel();
      return;
    }
    this.showStartPanel();
  }

  /** The 3D view could not start: say so, with the way back to the hub. */
  private showNoWebglPanel(): void {
    this.openPanel({
      pill: t('blob.pill'),
      title: 'Blob Evolution 3D',
      copy: t('hub.loadError'),
      buttons: [{ label: `← ${t('hub.title')}`, primary: true, onClick: () => this.scene.start('GamePicker') }],
    });
  }

  private createThreeCanvas(): void {
    // Create a separate canvas for Three.js, positioned behind Phaser
    const canvas = document.createElement('canvas');
    canvas.style.position = 'absolute';
    canvas.style.top = '0';
    canvas.style.left = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.zIndex = '0';
    canvas.style.display = 'block';
    const parent = this.game.canvas.parentElement ?? document.body;
    parent.appendChild(canvas);
    this.threeCanvas = canvas;
  }

  private createThreeScene(): void {
    if (!this.threeCanvas) return;
    const { width, height } = this.scale;

    // The Three.js canvas sits behind the (transparent) Phaser canvas, so it needs no alpha of its own.
    try {
      this.threeRenderer = new THREE.WebGLRenderer({ canvas: this.threeCanvas, antialias: true });
    } catch (error) {
      // No WebGL (blocked or unsupported). Left to throw, it would end Phaser's frame loop and
      // freeze the whole hub, not just this game. create() shows a way back instead.
      console.error('Blob Evolution could not start WebGL:', error);
      this.threeCanvas.remove();
      this.threeCanvas = null;
      return;
    }

    this.threeScene = new THREE.Scene();
    this.arena = buildArena(this.threeScene, MAPS[this.mapId]);
    this.sceneryId = this.mapId;
    this.obstacles = new BlobObstacleField(this.threeScene);

    this.threeCamera = new THREE.PerspectiveCamera(52, width / height, 0.1, 180);
    this.threeCamera.position.set(0, 17, 20);

    this.threeRenderer.setSize(width, height);
    // Phones and tablets cap lower: the 3D canvas is the costliest thing on screen.
    this.threeRenderer.setPixelRatio(Math.min(window.devicePixelRatio, window.matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
    this.threeRenderer.shadowMap.enabled = true;
    this.threeRenderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.threeClock = new THREE.Clock();
  }

  private createPhaserUI(): void {
    const { width, height } = this.scale;

    // HUD sits to the right of the back pill, as in the original, and below the invite key.
    this.hudText = this.add
      .text(118, 44, 'BLOB EVOLUTION', {
        fontFamily: 'Arial, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#b8e3ff',
        lineSpacing: 5,
        stroke: '#071321',
        strokeThickness: 4,
      })
      .setScrollFactor(0)
      .setDepth(20);

    this.hintText = this.add
      .text(118, 132, blobHudHint(), {
        fontFamily: 'Arial, sans-serif',
        fontSize: '10px',
        // Pale with a dark edge, so it reads on the bright playground as well as at night.
        color: '#dbe9f7',
        stroke: '#071321',
        strokeThickness: 4,
        wordWrap: { width: Math.max(160, width - 140) },
      })
      .setScrollFactor(0)
      .setDepth(20);

    this.touchHelpText = this.add
      .text(width - 16, height - 14, t('blob.touchHelp'), {
        fontFamily: 'Arial, sans-serif',
        fontSize: '11px',
        color: 'rgba(230, 241, 255, 0.85)',
        stroke: '#071321',
        strokeThickness: 3,
        align: 'right',
        wordWrap: { width: width * 0.46 },
      })
      .setOrigin(1, 1)
      .setScrollFactor(0)
      .setDepth(20);

    createBackPill(this, `← ${t('hub.title')}`, () => this.scene.start('GamePicker'));

    this.createTouchStick();
  }

  /** Keeps the hint and bottom-right help inside the canvas after a resize. */
  private layoutHud(): void {
    const { width, height } = this.scale;
    this.hintText?.setWordWrapWidth(Math.max(160, width - 140));
    this.touchHelpText?.setPosition(width - 16, height - 14).setWordWrapWidth(width * 0.46);
  }

  private createTouchStick(): void {
    const { height } = this.scale;
    const baseX = 100;
    const baseY = height - 100;
    const baseRadius = 66;
    const knobRadius = 29;

    // Draw at local (0,0) and place the Graphics at the screen base — setPosition
    // on a Graphics that was drawn at (baseX, baseY) double-offsets the stick.
    this.stickBase = this.add.graphics();
    this.stickBase.fillStyle(0x12253c, 0.55);
    this.stickBase.lineStyle(2, 0x7be0ff, 0.35);
    this.stickBase.fillCircle(0, 0, baseRadius);
    this.stickBase.strokeCircle(0, 0, baseRadius);
    this.stickBase.setPosition(baseX, baseY).setScrollFactor(0).setDepth(10).setVisible(false);

    this.stickKnob = this.add.graphics();
    this.stickKnob.fillStyle(0x7be0ff, 0.88);
    this.stickKnob.lineStyle(2, 0xffffff, 0.55);
    this.stickKnob.fillCircle(0, 0, knobRadius);
    this.stickKnob.strokeCircle(0, 0, knobRadius);
    this.stickKnob.setPosition(baseX, baseY).setScrollFactor(0).setDepth(11).setVisible(false);
  }

  private setupInput(): void {
    this.keys = this.input.keyboard!.createCursorKeys();
    this.wasdKeys = {
      W: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      A: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      S: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      D: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.D),
    };

    // Touch input for stick
    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);
    // Alt-tab while holding a key leaves isDown stuck until another key event.
    this.unbindBlurKeys = bindClearKeysOnBlur(
      this.game,
      () => [
        this.keys?.up,
        this.keys?.down,
        this.keys?.left,
        this.keys?.right,
        this.wasdKeys?.W,
        this.wasdKeys?.A,
        this.wasdKeys?.S,
        this.wasdKeys?.D,
      ],
      () => this.releaseStick(),
    );
  }

  private onPointerDown = (pointer: Phaser.Input.Pointer): void => {
    if ((this.running && !this.duelBusy) || this.chase?.stage === 'chase') {
      const { height } = this.scale;
      const baseX = 100;

      if (pointer.x < baseX * 2 && pointer.y > height - baseX * 2) {
        this.stickActive = true;
        this.touchId = pointer.id;
        this.stickBase?.setVisible(true);
        this.stickKnob?.setVisible(true);
      }
    }
  };

  private onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (!this.stickActive || this.touchId !== pointer.id) return;

    const { height } = this.scale;
    const baseX = 100;
    const baseY = height - 100;
    const baseRadius = 66;
    const knobRadius = 29;

    const dx = pointer.x - baseX;
    const dy = pointer.y - baseY;
    const dist = Math.hypot(dx, dy);
    const maxDist = baseRadius - knobRadius;

    let knobX = pointer.x;
    let knobY = pointer.y;

    if (dist > maxDist) {
      const angle = Math.atan2(dy, dx);
      knobX = baseX + Math.cos(angle) * maxDist;
      knobY = baseY + Math.sin(angle) * maxDist;
    }

    this.stickKnob?.setPosition(knobX, knobY);
  };

  private onPointerUp = (pointer: Phaser.Input.Pointer): void => {
    if (this.touchId === pointer.id) {
      this.stickActive = false;
      this.touchId = null;
      this.stickBase?.setVisible(false);
      this.stickKnob?.setVisible(false);
      this.stickKnob?.setPosition(100, this.scale.height - 100);
    }
  };

  private getStickDirection(): { x: number; z: number } {
    if (!this.stickActive) return { x: 0, z: 0 };

    const { height } = this.scale;
    const baseX = 100;
    const baseY = height - 100;

    const knobX = this.stickKnob?.x ?? baseX;
    const knobY = this.stickKnob?.y ?? baseY;

    const dx = knobX - baseX;
    const dy = knobY - baseY;
    const dist = Math.hypot(dx, dy);
    const baseRadius = 66;
    const knobRadius = 29;
    const maxDist = baseRadius - knobRadius;

    if (dist < 5) return { x: 0, z: 0 };

    const angle = Math.atan2(dy, dx);
    const strength = Math.min(dist / maxDist, 1);

    return {
      x: Math.cos(angle) * strength,
      z: Math.sin(angle) * strength,
    };
  }

  private getKeyboardDirection(): { x: number; z: number } {
    let x = 0;
    let z = 0;

    if (this.keys?.up.isDown || this.wasdKeys?.W.isDown) z -= 1;
    if (this.keys?.down.isDown || this.wasdKeys?.S.isDown) z += 1;
    if (this.keys?.left.isDown || this.wasdKeys?.A.isDown) x -= 1;
    if (this.keys?.right.isDown || this.wasdKeys?.D.isDown) x += 1;

    const dist = Math.hypot(x, z);
    if (dist > 0) {
      x /= dist;
      z /= dist;
    }

    return { x, z };
  }

  private getMoveDirection(): { x: number; z: number } {
    const stick = this.getStickDirection();
    const keys = this.getKeyboardDirection();

    // Prefer stick if active, otherwise keys
    if (this.stickActive && (stick.x !== 0 || stick.z !== 0)) {
      return stick;
    }
    return keys;
  }

  private showStartPanel(): void {
    // Chase end "menu" lands here — tear the chase down first or update() keeps
    // rendering it behind the panel.
    this.endChase();
    this.restoreClassicHud();
    this.openPanel({
      pill: t('blob.pill'),
      title: 'Blob Evolution 3D',
      copy: t('blob.startBlurb'),
      chain: blobChain(),
      // The gold line, so what can kill you stands out.
      result: blobHazardNote(),
      note: `${t('blob.note')}\n${t('blob.chooseMap')}`,
      // One key per map, small to large, then Speed Chase on a row of its own.
      // Enter starts the last one chosen.
      buttons: [
        ...MAP_IDS.map((id) => ({
          label: blobMapLabel(id),
          primary: this.lastStart === 'map' && id === this.mapId,
          onClick: () => this.startGame(id),
        })),
        { label: t('blob.chase.button'), newRow: true, primary: this.lastStart === 'chase', onClick: () => this.startChase() },
      ],
    });
  }

  private get map() {
    return MAPS[this.mapId];
  }

  /** Swap the scenery if the wanted map is not the one standing. */
  private useScenery(id: MapId): void {
    if (!this.threeScene || (id === this.sceneryId && this.arena)) return;
    this.arena?.dispose();
    this.sceneryId = id;
    this.arena = buildArena(this.threeScene, MAPS[id]);
  }

  private startGame(mapId: MapId = this.mapId): void {
    this.closePanel();
    this.endChase();
    this.restoreClassicHud();
    this.lastStart = 'map';
    this.mapId = mapId;
    this.useScenery(mapId);
    if (this.threeScene) clearAscension(this.threeScene, this.ascension);
    this.ascension = null;
    this.duelBot = null;
    this.duelBusy = false;
    this.rpsLocked = false;
    ensureAmbientBgm();
    playSfx('ui');
    this.spawnGame();
  }

  /** Take the classic game's blobs off the stage. */
  private clearBlobs(): void {
    if (!this.threeScene) return;
    if (this.playerGroup) {
      this.threeScene.remove(this.playerGroup);
      disposeBlob(this.playerGroup);
    }
    for (const bot of this.bots) {
      this.threeScene.remove(bot.group);
      disposeBlob(bot.group);
    }
    this.playerGroup = null;
    this.player = null;
    this.bots = [];
  }

  /** Speed Chase: the cutscene, then the chase on the night arena. */
  private startChase(): void {
    if (!this.threeScene || !this.threeCamera) return;
    this.closePanel();
    this.endChase();
    this.lastStart = 'chase';

    // Nothing of a classic game stays behind.
    this.running = false;
    this.duelBot = null;
    this.duelBusy = false;
    clearAscension(this.threeScene, this.ascension);
    this.ascension = null;
    this.clearBlobs();
    this.obstacles?.dispose();

    this.useScenery('dark');
    ensureAmbientBgm();
    playSfx('ui');
    this.releaseStick();
    this.chase = new SpeedChase(this.threeScene, this.threeCamera);
    reportPlay('blob-evolution');
    this.chaseHud = new ChaseHud(this, () => {
      if (this.chase && this.chase.time > CHASE_SKIP_AFTER) this.chase.skip();
    });
    this.setHudHints(t('blob.chase.hint'), t('blob.chase.touchHelp'));
  }

  /**
   * Take Speed Chase down, if it is up. Also runs as the scene shuts down, when Phaser has
   * already destroyed the texts, so it must not write to them.
   */
  private endChase(): void {
    if (!this.chase) return;
    this.chaseHud?.destroy();
    this.chaseHud = null;
    this.chase.dispose();
    this.chase = null;
  }

  /** The words and stick as classic play has them, after a chase. */
  private restoreClassicHud(): void {
    this.releaseStick();
    this.setHudHints(blobHudHint(), t('blob.touchHelp'));
    for (const text of [this.hudText, this.hintText, this.touchHelpText]) text?.setVisible(true);
  }

  private setHudHints(hint: string, touchHelp: string): void {
    this.hintText?.setText(hint);
    this.touchHelpText?.setText(touchHelp);
  }

  private releaseStick(): void {
    this.stickActive = false;
    this.touchId = null;
    this.stickBase?.setVisible(false);
    this.stickKnob?.setVisible(false);
    this.stickKnob?.setPosition(100, this.scale.height - 100);
  }

  private spawnGame(): void {
    if (!this.threeScene || !this.threeRenderer) return;

    this.clearBlobs();

    // Create player
    const startStage = PLAYER_START_STAGE;
    this.player = {
      stage: startStage,
      radius: STAGES[startStage].radius,
      speed: STAGES[startStage].speed,
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      tx: 0,
      tz: 0,
      think: 0,
      facing: 0,
      phase: 0,
      alive: true,
      group: makeBlob(startStage),
    };
    this.playerGroup = this.player.group;
    this.threeScene.add(this.playerGroup);

    // New trees and puddles in new places, and no hazards yet.
    this.obstacles?.reset(this.map.half);

    // Create bots: half Purple, half Blue, scattered across the arena
    for (const stage of botStagePlan(this.map.bots)) {
      this.spawnBot(stage);
    }

    this.running = true;
    reportPlay('blob-evolution');
    this.updateHud(true);
  }

  private spawnBot(stage: number): void {
    if (!this.threeScene) return;

    const { x, z } = spawnPoint(Math.random, 5, this.map.half);

    const bot: Bot = {
      stage,
      radius: STAGES[stage].radius,
      speed: STAGES[stage].speed,
      x,
      z,
      vx: 0,
      vz: 0,
      tx: x,
      tz: z,
      think: 0,
      facing: 0,
      phase: Math.random() * Math.PI * 2,
      alive: true,
      group: makeBlob(stage),
    };

    this.threeScene.add(bot.group);
    this.bots.push(bot);
  }

  private distance(a: Bot, b: Bot): number {
    const dx = a.x - b.x;
    const dz = a.z - b.z;
    return Math.hypot(dx, dz);
  }

  private canEat(eaterStage: number, preyStage: number): boolean {
    return canEat(eaterStage, preyStage);
  }

  private playerEat(bot: Bot): void {
    if (!this.player) return;

    this.removeBot(bot);
    playSfx('gather');

    if (this.player.stage < RAINBOW_STAGE) {
      this.evolvePlayer(this.player.stage + 1);
      playSfx('build');
    }

    this.updateHud(true);
    this.checkVictory();
  }

  private evolvePlayer(stage: number): void {
    const player = this.player;
    if (!player || !this.threeScene) return;

    player.stage = stage;
    player.radius = STAGES[stage].radius;
    player.speed = STAGES[stage].speed;

    if (this.playerGroup) {
      this.threeScene.remove(this.playerGroup);
      disposeBlob(this.playerGroup);
    }
    this.playerGroup = makeBlob(stage);
    player.group = this.playerGroup;
    this.threeScene.add(this.playerGroup);
    this.updateHud(true);
  }

  private loseGame(): void {
    this.running = false;
    playSfx('defeat');
    const eaten = blobEaten();
    this.openEndPanel(false, eaten.title, eaten.body);
  }

  /** Caught by a black hole, a tornado or the giant red blob: the same end panel, naming the cause. */
  private loseToHazard(kind: HazardKind): void {
    this.running = false;
    playSfx('defeat');
    const caught = blobHazardLose(kind);
    this.openEndPanel(false, caught.title, caught.body);
  }

  /** The last blob standing ascends: it becomes the Angel and the ascension plays before the win panel. */
  private checkVictory(): void {
    if (!this.running || this.ascension || !this.threeScene) return;
    if (!this.bots.every((b) => !b.alive)) return;

    this.running = false;
    // Nothing deadly is left on stage for the ascension.
    this.obstacles?.clearHazards();
    this.evolvePlayer(ANGEL_STAGE);
    if (this.playerGroup) {
      this.ascension = startAscension(this.threeScene, this.playerGroup, performance.now());
    }
    playSfx('victory');
  }

  private finishAscension(): void {
    if (this.threeScene) clearAscension(this.threeScene, this.ascension);
    this.ascension = null;
    const won = blobWin();
    this.openEndPanel(true, won.title, won.body);
  }

  private openEndPanel(won: boolean, title: string, body: string): void {
    reportResult('blob-evolution', this.mapId, won ? 'wins' : 'losses');
    this.openPanel({
      pill: blobEndPill(won),
      title,
      copy: body,
      buttons: [
        { label: t('blob.playAgain'), onClick: () => this.startGame() },
        { label: t('blob.changeMap'), onClick: () => this.showStartPanel() },
      ],
    });
  }

  private openPanel(spec: GamePanelSpec): void {
    this.closePanel();
    this.panel = new GamePanel(this, spec);
  }

  private closePanel(): void {
    this.panel?.destroy();
    this.panel = null;
  }

  private updatePlayer(dt: number): void {
    if (!this.player || !this.player.alive) return;

    // Velocity eases toward (direction × top speed) and is applied per second,
    // so the blob moves at the same pace at any frame rate. A puddle shortens the ground covered.
    const input = this.getMoveDirection();
    if (input.x !== 0 || input.z !== 0) this.player.facing = Math.atan2(input.x, input.z);
    const slowed = puddleSpeedFactor(this.player.x, this.player.z, this.obstacles?.harmless ?? []);
    stepPlayer(this.player, input.x, input.z, this.player.speed, dt, slowed, this.map.half);
  }

  private updateBots(dt: number): void {
    for (const bot of this.bots) {
      if (!bot.alive) continue;

      // A bot re-decides every quarter to two thirds of a second: hunt the nearest
      // thing it can eat (the player only if it can eat them), otherwise wander.
      bot.think -= dt;
      if (bot.think <= 0) {
        bot.think = BOT_THINK_MIN + Math.random() * BOT_THINK_SPREAD;
        const chase = findChaseTarget(bot, this.player, this.bots, BOT_CHASE_RANGE);
        if (chase) {
          bot.tx = chase.x;
          bot.tz = chase.z;
        } else if (Math.random() < BOT_WANDER_CHANCE) {
          const wander = wanderTarget(bot, Math.random, this.map.half);
          bot.tx = wander.x;
          bot.tz = wander.z;
        }
      }

      let dx = bot.tx - bot.x;
      let dz = bot.tz - bot.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.2) {
        dx /= dist;
        dz /= dist;
      } else {
        dx = 0;
        dz = 0;
      }

      // Every frame, not only when it thinks: run from hazards and go round trees.
      const harmless = this.obstacles?.harmless ?? [];
      steerAroundObstacles(bot, dx, dz, this.obstacles?.hazards ?? [], harmless, this.steer);
      if (this.steer.x !== 0 || this.steer.z !== 0) bot.facing = Math.atan2(this.steer.x, this.steer.z);

      stepBot(bot, this.steer.x, this.steer.z, dt, puddleSpeedFactor(bot.x, bot.z, harmless), this.map.half);
    }
  }

  /**
   * One frame of the deadly obstacles: let their time pass, pull blobs toward black holes and
   * take whoever is touching one. Only called while the game is running.
   */
  private updateHazards(dt: number): void {
    if (!this.obstacles || !this.player) return;

    if (this.obstacles.step(dt, this.player)) playSfx('alert');
    const { hazards } = this.obstacles;
    if (hazards.length === 0) return;

    applySuction(this.player, hazards, dt);
    const killer = deadlyHazardFor(this.player, hazards);
    if (killer) {
      this.loseToHazard(killer.kind);
      return;
    }

    let alive = 0;
    for (let i = 0; i < this.bots.length; i++) if (this.bots[i].alive) alive++;
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (!bot.alive) continue;
      applySuction(bot, hazards, dt);
      if (hazardMayTake(alive) && deadlyHazardFor(bot, hazards)) {
        this.removeBot(bot);
        alive--;
      }
    }
  }

  /** Trees are solid. Runs last, so no pull or shove from another blob can leave one inside. */
  private bounceOffScenery(): void {
    if (!this.obstacles || !this.player) return;
    const { harmless } = this.obstacles;
    bounceOffTrees(this.player, harmless);
    for (let i = 0; i < this.bots.length; i++) {
      if (this.bots[i].alive) bounceOffTrees(this.bots[i], harmless);
    }
  }

  private bounceApart(a: Bot, b: Bot): void {
    let dx = a.x - b.x;
    let dz = a.z - b.z;
    let dist = Math.hypot(dx, dz);
    if (dist < 1e-4) {
      dx = Math.random() - 0.5;
      dz = Math.random() - 0.5;
      dist = Math.hypot(dx, dz) || 1;
    }
    dx /= dist;
    dz /= dist;

    const overlap = (a.radius + b.radius) * 0.78 - dist;
    if (overlap <= 0) return;

    const massA = Math.max(0.2, a.radius * a.radius);
    const massB = Math.max(0.2, b.radius * b.radius);
    const total = massA + massB;

    const pushA = (massB / total) * overlap;
    const pushB = (massA / total) * overlap;

    a.x += dx * pushA;
    a.z += dz * pushA;
    b.x -= dx * pushB;
    b.z -= dz * pushB;

    const bounce = 4.8;
    const kickA = bounce * (massB / total);
    const kickB = bounce * (massA / total);

    a.vx += dx * kickA;
    a.vz += dz * kickA;
    b.vx -= dx * kickB;
    b.vz -= dz * kickB;

    if ('tx' in a) {
      a.tx = a.x + dx * 2.5;
      a.tz = a.z + dz * 2.5;
    }
    if ('tx' in b) {
      b.tx = b.x - dx * 2.5;
      b.tz = b.z - dz * 2.5;
    }

    const limA = this.map.half - a.radius * 0.8;
    const limB = this.map.half - b.radius * 0.8;
    a.x = Phaser.Math.Clamp(a.x, -limA, limA);
    a.z = Phaser.Math.Clamp(a.z, -limA, limA);
    b.x = Phaser.Math.Clamp(b.x, -limB, limB);
    b.z = Phaser.Math.Clamp(b.z, -limB, limB);
  }

  private resolveCollisions(): void {
    if (!this.running || !this.player) return;

    for (const bot of this.bots) {
      if (!bot.alive) continue;

      const d = this.distance(this.player, bot);
      if (d < this.player.radius + bot.radius * 0.78) {
        if (this.player.stage === 4 && bot.stage === 4) {
          this.showRPS(bot);
          return;
        }
        if (this.canEat(this.player.stage, bot.stage)) {
          this.playerEat(bot);
          if (!this.running) return;
        } else if (this.canEat(bot.stage, this.player.stage)) {
          this.loseGame();
          return;
        } else {
          this.bounceApart(this.player, bot);
        }
      }
    }

    // Bot vs bot collisions
    for (let i = 0; i < this.bots.length; i++) {
      const a = this.bots[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.bots.length; j++) {
        const b = this.bots[j];
        if (!b.alive) continue;

        if (this.distance(a, b) < (a.radius + b.radius) * 0.78) {
          if (a.stage === 4 && b.stage === 4) {
            if (Math.random() < 0.5) this.botEat(a, b);
            else this.botEat(b, a);
          } else if (this.canEat(a.stage, b.stage)) {
            this.botEat(a, b);
          } else if (this.canEat(b.stage, a.stage)) {
            this.botEat(b, a);
          } else {
            this.bounceApart(a, b);
          }
        }
      }
    }

    this.checkVictory();
  }

  private botEat(eater: Bot, prey: Bot): void {
    if (!eater.alive || !prey.alive || !this.threeScene) return;

    this.removeBot(prey);
    playSfx('gather');

    if (eater.stage < RAINBOW_STAGE) {
      eater.stage++;
      eater.radius = STAGES[eater.stage].radius;
      eater.speed = STAGES[eater.stage].speed;
      this.threeScene.remove(eater.group);
      disposeBlob(eater.group);
      eater.group = makeBlob(eater.stage);
      this.threeScene.add(eater.group);
      playSfx('build');
    }
  }

  private removeBot(bot: Bot): void {
    if (!bot.alive) return;
    bot.alive = false;
    this.threeScene?.remove(bot.group);
    disposeBlob(bot.group);
  }

  private showRPS(opponent: Bot): void {
    if (this.duelBusy || !this.running) return;
    this.duelBot = opponent;
    this.duelBusy = true;
    this.running = false;
    this.rpsLocked = false;
    playSfx('alert');

    const open = blobRpsOpen();
    this.openPanel({
      pill: open.pill,
      title: open.title,
      copy: open.copy,
      result: '',
      note: t('blob.rpsHint'),
      buttons: RPS_CHOICES.map((choice) => ({
        label: blobChoiceLabel(choice),
        choice: true,
        onClick: () => this.chooseRPS(choice),
      })),
    });
  }

  private chooseRPS(choice: RpsChoice): void {
    const bot = this.duelBot;
    if (!this.duelBusy || !bot || !bot.alive || this.rpsLocked) return;

    const botChoice = RPS_CHOICES[Math.floor(Math.random() * RPS_CHOICES.length)];
    const outcome = rpsOutcome(choice, botChoice);

    if (outcome === 'tie') {
      this.panel?.setResult(blobRpsTie(choice));
      return;
    }

    this.rpsLocked = true;
    if (outcome === 'win') {
      this.panel?.setResult(blobRpsWin(choice, botChoice));
      this.time.delayedCall(900, () => {
        this.removeBot(bot);
        playSfx('gather');
        this.duelBot = null;
        this.duelBusy = false;
        this.closePanel();
        this.running = true;
        this.checkVictory();
      });
      return;
    }

    this.duelBot = null;
    this.duelBusy = false;
    playSfx('defeat');
    reportResult('blob-evolution', this.mapId, 'losses');
    this.openPanel({
      pill: blobEndPill(false),
      title: blobRpsLoseTitle(),
      copy: blobRpsLose(choice, botChoice),
      buttons: [
        { label: t('blob.restart'), onClick: () => this.startGame() },
        { label: t('blob.changeMap'), onClick: () => this.showStartPanel() },
      ],
    });
  }

  private updateHud(force = false): void {
    if (!this.hudText || !this.player) return;

    const now = performance.now();
    if (!force && now - this.lastHud < 100) return;
    this.lastHud = now;

    const remaining = this.bots.filter((b) => b.alive).length;
    const { stage, radius, speed } = this.player;
    this.hudText.setText(blobHudLine(stage, radius, speed, remaining));
    this.hudText.setColor(stage === 4 ? '#ffdb72' : stage === 3 ? '#d8d0c4' : stage === 2 ? '#8df4bc' : '#b8e3ff');
  }

  /** One frame of Speed Chase, from the first moment of its cutscene to its end panel. */
  private updateChase(chase: SpeedChase, dt: number): void {
    if (!this.threeRenderer || !this.threeScene || !this.threeCamera || !this.threeClock) return;

    for (const cue of chase.update(dt, this.getMoveDirection())) {
      const sound = CHASE_SOUNDS[cue];
      if (sound) playSfx(sound);
      if (cue === 'lost' || cue === 'won') this.releaseStick();
      if (cue === 'done') this.openChaseEnd(chase);
    }

    const time = this.threeClock.getElapsedTime();
    chase.render(time, dt);
    const [player] = chase.state.blobs;
    this.arena?.update(player.x, player.z, time);

    const view = chase.view();
    const cutscene = view.stage === 'cutscene';
    for (const text of [this.hudText, this.hintText, this.touchHelpText]) text?.setVisible(!cutscene);
    this.hudText?.setText(blobChaseHud(view.left, view.total, view.freeSpots)).setColor('#ffb4a8');
    this.chaseHud?.update(view, chase.arrows(this.scale.width, this.scale.height), dt);

    this.threeRenderer.render(this.threeScene, this.threeCamera);
  }

  private openChaseEnd(chase: SpeedChase): void {
    const { outcome, blobs } = chase.state;
    if (!outcome) return;
    reportResult('blob-evolution', 'chase', outcome.won ? 'wins' : 'losses');
    const end = blobChaseEnd(outcome.won, outcome.place, blobs.length);
    this.openPanel({
      pill: end.pill,
      title: end.title,
      copy: end.body,
      buttons: [
        { label: t('blob.playAgain'), onClick: () => this.startChase() },
        { label: t('blob.chase.menu'), onClick: () => this.showStartPanel() },
      ],
    });
  }

  update(_time: number, delta: number): void {
    if (!this.threeRenderer || !this.threeScene || !this.threeCamera || !this.threeClock) return;

    const dt = Math.min(delta / 1000, 0.04);
    if (this.chase) {
      this.updateChase(this.chase, dt);
      return;
    }

    // Everything that moves or kills runs only here, so panels, the duel and the ascension freeze it.
    if (this.running && this.player) {
      this.updatePlayer(dt);
      this.updateBots(dt);
      this.updateHazards(dt);
      this.resolveCollisions();
      this.bounceOffScenery();
      this.updateHud();
    }

    this.renderFrame(dt);
  }

  /** Pose every blob, move the camera and draw. Runs every frame, also behind a panel or during the ascension. */
  private renderFrame(dt: number): void {
    if (!this.threeRenderer || !this.threeScene || !this.threeCamera || !this.threeClock) return;
    const time = this.threeClock.getElapsedTime();

    if (this.ascension && this.player && this.playerGroup) {
      const done = updateAscension(this.ascension, this.playerGroup, this.player, this.threeCamera, performance.now(), time);
      this.threeRenderer.render(this.threeScene, this.threeCamera);
      if (done) this.finishAscension();
      return;
    }

    if (this.player && this.playerGroup) {
      poseBlob(this.playerGroup, this.player, time, 0, true);
    }
    for (const bot of this.bots) {
      if (bot.alive) poseBlob(bot.group, bot, time, bot.phase, false);
    }
    if (this.player) {
      followCamera(this.threeCamera, this.player.x, this.player.z, dt, this.arena?.lookAhead);
    }
    this.arena?.update(this.player?.x ?? 0, this.player?.z ?? 0, time);
    this.obstacles?.render(time);

    this.threeRenderer.render(this.threeScene, this.threeCamera);
  }

  private onResize = (): void => {
    if (!this.threeRenderer || !this.threeCamera) return;

    const { width, height } = this.scale;

    this.threeCamera.aspect = width / height;
    this.threeCamera.updateProjectionMatrix();
    this.threeRenderer.setSize(width, height);

    this.layoutHud();

    // Update touch stick position
    if (this.stickBase && this.stickKnob) {
      const baseX = 100;
      const baseY = height - 100;
      this.stickBase.setPosition(baseX, baseY);
      this.stickKnob.setPosition(baseX, baseY);
    }
  };

  private onShutdown = (): void => {
    this.scale.off('resize', this.onResize, this);
    this.unbindBlurKeys?.();
    this.unbindBlurKeys = null;
    this.input.off('pointerdown', this.onPointerDown, this);
    this.input.off('pointermove', this.onPointerMove, this);
    this.input.off('pointerup', this.onPointerUp, this);
    this.input.off('pointerupoutside', this.onPointerUp, this);

    this.closePanel();
    this.endChase();

    // Phaser reuses this object next time, so end the game here: left running, it would play on
    // behind the next start panel, where a hazard could end it.
    this.running = false;
    this.player = null;
    this.playerGroup = null;
    this.bots = [];
    this.duelBot = null;
    this.duelBusy = false;

    // Dispose Three.js resources
    this.obstacles?.dispose();
    this.obstacles = null;
    this.arena?.dispose();
    this.arena = null;
    if (this.threeScene) {
      clearAscension(this.threeScene, this.ascension);
      // The blobs left in the scene are freed here too.
      for (const child of [...this.threeScene.children]) disposeBlob(child);
    }
    this.ascension = null;
    disposeBlobArt();
    this.threeRenderer?.dispose();
    this.threeRenderer = null;
    this.threeScene = null;
    this.threeCamera = null;
    this.threeClock = null;

    // Remove Three.js canvas from DOM
    if (this.threeCanvas && this.threeCanvas.parentNode) {
      this.threeCanvas.parentNode.removeChild(this.threeCanvas);
    }
    this.threeCanvas = null;
  };
}