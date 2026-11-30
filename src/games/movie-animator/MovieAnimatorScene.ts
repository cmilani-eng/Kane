/**
 * Movie Animator — Phaser studio. Pick 2D stickmen or 3D body-type characters, build a short
 * movie with scenes and objects, preview it, then post it or keep it private.
 *
 * Called by: src/games/movie-animator/index.ts (registry), src/main.ts
 */
import Phaser from 'phaser';
import { t } from '../../i18n';
import { GamePanel, createBackPill, type GamePanelSpec } from '../../presentation/ui/gamePanel';
import { HUB_FONT, HUB_INK, HUB_MUTED, HUB_PILL } from '../../presentation/ui/hubCardArt';
import { reportPlay } from '../../scoreboard/scoreboard';
import {
  drawActors2d,
  drawSceneBackdrop,
  hitTestActors,
  stageToNorm,
  type StageRect,
} from './movieArt';
import {
  downloadMovieJson,
  downloadMovieVideo,
  shareMovie,
} from './movieExport';
import {
  BODY_TYPES,
  MOVIE_DURATIONS,
  OBJECT_KINDS,
  POSES,
  SCENE_IDS,
  STICK_COLORS,
  actorKeyframeCount,
  addActor,
  canFinish,
  defaultTitle,
  emptyMovie,
  movieKeyframeTimes,
  removeActor,
  sampleActor,
  sampleMovie,
  setActorAt,
  setActorPose,
  setDuration,
  setScene,
  setTitle,
  setVisibility,
  type Movie,
  type MovieMode,
  type ObjectKind,
  type PoseId,
  type SceneId,
} from './movieRules';
import {
  keepPrivate,
  loadLibrary,
  postMovie,
  privateOnly,
  saveLibrary,
  type MovieLibrary,
} from './movieStore';
import { createMovieWorld3d, type MovieWorld3d } from './movieWorld3d';

const PAGE = 0x0a1628;

type Phase = 'start' | 'studio' | 'finish' | 'done' | 'gallery';
type Tool =
  | { kind: 'none' }
  | { kind: 'character'; variant: string }
  | { kind: 'object'; variant: ObjectKind }
  | { kind: 'scene'; scene: SceneId }
  | { kind: 'pose'; pose: PoseId }
  | { kind: 'erase' };

type HudCategory = 'scene' | 'duration' | 'cast' | 'object' | 'pose' | 'edit' | 'transport';

/** Face / edge / active fill + label colors so each HUD row reads as its own tool group. */
const HUD_CAT: Record<
  HudCategory,
  { face: number; edge: number; active: number; text: string; activeText: string }
> = {
  scene: { face: 0x1a3a48, edge: 0x4eb8c9, active: 0x6ad4e4, text: '#c8eef4', activeText: HUB_INK },
  duration: { face: 0x3a3020, edge: 0xc9a04e, active: 0xffd23f, text: '#ffe9b0', activeText: HUB_INK },
  cast: { face: 0x3a2428, edge: 0xe07a7a, active: 0xff8e8e, text: '#ffd0d0', activeText: HUB_INK },
  object: { face: 0x1f3a28, edge: 0x4ec97a, active: 0x6be09a, text: '#c8f0d8', activeText: HUB_INK },
  pose: { face: 0x2a3048, edge: 0x8aa0d0, active: 0xa8c0f0, text: '#d8e4ff', activeText: HUB_INK },
  edit: { face: 0x3a2820, edge: 0xd99a4e, active: 0xffb060, text: '#ffe0c0', activeText: HUB_INK },
  transport: { face: 0x143048, edge: 0x7be0ff, active: 0x7be0ff, text: '#c8f0ff', activeText: HUB_INK },
};

interface HudBtn {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  onClick: () => void;
  category: HudCategory;
  active?: boolean;
  /** Greyed out and non-interactive. */
  disabled?: boolean;
}

export class MovieAnimatorScene extends Phaser.Scene {
  private phase: Phase = 'start';
  private movie: Movie = emptyMovie('2d');
  private library: MovieLibrary = loadLibrary();
  private tool: Tool = { kind: 'none' };
  private selectedId: string | null = null;
  private playhead = 0;
  private playing = false;
  private dragging = false;
  private scrubbing = false;
  private reported = false;
  private exporting = false;

  private panel: GamePanel | null = null;
  private stageGfx: Phaser.GameObjects.Graphics | null = null;
  private actorGfx: Phaser.GameObjects.Graphics | null = null;
  private hudGfx: Phaser.GameObjects.Graphics | null = null;
  private scrubGfx: Phaser.GameObjects.Graphics | null = null;
  private hudLabels: Phaser.GameObjects.Text[] = [];
  private hudBtns: HudBtn[] = [];
  private timelineHit: { x: number; y: number; w: number; h: number } | null = null;
  private stage: StageRect = { x: 40, y: 70, w: 720, h: 360 };
  private world3d: MovieWorld3d | null = null;
  private tipText: Phaser.GameObjects.Text | null = null;
  private timeText: Phaser.GameObjects.Text | null = null;

  constructor() {
    super('MovieAnimator');
  }

  create(): void {
    this.phase = 'start';
    this.movie = emptyMovie('2d');
    this.library = loadLibrary();
    this.tool = { kind: 'none' };
    this.selectedId = null;
    this.playhead = 0;
    this.playing = false;
    this.dragging = false;
    this.scrubbing = false;
    this.reported = false;
    this.timelineHit = null;

    this.cameras.main.setBackgroundColor(PAGE);
    this.stageGfx = this.add.graphics().setDepth(1);
    this.actorGfx = this.add.graphics().setDepth(2);
    this.hudGfx = this.add.graphics().setDepth(5);
    this.scrubGfx = this.add.graphics().setDepth(5.5);
    this.tipText = this.add
      .text(0, 0, '', {
        fontFamily: HUB_FONT,
        fontSize: '13px',
        color: HUB_MUTED,
      })
      .setOrigin(0, 0.5)
      .setDepth(6)
      .setVisible(false);
    this.timeText = this.add
      .text(0, 0, '', {
        fontFamily: HUB_FONT,
        fontSize: '14px',
        fontStyle: '700',
        color: HUB_PILL,
        backgroundColor: '#12253cb8',
        padding: { x: 8, y: 4 },
      })
      .setOrigin(1, 0.5)
      .setDepth(6)
      .setVisible(false);

    createBackPill(this, `← ${t('hub.title')}`, () => this.leave());

    this.input.on('pointerdown', this.onDown, this);
    this.input.on('pointermove', this.onMove, this);
    this.input.on('pointerup', this.onUp, this);
    this.input.on('pointerupoutside', this.onUp, this);
    this.scale.on('resize', this.onResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);

    this.layoutStage();
    this.showStart();
  }

  update(_t: number, delta: number): void {
    if (this.phase !== 'studio') return;
    if (this.playing) {
      this.playhead += delta / 1000;
      if (this.playhead >= this.movie.duration) {
        this.playhead = this.movie.duration;
        this.playing = false;
        this.rebuildHud();
      }
    }
    this.redrawStage();
  }

  private leave(): void {
    this.teardown3d();
    this.scene.start('GamePicker');
  }

  private onShutdown(): void {
    this.teardown3d();
    this.panel?.destroy();
    this.panel = null;
    this.input.off('pointerdown', this.onDown, this);
    this.input.off('pointermove', this.onMove, this);
    this.input.off('pointerup', this.onUp, this);
    this.input.off('pointerupoutside', this.onUp, this);
    this.scale.off('resize', this.onResize, this);
  }

  private onResize(): void {
    this.layoutStage();
    if (this.phase === 'studio') this.rebuildHud();
    this.redrawStage();
  }

  private layoutStage(): void {
    const w = Math.max(320, this.scale.width);
    const h = Math.max(320, this.scale.height);
    const pad = w < 700 ? 12 : 24;
    const top = 56;
    // Scenes + duration + cast + objects + poses (+ wrap) + edit + transport + scrubber.
    const bottomHud = h < 640 ? 250 : 280;
    this.stage = {
      x: pad,
      y: top,
      w: w - pad * 2,
      h: Math.max(160, h - top - bottomHud - pad),
    };
    this.world3d?.setSize(w, h);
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
        {
          label: t('movie.gallery'),
          onClick: () => this.showGallery(),
          newRow: true,
        },
      ],
    });
  }

  private beginStudio(mode: MovieMode): void {
    this.closePanel();
    this.movie = emptyMovie(mode, 'park');
    this.tool =
      mode === '2d'
        ? { kind: 'character', variant: 'ink' }
        : { kind: 'character', variant: 'normal' };
    this.selectedId = null;
    this.playhead = 0;
    this.playing = false;
    this.phase = 'studio';
    if (!this.reported) {
      reportPlay('movie-animator');
      this.reported = true;
    }
    if (mode === '3d') this.ensure3d();
    else this.teardown3d();
    this.cameras.main.setBackgroundColor(mode === '3d' ? 0x000000 : PAGE);
    // Transparent Phaser canvas so Three.js shows through in 3D mode.
    if (mode === '3d') this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
    this.showStudioChrome();
    this.rebuildHud();
    this.redrawStage();
  }

  private showFinish(): void {
    if (!canFinish(this.movie)) {
      this.tipText?.setText(t('movie.tip.needCast'));
      return;
    }
    this.playing = false;
    this.scrubbing = false;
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
        {
          label: t('movie.post'),
          onClick: () => this.finishAs('posted'),
          primary: true,
        },
        {
          label: t('movie.keep'),
          onClick: () => this.finishAs('private'),
        },
        {
          label: t('movie.backStudio'),
          onClick: () => {
            this.closePanel();
            this.phase = 'studio';
            if (this.movie.mode === '3d') this.ensure3d();
            this.showStudioChrome();
            this.rebuildHud();
            this.redrawStage();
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

  private async exportShare(): Promise<void> {
    if (this.exporting) return;
    this.exporting = true;
    try {
      const result = await shareMovie(this.movie);
      if (result === 'cancelled') return;
      const note =
        result === 'shared'
          ? t('movie.export.shareDone')
          : result === 'copied'
            ? t('movie.export.copyDone')
            : t('movie.export.jsonDone');
      this.showDone(this.movie.visibility === 'posted', note);
    } finally {
      this.exporting = false;
    }
  }

  private async exportVideo(): Promise<void> {
    if (this.exporting) return;
    this.exporting = true;
    this.openPanel({
      pill: t('movie.export.pill'),
      title: t('movie.export.recording'),
      copy: t('movie.export.recordingCopy'),
      note: t('movie.export.recordingNote'),
      buttons: [],
    });
    try {
      const ok = await downloadMovieVideo(this.movie);
      this.showDone(
        this.movie.visibility === 'posted',
        ok ? t('movie.export.videoDone') : t('movie.export.videoFail'),
      );
    } finally {
      this.exporting = false;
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
        for (const m of posted.slice(0, 5)) {
          lines.push(`· ${defaultTitle(m)} (${m.mode.toUpperCase()})`);
        }
      }
      if (priv.length) {
        lines.push(t('movie.gallery.privateHeader'));
        for (const m of priv.slice(0, 5)) {
          lines.push(`· ${defaultTitle(m)} (${m.mode.toUpperCase()})`);
        }
      }
    }
    this.openPanel({
      pill: t('movie.gallery.pill'),
      title: t('movie.gallery.title'),
      copy: lines.join('\n'),
      note: t('movie.gallery.note'),
      buttons: [
        { label: t('movie.new'), onClick: () => this.showStart(), primary: true },
      ],
    });
  }

  // ---------------------------------------------------------------- studio chrome

  private showStudioChrome(): void {
    this.tipText?.setVisible(true);
    this.timeText?.setVisible(true);
    this.stageGfx?.setVisible(true);
    this.actorGfx?.setVisible(true);
    this.hudGfx?.setVisible(true);
    this.scrubGfx?.setVisible(true);
  }

  private hideStudioChrome(): void {
    this.tipText?.setVisible(false);
    this.timeText?.setVisible(false);
    this.stageGfx?.clear().setVisible(false);
    this.actorGfx?.clear().setVisible(false);
    this.hudGfx?.clear().setVisible(false);
    this.scrubGfx?.clear().setVisible(false);
    for (const label of this.hudLabels) label.destroy();
    this.hudLabels = [];
    this.hudBtns = [];
    this.timelineHit = null;
  }

  private rebuildHud(): void {
    for (const label of this.hudLabels) label.destroy();
    this.hudLabels = [];
    this.hudBtns = [];
    if (!this.hudGfx || this.phase !== 'studio') return;

    const w = Math.max(320, this.scale.width);
    const h = Math.max(320, this.scale.height);
    const y0 = this.stage.y + this.stage.h + 10;
    const narrow = w < 720;
    const btnH = 28;
    const gap = 6;
    let x = this.stage.x;
    let y = y0;

    const newRow = (): void => {
      x = this.stage.x;
      y += btnH + gap;
    };

    const add = (
      id: string,
      label: string,
      bw: number,
      category: HudCategory,
      onClick: () => void,
      active = false,
      disabled = false,
    ): void => {
      if (x + bw > this.stage.x + this.stage.w) {
        x = this.stage.x;
        y += btnH + gap;
      }
      this.hudBtns.push({ id, label, x, y, w: bw, h: btnH, onClick, category, active, disabled });
      x += bw + gap;
    };

    // Scenes
    for (const scene of SCENE_IDS) {
      add(`scene-${scene}`, t(`movie.scene.${scene}`), narrow ? 64 : 72, 'scene', () => {
        this.movie = setScene(this.movie, scene);
        this.world3d?.setBackdrop(scene);
        this.rebuildHud();
        this.redrawStage();
      }, this.movie.scene === scene);
    }

    newRow();

    for (const secs of MOVIE_DURATIONS) {
      add(`dur-${secs}`, t('movie.duration.n', { n: secs }), narrow ? 64 : 72, 'duration', () => {
        const was = this.movie.duration;
        this.movie = setDuration(this.movie, secs);
        if (this.playhead > this.movie.duration) this.playhead = this.movie.duration;
        if (was !== this.movie.duration) this.playing = false;
        this.rebuildHud();
        this.redrawStage();
      }, this.movie.duration === secs);
    }

    newRow();

    if (this.movie.mode === '2d') {
      for (const color of STICK_COLORS) {
        add(`char-${color}`, t(`movie.stick.${color}`), narrow ? 70 : 78, 'cast', () => {
          this.tool = { kind: 'character', variant: color };
          this.rebuildHud();
        }, this.tool.kind === 'character' && this.tool.variant === color);
      }
    } else {
      for (const body of BODY_TYPES) {
        add(`char-${body}`, t(`movie.body.${body}`), narrow ? 70 : 78, 'cast', () => {
          this.tool = { kind: 'character', variant: body };
          this.rebuildHud();
        }, this.tool.kind === 'character' && this.tool.variant === body);
      }
    }

    newRow();

    for (const obj of OBJECT_KINDS) {
      add(`obj-${obj}`, t(`movie.object.${obj}`), narrow ? 64 : 70, 'object', () => {
        this.tool = { kind: 'object', variant: obj };
        this.rebuildHud();
      }, this.tool.kind === 'object' && this.tool.variant === obj);
    }

    newRow();

    for (const pose of POSES) {
      add(`pose-${pose}`, t(`movie.pose.${pose}`), narrow ? 64 : 70, 'pose', () => {
        if (this.selectedId) {
          this.movie = setActorPose(this.movie, this.selectedId, this.playhead, pose);
          this.redrawStage();
        }
        this.tool = { kind: 'pose', pose };
        this.rebuildHud();
      }, this.tool.kind === 'pose' && this.tool.pose === pose);
    }

    newRow();

    add('erase', t('movie.tool.erase'), 78, 'edit', () => {
      this.tool = { kind: 'erase' };
      this.rebuildHud();
    }, this.tool.kind === 'erase');

    add(
      'keyframe',
      t('movie.tool.keyframe', { n: actorKeyframeCount(this.movie, this.selectedId) }),
      narrow ? 92 : 110,
      'edit',
      () => this.addKeyframeHere(),
      false,
      !this.selectedId,
    );

    newRow();

    add(
      'play',
      this.playing ? t('movie.tool.pause') : t('movie.tool.play'),
      78,
      'transport',
      () => {
        if (this.playing) this.playing = false;
        else {
          if (this.playhead >= this.movie.duration - 0.05) this.playhead = 0;
          this.playing = true;
        }
        this.rebuildHud();
      },
      this.playing,
    );

    add('rewind', t('movie.tool.rewind'), 78, 'transport', () => {
      this.playhead = 0;
      this.playing = false;
      this.rebuildHud();
      this.redrawStage();
    });

    const ready = canFinish(this.movie);
    add(
      'finish',
      t('movie.tool.finish'),
      96,
      'transport',
      () => this.showFinish(),
      false,
      !ready,
    );

    // Draw buttons
    this.hudGfx.clear();
    for (const btn of this.hudBtns) {
      const cat = HUD_CAT[btn.category];
      const face = btn.disabled ? 0x152233 : btn.active ? cat.active : cat.face;
      const edge = btn.disabled ? 0x2a3a4c : cat.edge;
      this.hudGfx.fillStyle(0x000000, 0.25);
      this.hudGfx.fillRoundedRect(btn.x, btn.y + 2, btn.w, btn.h, 10);
      this.hudGfx.fillStyle(face, btn.disabled ? 0.55 : btn.active ? 1 : 0.95);
      this.hudGfx.fillRoundedRect(btn.x, btn.y, btn.w, btn.h, 10);
      this.hudGfx.lineStyle(1.5, edge, btn.active ? 0.85 : 0.45);
      this.hudGfx.strokeRoundedRect(btn.x + 0.5, btn.y + 0.5, btn.w - 1, btn.h - 1, 9.5);
      const label = this.add
        .text(btn.x + btn.w / 2, btn.y + btn.h / 2, btn.label, {
          fontFamily: HUB_FONT,
          fontSize: '11px',
          fontStyle: '800',
          color: btn.disabled ? '#6a7a90' : btn.active ? cat.activeText : cat.text,
        })
        .setOrigin(0.5)
        .setDepth(6);
      this.hudLabels.push(label);
    }

    // Timeline scrubber (drawn on scrubGfx so playback can clear/redraw without ghosts).
    const tx = this.stage.x;
    const ty = Math.min(h - 28, y + btnH + 14);
    const tw = this.stage.w;
    this.timelineHit = { x: tx, y: ty - 8, w: tw, h: 26 };
    this.drawScrubber();

    // Keep the tip clear of the ← Games back pill (top-left).
    const tipX = Math.max(this.stage.x + 118, this.stage.x + this.stage.w * 0.28);
    this.tipText?.setPosition(tipX, this.stage.y - 18).setText(this.tipCopy());
    this.timeText
      ?.setPosition(this.stage.x + this.stage.w, this.stage.y - 18)
      .setText(`${this.playhead.toFixed(1)}s / ${this.movie.duration.toFixed(0)}s`);
  }

  private drawScrubber(): void {
    if (!this.scrubGfx || !this.timelineHit) return;
    const { x: tx, w: tw } = this.timelineHit;
    const ty = this.timelineHit.y + 8;
    this.scrubGfx.clear();
    this.scrubGfx.fillStyle(0x12253c, 0.9);
    this.scrubGfx.fillRoundedRect(tx, ty, tw, 10, 5);
    const duration = Math.max(1e-6, this.movie.duration);
    this.scrubGfx.fillStyle(0xffd23f, 0.85);
    for (const time of movieKeyframeTimes(this.movie)) {
      const mx = tx + (time / duration) * tw;
      this.scrubGfx.fillRect(mx - 1.5, ty - 2, 3, 14);
    }
    const u = this.playhead / duration;
    this.scrubGfx.fillStyle(0x7be0ff, 1);
    this.scrubGfx.fillCircle(tx + u * tw, ty + 5, 7);
  }

  private addKeyframeHere(): void {
    if (!this.selectedId) {
      this.tipText?.setText(t('movie.tip.needSelect'));
      return;
    }
    this.pausePlayback();
    const actor = this.movie.actors.find((a) => a.id === this.selectedId);
    if (!actor) return;
    const at = sampleActor(actor, this.playhead);
    this.movie = setActorAt(this.movie, this.selectedId, this.playhead, at.x, at.y, at.pose);
    this.rebuildHud();
    this.redrawStage();
    this.tipText?.setText(t('movie.tip.keyframeAdded', { n: actorKeyframeCount(this.movie, this.selectedId) }));
  }

  private tipCopy(): string {
    if (!canFinish(this.movie) && this.tool.kind === 'none') return t('movie.tip.needCast');
    if (this.tool.kind === 'character') return t('movie.tip.placeChar');
    if (this.tool.kind === 'object') return t('movie.tip.placeObj');
    if (this.tool.kind === 'erase') return t('movie.tip.erase');
    if (this.tool.kind === 'pose') return t('movie.tip.pose');
    if (this.selectedId) return t('movie.tip.drag');
    return t('movie.tip.idle');
  }

  private hitActorAt(sx: number, sy: number): string | null {
    if (this.movie.mode === '3d' && this.world3d) {
      const norm = stageToNorm(this.stage, sx, sy);
      return this.world3d.pickAt(norm.x, norm.y);
    }
    return hitTestActors(this.stage, sampleMovie(this.movie, this.playhead), sx, sy);
  }

  private scrubTo(pointerX: number): void {
    if (!this.timelineHit) return;
    const u = Math.max(0, Math.min(1, (pointerX - this.timelineHit.x) / this.timelineHit.w));
    this.playhead = u * this.movie.duration;
    this.playing = false;
    this.drawScrubber();
    this.timeText?.setText(`${this.playhead.toFixed(1)}s / ${this.movie.duration.toFixed(0)}s`);
  }

  // ---------------------------------------------------------------- drawing / 3d

  private ensure3d(): void {
    if (this.world3d) return;
    const parent = this.game.canvas.parentElement ?? document.body;
    this.world3d = createMovieWorld3d(parent);
    this.world3d.setSize(this.scale.width, this.scale.height);
    this.world3d.setBackdrop(this.movie.scene);
  }

  private teardown3d(): void {
    this.world3d?.dispose();
    this.world3d = null;
  }

  private redrawStage(): void {
    if (this.phase !== 'studio' || !this.stageGfx || !this.actorGfx) return;
    const samples = sampleMovie(this.movie, this.playhead);

    if (this.movie.mode === '3d' && this.world3d) {
      this.stageGfx.clear();
      this.actorGfx.clear();
      // Soft frame so the stage bounds stay visible over the 3D view.
      this.stageGfx.lineStyle(2, 0xffffff, 0.22);
      this.stageGfx.strokeRoundedRect(this.stage.x, this.stage.y, this.stage.w, this.stage.h, 16);
      this.world3d.setBackdrop(this.movie.scene);
      this.world3d.syncActors(samples, this.selectedId);
      this.world3d.render();
    } else {
      drawSceneBackdrop(this.stageGfx, this.stage, this.movie.scene);
      this.actorGfx.clear();
      drawActors2d(this.actorGfx, this.stage, samples, this.selectedId);
    }

    if (this.timeText?.visible) {
      this.timeText.setText(`${this.playhead.toFixed(1)}s / ${this.movie.duration.toFixed(0)}s`);
    }
    if (this.playing || this.scrubbing) this.drawScrubber();
  }

  // ---------------------------------------------------------------- pointer

  private onDown(pointer: Phaser.Input.Pointer): void {
    if (this.phase !== 'studio' || this.panel) return;
    const { x, y } = pointer;

    if (
      this.timelineHit &&
      x >= this.timelineHit.x &&
      x <= this.timelineHit.x + this.timelineHit.w &&
      y >= this.timelineHit.y &&
      y <= this.timelineHit.y + this.timelineHit.h
    ) {
      this.scrubbing = true;
      this.scrubTo(x);
      this.redrawStage();
      return;
    }

    const btn = this.hudBtns.find(
      (b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h,
    );
    if (btn) {
      if (btn.disabled) {
        if (btn.id === 'finish') this.tipText?.setText(t('movie.tip.needCast'));
        return;
      }
      btn.onClick();
      return;
    }

    if (
      x < this.stage.x ||
      y < this.stage.y ||
      x > this.stage.x + this.stage.w ||
      y > this.stage.y + this.stage.h
    ) {
      return;
    }

    const hit = this.hitActorAt(x, y);

    if (this.tool.kind === 'erase') {
      if (hit) {
        this.movie = removeActor(this.movie, hit);
        if (this.selectedId === hit) this.selectedId = null;
        this.rebuildHud();
        this.redrawStage();
      }
      return;
    }

    if (this.tool.kind === 'character' || this.tool.kind === 'object') {
      if (hit) {
        this.beginDrag(hit);
        return;
      }
      const norm = stageToNorm(this.stage, x, y);
      const next =
        this.tool.kind === 'character'
          ? addActor(this.movie, 'character', this.tool.variant, norm.x, norm.y)
          : addActor(this.movie, 'object', this.tool.variant, norm.x, norm.y);
      if (next) {
        this.movie = next;
        this.selectedId = next.actors[next.actors.length - 1]!.id;
        this.rebuildHud();
        this.redrawStage();
      } else {
        this.tipText?.setText(t('movie.tip.castFull'));
      }
      return;
    }

    if (this.tool.kind === 'pose' && hit) {
      this.pausePlayback();
      this.selectedId = hit;
      this.movie = setActorPose(this.movie, hit, this.playhead, this.tool.pose);
      this.redrawStage();
      return;
    }

    if (hit) {
      this.beginDrag(hit);
    } else {
      this.selectedId = null;
      this.redrawStage();
    }
  }

  /** Pause preview so edits land on one frozen playhead, not a moving timeline. */
  private pausePlayback(): void {
    if (!this.playing) return;
    this.playing = false;
    this.rebuildHud();
  }

  private beginDrag(actorId: string): void {
    this.pausePlayback();
    this.selectedId = actorId;
    this.dragging = true;
    this.redrawStage();
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    if (this.phase !== 'studio') return;
    if (this.scrubbing) {
      this.scrubTo(pointer.x);
      this.redrawStage();
      return;
    }
    if (!this.dragging || !this.selectedId) return;
    const norm = stageToNorm(this.stage, pointer.x, pointer.y);
    this.movie = setActorAt(this.movie, this.selectedId, this.playhead, norm.x, norm.y);
    this.redrawStage();
  }

  private onUp(): void {
    this.dragging = false;
    this.scrubbing = false;
  }
}
