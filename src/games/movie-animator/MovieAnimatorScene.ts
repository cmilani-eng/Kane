/**
 * Movie Animator — Phaser studio. Pick 2D stickmen or 3D body-type characters, build a short
 * movie with scenes and objects, preview it, then post it or keep it private. The stage is a
 * painted film frame (movieStageArt.ts) and every control lives in the dock (movieHud.ts).
 *
 * Called by: src/games/movie-animator/index.ts (registry), src/main.ts
 */
import Phaser from 'phaser';
import { t } from '../../i18n';
import { GamePanel, createBackPill, type GamePanelSpec, type GamePanelTile } from '../../presentation/ui/gamePanel';
import { loadFirebasePublicConfig } from '../../firebase/publicConfig';
import { reportPlay } from '../../scoreboard/scoreboard';
import { isLoopbackUrl } from '../../scoreboard/scoreboardRules';
import { ChatInputBar, pointInBox, toGamePoint } from '../../presentation/ui/chatInputBar';
import {
  actorScale,
  drawActors2d,
  drawEffects,
  drawSpeechMarks,
  hitTestActors,
  stageToNorm,
  type SpeechMark,
  type StageRect,
} from './movieArt';
import { downloadMovieJson, downloadMovieVideo, paintMovieFrame, shareMovie } from './movieExport';
import { MovieHud, type HudState } from './movieHud';
import { type DockTab, type TransportKey } from './movieLayout';
import { stageShake } from './movieEffects';
import {
  EFFECT_CLEAR,
  EFFECT_SECONDS,
  MUSIC_NONE,
  SPEECH_MUTE,
  SPEECH_TEXT_MAX,
  SPEECH_HOLD,
  SPEECH_RECORD,
  SPEECH_TYPE,
  activeCues,
  actorKeyframeCount,
  addActor,
  addCue,
  clearCuesAt,
  isEffectId,
  isMusicId,
  movieCues,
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
  turnActor,
  setActorSpeech,
  setDuration,
  setMusic,
  sceneAt,
  setSceneAt,
  setTitle,
  setVisibility,
  type ActorSample,
  type EffectId,
  type Movie,
  type MovieMode,
  type PoseId,
  type SceneId,
  type SpeechId,
} from './movieRules';
import {
  banFromBoard,
  type BoardEntry,
  boardSignIn,
  type BoardUser,
  deleteFromBoard,
  isBoardOwner,
  shelveOwnPosts,
  isOnBoard,
  markOnBoard,
  postToBoard,
  readBoard,
  readShelf,
  reportOnBoard,
  setOnShelf,
} from './movieBoard';
import { decodeMovie, linkCode } from './movieLink';
import { MovieSounds } from './movieSounds';
import { recordVoice } from './movieVoice';
import { paintBackdrop } from './movieStageArt';
import {
  keepPrivate,
  loadLibrary,
  postMovie,
  renameMovie,
  saveLibrary,
  type MovieLibrary,
} from './movieStore';
import { HUB_FONT } from '../../presentation/ui/hubCardArt';
import { dropSizedTextures, dropTextures, panelTexture } from './movieTextures';
import { cleanLine } from './movieWords';
import { createMovieWorld3d, type MovieWorld3d } from './movieWorld3d';

const PAGE = 0x0a1628;
/** How long a one-off message holds the advice line. */
const FLASH_MS = 2400;

type Phase = 'start' | 'studio' | 'finish' | 'done' | 'gallery' | 'others';

/** What a tap on the stage does: place this, or nothing while only poses are being set. */
type Brush = { kind: 'character' | 'object'; variant: string } | null;

type SpeechBrush = SpeechId | typeof SPEECH_MUTE | typeof SPEECH_TYPE;

/** The size the video is recorded at. */
const VIDEO_W = 640;
const VIDEO_H = 360;

/** The longest name a movie can have. */
const TITLE_MAX = 40;

/** The size a board's pictures are painted at. */
const THUMB_W = 320;
const THUMB_H = 180;

/** The moment of a movie its still picture shows: a little way in, once the cast has got going. */
function stillTime(movie: Movie): number {
  return Math.min(1.5, movie.duration * 0.3);
}

/** The shared board's three views: every post, the owner's picks, and the owner's own posts. */
const BOARD_VIEWS = ['forYou', 'owner', 'all'] as const;
type BoardView = (typeof BOARD_VIEWS)[number];

/** Where the Others' movies board lives. A script-driven browser never touches a live one. */
function boardDatabase(): string {
  const url = loadFirebasePublicConfig().databaseURL;
  if (!url) return '';
  return isLoopbackUrl(url) || navigator.webdriver !== true ? url : '';
}

/** The name the player gave a movie; empty while it only has the made-up one. */
function givenName(movie: Movie): string {
  const title = movie.title.trim();
  // Older saves stored the made-up title as if it were a name.
  return title === defaultTitle({ ...movie, title: '' }) ? '' : title;
}

/** A long line cut down to fit the advice strip. */
function brief(line: string): string {
  return line.length > 32 ? `${line.slice(0, 30)}…` : line;
}

export class MovieAnimatorScene extends Phaser.Scene {
  private phase: Phase = 'start';
  private movie: Movie = emptyMovie('2d');
  /** The way out of a movie that is only being watched; null while the player is making one. */
  private watchBack: (() => void) | null = null;
  private library: MovieLibrary = loadLibrary();
  /** The database that holds the Others' movies board; empty when there is none to use. */
  private boardDb = boardDatabase();
  private tab: DockTab = 'cast';
  private brush: Brush = null;
  private pose: PoseId = 'walk';
  private speech: SpeechBrush = 'hi';
  /** The line the player typed for the Type cell; empty until they type one. */
  private customLine = '';
  private effect: EffectId = 'confetti';
  private readonly sounds = new MovieSounds();
  /** A short play-through after an effect is placed; the playhead goes back when it ends. */
  private preview: { back: number; until: number } | null = null;
  private lineBar: ChatInputBar | null = null;
  /** The box for typing a movie's name, and what to do with the name once it is sent. */
  private nameBar: ChatInputBar | null = null;
  private onName: ((name: string | null) => void) | null = null;
  /** Which view of the shared board is open, and whether this account is the site owner. */
  private boardView: BoardView = 'all';
  private boardOwner = false;
  /** The little pictures on a board, and the one playing because the pointer is on it. */
  private thumbs: { key: string; movie: Movie; texture: Phaser.Textures.CanvasTexture; painted?: boolean }[] = [];
  private playingThumb: { key: string; t: number; due: number } | null = null;
  private thumbWorld: MovieWorld3d | null | undefined;
  private thumbScene: SceneId | null = null;
  private pressedTypeCell = false;
  private erasing = false;
  private recording = false;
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
    this.customLine = '';
    this.effect = 'confetti';
    this.preview = null;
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

    this.nameBar = new ChatInputBar(
      {
        onType: () => undefined,
        onSend: (value) => {
          this.nameBar?.close();
          // A name is seen by others once the movie is posted, so it meets the word filter too.
          this.onName?.(cleanLine(value)?.slice(0, TITLE_MAX) ?? null);
        },
      },
      TITLE_MAX,
    );
    this.lineBar = new ChatInputBar(
      { onType: () => undefined, onSend: (value) => this.sayTyped(value) },
      SPEECH_TEXT_MAX,
      5,
    );
    // A phone only shows its keyboard when the text box takes focus inside the tap itself, and
    // Phaser delivers pointer events a frame later, so the Type cell listens to the raw presses.
    const canvas = this.game.canvas;
    canvas.addEventListener('touchstart', this.onRawPress, { passive: true });
    canvas.addEventListener('touchend', this.onRawRelease, { passive: true });
    canvas.addEventListener('mousedown', this.onRawPress);
    canvas.addEventListener('mouseup', this.onRawRelease);

    this.input.on('pointerdown', this.onDown, this);
    this.input.on('pointermove', this.onMove, this);
    this.input.on('pointerup', this.onUp, this);
    this.input.on('pointerupoutside', this.onUp, this);
    this.scale.on('resize', this.onResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);

    this.showStart();
    const code = linkCode(location.hash);
    if (code) void this.openLinked(code);
  }

  update(_t: number, delta: number): void {
    this.playThumb(delta);
    // One new picture a frame, so a long board opens at once instead of freezing the page.
    const blank = this.thumbs.find((thumb) => !thumb.painted);
    if (blank) this.paintThumb(blank, stillTime(blank.movie));
    if (this.phase !== 'studio') return;
    if (this.playing) {
      const from = this.playhead;
      const end = Math.min(this.movie.duration, this.preview?.until ?? this.movie.duration);
      this.playhead = Math.min(end, from + delta / 1000);
      this.sounds.advance(this.movie, from, this.playhead);
      if (this.playhead >= end) this.pausePlayback();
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
    this.pausePlayback();
    this.teardown3d();
    this.scene.start('GamePicker');
  }

  private onShutdown(): void {
    this.run += 1;
    this.gesture = null;
    this.preview = null;
    this.sounds.stop();
    this.lineBar?.destroy();
    this.lineBar = null;
    this.nameBar?.destroy();
    this.nameBar = null;
    const canvas = this.game.canvas;
    canvas.removeEventListener('touchstart', this.onRawPress);
    canvas.removeEventListener('touchend', this.onRawRelease);
    canvas.removeEventListener('mousedown', this.onRawPress);
    canvas.removeEventListener('mouseup', this.onRawRelease);
    this.teardown3d();
    this.clearSpeechLabels();
    this.hud?.destroy();
    this.hud = null;
    this.dropThumbs();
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

  /** Paints one board picture at movie time `t`. */
  private paintThumb(thumb: (typeof this.thumbs)[number], t: number): void {
    thumb.painted = true;
    const set = thumb.movie.mode === '3d' ? this.thumbSet() : null;
    paintMovieFrame(thumb.texture.getContext(), thumb.movie, t, THUMB_W, THUMB_H, {
      speechText: this.speechLabelFor,
      stage3d: set
        ? (samples: readonly ActorSample[], scene: SceneId) => {
            // The set is shared, so it is redressed only when the scene differs from the last picture's.
            if (scene !== this.thumbScene) set.setBackdrop((this.thumbScene = scene));
            set.syncActors(samples, null);
            set.render();
            return set.canvas;
          }
        : undefined,
      headAt: set ? (id: string) => set.headAt(id) : undefined,
    });
    thumb.texture.refresh();
  }

  /** Runs the picture under the pointer as a small silent film, a few frames a second. */
  private playThumb(delta: number): void {
    const playing = this.playingThumb;
    const thumb = playing && this.thumbs.find((entry) => entry.key === playing.key);
    if (!playing || !thumb) return;
    playing.t = (playing.t + delta / 1000) % thumb.movie.duration;
    playing.due -= delta;
    if (playing.due > 0) return;
    playing.due = 90;
    this.paintThumb(thumb, playing.t);
  }

  /** One hidden 3D set shared by a board's 3D pictures; null where 3D cannot be drawn (flat figures then). */
  private thumbSet(): MovieWorld3d | null {
    if (this.thumbWorld === undefined) {
      try {
        const set = createMovieWorld3d(document.body);
        set.canvas.style.visibility = 'hidden';
        set.setSize(THUMB_W, THUMB_H);
        this.thumbWorld = set;
      } catch {
        this.thumbWorld = null;
      }
    }
    return this.thumbWorld;
  }

  private dropThumbs(): void {
    this.thumbWorld?.dispose();
    this.thumbWorld = undefined;
    this.thumbScene = null;
    for (const thumb of this.thumbs) if (this.textures.exists(thumb.key)) this.textures.remove(thumb.key);
    this.thumbs = [];
    this.playingThumb = null;
  }

  private openPanel(spec: GamePanelSpec): void {
    // A name being typed belongs to the panel it was asked from.
    this.nameBar?.close();
    // A panel without pictures is not a board any more, so the board's pictures can go.
    if (!spec.tiles) this.dropThumbs();
    this.panel?.destroy();
    this.panel = new GamePanel(this, spec);
  }

  private closePanel(): void {
    this.nameBar?.close();
    this.dropThumbs();
    this.panel?.destroy();
    this.panel = null;
  }

  private showStart(): void {
    this.phase = 'start';
    this.pausePlayback();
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
        { label: t('movie.others'), onClick: () => void this.showOthers() },
      ],
    });
  }

  private beginStudio(wanted: MovieMode): void {
    this.closePanel();
    // No WebGL (blocked or unsupported): a 2D movie beats a blank screen.
    const mode: MovieMode = wanted === '3d' && !this.ensure3d('park') ? '2d' : wanted;
    this.movie = emptyMovie(mode, 'park');
    this.watchBack = null;
    this.tab = 'cast';
    this.brush = { kind: 'character', variant: mode === '2d' ? 'ink' : 'normal' };
    this.pose = 'walk';
    this.speech = 'hi';
    this.customLine = '';
    this.effect = 'confetti';
    this.preview = null;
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

  /** Opens the box for typing a movie's name. `done` gets the name, or null when it is not allowed. */
  private askName(current: string, done: (name: string | null) => void, sendLabel = t('movie.name.send')): void {
    this.onName = done;
    this.nameBar?.open(current, { placeholder: t('movie.name.placeholder'), sendLabel });
  }

  /** Posts a movie. One without a name is asked for it first, as the board would show a made-up one for good. */
  private postIt(movie: Movie, refused: (note: string) => void): void {
    const phase = this.phase;
    const post = (named: Movie) => {
      this.movie = named;
      this.finishAs('posted');
    };
    if (givenName(movie)) return post(movie);
    this.askName(
      '',
      (name) => {
        if (this.phase !== phase) return;
        if (name) post(setTitle(movie, name));
        else refused(t('movie.name.refused'));
      },
      t('movie.post'),
    );
  }

  private showFinish(note?: string): void {
    if (!canFinish(this.movie)) {
      this.flash(t('movie.tip.needCast'));
      return;
    }
    this.pausePlayback();
    this.phase = 'finish';
    this.hideStudioChrome();
    this.teardown3d();
    this.cameras.main.setBackgroundColor(PAGE);
    this.openPanel({
      pill: t('movie.finish.pill'),
      title: givenName(this.movie) || t('movie.finish.title'),
      copy: t('movie.finish.copy', { title: defaultTitle(this.movie) }),
      note: note ?? t('movie.finish.note'),
      buttons: [
        { label: t('movie.post'), onClick: () => this.postIt(this.movie, (refused) => this.showFinish(refused)), primary: true },
        { label: t('movie.keep'), onClick: () => this.finishAs('private') },
        {
          label: t('movie.name'),
          onClick: () =>
            this.askName(this.movie.title, (name) => {
              if (this.phase !== 'finish') return;
              if (name) this.movie = setTitle(this.movie, name);
              this.showFinish(name ? undefined : t('movie.name.refused'));
            }),
          newRow: true,
        },
        {
          label: t('movie.backStudio'),
          onClick: () => {
            this.closePanel();
            this.phase = 'studio';
            if (this.movie.mode === '3d') this.ensure3d();
            this.buildStudio();
          },
        },
      ],
    });
  }

  private finishAs(visibility: 'posted' | 'private'): void {
    if (!canFinish(this.movie)) return;
    // The made-up title is worked out when shown, so only a name the player typed is stored.
    const saved = setVisibility(this.movie, visibility);
    const before = this.library.postedMovies.find((m) => m.id === saved.id) ?? null;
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
    if (visibility === 'posted' && this.boardDb) {
      // No way back to the movie while it is on its way, or it could be changed or posted twice.
      this.openPanel({ pill: t('movie.posted.pill'), title: t('movie.board.sending'), buttons: [] });
      void this.sendToBoard(this.boardDb, before);
    } else {
      this.showDone(false, visibility === 'posted' ? t('movie.board.failed') : undefined);
    }
  }

  /** Puts the finished movie on the Others' movies board, in place of the one posted `before`, and says how that went. */
  private async sendToBoard(database: string, before: Movie | null): Promise<void> {
    const run = this.run;
    const movie = this.movie;
    const user = await boardSignIn();
    const result = user ? await postToBoard(database, user, movie, undefined, before) : 'failed';
    // Only a movie that reached the board counts as posted; otherwise Post it stays on offer.
    // Marked even when the player has left meanwhile, since a posted movie can no longer be changed.
    if (result === 'posted') markOnBoard(movie.id);
    if (run !== this.run || this.phase !== 'done' || this.movie !== movie) return;
    const note = { posted: 'movie.board.sent', tooBig: 'movie.board.tooBig', failed: 'movie.board.failed' } as const;
    this.showDone(result === 'posted', t(note[result]));
  }

  private showDone(posted: boolean, note?: string): void {
    this.openPanel({
      // A movie that could not be posted again is still up as it was.
      pill: posted || isOnBoard(this.movie.id) ? t('movie.posted.pill') : t('movie.kept.pill'),
      // A named movie is headed by its name.
      title: givenName(this.movie) || (posted ? t('movie.posted.title') : t('movie.kept.title')),
      copy: posted
        ? t('movie.posted.copy', { title: defaultTitle(this.movie) })
        : t('movie.kept.copy', { title: defaultTitle(this.movie) }),
      note: note ?? t('movie.done.note'),
      buttons: [
        // A movie kept for yourself can still be posted and named from here; a posted one has its name.
        ...(posted
          ? []
          : [
              { label: t('movie.post'), onClick: () => this.postIt(this.movie, (refused) => this.showDone(posted, refused)) },
              {
                label: t('movie.name'),
                onClick: () =>
                  this.askName(this.movie.title, (name) => {
                    if (this.phase !== 'done') return;
                    const named = name ? this.renameSaved(this.movie, name) : null;
                    if (named) this.movie = named;
                    this.showDone(posted, named ? undefined : t(name ? 'movie.saveFailed.copy' : 'movie.name.refused'));
                  }),
              },
            ]),
        { label: t('movie.export.video'), onClick: () => void this.exportVideo(), newRow: true },
        { label: t('movie.export.json'), onClick: () => this.exportJson() },
        { label: t('movie.export.share'), onClick: () => void this.exportShare(), newRow: true },
        { label: t('movie.new'), onClick: () => this.showStart(), primary: true, newRow: true },
        { label: t('movie.gallery'), onClick: () => this.showGallery() },
        { label: t('movie.others'), onClick: () => void this.showOthers() },
      ],
    });
  }

  private exportJson(): void {
    downloadMovieJson(this.movie);
    this.showDone(isOnBoard(this.movie.id), t('movie.export.jsonDone'));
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
      this.showDone(isOnBoard(this.movie.id), note);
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
    // A 3D movie is filmed on a hidden copy of the 3D stage, so the video shows the real cast.
    const movie = this.movie;
    let film: MovieWorld3d | null = null;
    if (movie.mode === '3d') {
      try {
        film = createMovieWorld3d(document.body);
        film.canvas.style.visibility = 'hidden';
        film.setSize(VIDEO_W, VIDEO_H);
        film.setBackdrop(movie.scene);
      } catch {
        film = null;
      }
    }
    const set = film;
    let filmed = movie.scene;
    try {
      let saved: 'mov' | 'webm' | null = null;
      try {
        saved = await downloadMovieVideo(movie, {
          width: VIDEO_W,
          height: VIDEO_H,
          speechText: this.speechLabelFor,
          audioTrack: this.sounds.recordingTrack(),
          onAdvance: (from, to) => this.sounds.advance(movie, from, to),
          stage3d: set
            ? (samples: readonly ActorSample[], scene: SceneId) => {
                if (scene !== filmed) set.setBackdrop((filmed = scene));
                set.syncActors(samples, null);
                set.render();
                return set.canvas;
              }
            : undefined,
          headAt: set ? (id: string) => set.headAt(id) : undefined,
        });
      } catch {
        // A refused recorder or download must not leave the recording panel (it has no keys) up forever.
        saved = null;
      } finally {
        this.sounds.stop();
        film?.dispose();
      }
      if (!this.stillOnDone(run)) return;
      this.showDone(
        isOnBoard(this.movie.id),
        t(saved === 'mov' ? 'movie.export.videoDone' : saved ? 'movie.export.videoWebm' : 'movie.export.videoFail'),
      );
    } finally {
      if (run === this.run) this.exporting = false;
    }
  }

  /** Adds movies to the open board and returns the picture cards for all of it. */
  private addThumbs(movies: readonly Movie[], open: (movie: Movie) => void): GamePanelTile[] {
    for (const movie of movies) {
      const key = `movie-thumb-${this.thumbs.length}`;
      // shortcut: every picture loaded stays in memory until the board closes, free the far-off ones if boards reach hundreds.
      this.thumbs.push({ key, movie, texture: this.textures.createCanvas(key, THUMB_W, THUMB_H)! });
    }
    return this.thumbs.map((thumb) => ({
      texture: thumb.key,
      label: defaultTitle(thumb.movie),
      onClick: () => open(thumb.movie),
      onHover: (over) => {
        // Leaving puts the still picture back.
        if (!over) this.paintThumb(thumb, stillTime(thumb.movie));
        this.playingThumb = over ? { key: thumb.key, t: 0, due: 0 } : null;
      },
    }));
  }

  /** A board: the ways out, and every movie as a picture that opens it, in one list that scrolls. */
  private showBoard(
    phase: 'gallery' | 'others',
    movies: readonly Movie[],
    copy: string,
    open: (movie: Movie) => void,
    view: BoardView = 'all',
    onEnd?: () => void,
  ): void {
    this.phase = phase;
    this.pausePlayback();
    this.hideStudioChrome();
    this.teardown3d();
    this.cameras.main.setBackgroundColor(PAGE);
    const yours = phase === 'gallery';
    this.dropThumbs();
    this.openPanel({
      pill: t(yours ? 'movie.gallery.pill' : 'movie.others.pill'),
      title: t(yours ? 'movie.gallery.title' : view === 'all' ? 'movie.others.title' : `movie.${view}.title`),
      tabs: yours
        ? undefined
        : BOARD_VIEWS.map((tab) => ({ label: t(`movie.tab.${tab}`), open: tab === view, onClick: () => void this.showOthers(tab) })),
      copy: movies.length ? undefined : copy,
      note: movies.length ? t(yours ? 'movie.gallery.note' : view === 'all' ? 'movie.others.note' : `movie.${view}.note`) : undefined,
      tiles: this.addThumbs(movies, open),
      scroll: true,
      onEnd,
      buttons: [
        { label: t('movie.new'), onClick: () => this.showStart(), primary: true, newRow: true },
        yours
          ? { label: t('movie.others'), onClick: () => void this.showOthers() }
          : { label: t('movie.gallery'), onClick: () => this.showGallery() },
        ...(yours ? [] : [{ label: t('movie.account'), onClick: () => void this.showAccount() }]),
      ],
    });
  }

  /** Your movies: everything saved on this device, newest first. */
  private showGallery(): void {
    const movies = [...this.library.privateMovies, ...this.library.postedMovies].filter(
      (movie, n, all) => all.findIndex((other) => other.id === movie.id) === n,
    );
    this.showBoard('gallery', movies, t('movie.gallery.empty'), (movie) => this.showMine(movie));
  }

  /** Gives a saved movie a new name on the device. Null when it could not be saved. */
  private renameSaved(movie: Movie, name: string): Movie | null {
    const next = renameMovie(this.library, movie.id, name);
    if (!saveLibrary(next)) return null;
    this.library = next;
    return setTitle(movie, name);
  }

  /** One of the player's own movies: open it, name it, or post it. Once posted it opens to watch only. */
  private showMine(movie: Movie, note?: string): void {
    const posted = isOnBoard(movie.id);
    this.openPanel({
      pill: t('movie.gallery.pill'),
      title: defaultTitle(movie),
      note: note ?? (posted ? t('movie.name.posted') : undefined),
      buttons: [
        { label: t('movie.post.watch'), onClick: () => this.openMovie(movie, posted ? () => this.showGallery() : null), primary: true },
        {
          label: t('movie.name'),
          onClick: () =>
            this.askName(movie.title, (name) => {
              if (this.phase !== 'gallery') return;
              if (!name) return this.showMine(movie, t('movie.name.refused'));
              const named = this.renameSaved(movie, name);
              this.showMine(named ?? movie, named ? undefined : t('movie.saveFailed.copy'));
            }),
        },
        { label: t('movie.post'), onClick: () => this.postIt(movie, (refused) => this.showMine(movie, refused)) },
        { label: t('movie.post.back'), onClick: () => this.showGallery(), newRow: true },
      ],
    });
  }

  /** Others' movies: the newest ones posted by anyone, with older ones added as the list is scrolled. */
  private async showOthers(view: BoardView = this.boardView): Promise<void> {
    this.boardView = view;
    const run = this.run;
    const listed: BoardEntry[] = [];
    const open = (movie: Movie): void => this.showPost(listed.find((entry) => entry.movie === movie)!);
    const show = (entries: readonly BoardEntry[], copy: string, onEnd?: () => void): void => {
      listed.push(...entries);
      this.showBoard('others', entries.map((entry) => entry.movie), copy, open, view, onEnd);
    };
    if (!this.boardDb) return show([], t('movie.others.failed'));
    show([], t('movie.others.loading'));
    const user = await boardSignIn();
    const [found, owner] = user
      ? await Promise.all([
          view === 'all' ? readBoard(this.boardDb, user) : readShelf(this.boardDb, user, view),
          isBoardOwner(this.boardDb, user),
        ])
      : [null, false];
    // What the owner posted before being made the owner, or as a guest, is not on the shelf yet.
    const late =
      user && owner && found && view === 'owner' && (await shelveOwnPosts(this.boardDb, user, found, loadLibrary().postedMovies)) > 0;
    const entries = late ? await readShelf(this.boardDb, user, 'owner') : found;
    if (run !== this.run || this.phase !== 'others' || view !== this.boardView) return;
    this.boardOwner = owner;
    if (!entries) show([], t('movie.others.failed'));
    else {
      let asked = false;
      let board: GamePanel | null = null;
      const addOlder = async (): Promise<void> => {
        if (asked || !listed.length) return;
        asked = true;
        const last = listed[listed.length - 1]!.key;
        const who = await boardSignIn();
        const older =
          who &&
          (await (view === 'all'
            ? readBoard(this.boardDb, who, undefined, undefined, last)
            : readShelf(this.boardDb, who, view, undefined, undefined, last)));
        if (run !== this.run || board !== this.panel) return;
        // An empty answer is the end of the list; a failed one is asked for again at the next scroll.
        asked = older?.length === 0;
        if (!older?.length) return;
        listed.push(...older);
        board?.update({ tiles: this.addThumbs(older.map((entry) => entry.movie), open) });
      };
      show(entries, t(view === 'all' ? 'movie.others.empty' : `movie.${view}.empty`), () => void addOlder());
      board = this.panel;
    }
  }

  /**
   * Who this device is on the shared board: its account id, whether it is the owner, and a way
   * to sign in. The id is what the site owner lists under `movieOwners` in Firebase.
   */
  private async showAccount(note?: string): Promise<void> {
    const run = this.run;
    const back = { label: t('movie.post.back'), onClick: () => void this.showOthers(), newRow: true };
    this.openPanel({ pill: t('movie.others.pill'), title: t('movie.account.title'), copy: t('movie.others.loading'), buttons: [back] });
    const user = this.boardDb ? await boardSignIn() : null;
    const owner = user !== null && (await isBoardOwner(this.boardDb, user));
    if (run !== this.run || this.phase !== 'others') return;
    if (!user) {
      this.openPanel({ pill: t('movie.others.pill'), title: t('movie.account.title'), copy: t('movie.others.failed'), buttons: [back] });
      return;
    }
    this.boardOwner = owner;
    this.openPanel({
      pill: t('movie.others.pill'),
      title: t('movie.account.title'),
      copy: `${t(user.guest ? 'movie.account.guest' : 'movie.account.signedIn')} ${t(owner ? 'movie.account.owner' : 'movie.account.notOwner')}`,
      chain: `ID: ${user.uid}`,
      note,
      buttons: [
        {
          label: t('movie.account.copy'),
          primary: true,
          onClick: () =>
            void navigator.clipboard
              ?.writeText(user.uid)
              .then(() => true, () => false)
              .then((copied) => this.phase === 'others' && void this.showAccount(t(copied ? 'movie.account.copied' : 'movie.account.copyFailed'))),
        },
        ...(user.guest
          ? [
              {
                label: t('movie.account.signIn'),
                onClick: () =>
                  // Loaded on demand, like the rest of sign-in: making a movie needs none of it.
                  void import('../../presentation/ui/authPanel').then(({ showAuthPanel }) =>
                    showAuthPanel({
                      mode: 'login',
                      onAuthed: () => this.phase === 'others' && void this.showAccount(),
                      onClose: () => undefined,
                    }),
                  ),
              },
            ]
          : []),
        back,
      ],
    });
  }

  /** One movie on the Others' board: watch it, and report it or (your own) delete it. */
  private showPost(entry: BoardEntry, step: 'menu' | 'sure' | 'ban' | 'busy' = 'menu', note?: string): void {
    const back = { label: t('movie.post.back'), onClick: () => void this.showOthers(), newRow: true };
    const sure = step === 'sure' || step === 'ban';
    const ban = step === 'ban';
    // The owner's extra keys: pick the movie for For you (or drop it), and ban someone else's.
    const listed = this.boardView === 'forYou';
    const ownerKeys = this.boardOwner
      ? [
          {
            label: t(listed ? 'movie.post.unfeature' : 'movie.post.feature'),
            onClick: () => void this.actOnPost(entry, listed ? 'unfeature' : 'feature'),
            newRow: true,
          },
          ...(entry.mine ? [] : [{ label: t('movie.post.ban'), onClick: () => this.showPost(entry, 'ban') }]),
        ]
      : [];
    this.openPanel({
      pill: t('movie.others.pill'),
      title: ban ? t('movie.post.banTitle') : sure ? t('movie.post.sureTitle') : defaultTitle(entry.movie),
      copy: ban ? t('movie.post.banCopy') : sure ? t('movie.post.sureCopy') : entry.mine ? t('movie.post.mine') : undefined,
      note: step === 'busy' ? t('movie.post.busy') : note,
      buttons:
        step === 'busy'
          ? [back]
          : sure
            ? [
                { label: t(ban ? 'movie.post.ban' : 'movie.post.yes'), onClick: () => void this.actOnPost(entry, ban ? 'ban' : 'delete') },
                { ...back, primary: true, newRow: false },
              ]
            : [
                { label: t('movie.post.watch'), onClick: () => this.openMovie(entry.movie, () => void this.showOthers()), primary: true },
                entry.mine
                  ? { label: t('movie.post.delete'), onClick: () => this.showPost(entry, 'sure') }
                  : { label: t('movie.post.report'), onClick: () => void this.actOnPost(entry, 'report') },
                ...ownerKeys,
                back,
              ],
    });
  }

  /** Deletes the player's own post, or reports someone else's, then says how that went. */
  private async actOnPost(entry: BoardEntry, act: 'delete' | 'report' | 'ban' | 'feature' | 'unfeature'): Promise<void> {
    const run = this.run;
    this.showPost(entry, 'busy');
    const user = await boardSignIn();
    const db = this.boardDb;
    const send = {
      delete: (who: BoardUser) => deleteFromBoard(db, who, entry.key),
      report: (who: BoardUser) => reportOnBoard(db, who, entry.key),
      ban: (who: BoardUser) => banFromBoard(db, who, entry),
      feature: (who: BoardUser) => setOnShelf(db, who, 'forYou', entry.key, true),
      unfeature: (who: BoardUser) => setOnShelf(db, who, 'forYou', entry.key, false),
    }[act];
    const done = user !== null && (await send(user));
    if (run !== this.run || this.phase !== 'others') return;
    // A report hides the movie here even when it could not be sent; everything else must really happen.
    if (act !== 'report' && !done) return this.showPost(entry, 'menu', t(act === 'delete' ? 'movie.post.deleteFailed' : 'movie.post.ownerFailed'));
    const said = ({ delete: 'deleted', report: 'reported', ban: 'banned', feature: 'featured', unfeature: 'unfeatured' } as const)[act];
    this.openPanel({
      pill: t('movie.others.pill'),
      title: t(`movie.post.${said}`),
      copy: t(act === 'report' && !done ? 'movie.post.hiddenCopy' : `movie.post.${said}Copy`),
      buttons: [{ label: t('movie.post.back'), onClick: () => void this.showOthers(), primary: true }],
    });
  }

  /**
   * Opens a movie in the studio. With a way back it can only be watched: that is every movie that
   * came from someone else, and the player's own once posted.
   */
  private openMovie(movie: Movie, watchBack: (() => void) | null): boolean {
    this.beginStudio(movie.mode);
    // A blocked 3D stage falls back to 2D, where the 3D cast would not fit.
    if (this.movie.mode !== movie.mode) return false;
    this.watchBack = watchBack;
    this.movie = watchBack ? movie : { ...movie, visibility: 'draft' };
    this.brush = null;
    this.tab = 'scene';
    this.buildStudio();
    this.flash(t('movie.tip.linkOpened'));
    return true;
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
    const layout = hud.layoutFor(this.scale.width, this.scale.height, this.tab, this.movie.mode, this.watchBack !== null);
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
      canTurn: this.movie.actors.find((actor) => actor.id === this.selectedId)?.kind === 'character',
      erasing: this.erasing,
      watching: this.watchBack !== null,
    };
  }

  /** Which cell of the open tab is switched on. */
  private activeCell(): string | null {
    switch (this.tab) {
      case 'scene':
        return sceneAt(this.movie, this.playhead);
      case 'cast':
        return this.brush?.kind === 'character' ? this.brush.variant : null;
      case 'prop':
        return this.brush?.kind === 'object' ? this.brush.variant : null;
      case 'pose':
        return this.pose;
      case 'say':
        return this.speech;
      case 'fx':
        return this.effect;
      case 'music':
        return this.movie.music ?? MUSIC_NONE;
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
      {
        // At the start this sets the opening scene; further along it cuts to the scene there.
        const cut = setSceneAt(this.movie, this.playhead, id as SceneId);
        if (cut) this.movie = cut;
        else this.flash(t('movie.tip.cutsFull'));
        break;
      }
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
        // The Type cell opens its text box from the raw press (see onRawRelease).
        if (id === SPEECH_RECORD) {
          void this.recordLine();
          return;
        }
        if (id === SPEECH_TYPE) {
          if (!this.customLine) break;
          this.speech = SPEECH_TYPE;
        } else if (id === SPEECH_MUTE || isSpeechId(id)) {
          this.speech = id;
        } else {
          break;
        }
        this.erasing = false;
        this.speakSelected();
        break;
      }
      case 'fx': {
        if (id === EFFECT_CLEAR) {
          this.pausePlayback();
          const before = movieCues(this.movie).length;
          this.movie = clearCuesAt(this.movie, this.playhead);
          this.flash(t(movieCues(this.movie).length < before ? 'movie.tip.fxCleared' : 'movie.tip.fxNone'));
          this.redrawStage();
          return;
        }
        if (!isEffectId(id)) break;
        this.effect = id;
        this.erasing = false;
        this.brush = null;
        this.pausePlayback();
        this.sounds.playEffect(id);
        break;
      }
      case 'music': {
        if (id !== MUSIC_NONE && !isMusicId(id)) break;
        this.pausePlayback();
        this.movie = setMusic(this.movie, id);
        if (this.movie.music) this.sounds.previewMusic(this.movie.music);
        this.flash(t('movie.tip.musicSet', { name: t(`movie.music.${this.movie.music ?? MUSIC_NONE}`) }));
        this.redrawStage();
        return;
      }
      case 'length': {
        const seconds = Number(id);
        const was = this.movie.duration;
        if (was !== seconds) this.pausePlayback();
        this.movie = setDuration(this.movie, seconds);
        if (this.playhead > this.movie.duration) this.playhead = this.movie.duration;
        break;
      }
    }
    this.hud?.setTip(this.tipCopy());
    this.redrawStage();
  }

  private pressTransport(key: TransportKey): void {
    switch (key) {
      case 'play':
        if (this.playing) this.pausePlayback();
        else {
          if (this.playhead >= this.movie.duration - 0.05) this.playhead = 0;
          this.playing = true;
        }
        break;
      case 'rewind':
        this.pausePlayback();
        this.playhead = 0;
        break;
      case 'key':
        this.addKeyframeHere();
        break;
      case 'turn': {
        const actor = this.movie.actors.find((a) => a.id === this.selectedId);
        if (actor?.kind !== 'character') {
          this.flash(t('movie.tip.needTurn'));
          break;
        }
        this.pausePlayback();
        this.movie = turnActor(this.movie, actor.id, this.playhead);
        break;
      }
      case 'erase':
        this.erasing = !this.erasing;
        if (this.erasing) this.brush = null;
        this.hud?.setTip(this.tipCopy());
        break;
      case 'finish':
        if (this.watchBack) {
          const back = this.watchBack;
          this.watchBack = null;
          back();
        } else this.showFinish();
        break;
    }
    this.redrawStage();
  }

  private scrub(fraction: number, done: boolean): void {
    if (done) return;
    this.pausePlayback();
    this.playhead = fraction * this.movie.duration;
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
    if (this.watchBack) return t('movie.tip.linkOpened');
    if (this.erasing) return t('movie.tip.erase');
    if (!canFinish(this.movie)) return t('movie.tip.needCast');
    if (this.tab === 'scene') return t('movie.tip.cut');
    if (this.tab === 'pose') return t('movie.tip.pose');
    if (this.tab === 'say') return t('movie.tip.say');
    if (this.tab === 'fx') return t('movie.tip.fx');
    if (this.tab === 'music') return t('movie.tip.music');
    if (this.selectedId) return t('movie.tip.drag');
    if (this.brush?.kind === 'character') return t('movie.tip.placeChar');
    if (this.brush?.kind === 'object') return t('movie.tip.placeObj');
    return t('movie.tip.idle');
  }

  // ---------------------------------------------------------------- speech, effects

  /** What the speech brush puts on a keyframe, or undefined when the Type cell has no line yet. */
  private sayBrush(): SpeechId | typeof SPEECH_MUTE | { text: string } | undefined {
    if (this.speech !== SPEECH_TYPE) return this.speech;
    return this.customLine ? { text: this.customLine } : undefined;
  }

  /** Puts the chosen line on the selected character at the playhead, and says what happened. */
  private speakSelected(): void {
    const say = this.sayBrush();
    if (!this.selectedId || say === undefined) return;
    const actor = this.movie.actors.find((a) => a.id === this.selectedId);
    if (actor?.kind !== 'character') {
      this.flash(t('movie.tip.needCharacter'));
      return;
    }
    this.pausePlayback();
    this.movie = setActorSpeech(this.movie, this.selectedId, this.playhead, say);
    const line = typeof say === 'object' ? ('text' in say ? brief(say.text) : '♪') : say === SPEECH_MUTE ? null : t(`movie.say.${say}`);
    this.flash(line === null ? t('movie.tip.speechMuted') : t('movie.tip.speechSet', { line }));
  }

  /** Records a line from the microphone and puts it on the selected character at the playhead. */
  private async recordLine(): Promise<void> {
    const actorId = this.selectedId;
    if (this.movie.actors.find((a) => a.id === actorId)?.kind !== 'character' || !actorId) {
      this.flash(t('movie.tip.needCharacter'));
      return;
    }
    if (this.recording) return;
    this.recording = true;
    const run = this.run;
    const at = this.playhead;
    this.pausePlayback();
    this.flash(t('movie.tip.recording'));
    try {
      const clip = await recordVoice(SPEECH_HOLD);
      // The player may have left the studio while the microphone was listening.
      if (run !== this.run || this.phase !== 'studio') return;
      const id = `v-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
      if (!clip || !(await this.sounds.addVoice(id, clip))) {
        this.flash(t('movie.tip.micBlocked'));
        return;
      }
      if (run !== this.run || this.phase !== 'studio') return;
      this.movie = setActorSpeech(this.movie, actorId, at, { voice: id });
      this.sounds.playVoice(id);
      this.flash(t('movie.tip.recorded'));
      this.redrawStage();
    } finally {
      this.recording = false;
    }
  }

  /** Opens a movie that arrived in the page's link, ready to play. */
  private async openLinked(code: string): Promise<void> {
    const run = this.run;
    const shared = await decodeMovie(code);
    // Only if the player has not already started something of their own.
    if (run !== this.run || this.phase !== 'start') return;
    history.replaceState(null, '', location.href.split('#')[0]);
    if (!shared) return;
    this.openMovie(shared, () => this.showStart());
  }

  /** The player sent a line from the typing bar. */
  private sayTyped(value: string): void {
    this.lineBar?.close();
    if (this.phase !== 'studio') return;
    const line = cleanLine(value);
    if (!line) {
      this.flash(t('movie.tip.lineBlocked'));
      return;
    }
    this.customLine = line;
    this.speech = SPEECH_TYPE;
    this.erasing = false;
    if (this.selectedId) this.speakSelected();
    else this.flash(t('movie.tip.lineReady', { line: brief(line) }));
    this.redrawStage();
  }

  /** True when a raw press on the page landed on the Type cell of the Say tab. */
  private overTypeCell(event: TouchEvent | MouseEvent): boolean {
    if (this.phase !== 'studio' || this.tab !== 'say' || this.panel) return false;
    const at = 'changedTouches' in event ? event.changedTouches[0] : event;
    const box = this.hud?.cellBox(SPEECH_TYPE);
    if (!at || !box) return false;
    const point = toGamePoint(at.clientX, at.clientY, this.game.canvas.getBoundingClientRect(), {
      width: this.scale.width,
      height: this.scale.height,
    });
    return !!point && pointInBox(point.x, point.y, box);
  }

  private readonly onRawPress = (event: TouchEvent | MouseEvent): void => {
    this.pressedTypeCell = this.overTypeCell(event);
  };

  private readonly onRawRelease = (event: TouchEvent | MouseEvent): void => {
    const pressed = this.pressedTypeCell;
    this.pressedTypeCell = false;
    if (!pressed || !this.overTypeCell(event)) return;
    this.lineBar?.open(this.customLine, { placeholder: t('movie.say.placeholder'), sendLabel: t('movie.say.send') });
  };

  /** Stamps the chosen effect on the timeline where the stage was tapped, then plays it once. */
  private placeEffect(sx: number, sy: number): void {
    this.pausePlayback();
    const x = (sx - this.stage.x) / this.stage.w;
    const y = (sy - this.stage.y) / this.stage.h;
    const next = addCue(this.movie, this.effect, this.playhead, x, y);
    if (!next) {
      this.flash(t('movie.tip.fxFull'));
      return;
    }
    this.movie = next;
    this.flash(t('movie.tip.fxAdded', { name: t(`movie.fx.${this.effect}`), t: this.playhead.toFixed(1) }));
    this.preview = { back: this.playhead, until: this.playhead + EFFECT_SECONDS[this.effect] };
    this.playing = true;
    this.redrawStage();
  }

  /** A point of the screen as the movie's own 0..1 coordinates: in 3D, the floor under it. */
  private stagePoint(sx: number, sy: number): { x: number; y: number } {
    if (this.movie.mode === '3d' && this.world3d) {
      return this.world3d.floorAt((sx - this.stage.x) / this.stage.w, (sy - this.stage.y) / this.stage.h);
    }
    return stageToNorm(this.stage, sx, sy);
  }

  private hitActorAt(sx: number, sy: number): string | null {
    if (this.movie.mode === '3d' && this.world3d) {
      return this.world3d.pickAt((sx - this.stage.x) / this.stage.w, (sy - this.stage.y) / this.stage.h);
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
            fontSize: `${mark.size}px`,
            fontStyle: '800',
            color: '#132033',
            align: 'center',
          })
          .setOrigin(0.5)
          .setDepth(4);
        this.speechLabels.set(mark.id, label);
      }
      label
        .setText(mark.text)
        .setFontSize(mark.size)
        .setLineSpacing(mark.lineH - label.getTextMetrics().fontSize)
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
    const set = sceneAt(this.movie, this.playhead);
    const { x, y, w, h } = this.stage;
    const effects = activeCues(this.movie, this.playhead);
    // A boom or a quake jolts the picture inside its frame.
    const shake = stageShake(effects, actorScale(this.stage));
    const jolted: StageRect = { x: x + shake.dx, y: y + shake.dy, w, h };

    this.frameGfx.clear();
    if (this.movie.mode === '3d' && this.world3d) {
      this.backdrop?.setVisible(false);
      this.actorGfx.clear();
      this.frameGfx.lineStyle(2, 0x9fd3ff, 0.3);
      this.frameGfx.strokeRoundedRect(x, y, w, h, 16);
      if (this.scene3d !== set) {
        this.world3d.setBackdrop(set);
        this.scene3d = set;
      }
      this.world3d.setShake(shake.dx, shake.dy);
      this.world3d.syncActors(samples, this.selectedId);
      this.world3d.render();
      // Bubbles and effects ride the Phaser layer so they sit above the Three.js cast.
      const world = this.world3d;
      this.syncSpeechLabels(
        drawSpeechMarks(this.actorGfx, jolted, samples, this.speechLabelFor, (id) => world.headAt(id)),
      );
      drawEffects(this.actorGfx, this.stage, effects);
      return;
    }

    const key = panelTexture(this, `bg-${set}`, w, h, (ctx, pw, ph) => paintBackdrop(ctx, pw, ph, set));
    this.backdrop?.setTexture(key).setPosition(jolted.x, jolted.y).setDisplaySize(w, h).setVisible(true);
    this.actorGfx.clear();
    this.syncSpeechLabels(
      drawActors2d(this.actorGfx, jolted, samples, this.selectedId, set, this.speechLabelFor),
    );
    drawEffects(this.actorGfx, this.stage, effects);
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
    // A tap on the stage only ever changes the movie, so a watched one takes none.
    if (this.watchBack) return;
    // The dock takes its own taps through its buttons.
    if (this.hud?.coversPoint(x, y)) return;
    if (x < this.stage.x || y < this.stage.y || x > this.stage.x + this.stage.w || y > this.stage.y + this.stage.h) {
      return;
    }

    if (this.tab === 'fx' && !this.erasing) {
      this.placeEffect(x, y);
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
        const say = this.sayBrush();
        if (actor?.kind === 'character' && say !== undefined) {
          this.movie = setActorSpeech(this.movie, hit, this.playhead, say);
        }
      }
      this.hud?.setTip(this.tipCopy());
      this.redrawStage();
      return;
    }

    if (this.brush) {
      const norm = this.stagePoint(x, y);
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
    if (this.preview) {
      // An effect's try-out ends where it began, so the next edit lands on the same beat.
      this.playhead = this.preview.back;
      this.preview = null;
    }
    this.sounds.stop();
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
    const norm = this.stagePoint(pointer.x, pointer.y);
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
