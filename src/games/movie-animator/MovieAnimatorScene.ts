/**
 * Movie Animator — Phaser studio. Pick 2D stickmen or 3D body-type characters, build a short
 * movie with scenes and objects, preview it, then post it or keep it private. The stage is a
 * painted film frame (movieStageArt.ts) and every control lives in the dock (movieHud.ts).
 *
 * Called by: src/games/movie-animator/index.ts (registry), src/main.ts
 */
import Phaser from 'phaser';
import { t } from '../../i18n';
import { GamePanel, createBackPill, type GamePanelSpec } from '../../presentation/ui/gamePanel';
import { reportPlay } from '../../scoreboard/scoreboard';
import {
  drawActors2d,
  drawSpeechMarks,
  hitTestActors,
  stageToNorm,
  type SpeechMark,
  type StageRect,
} from './movieArt';
import { downloadMovieJson, downloadMovieVideo, shareMovie } from './movieExport';
import { MovieHud, type HudState } from './movieHud';
import { type DockTab, type TransportKey } from './movieLayout';
import {
  SPEECH_MUTE,
  actorKeyframeCount,
  addActor,
  canFinish,
  defaultTitle,
  emptyMovie,
  isPoseId,
  isSpeechId,
  removeActor,
  sampleActor,
  sampleMovie,
  setActorAt,
  setActorPose,
  setActorSpeech,
  setDuration,
  setScene,
  setTitle,
  setVisibility,
  type Movie,
  type MovieMode,
  type PoseId,
  type SceneId,
  type SpeechId,
} from './movieRules';
import { paintBackdrop } from './movieStageArt';
import {
  keepPrivate,
  loadLibrary,
  postMovie,
  privateOnly,
  saveLibrary,
  type MovieLibrary,
} from './movieStore';
import { HUB_FONT } from '../../presentation/ui/hubCardArt';
import { dropSizedTextures, dropTextures, panelTexture } from './movieTextures';
import { createMovieWorld3d, type MovieWorld3d } from './movieWorld3d';

const PAGE = 0x0a1628;
/** How long a one-off message holds the advice line. */
const FLASH_MS = 2400;

type Phase = 'start' | 'studio' | 'finish' | 'done' | 'gallery';

/** What a tap on the stage does: place this, or nothing while only poses are being set. */
type Brush = { kind: 'character' | 'object'; variant: string } | null;

type SpeechBrush = SpeechId | typeof SPEECH_MUTE;

export class MovieAnimatorScene extends Phaser.Scene {
  private phase: Phase = 'start';
  private movie: Movie = emptyMovie('2d');
  private library: MovieLibrary = loadLibrary();
  private tab: DockTab = 'cast';
  private brush: Brush = null;
  private pose: PoseId = 'walk';
  private speech: SpeechBrush = 'hi';
  private erasing = false;
  private selectedId: string | null = null;
  private playhead = 0;
  private playing = false;
  private dragging = false;
  /** The finger or mouse that owns the drag or scrub in progress; every other pointer is ignored. */
  private gesture: Phaser.Input.Pointer | null = null;
  private reported = false;
  private exporting = false;
  private flashLeft = 0;
  /** Bumped on every start and shutdown, so an export that finishes late can tell it is stale. */
  private run = 0;
  /** The window size the dock was last built for; a new size means the old textures are dead weight. */
  private builtFor = '';

  private panel: GamePanel | null = null;
  private backdrop: Phaser.GameObjects.Image | null = null;
  private frameGfx: Phaser.GameObjects.Graphics | null = null;
  private actorGfx: Phaser.GameObjects.Graphics | null = null;
  private speechLabels = new Map<string, Phaser.GameObjects.Text>();
  private hud: MovieHud | null = null;
  private stage: StageRect = { x: 40, y: 56, w: 720, h: 360 };
  private world3d: MovieWorld3d | null = null;
  private scene3d: SceneId | null = null;

  constructor() {
    super('MovieAnimator');
  }

  create(): void {
    this.phase = 'start';
    this.movie = emptyMovie('2d');
    this.library = loadLibrary();
    this.tab = 'cast';
    this.brush = null;
    this.pose = 'walk';
    this.speech = 'hi';
    this.erasing = false;
    this.selectedId = null;
    this.playhead = 0;
    this.playing = false;
    this.dragging = false;
    this.gesture = null;
    this.reported = false;
    this.flashLeft = 0;
    this.builtFor = '';
    this.exporting = false;
    this.run += 1;

    this.cameras.main.setBackgroundColor(PAGE);
    this.backdrop = this.add.image(0, 0, '__WHITE').setOrigin(0).setDepth(1).setVisible(false);
    this.frameGfx = this.add.graphics().setDepth(2);
    this.actorGfx = this.add.graphics().setDepth(3);
    this.clearSpeechLabels();
    this.hud = new MovieHud(this, {
      onTab: (tab) => this.pickTab(tab),
      onCell: (tab, id) => this.pickCell(tab, id),
      onTransport: (key) => this.pressTransport(key),
      onScrub: (fraction, done) => this.scrub(fraction, done),
    });

    // Phaser hands the pointer to the click. A drag or scrub that happens to end over the pill must
    // not throw the movie away.
    createBackPill(this, `← ${t('hub.title')}`, (pointer?: Phaser.Input.Pointer) => {
      if (pointer && pointer === this.gesture) return;
      this.leave();
    });

    this.input.on('pointerdown', this.onDown, this);
    this.input.on('pointermove', this.onMove, this);
    this.input.on('pointerup', this.onUp, this);
    this.input.on('pointerupoutside', this.onUp, this);
    this.scale.on('resize', this.onResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);

    this.showStart();
  }

  update(_t: number, delta: number): void {
    if (this.phase !== 'studio') return;
    if (this.playing) {
      this.playhead += delta / 1000;
      if (this.playhead >= this.movie.duration) {
        this.playhead = this.movie.duration;
        this.playing = false;
      }
    }
    // Idle studio: nothing moved since the last draw, so skip the sample + render (3D is a full
    // WebGL pass). Every edit and drag calls redrawStage itself.
    if (this.playing || this.playhead !== this.drawnPlayhead || this.selectedId !== this.drawnSelected) {
      this.redrawStage();
    }
    this.hud?.update(this.hudState());
    this.flashLeft = Math.max(0, this.flashLeft - delta);
    if (this.flashLeft === 0) this.hud?.setTip(this.tipCopy());
  }

  /** A short message that holds the advice line for a moment before the hint returns. */
  private flash(message: string): void {
    this.flashLeft = FLASH_MS;
    this.hud?.setTip(message);
  }

  private leave(): void {
    this.teardown3d();
    this.scene.start('GamePicker');
  }

  private onShutdown(): void {
    this.run += 1;
    this.gesture = null;
    this.teardown3d();
    this.clearSpeechLabels();
    this.hud?.destroy();
    this.hud = null;
    this.panel?.destroy();
    this.panel = null;
    dropTextures(this);
    this.input.off('pointerdown', this.onDown, this);
    this.input.off('pointermove', this.onMove, this);
    this.input.off('pointerup', this.onUp, this);
    this.input.off('pointerupoutside', this.onUp, this);
    this.scale.off('resize', this.onResize, this);
  }

  private onResize(): void {
    if (this.phase !== 'studio') return;
    this.buildStudio();
  }

  // ---------------------------------------------------------------- panels

  private openPanel(spec: GamePanelSpec): void {
    this.panel?.destroy();
    this.panel = new GamePanel(this, spec);
  }

  private closePanel(): void {
    this.panel?.destroy();
    this.panel = null;
  }

  private showStart(): void {
    this.phase = 'start';
    this.playing = false;
    this.hideStudioChrome();
    this.teardown3d();
    this.cameras.main.setBackgroundColor(PAGE);
    this.openPanel({
      pill: t('movie.pill'),
      title: t('movie.title'),
      copy: t('movie.copy'),
      note: t('movie.howto'),
      buttons: [
        { label: t('movie.mode.2d'), onClick: () => this.beginStudio('2d'), primary: true },
        { label: t('movie.mode.3d'), onClick: () => this.beginStudio('3d') },
        { label: t('movie.gallery'), onClick: () => this.showGallery(), newRow: true },
      ],
    });
  }

  private beginStudio(wanted: MovieMode): void {
    this.closePanel();
    // No WebGL (blocked or unsupported): a 2D movie beats a blank screen.
    const mode: MovieMode = wanted === '3d' && !this.ensure3d('park') ? '2d' : wanted;
    this.movie = emptyMovie(mode, 'park');
    this.tab = 'cast';
    this.brush = { kind: 'character', variant: mode === '2d' ? 'ink' : 'normal' };
    this.pose = 'walk';
    this.speech = 'hi';
    this.erasing = false;
    this.selectedId = null;
    this.playhead = 0;
    this.playing = false;
    this.phase = 'studio';
    if (!this.reported) {
      reportPlay('movie-animator');
      this.reported = true;
    }
    if (mode === '2d') this.teardown3d();
    // A transparent camera in 3D so the Three.js canvas behind shows through.
    this.cameras.main.setBackgroundColor(mode === '3d' ? 'rgba(0,0,0,0)' : PAGE);
    this.buildStudio();
  }

  private showFinish(): void {
    if (!canFinish(this.movie)) {
      this.flash(t('movie.tip.needCast'));
      return;
    }
    this.playing = false;
    this.phase = 'finish';
    this.hideStudioChrome();
    this.teardown3d();
    this.cameras.main.setBackgroundColor(PAGE);
    this.openPanel({
      pill: t('movie.finish.pill'),
      title: t('movie.finish.title'),
      copy: t('movie.finish.copy', { title: defaultTitle(this.movie) }),
      note: t('movie.finish.note'),
      buttons: [
        { label: t('movie.post'), onClick: () => this.finishAs('posted'), primary: true },
        { label: t('movie.keep'), onClick: () => this.finishAs('private') },
        {
          label: t('movie.backStudio'),
          onClick: () => {
            this.closePanel();
            this.phase = 'studio';
            if (this.movie.mode === '3d') this.ensure3d();
            this.buildStudio();
          },
          newRow: true,
        },
      ],
    });
  }

  private finishAs(visibility: 'posted' | 'private'): void {
    if (!canFinish(this.movie)) return;
    const titled = setTitle(this.movie, defaultTitle(this.movie));
    const saved = setVisibility(titled, visibility);
    const next =
      visibility === 'posted' ? postMovie(this.library, saved) : keepPrivate(this.library, saved);
    if (!saveLibrary(next)) {
      this.openPanel({
        pill: t('movie.saveFailed.pill'),
        title: t('movie.saveFailed.title'),
        copy: t('movie.saveFailed.copy'),
        note: t('movie.saveFailed.note'),
        buttons: [
          { label: t('movie.backStudio'), onClick: () => this.showFinish(), primary: true },
          { label: t('movie.new'), onClick: () => this.showStart() },
        ],
      });
      return;
    }
    this.library = next;
    this.movie = saved;
    this.phase = 'done';
    this.showDone(visibility === 'posted');
  }

  private showDone(posted: boolean, note?: string): void {
    this.openPanel({
      pill: posted ? t('movie.posted.pill') : t('movie.kept.pill'),
      title: posted ? t('movie.posted.title') : t('movie.kept.title'),
      copy: posted
        ? t('movie.posted.copy', { title: defaultTitle(this.movie) })
        : t('movie.kept.copy', { title: defaultTitle(this.movie) }),
      note: note ?? t('movie.done.note'),
      buttons: [
        { label: t('movie.export.video'), onClick: () => void this.exportVideo() },
        { label: t('movie.export.json'), onClick: () => this.exportJson() },
        { label: t('movie.export.share'), onClick: () => void this.exportShare(), newRow: true },
        { label: t('movie.new'), onClick: () => this.showStart(), primary: true, newRow: true },
        { label: t('movie.gallery'), onClick: () => this.showGallery() },
      ],
    });
  }

  private exportJson(): void {
    downloadMovieJson(this.movie);
    this.showDone(this.movie.visibility === 'posted', t('movie.export.jsonDone'));
  }

  /** False once the player has left the finished-movie screen, or the scene itself. */
  private stillOnDone(run: number): boolean {
    return run === this.run && this.phase === 'done';
  }

  private async exportShare(): Promise<void> {
    if (this.exporting) return;
    this.exporting = true;
    const run = this.run;
    try {
      const result = await shareMovie(this.movie);
      // The share sheet can stay open while the player moves on; do not draw over their new screen.
      if (!this.stillOnDone(run)) return;
      const note =
        result === 'shared'
          ? t('movie.export.shareDone')
          : result === 'copied'
            ? t('movie.export.copyDone')
            : t('movie.export.jsonDone');
      this.showDone(this.movie.visibility === 'posted', note);
    } finally {
      if (run === this.run) this.exporting = false;
    }
  }

  private async exportVideo(): Promise<void> {
    if (this.exporting) return;
    this.exporting = true;
    const run = this.run;
    this.openPanel({
      pill: t('movie.export.pill'),
      title: t('movie.export.recording'),
      copy: t('movie.export.recordingCopy'),
      note: t('movie.export.recordingNote'),
      buttons: [],
    });
    try {
      let ok = false;
      try {
        ok = await downloadMovieVideo(this.movie, this.speechLabelFor);
      } catch {
        // A refused recorder or download must not leave the recording panel (it has no keys) up forever.
        ok = false;
      }
      if (!this.stillOnDone(run)) return;
      this.showDone(
        this.movie.visibility === 'posted',
        ok ? t('movie.export.videoDone') : t('movie.export.videoFail'),
      );
    } finally {
      if (run === this.run) this.exporting = false;
    }
  }

  private showGallery(): void {
    this.phase = 'gallery';
    this.playing = false;
    this.hideStudioChrome();
    this.teardown3d();
    this.cameras.main.setBackgroundColor(PAGE);
    const posted = this.library.postedMovies;
    const priv = privateOnly(this.library);
    const lines: string[] = [];
    if (posted.length === 0 && priv.length === 0) {
      lines.push(t('movie.gallery.empty'));
    } else {
      if (posted.length) {
        lines.push(t('movie.gallery.postedHeader'));
        for (const m of posted.slice(0, 5)) lines.push(`· ${defaultTitle(m)} (${m.mode.toUpperCase()})`);
      }
      if (priv.length) {
        lines.push(t('movie.gallery.privateHeader'));
        for (const m of priv.slice(0, 5)) lines.push(`· ${defaultTitle(m)} (${m.mode.toUpperCase()})`);
      }
    }
    this.openPanel({
      pill: t('movie.gallery.pill'),
      title: t('movie.gallery.title'),
      copy: lines.join('\n'),
      note: t('movie.gallery.note'),
      buttons: [{ label: t('movie.new'), onClick: () => this.showStart(), primary: true }],
    });
  }

  // ---------------------------------------------------------------- studio chrome

  /** Lays the dock out for the open tab and rebuilds every control. */
  private buildStudio(): void {
    const hud = this.hud;
    if (!hud || this.phase !== 'studio') return;
    const size = `${this.scale.width}x${this.scale.height}`;
    if (size !== this.builtFor) {
      // A new window size paints a whole new set of dock and backdrop textures; free the old set
      // first (the HUD below destroys its pictures and builds afresh, and the stage re-sets its own).
      dropSizedTextures(this);
      this.builtFor = size;
    }
    const layout = hud.layoutFor(this.scale.width, this.scale.height, this.tab, this.movie.mode);
    this.stage = layout.stage;
    this.frame3d();
    hud.build(layout, this.hudState());
    hud.setVisible(true);
    hud.setTip(this.tipCopy());
    this.backdrop?.setVisible(this.movie.mode === '2d');
    this.frameGfx?.setVisible(true);
    this.actorGfx?.setVisible(true);
    this.redrawStage();
  }

  private hideStudioChrome(): void {
    this.hud?.setVisible(false);
    this.backdrop?.setVisible(false);
    this.frameGfx?.clear().setVisible(false);
    this.actorGfx?.clear().setVisible(false);
    this.clearSpeechLabels();
  }

  private hudState(): HudState {
    return {
      movie: this.movie,
      tab: this.tab,
      activeCell: this.activeCell(),
      playing: this.playing,
      playhead: this.playhead,
      canFinish: canFinish(this.movie),
      keyframes: actorKeyframeCount(this.movie, this.selectedId),
      hasSelection: this.selectedId !== null,
      erasing: this.erasing,
    };
  }

  /** Which cell of the open tab is switched on. */
  private activeCell(): string | null {
    switch (this.tab) {
      case 'scene':
        return this.movie.scene;
      case 'cast':
        return this.brush?.kind === 'character' ? this.brush.variant : null;
      case 'prop':
        return this.brush?.kind === 'object' ? this.brush.variant : null;
      case 'pose':
        return this.pose;
      case 'say':
        return this.speech;
      case 'length':
        return String(this.movie.duration);
    }
  }

  private pickTab(tab: DockTab): void {
    if (this.tab === tab) return;
    this.tab = tab;
    // A tab switch re-lays the dock, because each tab holds a different number of cells.
    this.buildStudio();
    this.hud?.setTip(this.tipCopy());
  }

  private pickCell(tab: DockTab, id: string): void {
    switch (tab) {
      case 'scene':
        this.movie = setScene(this.movie, id as SceneId);
        this.world3d?.setBackdrop(this.movie.scene);
        break;
      case 'cast':
        this.brush = { kind: 'character', variant: id };
        this.erasing = false;
        break;
      case 'prop':
        this.brush = { kind: 'object', variant: id };
        this.erasing = false;
        break;
      case 'pose': {
        if (!isPoseId(id)) break;
        this.pose = id;
        this.erasing = false;
        if (this.selectedId) {
          this.pausePlayback();
          this.movie = setActorPose(this.movie, this.selectedId, this.playhead, id);
        }
        break;
      }
      case 'say': {
        if (id !== SPEECH_MUTE && !isSpeechId(id)) break;
        this.speech = id;
        this.erasing = false;
        if (this.selectedId) {
          const actor = this.movie.actors.find((a) => a.id === this.selectedId);
          if (actor?.kind === 'character') {
            this.pausePlayback();
            this.movie = setActorSpeech(this.movie, this.selectedId, this.playhead, id);
            this.flash(
              id === SPEECH_MUTE
                ? t('movie.tip.speechMuted')
                : t('movie.tip.speechSet', { line: t(`movie.say.${id}`) }),
            );
          } else {
            this.flash(t('movie.tip.needCharacter'));
          }
        }
        break;
      }
      case 'length': {
        const seconds = Number(id);
        const was = this.movie.duration;
        this.movie = setDuration(this.movie, seconds);
        if (this.playhead > this.movie.duration) this.playhead = this.movie.duration;
        if (was !== this.movie.duration) this.playing = false;
        break;
      }
    }
    this.hud?.setTip(this.tipCopy());
    this.redrawStage();
  }

  private pressTransport(key: TransportKey): void {
    switch (key) {
      case 'play':
        if (this.playing) this.playing = false;
        else {
          if (this.playhead >= this.movie.duration - 0.05) this.playhead = 0;
          this.playing = true;
        }
        break;
      case 'rewind':
        this.playhead = 0;
        this.playing = false;
        break;
      case 'key':
        this.addKeyframeHere();
        break;
      case 'erase':
        this.erasing = !this.erasing;
        if (this.erasing) this.brush = null;
        this.hud?.setTip(this.tipCopy());
        break;
      case 'finish':
        this.showFinish();
        break;
    }
    this.redrawStage();
  }

  private scrub(fraction: number, done: boolean): void {
    if (done) return;
    this.playhead = fraction * this.movie.duration;
    this.playing = false;
    this.redrawStage();
  }

  private addKeyframeHere(): void {
    if (!this.selectedId) {
      this.flash(t('movie.tip.needSelect'));
      return;
    }
    this.pausePlayback();
    const actor = this.movie.actors.find((a) => a.id === this.selectedId);
    if (!actor) return;
    const at = sampleActor(actor, this.playhead);
    this.movie = setActorAt(this.movie, this.selectedId, this.playhead, at.x, at.y, at.pose);
    this.flash(t('movie.tip.keyframeAdded', { n: actorKeyframeCount(this.movie, this.selectedId) }));
  }

  private tipCopy(): string {
    if (this.erasing) return t('movie.tip.erase');
    if (!canFinish(this.movie)) return t('movie.tip.needCast');
    if (this.tab === 'pose') return t('movie.tip.pose');
    if (this.tab === 'say') return t('movie.tip.say');
    if (this.selectedId) return t('movie.tip.drag');
    if (this.brush?.kind === 'character') return t('movie.tip.placeChar');
    if (this.brush?.kind === 'object') return t('movie.tip.placeObj');
    return t('movie.tip.idle');
  }

  private hitActorAt(sx: number, sy: number): string | null {
    if (this.movie.mode === '3d' && this.world3d) {
      const norm = stageToNorm(this.stage, sx, sy);
      return this.world3d.pickAt(norm.x, norm.y);
    }
    return hitTestActors(this.stage, sampleMovie(this.movie, this.playhead), sx, sy);
  }

  // ---------------------------------------------------------------- drawing / 3d

  /** Opens the Three.js view; false when the browser cannot give a WebGL context. */
  private ensure3d(sceneId: SceneId = this.movie.scene): boolean {
    if (this.world3d) return true;
    const parent = this.game.canvas.parentElement ?? document.body;
    try {
      this.world3d = createMovieWorld3d(parent);
    } catch {
      this.world3d = null;
      return false;
    }
    this.frame3d();
    this.world3d.setBackdrop(sceneId);
    this.scene3d = sceneId;
    return true;
  }

  /** Keeps the 3D canvas sitting exactly inside the film frame the HUD left for it. */
  private frame3d(): void {
    const world = this.world3d;
    if (!world) return;
    const canvas = this.game.canvas;
    world.setViewport({
      x: canvas.offsetLeft + this.stage.x,
      y: canvas.offsetTop + this.stage.y,
      w: this.stage.w,
      h: this.stage.h,
    });
  }

  private teardown3d(): void {
    this.world3d?.dispose();
    this.world3d = null;
    this.scene3d = null;
  }

  private speechLabelFor = (id: string): string | null => {
    if (!isSpeechId(id)) return null;
    return t(`movie.say.${id}`);
  };

  private syncSpeechLabels(marks: readonly SpeechMark[]): void {
    const seen = new Set<string>();
    for (const mark of marks) {
      seen.add(mark.id);
      let label = this.speechLabels.get(mark.id);
      if (!label) {
        label = this.add
          .text(mark.x, mark.y, mark.text, {
            fontFamily: HUB_FONT,
            fontSize: `${Math.max(10, Math.round(13 * mark.scale))}px`,
            fontStyle: '800',
            color: '#132033',
          })
          .setOrigin(0.5)
          .setDepth(4);
        this.speechLabels.set(mark.id, label);
      }
      label
        .setText(mark.text)
        .setFontSize(Math.max(10, Math.round(13 * mark.scale)))
        .setPosition(mark.x, mark.y)
        .setVisible(true);
    }
    const cast = new Set(this.movie.actors.map((a) => a.id));
    for (const [id, label] of this.speechLabels) {
      if (seen.has(id)) continue;
      if (cast.has(id)) {
        label.setVisible(false);
      } else {
        // An erased actor never speaks again; its label (and the canvas under it) can go.
        label.destroy();
        this.speechLabels.delete(id);
      }
    }
  }

  private clearSpeechLabels(): void {
    for (const label of this.speechLabels.values()) label.destroy();
    this.speechLabels.clear();
  }

  private drawnPlayhead = -1;
  private drawnSelected: unknown = undefined;

  private redrawStage(): void {
    if (this.phase !== 'studio' || !this.actorGfx || !this.frameGfx) return;
    this.drawnPlayhead = this.playhead;
    this.drawnSelected = this.selectedId;
    const samples = sampleMovie(this.movie, this.playhead);
    const { x, y, w, h } = this.stage;

    this.frameGfx.clear();
    if (this.movie.mode === '3d' && this.world3d) {
      this.backdrop?.setVisible(false);
      this.actorGfx.clear();
      this.frameGfx.lineStyle(2, 0x9fd3ff, 0.3);
      this.frameGfx.strokeRoundedRect(x, y, w, h, 16);
      if (this.scene3d !== this.movie.scene) {
        this.world3d.setBackdrop(this.movie.scene);
        this.scene3d = this.movie.scene;
      }
      this.world3d.syncActors(samples, this.selectedId);
      this.world3d.render();
      // Bubbles ride the Phaser layer so they sit above the Three.js cast.
      this.syncSpeechLabels(drawSpeechMarks(this.actorGfx, this.stage, samples, this.speechLabelFor));
      return;
    }

    const key = panelTexture(this, `bg-${this.movie.scene}`, w, h, (ctx, pw, ph) =>
      paintBackdrop(ctx, pw, ph, this.movie.scene),
    );
    this.backdrop?.setTexture(key).setPosition(x, y).setDisplaySize(w, h).setVisible(true);
    this.actorGfx.clear();
    this.syncSpeechLabels(
      drawActors2d(this.actorGfx, this.stage, samples, this.selectedId, this.movie.scene, this.speechLabelFor),
    );
  }

  // ---------------------------------------------------------------- pointer

  private onDown(pointer: Phaser.Input.Pointer): void {
    if (this.phase !== 'studio' || this.panel) return;
    // A second finger must not hijack a drag or scrub that is already going; a gesture whose
    // release was lost (the pointer is no longer down) is stale and gives way.
    if (this.gesture) {
      if (this.gesture !== pointer && this.gesture.isDown) return;
      this.onUp();
    }
    const { x, y } = pointer;
    if (this.hud?.pressTrack(x, y)) {
      this.gesture = pointer;
      return;
    }
    // The dock takes its own taps through its buttons.
    if (this.hud?.coversPoint(x, y)) return;
    if (x < this.stage.x || y < this.stage.y || x > this.stage.x + this.stage.w || y > this.stage.y + this.stage.h) {
      return;
    }

    const hit = this.hitActorAt(x, y);

    if (this.erasing) {
      if (hit) {
        this.movie = removeActor(this.movie, hit);
        if (this.selectedId === hit) this.selectedId = null;
        this.redrawStage();
      }
      return;
    }

    if (hit) {
      this.beginDrag(hit, pointer);
      // Working in the pose or say tab, a tap also strikes the chosen action.
      if (this.tab === 'pose') this.movie = setActorPose(this.movie, hit, this.playhead, this.pose);
      if (this.tab === 'say') {
        const actor = this.movie.actors.find((a) => a.id === hit);
        if (actor?.kind === 'character') {
          this.movie = setActorSpeech(this.movie, hit, this.playhead, this.speech);
        }
      }
      this.hud?.setTip(this.tipCopy());
      this.redrawStage();
      return;
    }

    if (this.brush) {
      const norm = stageToNorm(this.stage, x, y);
      const next = addActor(this.movie, this.brush.kind, this.brush.variant, norm.x, norm.y);
      if (next) {
        this.movie = next;
        this.selectedId = next.actors[next.actors.length - 1]!.id;
      } else {
        this.flash(t('movie.tip.castFull'));
      }
      this.redrawStage();
      return;
    }

    this.selectedId = null;
    this.hud?.setTip(this.tipCopy());
    this.redrawStage();
  }

  /** Pause preview so edits land on one frozen playhead, not a moving timeline. */
  private pausePlayback(): void {
    this.playing = false;
  }

  private beginDrag(actorId: string, pointer: Phaser.Input.Pointer): void {
    this.pausePlayback();
    this.selectedId = actorId;
    this.dragging = true;
    this.gesture = pointer;
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    if (this.phase !== 'studio') return;
    if (this.gesture && !this.gesture.isDown) this.onUp(); // its release was lost: let go
    if (this.gesture && pointer !== this.gesture) return;
    if (this.hud?.dragTrack(pointer.x)) return;
    if (!this.dragging || !this.selectedId) return;
    const norm = stageToNorm(this.stage, pointer.x, pointer.y);
    this.movie = setActorAt(this.movie, this.selectedId, this.playhead, norm.x, norm.y);
    this.redrawStage();
  }

  private onUp(pointer?: Phaser.Input.Pointer): void {
    // Only the finger that started the drag or scrub can end it.
    if (this.gesture && pointer && pointer !== this.gesture) return;
    this.gesture = null;
    this.dragging = false;
    this.hud?.releaseTrack();
  }
}
