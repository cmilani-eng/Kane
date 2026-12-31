/**
 * GamePickerScene — the games hub, drawn in Phaser 4 in the old card style: navy panels with
 * a gold or green border and a slight tilt, pill tags, a heavy title and a 3D PLAY key.
 * Layout comes from the real canvas size and is rebuilt on resize and on locale change
 * (the canvas can be 0x0 when the scene is created). Tab / arrows move focus, Enter opens.
 * The header's buttons open sheets over the cards; only the site's owner gets the Admin one.
 * Under them are the pictures of the player and their friends, with who is online. The row opens
 * the invite sheet.
 *
 * Called by: src/main.ts (first scene). Reads: GAME_REGISTRY. Sizes: ./pickerLayout.
 */
import Phaser from 'phaser';
import { isReduceMotion } from '../../database/motionPrefs';
import { getFaces } from '../../social/faces';
import { isOwner } from '../../social/ownerState';
import { GAME_REGISTRY, type GameManifest } from '../../games/registry';
import {
  applyPickerDocumentChrome,
  getLocale,
  LOCALE_CHOICES,
  setLocale,
  subscribeLocale,
  t,
} from '../../i18n';
import { clearSearchParam } from './pickerUrl';
import { playSfx } from '../audio/sfx';
import {
  CARD_ART_PAD,
  CARD_RADIUS,
  GOLD_FILL,
  HUB_ACCENT,
  HUB_FONT,
  HUB_GOLD,
  HUB_INK,
  HUB_INK_DARK,
  HUB_MUTED,
  HUB_PILL,
  HUB_SUBTLE,
  LIVE_FILL,
  PILL_FILL,
  WARNING_FILL,
  paintBackdrop,
  paintBlob,
  paintCardGlow,
  paintCardPanel,
  paintCover,
  paintFaces,
  paintTitle,
} from '../ui/hubCardArt';
import type { HubSheet, HubSheetOptions } from '../ui/hubSheet';
import { INVITE_NOTICE_ID } from '../ui/hubSheet';
import { setPlaying } from '../ui/inviteKey';
import { showScoreboardPanel } from '../ui/scoreboardPanel';
import { isPhoneSizedScreen } from '../ui/screenSize';
import { takeAutoStartGameId } from './pickerAutoStart';
import {
  cardSizes,
  cardTiltDeg,
  clampScroll,
  coverHeight,
  FACE_H,
  FACE_W,
  facesFit,
  headerFit,
  maxScroll,
  nextFocus,
  pickerMetrics,
  type PickerDensity,
  type PickerMetrics,
} from './pickerLayout';

const PLAY_EDGE = 5;
const HEADER_BUTTON_GAP = 8;
const DRAG_PX = 10;

type Fill = { color: number; alpha: number };

interface PreparedCard {
  game: GameManifest;
  accent: string;
  edge: string;
  inner: Phaser.GameObjects.Container;
  /** Height the content needs, including the PLAY key and the padding. */
  natH: number;
  /** Padding inside this card; narrower cards use less. */
  pad: number;
  playH: number;
  blocked: boolean;
}

interface CardRef {
  game: GameManifest;
  index: number;
  container: Phaser.GameObjects.Container;
  glow: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Graphics;
  playFace: Phaser.GameObjects.Container;
  baseY: number;
  halfH: number;
  tilt: number;
  blocked: boolean;
  hovered: boolean;
}

interface HeaderButton {
  label: string;
  /** The profile, suggestion and admin sheets need Firebase, so they are fetched when first opened. */
  load: () => Promise<(options: HubSheetOptions) => HubSheet>;
}

function headerButtons(): HeaderButton[] {
  const admin: HeaderButton = {
    label: `🛡️ ${t('admin.title')}`,
    load: async () => (await import('../ui/adminPanel')).showAdminPanel,
  };
  return [
    ...(isOwner() ? [admin] : []),
    { label: `🏆 ${t('hub.scoreboard')}`, load: async () => showScoreboardPanel },
    { label: `🙂 ${t('hub.profile')}`, load: async () => (await import('../ui/profilePanel')).showProfilePanel },
    { label: `💡 ${t('hub.ideas')}`, load: async () => (await import('../ui/ideasPanel')).showIdeasPanel },
  ];
}

/** False when offline or the site is down: reloading then would lose the picker too. */
async function siteAnswers(): Promise<boolean> {
  try {
    return (await fetch('/', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(5000) })).ok;
  } catch {
    return false;
  }
}

function hexNumber(hex: string): number {
  return Number.parseInt(hex.slice(1), 16);
}

export class GamePickerScene extends Phaser.Scene {
  private page: Phaser.GameObjects.Container | null = null;
  private backdrop: Phaser.GameObjects.GameObject[] = [];
  private textureKeys: string[] = [];
  private artSeq = 0;
  private cards: CardRef[] = [];
  private focusIndex = -1;
  private scrollY = 0;
  private maxScrollY = 0;
  private builtFor = '';
  /** Where the profile pictures go, how many fit, and what is drawn there now. */
  private facesAt = { x: 0, y: 0, count: 1 };
  private facesDrawn: { of: ReturnType<typeof getFaces>; image: Phaser.GameObjects.Image } | null = null;
  private facesRing: Phaser.GameObjects.Graphics | null = null;
  private coverRebuildPending = false;
  private dpr = 1;
  private resizeTimer: Phaser.Time.TimerEvent | null = null;
  /** Polls for missed resize/DPR changes; must be cleared on shutdown. */
  private rebuildPoll: Phaser.Time.TimerEvent | null = null;
  private localeUnsub: (() => void) | null = null;
  private loadingText: Phaser.GameObjects.Text | null = null;
  private starting = false;
  private sheet: HubSheet | null = null;
  /** True from the press on a header button until its sheet is closed. */
  private sheetOpen = false;
  private header: { button: HeaderButton; ring: Phaser.GameObjects.Graphics }[] = [];
  /** Card pictures by URL: null while loading (the card shows a placeholder) or if it failed. */
  private covers = new Map<string, HTMLImageElement | null>();
  private closed = false;

  constructor() {
    super('GamePicker');
  }

  create(): void {
    this.starting = false;
    this.closed = false;
    for (const game of GAME_REGISTRY) this.coverFor(game); // start loading the pictures now
    this.focusIndex = -1;
    this.scrollY = 0;
    this.builtFor = '';
    this.input.keyboard?.addCapture('TAB');
    this.input.keyboard?.on('keydown', this.onKey, this);
    this.input.on('wheel', this.onWheel, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.scale.on('resize', this.onResize, this);
    this.localeUnsub = subscribeLocale(() => {
      applyPickerDocumentChrome();
      this.rebuild();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);
    // Safety net for a size or pixel-ratio change that sends no resize event.
    // rebuild() no-ops when the layout key is unchanged.
    this.rebuildPoll = this.time.addEvent({ delay: 400, loop: true, callback: () => this.rebuild() });
    setPlaying(this.game, null);
    applyPickerDocumentChrome();
    this.rebuild();
    this.autoStartFromUrl();
    clearSearchParam('game');
  }

  private onShutdown(): void {
    this.closed = true;
    this.input.keyboard?.off('keydown', this.onKey, this);
    this.input.keyboard?.removeCapture('TAB');
    this.input.off('wheel', this.onWheel, this);
    this.input.off('pointermove', this.onPointerMove, this);
    this.scale.off('resize', this.onResize, this);
    this.localeUnsub?.();
    this.localeUnsub = null;
    this.resizeTimer?.remove();
    this.resizeTimer = null;
    this.rebuildPoll?.remove();
    this.rebuildPoll = null;
    this.sheet?.close(); // a game link can start a game while the sheet is open
    this.teardown();
  }

  private onResize(): void {
    this.resizeTimer?.remove();
    this.resizeTimer = this.time.delayedCall(60, () => this.rebuild());
  }

  private autoStartFromUrl(): void {
    const autoGame = takeAutoStartGameId(window.location.search);
    const game = autoGame ? GAME_REGISTRY.find((g) => g.id === autoGame) : undefined;
    if (!game || this.isBlocked(game)) return;
    this.time.delayedCall(300, () => void this.startGame(game, true));
  }

  /**
   * A card's picture, or null while it is still loading. Until it arrives the card draws a
   * placeholder of the same size, and the page is rebuilt once when the picture is ready.
   */
  private coverFor(game: GameManifest): HTMLImageElement | null {
    if (!game.cover) return null;
    const url = `${import.meta.env.BASE_URL}${game.cover}`;
    if (this.covers.has(url)) return this.covers.get(url) ?? null;
    this.covers.set(url, null);
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      this.covers.set(url, image);
      if (this.closed || this.coverRebuildPending) return;
      // Several covers land together: rebuild the page once, not once per picture.
      this.coverRebuildPending = true;
      window.setTimeout(() => {
        this.coverRebuildPending = false;
        if (this.closed) return;
        this.builtFor = '';
        this.rebuild();
      }, 80);
    };
    // A missing picture just leaves the placeholder: the card still works.
    image.onerror = () => {
      this.covers.set(url, null);
    };
    image.src = url;
    return null;
  }

  private isBlocked(game: GameManifest): boolean {
    return !!game.bigScreenOnly && isPhoneSizedScreen(this.scale.width, this.scale.height);
  }

  // ---------------------------------------------------------------- build

  private rebuild(): void {
    const { width, height } = this.scale;
    const metrics = pickerMetrics(width, GAME_REGISTRY.length, height);
    if (!metrics || height < 1) return; // no size yet: wait for the resize
    this.dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const key = `${width}x${height}|${getLocale()}|${this.dpr}|${metrics.density}|${isOwner()}|${getFaces().length > 0}`;
    if (key === this.builtFor) {
      this.drawFaces(); // somebody came online or left: only their row changes
      return;
    }
    this.builtFor = key;
    this.teardown();
    this.buildBackdrop(width, height);
    this.buildPage(metrics, width, height);
  }

  private teardown(): void {
    this.tweens.killAll();
    this.page?.destroy(true);
    this.page = null;
    this.facesDrawn = null;
    this.facesRing = null;
    for (const obj of this.backdrop) obj.destroy();
    this.backdrop = [];
    for (const key of this.textureKeys) this.textures.remove(key);
    this.textureKeys = [];
    this.cards = [];
    this.header = [];
  }

  private addArt(
    canvas: HTMLCanvasElement,
    w: number,
    h: number,
    x: number,
    y: number,
  ): Phaser.GameObjects.Image {
    const key = `hub-art-${this.artSeq++}`;
    this.textures.addCanvas(key, canvas);
    this.textureKeys.push(key);
    return this.add.image(x, y, key).setDisplaySize(w, h);
  }

  private text(
    x: number,
    y: number,
    value: string,
    style: Phaser.Types.GameObjects.Text.TextStyle,
  ): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, value, { fontFamily: HUB_FONT, ...style })
      .setResolution(this.dpr);
  }

  private buildBackdrop(width: number, height: number): void {
    const bg = this.addArt(paintBackdrop(width, height, this.dpr), width, height, 0, 0)
      .setOrigin(0, 0)
      .setDepth(0);
    this.backdrop.push(bg);

    const vmax = Math.max(width, height) / 100;
    const size = 42 * vmax;
    const blobs = [
      { color: '#ff4fd8', alpha: 0.32, x: 11 * vmax, y: 7 * vmax, ms: 18000 },
      { color: '#33d1ff', alpha: 0.32, x: width - 5 * vmax, y: height * 0.3 + 21 * vmax, ms: 23000 },
      { color: '#ffd23f', alpha: 0.22, x: width * 0.2 + 21 * vmax, y: height - 3 * vmax, ms: 27000 },
    ];
    for (const spec of blobs) {
      const blob = this.addArt(paintBlob(size, spec.color, this.dpr), size, size, spec.x, spec.y)
        .setAlpha(spec.alpha)
        .setDepth(1);
      this.backdrop.push(blob);
      if (!isReduceMotion()) {
        this.tweens.add({
          targets: blob,
          x: spec.x + 6 * vmax,
          y: spec.y + 4 * vmax,
          duration: spec.ms,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    }
  }

  private buildPage(m: PickerMetrics, width: number, height: number): void {
    const reduce = isReduceMotion();
    const page = this.add.container(0, 0).setDepth(10);
    this.page = page;
    const left = (width - m.contentW) / 2;
    const right = left + m.contentW;
    const chrome = m.chrome;
    let y = chrome.top;

    // Language chips, right-aligned like the old header.
    const chipY = y + 24;
    let chipRight = right;
    for (const choice of [...LOCALE_CHOICES].reverse()) {
      page.add(this.localeChip(choice, chipRight - 24, chipY));
      chipRight -= 48 + 8;
    }
    const languageWord = this.text(chipRight - 4, chipY, t('menu.language'), {
      fontSize: '12px',
      color: HUB_SUBTLE,
    }).setOrigin(1, 0.5);
    page.add(languageWord);

    // The buttons go left on the same row, where they take no height from the cards. On a phone
    // only the first one fits there, and the rest get a row of their own.
    const buttons = headerButtons().map((button, i) => this.headerButton(button, GAME_REGISTRY.length + i));
    page.add(buttons.map((b) => b.box));
    const rowWidth = (row: typeof buttons): number =>
      row.reduce((sum, b) => sum + b.width + HEADER_BUTTON_GAP, -HEADER_BUTTON_GAP);
    const place = (row: typeof buttons, scale: number, rowY: number): void => {
      let x = left;
      for (const b of row) {
        b.box.setScale(scale).setPosition(x + (b.width * scale) / 2, rowY);
        x += (b.width + HEADER_BUTTON_GAP) * scale;
      }
    };
    const chipsW = right - chipRight - 8;
    const fitBeside = (row: typeof buttons): ReturnType<typeof headerFit> =>
      headerFit(m.contentW, rowWidth(row), chipsW, right - (chipRight - 4) + languageWord.width);
    let fit = fitBeside(buttons);
    if (fit.buttonScale === 1) {
      place(buttons, 1, chipY);
    } else {
      const first = buttons.slice(0, 1);
      const rest = buttons.slice(1);
      fit = fitBeside(first);
      place(first, fit.buttonScale, chipY);
      place(rest, Math.min(1, m.contentW / rowWidth(rest)), chipY + 56);
      y += 56;
    }
    languageWord.setVisible(fit.showLanguageWord);
    y += 48 + chrome.afterHeader;

    const title = paintTitle(t('hub.title'), m.titleSize, this.dpr);
    const subtitle = this.text(width / 2, 0, t('hub.subtitle'), {
      fontSize: `${chrome.subtitleSize}px`,
      color: HUB_MUTED,
      align: 'center',
      wordWrap: { width: m.contentW },
    }).setOrigin(0.5, 0);
    if (getFaces().length > 0) {
      const { beside, count } = facesFit(m.contentW, Math.max(title.width, subtitle.width));
      this.facesAt = { x: left - 9, y, count }; // the first tile lines up with the buttons
      this.facesRing = this.add.graphics().setVisible(this.focusIndex === GAME_REGISTRY.length + this.header.length);
      page.add(this.facesRing);
      this.header.push({ button: this.inviteButton(null), ring: this.facesRing });
      this.drawFaces();
      if (!beside) y += FACE_H + chrome.afterHeader;
    }
    const titleImg = this.addArt(title.canvas, title.width, title.height, width / 2, y + title.height / 2);
    titleImg.setRotation(reduce ? 0 : Phaser.Math.DegToRad(-2));
    page.add(titleImg);
    y += title.height + chrome.afterTitle;

    page.add(subtitle.setY(y));
    y += subtitle.height + chrome.afterSubtitle;

    const prepared = GAME_REGISTRY.map((game) => this.prepareCard(game, m.cardW, width, height, m.density));
    for (let i = 0; i < prepared.length; i += m.columns) {
      const row = prepared.slice(i, i + m.columns);
      const rowH = Math.max(...row.map((p) => p.natH));
      const rowW = row.length * m.cardW + (row.length - 1) * m.gap;
      const rowLeft = left + (m.contentW - rowW) / 2;
      row.forEach((p, col) => {
        const cx = rowLeft + col * (m.cardW + m.gap) + m.cardW / 2;
        const ref = this.finishCard(p, cx, y + rowH / 2, m.cardW, rowH, i + col, reduce);
        page.add(ref.container);
        this.cards.push(ref);
      });
      y += rowH + m.gap;
    }

    y += chrome.beforeFooter;
    const footerY = y + 24;
    this.buildFooter(page, width, footerY);
    y = footerY + 24 + chrome.afterFooter;

    this.maxScrollY = maxScroll(y, height);
    this.scrollY = clampScroll(this.scrollY, this.maxScrollY);
    page.setY(-this.scrollY);
    // The header buttons come after the cards.
    if (this.focusIndex >= this.cards.length + this.header.length) this.focusIndex = -1;
    for (const ref of this.cards) this.refreshCard(ref, false);
  }

  /** The key at the end of the pictures. Pressing a friend's picture opens the same sheet, with them picked. */
  private inviteButton(friend: string | null): HeaderButton {
    return {
      label: t('invite.button'),
      load: async () => {
        const { showInvitePanel } = await import('../ui/invitePanel');
        return (options) => showInvitePanel(options, friend, (game) => void this.startGame(game));
      },
    };
  }

  /** Draws the profile pictures again when they have changed. */
  private drawFaces(): void {
    const faces = getFaces();
    if (!this.page || faces.length === 0 || this.facesDrawn?.of === faces) return;
    const { x, y, count } = this.facesAt;
    const row = paintFaces(faces, count, this.dpr, {
      online: t('social.online'),
      noName: t('social.noName'),
      invite: t('invite.button'),
    });
    const old = this.facesDrawn?.image;
    const image = this.addArt(row.canvas, row.width, row.height, x, y).setOrigin(0, 0);
    image.setInteractive({ useHandCursor: true });
    image.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (pointer.getDistance() > DRAG_PX) return;
      const place = Math.floor((pointer.x - x) / FACE_W);
      const pressed = place < row.width / FACE_W - 1 ? faces[place] : undefined; // the last place is the key
      void this.openSheet(this.inviteButton(pressed && !pressed.me ? pressed.uid : null));
    });
    this.page.add(image);
    this.facesRing?.clear().lineStyle(3, hexNumber(HUB_ACCENT), 1).strokeRoundedRect(x - 2, y - 6, row.width + 4, row.height + 8, 16);
    this.facesDrawn = { of: faces, image };
    if (!old) return;
    const key = old.texture.key;
    old.destroy();
    this.textures.remove(key);
    this.textureKeys = this.textureKeys.filter((k) => k !== key);
  }

  private buildFooter(page: Phaser.GameObjects.Container, width: number, footerY: number): void {
    const year = this.text(0, footerY, t('hub.year', { n: new Date().getFullYear() }), {
      fontSize: '14px',
      color: HUB_SUBTLE,
    }).setOrigin(0, 0.5);
    const privacy = this.text(0, footerY, t('menu.privacy'), { fontSize: '14px', color: HUB_SUBTLE }).setOrigin(
      0,
      0.5,
    );
    const terms = this.text(0, footerY, t('menu.terms'), { fontSize: '14px', color: HUB_SUBTLE }).setOrigin(
      0,
      0.5,
    );
    const gap = 24;
    const total = year.width + privacy.width + terms.width + gap * 2;
    let x = (width - total) / 2;
    year.setX(x);
    x += year.width + gap;
    privacy.setX(x);
    x += privacy.width + gap;
    terms.setX(x);
    page.add([year, privacy, terms]);

    for (const [item, href] of [
      [privacy, '/privacy'],
      [terms, '/terms'],
    ] as const) {
      const line = this.add.graphics();
      line.lineStyle(1, hexNumber(HUB_SUBTLE), 1);
      line.lineBetween(item.x, footerY + item.height / 2, item.x + item.width, footerY + item.height / 2);
      const zone = this.add
        .zone(item.x + item.width / 2, footerY, item.width + 16, 48)
        .setInteractive({ useHandCursor: true });
      zone.on('pointerup', (pointer: Phaser.Input.Pointer) => {
        if (pointer.getDistance() > DRAG_PX) return;
        window.location.href = href;
      });
      page.add([line, zone]);
    }
  }

  private localeChip(
    choice: { id: (typeof LOCALE_CHOICES)[number]['id']; short: string },
    x: number,
    y: number,
  ): Phaser.GameObjects.Container {
    const selected = choice.id === getLocale();
    const face = this.add.graphics();
    face.fillStyle(selected ? 0xffe28a : 0xffffff, selected ? 1 : 0.1);
    face.fillRoundedRect(-24, -24, 48, 48, 12);
    const label = this.text(0, 0, choice.short, {
      fontSize: '14px',
      fontStyle: '800',
      color: selected ? HUB_INK_DARK : HUB_INK,
    }).setOrigin(0.5);
    const zone = this.add.zone(0, 0, 48, 48).setInteractive({ useHandCursor: true });
    zone.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (pointer.getDistance() > DRAG_PX || getLocale() === choice.id) return;
      playSfx('ui');
      setLocale(choice.id);
    });
    return this.add.container(x, y, [face, label, zone]);
  }

  // ---------------------------------------------------------------- header buttons

  private headerButton(button: HeaderButton, slot: number): { box: Phaser.GameObjects.Container; width: number } {
    const label = this.text(0, 0, button.label, {
      fontSize: '14px',
      fontStyle: '800',
      color: HUB_GOLD,
      padding: { y: 2 }, // room for the emoji, which stands taller than the letters
    }).setOrigin(0.5);
    const w = Math.ceil(label.width + 28);
    const face = this.add.graphics();
    face.fillStyle(hexNumber(HUB_GOLD), 0.12);
    face.fillRoundedRect(-w / 2, -24, w, 48, 12);
    face.lineStyle(1.5, hexNumber(HUB_GOLD), 0.55);
    face.strokeRoundedRect(-w / 2, -24, w, 48, 12);
    const ring = this.add.graphics();
    ring.lineStyle(3, hexNumber(HUB_ACCENT), 1);
    ring.strokeRoundedRect(-w / 2 - 4, -28, w + 8, 56, 16);
    ring.setVisible(this.focusIndex === slot);
    this.header.push({ button, ring });
    const zone = this.add.zone(0, 0, w, 48).setInteractive({ useHandCursor: true });
    zone.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (pointer.getDistance() > DRAG_PX) return;
      void this.openSheet(button);
    });
    return { box: this.add.container(0, 0, [face, label, ring, zone]), width: w };
  }

  private async openSheet({ load }: HeaderButton): Promise<void> {
    if (this.sheetOpen || this.starting) return;
    this.sheetOpen = true;
    playSfx('ui');
    const onClose = (): void => {
      this.sheet = null;
      this.sheetOpen = false;
    };
    try {
      const show = await load();
      if (this.closed) onClose(); // a game link started a game meanwhile
      else this.sheet = show({ onClose });
    } catch (error) {
      console.error('Failed to load a sheet:', error);
      onClose();
      if (await siteAnswers()) window.location.reload(); // a deploy removed the file this tab knows
      else this.showError(t('hub.loadError'));
    }
  }

  // ---------------------------------------------------------------- cards

  private pill(
    label: string,
    fill: Fill,
    color: string,
    tiltDeg: number,
    maxW = Infinity,
  ): Phaser.GameObjects.Container {
    const txt = this.text(0, 0, label.toUpperCase(), {
      fontSize: '12px',
      fontStyle: '800',
      color,
      letterSpacing: 0.96,
    }).setOrigin(0.5);
    const w = Math.ceil(txt.width + 22);
    const h = Math.ceil(txt.height + 12);
    const face = this.add.graphics();
    face.fillStyle(fill.color, fill.alpha);
    face.fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    const pill = this.add.container(0, 0, [face, txt]);
    pill.setSize(w, h);
    if (w > maxW) pill.setScale(maxW / w); // a long tagline on a narrow card shrinks to fit
    pill.setRotation(isReduceMotion() ? 0 : Phaser.Math.DegToRad(tiltDeg));
    return pill;
  }

  /** Builds a card's content with its top-left at (0, 0) and measures how tall it needs to be. */
  private prepareCard(
    game: GameManifest,
    cardW: number,
    viewW: number,
    viewH: number,
    density: PickerDensity,
  ): PreparedCard {
    const blocked = !!game.bigScreenOnly && isPhoneSizedScreen(viewW, viewH);
    const size = cardSizes(cardW, density);
    const pad = size.pad;
    const afterCover = density === 'tight' ? 6 : density === 'snug' ? 8 : 14;
    const afterPills = density === 'tight' ? 6 : density === 'snug' ? 8 : 12;
    const afterTitle = density === 'tight' ? 4 : density === 'snug' ? 5 : 8;
    const afterBlurb = density === 'tight' ? 8 : density === 'snug' ? 10 : 18;
    const innerW = cardW - pad * 2;
    const inner = this.add.container(0, 0);

    const tagline = this.pill(t(game.tagline), PILL_FILL, HUB_PILL, -3, innerW);
    const status =
      game.status === 'live'
        ? this.pill(t('hub.live'), LIVE_FILL, HUB_ACCENT, 2.5)
        : this.pill(t('hub.experimental'), GOLD_FILL, HUB_GOLD, 2.5);
    const tagW = tagline.displayWidth;
    const staW = status.displayWidth;
    let y = pad;
    if (game.cover) {
      const coverH = coverHeight(innerW, density);
      const picture = paintCover(this.coverFor(game), innerW, coverH, this.dpr);
      inner.add(this.addArt(picture, innerW, coverH, cardW / 2, pad + coverH / 2));
      if (game.warning) {
        const warning = this.pill(`⚠ ${t(game.warning)}`, WARNING_FILL, HUB_INK, 0, innerW - 12);
        inner.add(warning.setPosition(cardW / 2, pad + coverH - warning.displayHeight / 2 - 6));
      }
      y += coverH + afterCover;
    }
    if (tagW + 6 + staW <= innerW) {
      const x = (cardW - (tagW + 6 + staW)) / 2;
      tagline.setPosition(x + tagW / 2, y + tagline.displayHeight / 2);
      status.setPosition(x + tagW + 6 + staW / 2, y + status.displayHeight / 2);
      y += Math.max(tagline.displayHeight, status.displayHeight);
    } else {
      tagline.setPosition(cardW / 2, y + tagline.displayHeight / 2);
      y += tagline.displayHeight + 6;
      status.setPosition(cardW / 2, y + status.displayHeight / 2);
      y += status.displayHeight;
    }
    inner.add([tagline, status]);
    y += afterPills;

    const title = this.text(cardW / 2, y, t(game.title), {
      fontSize: `${size.titleSize}px`,
      fontStyle: 'bold',
      color: HUB_INK,
      align: 'center',
      letterSpacing: -1.5,
      wordWrap: { width: innerW },
    }).setOrigin(0.5, 0);
    inner.add(title);
    y += title.height + afterTitle;

    const desc = this.text(cardW / 2, y, t(game.blurb), {
      fontSize: `${size.blurbSize}px`,
      color: HUB_MUTED,
      align: 'center',
      lineSpacing: density === 'roomy' ? 4 : 2,
      wordWrap: { width: innerW },
    }).setOrigin(0.5, 0);
    inner.add(desc);
    y += desc.height + afterBlurb;

    if (blocked) {
      const notice = this.text(cardW / 2, y, t('menu.bigScreen'), {
        fontSize: '14px',
        fontStyle: '600',
        color: HUB_GOLD,
        align: 'center',
        wordWrap: { width: innerW },
      }).setOrigin(0.5, 0);
      inner.add(notice);
      y += notice.height + afterBlurb;
    }

    return {
      game,
      accent: game.accent,
      edge: game.edge,
      inner,
      natH: y + size.playH + pad,
      pad,
      playH: size.playH,
      blocked,
    };
  }

  private finishCard(
    p: PreparedCard,
    cx: number,
    cy: number,
    cardW: number,
    cardH: number,
    index: number,
    reduce: boolean,
  ): CardRef {
    const artW = cardW + CARD_ART_PAD * 2;
    const artH = cardH + CARD_ART_PAD * 2;
    const glow = this.addArt(paintCardGlow(cardW, cardH, p.accent, this.dpr), artW, artH, 0, 0).setAlpha(0.5);
    const panel = this.addArt(paintCardPanel(cardW, cardH, p.accent, this.dpr), artW, artH, 0, 0);
    p.inner.setPosition(-cardW / 2, -cardH / 2);

    const playH = p.playH;
    const playFont = playH <= 36 ? '12px' : playH <= 42 ? '13px' : '15px';
    const label = this.text(0, 0, t('hub.play').toUpperCase(), {
      fontSize: playFont,
      fontStyle: '900',
      color: HUB_INK_DARK,
    }).setOrigin(0.5);
    const keyW = Math.ceil(label.width + (playH <= 40 ? 40 : 56));
    const corner = playH <= 40 ? 10 : 14;
    const edge = this.add.graphics();
    edge.fillStyle(hexNumber(p.edge), 1);
    edge.fillRoundedRect(-keyW / 2, -playH / 2 + PLAY_EDGE, keyW, playH, corner);
    const face = this.add.graphics();
    face.fillStyle(hexNumber(p.accent), 1);
    face.fillRoundedRect(-keyW / 2, -playH / 2, keyW, playH, corner);
    const playFace = this.add.container(0, 0, [face, label]);
    const play = this.add.container(0, cardH / 2 - p.pad - playH / 2 - PLAY_EDGE / 2, [edge, playFace]);
    if (p.blocked) play.setAlpha(0.5);

    const ring = this.add.graphics();
    ring.lineStyle(3, hexNumber(HUB_ACCENT), 1);
    ring.strokeRoundedRect(-cardW / 2 - 4, -cardH / 2 - 4, cardW + 8, cardH + 8, CARD_RADIUS + 4);
    ring.setVisible(false);

    const zone = this.add.zone(0, 0, cardW, cardH).setInteractive({ useHandCursor: !p.blocked });
    const tilt = reduce ? 0 : Phaser.Math.DegToRad(cardTiltDeg(index));
    const container = this.add.container(cx, cy, [glow, panel, p.inner, play, ring, zone]);
    container.setRotation(tilt);

    const ref: CardRef = {
      game: p.game,
      index,
      container,
      glow,
      ring,
      playFace,
      baseY: cy,
      halfH: cardH / 2,
      tilt,
      blocked: p.blocked,
      hovered: false,
    };
    zone.on('pointerover', () => {
      ref.hovered = true;
      this.refreshCard(ref, true);
      if (!ref.blocked && !reduce) this.wobble(ref);
    });
    zone.on('pointerout', () => {
      ref.hovered = false;
      this.refreshCard(ref, true);
    });
    zone.on('pointerdown', () => {
      if (!ref.blocked) ref.playFace.setY(PLAY_EDGE - 2);
    });
    zone.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      ref.playFace.setY(0);
      if (pointer.getDistance() > DRAG_PX) return;
      this.open(ref);
    });
    zone.on('pointerupoutside', () => ref.playFace.setY(0));
    return ref;
  }

  /** Lifted (hover or keyboard focus) cards straighten and rise, as the old cards did. */
  private refreshCard(ref: CardRef, animate: boolean): void {
    const lifted = ref.hovered || this.focusIndex === ref.index;
    ref.ring.setVisible(this.focusIndex === ref.index);
    const reduce = isReduceMotion();
    const target = {
      rotation: lifted || reduce ? 0 : ref.tilt,
      y: lifted && !reduce ? ref.baseY - 6 : ref.baseY,
      scale: lifted && !reduce ? 1.03 : 1,
    };
    this.tweens.killTweensOf(ref.container);
    this.tweens.killTweensOf(ref.glow);
    const glowAlpha = lifted ? 1 : 0.5;
    if (!animate || reduce) {
      ref.container.setRotation(target.rotation).setY(target.y).setScale(target.scale);
      ref.glow.setAlpha(glowAlpha);
      return;
    }
    this.tweens.add({ targets: ref.container, ...target, duration: 260, ease: 'Back.easeOut' });
    this.tweens.add({ targets: ref.glow, alpha: glowAlpha, duration: 200 });
  }

  private wobble(ref: CardRef): void {
    this.tweens.killTweensOf(ref.playFace);
    ref.playFace.setRotation(0);
    this.tweens.add({
      targets: ref.playFace,
      rotation: [-0.07, 0.05, -0.035, 0],
      duration: 600,
      ease: 'Sine.easeInOut',
    });
  }

  // ---------------------------------------------------------------- input

  private onKey(event: KeyboardEvent): void {
    if (this.starting || this.sheetOpen) return;
    if (event.key === 'Tab') {
      event.preventDefault();
      const invite = document.querySelector<HTMLElement>(`#${INVITE_NOTICE_ID} button:not(:disabled)`);
      if (invite) return invite.focus(); // a friend's invite is waiting, and Tab goes no further than Phaser
      this.moveFocus(event.shiftKey ? -1 : 1);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      this.moveFocus(1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      this.moveFocus(-1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      const ref = this.cards[this.focusIndex];
      if (ref) {
        event.preventDefault();
        this.open(ref);
        return;
      }
      const slot = this.header[this.focusIndex - this.cards.length];
      if (slot) {
        event.preventDefault();
        void this.openSheet(slot.button);
      }
    }
  }

  private moveFocus(step: 1 | -1): void {
    const previous = this.cards[this.focusIndex];
    const slots = this.cards.length + this.header.length;
    let index = nextFocus(this.focusIndex, slots, step);
    // Skip phone-blocked cards so Enter never lands on a no-op target.
    for (let i = 0; i < slots; i += 1) {
      const card = this.cards[index];
      if (!card || !card.blocked) break;
      index = nextFocus(index, slots, step);
    }
    this.focusIndex = index;
    this.header.forEach(({ ring }, i) => ring.setVisible(index === this.cards.length + i));
    if (previous) this.refreshCard(previous, true);
    const next = this.cards[this.focusIndex];
    if (!next) {
      this.scrollTo(0); // the header buttons are at the top
      return;
    }
    this.refreshCard(next, true);
    const top = next.baseY - next.halfH - 24;
    const bottom = next.baseY + next.halfH + 24;
    const view = this.scale.height;
    if (top < this.scrollY) this.scrollTo(top);
    else if (bottom > this.scrollY + view) this.scrollTo(bottom - view);
  }

  private onWheel(_pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number): void {
    this.scrollTo(this.scrollY + dy);
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    if (!pointer.isDown || this.maxScrollY <= 0 || pointer.getDistance() < DRAG_PX) return;
    this.scrollTo(this.scrollY - (pointer.y - pointer.prevPosition.y));
  }

  private scrollTo(value: number): void {
    this.scrollY = clampScroll(value, this.maxScrollY);
    this.page?.setY(-this.scrollY);
  }

  private open(ref: CardRef): void {
    if (ref.blocked || this.starting || this.sheetOpen) return;
    void this.startGame(ref.game);
  }

  // ---------------------------------------------------------------- start

  /** `freshPage`: opened by the address on page load, so a missing file is not a stale tab's. */
  private async startGame(game: GameManifest, freshPage = false): Promise<void> {
    if (this.starting) return;
    this.starting = true;
    playSfx('ui');
    this.showLoading(t('hub.loading', { title: t(game.title) }));
    try {
      const mod = await game.dynamicImport();
      mod.registerScenes(this.game);
      setPlaying(this.game, game);
      this.scene.start(game.sceneKey);
    } catch (error) {
      console.error(`Failed to load game ${game.id}:`, error);
      // A deploy removes the files this tab knows, and only a new page knows the new ones. That
      // page opens the game from its address, as a fresh page, so this cannot loop.
      if (!freshPage && (await siteAnswers())) {
        window.location.replace(`?game=${game.id}`);
        return;
      }
      this.starting = false;
      this.hideLoading();
      this.showError(t('hub.loadError'));
    }
  }

  private showLoading(message: string): void {
    const { width, height } = this.scale;
    this.loadingText = this.text(width / 2, height / 2, message, {
      fontSize: '20px',
      color: HUB_GOLD,
      align: 'center',
      backgroundColor: '#07111dcc',
      padding: { x: 18, y: 12 },
    })
      .setOrigin(0.5)
      .setDepth(1000);
    this.tweens.add({
      targets: this.loadingText,
      alpha: { from: 1, to: 0.5 },
      duration: 800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  private hideLoading(): void {
    if (!this.loadingText) return;
    this.tweens.killTweensOf(this.loadingText);
    this.loadingText.destroy();
    this.loadingText = null;
  }

  private showError(message: string): void {
    const { width, height } = this.scale;
    const errorText = this.text(width / 2, height / 2 + 60, message, {
      fontSize: '18px',
      color: '#ff6b6b',
      align: 'center',
      backgroundColor: '#07111dcc',
      padding: { x: 14, y: 10 },
    })
      .setOrigin(0.5)
      .setDepth(1000);
    this.time.delayedCall(3000, () => errorText.destroy());
  }
}
